"""Exact, no-overwrite reference import planning and persistence."""

from __future__ import annotations

from dataclasses import replace
import hashlib
import json
import uuid

from sqlalchemy import select, tuple_
from sqlalchemy.orm import Session

from productpulse.api_common import safe_audit
from productpulse.ingestion.parser import PreviewParse, RowResult
from productpulse.models import (
    Batch,
    BackgroundJob,
    CsvUpload,
    Feedback,
    FeedbackLinkageEvent,
    IngestionConflict,
    Product,
    Supplier,
    UploadPreviewRow,
)


REFERENCE_KINDS = frozenset({"PRODUCT_REFERENCE", "SUPPLIER_REFERENCE", "BATCH_REFERENCE"})
_SAFE_MAPPING_CONFLICT = "The reference identifier already has a different stored mapping."
_SAFE_REFERENCE_DEPENDENCY = "The referenced product or supplier must be imported before this batch."


def _canonical(value: object) -> str:
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def _hash(value: object) -> str:
    return hashlib.sha256(_canonical(value).encode("utf-8")).hexdigest()


def _values(kind: str, payload: dict[str, object]) -> dict[str, object]:
    if kind == "PRODUCT_REFERENCE":
        return {"product_id": payload["product_id"], "name": payload.get("name"), "category": payload.get("category")}
    if kind == "SUPPLIER_REFERENCE":
        return {"supplier_id": payload["supplier_id"], "name": payload.get("name")}
    return {"batch_id": payload["batch_id"], "product_id": payload["product_id"], "supplier_id": payload["supplier_id"]}


def _lookup(db: Session, kind: str, values: dict[str, object]):
    identity = values["product_id" if kind == "PRODUCT_REFERENCE" else "supplier_id" if kind == "SUPPLIER_REFERENCE" else "batch_id"]
    model = Product if kind == "PRODUCT_REFERENCE" else Supplier if kind == "SUPPLIER_REFERENCE" else Batch
    return db.get(model, str(identity))


def _stored_mapping(kind: str, existing) -> dict[str, object] | None:
    if existing is None:
        return None
    if kind == "PRODUCT_REFERENCE":
        return {"product_id": existing.product_id, "name": existing.name, "category": existing.category}
    if kind == "SUPPLIER_REFERENCE":
        return {"supplier_id": existing.supplier_id, "name": existing.name}
    return {"batch_id": existing.batch_id, "product_id": existing.product_id, "supplier_id": existing.supplier_id}


def _classify(db: Session, kind: str, row: RowResult) -> tuple[RowResult, tuple[str, str] | None]:
    if row.normalized_row_text is None or row.row_payload_sha256 is None:
        return row, None
    try:
        payload = json.loads(row.normalized_row_text)
    except (json.JSONDecodeError, TypeError):
        return replace(row, row_status="REJECTED", normalized_row_text=None, row_payload_sha256=None,
                       rejection_codes=("REFERENCE_ROW_INVALID",), rejection_detail="The saved reference row is invalid."), None
    if not isinstance(payload, dict):
        return replace(row, row_status="REJECTED", normalized_row_text=None, row_payload_sha256=None,
                       rejection_codes=("REFERENCE_ROW_INVALID",), rejection_detail="The saved reference row is invalid."), None

    values = _values(kind, payload)
    id_field = "product_id" if kind == "PRODUCT_REFERENCE" else "supplier_id" if kind == "SUPPLIER_REFERENCE" else "batch_id"
    identity = str(values[id_field])
    identity_key = (kind, identity)
    existing = _lookup(db, kind, values)

    if kind == "BATCH_REFERENCE":
        product_exists = db.get(Product, str(values["product_id"])) is not None
        supplier_exists = db.get(Supplier, str(values["supplier_id"])) is not None
        if existing is None and not (product_exists and supplier_exists):
            return replace(row, row_status="REJECTED", normalized_row_text=None, row_payload_sha256=None,
                           rejection_codes=("REFERENCE_DEPENDENCY_MISSING",), rejection_detail=_SAFE_REFERENCE_DEPENDENCY), identity_key
        if existing is None:
            return replace(row, row_status="ACCEPTED", rejection_codes=(), rejection_detail=None), identity_key
        stored = _stored_mapping(kind, existing)
        if stored == values:
            return replace(row, row_status="DUPLICATE_NOOP", rejection_codes=(), rejection_detail=None), identity_key
        return replace(row, row_status="CONFLICT", rejection_codes=("REFERENCE_MAPPING_CONFLICT",),
                       rejection_detail=_SAFE_MAPPING_CONFLICT), identity_key

    if existing is None:
        return replace(row, row_status="ACCEPTED", rejection_codes=(), rejection_detail=None), identity_key
    stored = _stored_mapping(kind, existing)
    changed_existing_value = any(
        values[field] is not None and stored[field] is not None and values[field] != stored[field]
        for field in values if field != id_field
    )
    if changed_existing_value:
        return replace(row, row_status="CONFLICT", rejection_codes=("REFERENCE_MAPPING_CONFLICT",),
                       rejection_detail=_SAFE_MAPPING_CONFLICT), identity_key
    has_fill = any(
        values[field] is not None and stored[field] is None
        for field in values if field != id_field
    )
    if has_fill:
        return replace(row, row_status="ACCEPTED", rejection_codes=(), rejection_detail=None), identity_key
    return replace(row, row_status="DUPLICATE_NOOP", rejection_codes=(), rejection_detail=None), identity_key


def reclassify_reference_preview(db: Session, kind: str, parsed: PreviewParse) -> PreviewParse:
    if kind not in REFERENCE_KINDS:
        return parsed
    seen: dict[tuple[str, str], str] = {}
    final: list[RowResult] = []
    for row in parsed.rows:
        if row.row_status == "REJECTED" or row.normalized_row_text is None:
            final.append(row)
            continue
        try:
            payload = json.loads(row.normalized_row_text)
            if not isinstance(payload, dict):
                raise ValueError
            values = _values(kind, payload)
        except (json.JSONDecodeError, TypeError, ValueError, KeyError):
            final.append(replace(row, row_status="REJECTED", normalized_row_text=None, row_payload_sha256=None,
                                 rejection_codes=("REFERENCE_ROW_INVALID",), rejection_detail="The saved reference row is invalid."))
            continue
        id_field = "product_id" if kind == "PRODUCT_REFERENCE" else "supplier_id" if kind == "SUPPLIER_REFERENCE" else "batch_id"
        identity_key = (kind, str(values[id_field]))
        previous_hash = seen.get(identity_key)
        seen.setdefault(identity_key, row.row_payload_sha256 or "")
        if previous_hash is not None:
            if previous_hash == row.row_payload_sha256:
                final.append(replace(row, row_status="DUPLICATE_NOOP", rejection_codes=(), rejection_detail=None))
            else:
                final.append(replace(row, row_status="CONFLICT", rejection_codes=("REFERENCE_MAPPING_CONFLICT",),
                                     rejection_detail=_SAFE_MAPPING_CONFLICT))
            continue
        classified, _key = _classify(db, kind, row)
        final.append(classified)

    accepted = sum(row.row_status == "ACCEPTED" for row in final)
    rejected = sum(row.row_status == "REJECTED" for row in final)
    duplicates = sum(row.row_status == "DUPLICATE_NOOP" for row in final)
    conflicts = sum(row.row_status == "CONFLICT" for row in final)
    return replace(
        parsed,
        rows=tuple(final),
        state="READY" if accepted else "INVALID",
        accepted_count=accepted,
        rejected_count=rejected,
        duplicate_count=duplicates,
        conflict_count=conflicts,
    )


def assert_reference_preview_current(db: Session, kind: str, preview_id: str) -> bool:
    stored = db.scalars(
        select(UploadPreviewRow).where(UploadPreviewRow.preview_id == preview_id).order_by(UploadPreviewRow.row_number)
    ).all()
    seen: dict[tuple[str, str], str] = {}
    for row in stored:
        if row.row_status == "REJECTED" or row.normalized_row_text is None:
            continue
        parsed_row = RowResult(
            row_number=row.row_number,
            row_status=row.row_status,
            source_type=row.source_type,
            source_record_id=row.source_record_id,
            normalized_row_text=row.normalized_row_text,
            row_payload_sha256=row.row_payload_sha256,
            rejection_codes=tuple(json.loads(row.rejection_codes_text or "[]")),
            rejection_detail=row.rejection_detail,
        )
        try:
            payload = json.loads(row.normalized_row_text)
            values = _values(kind, payload)
        except (json.JSONDecodeError, TypeError, KeyError):
            return False
        id_field = "product_id" if kind == "PRODUCT_REFERENCE" else "supplier_id" if kind == "SUPPLIER_REFERENCE" else "batch_id"
        identity_key = (kind, str(values[id_field]))
        previous_hash = seen.get(identity_key)
        if previous_hash is not None:
            current_status = "DUPLICATE_NOOP" if previous_hash == row.row_payload_sha256 else "CONFLICT"
        else:
            seen[identity_key] = row.row_payload_sha256 or ""
            current_status, _ = _classify(db, kind, parsed_row)
            current_status = current_status.row_status
        if current_status != row.row_status:
            return False
    return True


def persist_reference_rows(db: Session, preview: object, upload: CsvUpload, now: str) -> int:
    rows = db.scalars(
        select(UploadPreviewRow).where(
            UploadPreviewRow.preview_id == preview.preview_id,
            UploadPreviewRow.row_status == "ACCEPTED",
        ).order_by(UploadPreviewRow.row_number)
    ).all()
    for row in rows:
        if not row.normalized_row_text or hashlib.sha256(row.normalized_row_text.encode("utf-8")).hexdigest() != row.row_payload_sha256:
            raise ValueError("reference preview integrity check failed")
        values = json.loads(row.normalized_row_text)
        if upload.upload_kind == "PRODUCT_REFERENCE":
            existing = db.get(Product, values["product_id"])
            if existing is None:
                db.add(Product(product_id=values["product_id"], name=values.get("name"), category=values.get("category"), created_at=now, updated_at=now))
            else:
                if existing.name is None and values.get("name") is not None:
                    existing.name = values["name"]
                    existing.updated_at = now
                if existing.category is None and values.get("category") is not None:
                    existing.category = values["category"]
                    existing.updated_at = now
        elif upload.upload_kind == "SUPPLIER_REFERENCE":
            existing = db.get(Supplier, values["supplier_id"])
            if existing is None:
                db.add(Supplier(supplier_id=values["supplier_id"], name=values.get("name"), created_at=now, updated_at=now))
            elif existing.name is None and values.get("name") is not None:
                existing.name = values["name"]
                existing.updated_at = now
        elif upload.upload_kind == "BATCH_REFERENCE":
            if db.get(Batch, values["batch_id"]) is None:
                db.add(Batch(
                    batch_id=values["batch_id"], product_id=values["product_id"], supplier_id=values["supplier_id"],
                    created_at=now, updated_at=now,
                ))
        else:
            raise ValueError("unsupported reference upload kind")
    db.flush()
    return len(rows)


def reconcile_reference_arrivals(
    db: Session,
    *,
    upload_kind: str,
    preview_id: str,
    ingestion_job_id: str,
    actor_user_id: str,
    request_id_value: str | None,
    now: str,
) -> int:
    """Link only pending feedback whose complete exact-ID mapping now exists."""
    if upload_kind not in REFERENCE_KINDS:
        return 0
    accepted = db.scalars(
        select(UploadPreviewRow).where(
            UploadPreviewRow.preview_id == preview_id,
            UploadPreviewRow.row_status == "ACCEPTED",
        ).order_by(UploadPreviewRow.row_number)
    ).all()
    id_field = {
        "PRODUCT_REFERENCE": "product_id",
        "SUPPLIER_REFERENCE": "supplier_id",
        "BATCH_REFERENCE": "batch_id",
    }[upload_kind]
    imported_ids = {
        str(json.loads(row.normalized_row_text)[id_field])
        for row in accepted
        if row.normalized_row_text
        and hashlib.sha256(row.normalized_row_text.encode("utf-8")).hexdigest() == row.row_payload_sha256
    }
    if not imported_ids:
        return 0

    candidates: list[Feedback] = []
    pending_filter = Feedback.linkage_status == "LINKAGE_PENDING"
    match_column = {
        "PRODUCT_REFERENCE": Feedback.product_id,
        "SUPPLIER_REFERENCE": Feedback.reported_supplier_id,
        "BATCH_REFERENCE": Feedback.reported_batch_id,
    }[upload_kind]
    ordered_ids = sorted(imported_ids)
    for offset in range(0, len(ordered_ids), 250):
        candidates.extend(db.scalars(
            select(Feedback).where(
                pending_filter,
                match_column.in_(ordered_ids[offset : offset + 250]),
            ).order_by(Feedback.feedback_id)
        ).all())
    if not candidates:
        return 0

    # Keep existing partial values only when they already equal the source IDs.
    exact_candidates = [
        feedback for feedback in candidates
        if feedback.reported_supplier_id
        and feedback.reported_batch_id
        and feedback.supplier_id in (None, feedback.reported_supplier_id)
        and feedback.batch_id in (None, feedback.reported_batch_id)
    ]
    supplier_ids = sorted({feedback.reported_supplier_id for feedback in exact_candidates if feedback.reported_supplier_id})
    known_suppliers: set[str] = set()
    for offset in range(0, len(supplier_ids), 250):
        known_suppliers.update(db.scalars(
            select(Supplier.supplier_id).where(Supplier.supplier_id.in_(supplier_ids[offset : offset + 250]))
        ).all())

    batch_keys = sorted({
        (feedback.reported_batch_id, feedback.product_id, feedback.reported_supplier_id)
        for feedback in exact_candidates
        if feedback.reported_supplier_id in known_suppliers
    })
    known_batches: set[tuple[str, str, str]] = set()
    for offset in range(0, len(batch_keys), 250):
        known_batches.update(db.execute(
            select(Batch.batch_id, Batch.product_id, Batch.supplier_id).where(
                tuple_(Batch.batch_id, Batch.product_id, Batch.supplier_id).in_(batch_keys[offset : offset + 250])
            )
        ).all())

    linked_count = 0
    for feedback in exact_candidates:
        supplier_id = feedback.reported_supplier_id
        batch_id = feedback.reported_batch_id
        if supplier_id not in known_suppliers or (batch_id, feedback.product_id, supplier_id) not in known_batches:
            continue
        work_key = f"reference-linkage-recompute:{ingestion_job_id}:{feedback.feedback_id}"
        recompute_job = BackgroundJob(
            background_job_id=f"bgj_{uuid.uuid4().hex}",
            job_type="RECONCILIATION",
            work_key=work_key,
            ingestion_job_id=ingestion_job_id,
            status="QUEUED",
            attempt_count=0,
            max_attempts=3,
            scheduled_at=now,
            next_attempt_at=None,
            worker_id=None,
            lease_token=None,
            lease_expires_at=None,
            provider_input_file_id=None,
            provider_batch_id=None,
            last_error_code=None,
            last_error_summary=None,
            created_at=now,
            started_at=None,
            completed_at=None,
        )
        prior_supplier = feedback.supplier_id
        prior_batch = feedback.batch_id
        prior_status = feedback.linkage_status
        db.add(recompute_job)
        db.flush()
        feedback.supplier_id = supplier_id
        feedback.batch_id = batch_id
        feedback.linkage_status = "LINKED"
        event = FeedbackLinkageEvent(
            linkage_event_id=f"fle_{uuid.uuid4().hex}",
            feedback_id=feedback.feedback_id,
            actor_user_id=actor_user_id,
            ingestion_job_id=ingestion_job_id,
            previous_supplier_id=prior_supplier,
            previous_batch_id=prior_batch,
            new_supplier_id=supplier_id,
            new_batch_id=batch_id,
            previous_status=prior_status,
            new_status="LINKED",
            resolution_method="REFERENCE_MAPPING",
            reason="Exact feedback identifiers match imported references and their product relationship.",
            recompute_job_id=recompute_job.background_job_id,
            created_at=now,
        )
        db.add(event)
        db.flush()
        safe_audit(
            db,
            action="FEEDBACK_LINKAGE_UPDATED",
            resource_type="FEEDBACK_LINKAGE_EVENT",
            resource_id=event.linkage_event_id,
            actor_user_id=actor_user_id,
            before={"linkage_status": prior_status, "supplier_id": prior_supplier, "batch_id": prior_batch},
            after={
                "linkage_status": "LINKED",
                "supplier_id": supplier_id,
                "batch_id": batch_id,
                "resolution_method": "REFERENCE_MAPPING",
                "reference_ingestion_job_id": ingestion_job_id,
                "recompute_job_id": recompute_job.background_job_id,
            },
            request_id_value=request_id_value,
        )
        linked_count += 1
    return linked_count


def persist_conflict_rows(db: Session, preview_id: str, upload_kind: str, rows: tuple[RowResult, ...], now: str) -> None:
    for row in rows:
        if row.row_status != "CONFLICT":
            continue
        # Embedded-reference conflicts stay attached to the immutable feedback preview row.
        # The established reference-mapping conflict resolver expects a standalone reference CSV.
        if upload_kind not in REFERENCE_KINDS and "REFERENCE_MAPPING_CONFLICT" in row.rejection_codes:
            continue
        existing_feedback_id = None
        source_type = None
        source_record_id = None
        existing_hash = None
        mapping_key = None
        conflict_kind = "SOURCE_PAYLOAD"
        if upload_kind in REFERENCE_KINDS:
            conflict_kind = "REFERENCE_MAPPING"
            payload = json.loads(row.normalized_row_text or "{}")
            values = _values(upload_kind, payload)
            id_field = "product_id" if upload_kind == "PRODUCT_REFERENCE" else "supplier_id" if upload_kind == "SUPPLIER_REFERENCE" else "batch_id"
            mapping_key = f"{upload_kind}:{values[id_field]}"
            existing = _lookup(db, upload_kind, values)
            stored = _stored_mapping(upload_kind, existing)
            if stored is not None:
                existing_hash = _hash(stored)
        else:
            source_type = row.source_type
            source_record_id = row.source_record_id
            if source_type and source_record_id:
                from productpulse.models import Feedback
                feedback = db.scalar(select(Feedback).where(Feedback.source_type == source_type, Feedback.source_record_id == source_record_id))
                if feedback is not None:
                    existing_feedback_id = feedback.feedback_id
                    existing_hash = feedback.payload_sha256
        db.add(IngestionConflict(
            conflict_id=f"icf_{uuid.uuid4().hex}",
            preview_id=preview_id,
            row_number=row.row_number,
            conflict_kind=conflict_kind,
            existing_feedback_id=existing_feedback_id,
            source_type=source_type,
            source_record_id=source_record_id,
            existing_value_hash=existing_hash,
            incoming_value_hash=row.row_payload_sha256,
            mapping_key=mapping_key,
            state="PENDING",
            resolution_note=None,
            created_at=now,
            resolved_by=None,
            resolved_at=None,
        ))
    db.flush()
