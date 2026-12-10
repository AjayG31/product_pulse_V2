"""Preview and confirm exact master references embedded in feedback CSVs."""

from __future__ import annotations

from dataclasses import replace
import json

from sqlalchemy import select
from sqlalchemy.orm import Session

from productpulse.ingestion.parser import PreviewParse, RowResult
from productpulse.models import Batch, Product, Supplier, UploadPreviewRow


_LOOKUP_CHUNK = 250
_CONFLICT_DETAIL = "An embedded reference conflicts with an existing or earlier mapping."


def _lookup_by_ids(db: Session, model, key: str, identifiers: set[str]) -> dict[str, object]:
    found: dict[str, object] = {}
    ordered = sorted(identifiers)
    for offset in range(0, len(ordered), _LOOKUP_CHUNK):
        chunk = ordered[offset : offset + _LOOKUP_CHUNK]
        if chunk:
            found.update({str(getattr(item, key)): item for item in db.scalars(select(model).where(getattr(model, key).in_(chunk))).all()})
    return found


def _different(incoming: object, earlier: object) -> bool:
    return incoming is not None and earlier is not None and incoming != earlier


def analyze_embedded_references(db: Session, parsed: PreviewParse) -> PreviewParse:
    """Attach deterministic outcomes and turn only conflicting feedback rows into conflicts."""
    payloads: dict[int, dict[str, object]] = {}
    product_ids: set[str] = set()
    supplier_ids: set[str] = set()
    batch_ids: set[str] = set()
    for row in parsed.rows:
        if row.row_status != "ACCEPTED" or not row.normalized_row_text:
            continue
        payload = json.loads(row.normalized_row_text)
        if not isinstance(payload, dict):
            continue
        payloads[row.row_number] = payload
        product_ids.add(str(payload["product_id"]))
        if payload.get("supplier_id"):
            supplier_ids.add(str(payload["supplier_id"]))
        if payload.get("batch_id"):
            batch_ids.add(str(payload["batch_id"]))

    products = _lookup_by_ids(db, Product, "product_id", product_ids)
    suppliers = _lookup_by_ids(db, Supplier, "supplier_id", supplier_ids)
    batches = _lookup_by_ids(db, Batch, "batch_id", batch_ids)
    seen_products: dict[str, dict[str, object]] = {}
    seen_suppliers: dict[str, dict[str, object]] = {}
    seen_batches: dict[str, tuple[str, str | None]] = {}
    final: list[RowResult] = []

    for row in parsed.rows:
        payload = payloads.get(row.row_number)
        if payload is None:
            final.append(row)
            continue
        conflicts: list[str] = []
        outcomes: list[dict[str, object]] = []

        product_id = str(payload["product_id"])
        product_values = {"name": payload.get("product_name"), "category": payload.get("category")}
        product = products.get(product_id)
        stored_product = {"name": product.name, "category": product.category} if product is not None else None
        prior_product = seen_products.get(product_id)
        mismatch = any(
            _different(product_values[field], candidate[field])
            for candidate in (stored_product, prior_product) if candidate is not None
            for field in product_values
        )
        if mismatch:
            conflicts.append("PRODUCT")
            outcomes.append({"reference_type": "PRODUCT", "source_identifier": product_id, "outcome": "CONFLICT", "reason_code": "PRODUCT_MAPPING_MISMATCH"})
        else:
            seen_products[product_id] = {
                field: product_values[field] if product_values[field] is not None else (prior_product or stored_product or {}).get(field)
                for field in product_values
            }
            has_fill = product is not None and any(
                product_values[field] is not None and getattr(product, field) is None for field in product_values
            )
            outcomes.append({
                "reference_type": "PRODUCT", "source_identifier": product_id,
                "outcome": "CREATE_ON_CONFIRM" if product is None else "REUSE",
                "reason_code": "REFERENCE_NOT_FOUND" if product is None else "DESCRIPTIVE_VALUE_FILL" if has_fill else "EXACT_REFERENCE_MATCH",
            })

        supplier_id = str(payload["supplier_id"]) if payload.get("supplier_id") else None
        supplier_name = payload.get("supplier_name")
        if supplier_id is None:
            outcomes.append({"reference_type": "SUPPLIER", "source_identifier": None, "outcome": "LINKAGE_PENDING", "reason_code": "SUPPLIER_IDENTIFIER_MISSING"})
        else:
            supplier = suppliers.get(supplier_id)
            stored_supplier = {"name": supplier.name} if supplier is not None else None
            prior_supplier = seen_suppliers.get(supplier_id)
            mismatch = any(_different(supplier_name, candidate["name"]) for candidate in (stored_supplier, prior_supplier) if candidate is not None)
            if mismatch:
                conflicts.append("SUPPLIER")
                outcomes.append({"reference_type": "SUPPLIER", "source_identifier": supplier_id, "outcome": "CONFLICT", "reason_code": "SUPPLIER_MAPPING_MISMATCH"})
            elif supplier is None and supplier_name is None:
                outcomes.append({"reference_type": "SUPPLIER", "source_identifier": supplier_id, "outcome": "LINKAGE_PENDING", "reason_code": "SUPPLIER_NAME_MISSING"})
            else:
                seen_suppliers[supplier_id] = {"name": supplier_name if supplier_name is not None else (prior_supplier or stored_supplier or {}).get("name")}
                has_fill = supplier is not None and supplier_name is not None and supplier.name is None
                outcomes.append({
                    "reference_type": "SUPPLIER", "source_identifier": supplier_id,
                    "outcome": "CREATE_ON_CONFIRM" if supplier is None else "REUSE",
                    "reason_code": "REFERENCE_NOT_FOUND" if supplier is None else "DESCRIPTIVE_VALUE_FILL" if has_fill else "EXACT_REFERENCE_MATCH",
                })

        batch_id = str(payload["batch_id"]) if payload.get("batch_id") else None
        if batch_id is None:
            outcomes.append({"reference_type": "BATCH", "source_identifier": None, "outcome": "LINKAGE_PENDING", "reason_code": "BATCH_IDENTIFIER_MISSING"})
        elif supplier_id is None:
            outcomes.append({"reference_type": "BATCH", "source_identifier": batch_id, "outcome": "LINKAGE_PENDING", "reason_code": "SUPPLIER_IDENTIFIER_MISSING"})
        elif suppliers.get(supplier_id) is None and payload.get("supplier_name") is None and seen_suppliers.get(supplier_id, {}).get("name") is None:
            outcomes.append({"reference_type": "BATCH", "source_identifier": batch_id, "outcome": "LINKAGE_PENDING", "reason_code": "SUPPLIER_REFERENCE_PENDING"})
        else:
            batch = batches.get(batch_id)
            relation = (product_id, supplier_id)
            stored_relation = (batch.product_id, batch.supplier_id) if batch is not None else None
            prior_relation = seen_batches.get(batch_id)
            if (stored_relation is not None and stored_relation != relation) or (prior_relation is not None and prior_relation != relation):
                conflicts.append("BATCH")
                outcomes.append({"reference_type": "BATCH", "source_identifier": batch_id, "outcome": "CONFLICT", "reason_code": "BATCH_MAPPING_MISMATCH"})
            else:
                seen_batches[batch_id] = relation
                outcomes.append({
                    "reference_type": "BATCH", "source_identifier": batch_id,
                    "outcome": "CREATE_ON_CONFIRM" if batch is None else "REUSE",
                    "reason_code": "REFERENCE_NOT_FOUND" if batch is None else "EXACT_REFERENCE_MATCH",
                })

        status = "CONFLICT" if conflicts else row.row_status
        codes_set = set(row.rejection_codes)
        if conflicts:
            codes_set.add("REFERENCE_MAPPING_CONFLICT")
        codes = tuple(sorted(codes_set))
        final.append(replace(
            row,
            row_status=status,
            rejection_codes=codes,
            rejection_detail=_CONFLICT_DETAIL if conflicts else row.rejection_detail,
            reference_outcomes_text=json.dumps(outcomes, sort_keys=True, ensure_ascii=False, separators=(",", ":")),
        ))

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


def assert_embedded_reference_preview_current(db: Session, preview_id: str) -> bool:
    rows = db.scalars(select(UploadPreviewRow).where(UploadPreviewRow.preview_id == preview_id).order_by(UploadPreviewRow.row_number)).all()
    accepted: list[RowResult] = []
    for row in rows:
        if row.row_status != "ACCEPTED":
            continue
        accepted.append(RowResult(
            row_number=row.row_number,
            row_status=row.row_status,
            source_type=row.source_type,
            source_record_id=row.source_record_id,
            normalized_row_text=row.normalized_row_text,
            row_payload_sha256=row.row_payload_sha256,
            rejection_codes=tuple(json.loads(row.rejection_codes_text or "[]")),
            rejection_detail=row.rejection_detail,
            reference_outcomes_text=row.reference_outcomes_text,
        ))
    if not accepted:
        return False
    checked = analyze_embedded_references(db, PreviewParse(
        parser_contract_version="", header=(), mappings=(), rows=tuple(accepted), state="READY",
        accepted_count=len(accepted), rejected_count=0, duplicate_count=0, conflict_count=0,
    ))
    return all(
        expected.row_status == stored.row_status
        and expected.reference_outcomes_text == stored.reference_outcomes_text
        for expected, stored in zip(checked.rows, accepted, strict=True)
    )
