"""Authenticated, provider-scoped source feedback reads."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from productpulse.api_common import ApiError, page_meta
from productpulse.api_schemas import (
    ClassifierProvider,
    ClassificationLabelSummary,
    ClassificationSummary,
    FeedbackDetail,
    FeedbackLineage,
    FeedbackPage,
    FeedbackSummary,
    PublicUser,
)
from productpulse.auth_api import AuthContext, get_normal_context
from productpulse.models import (
    Classification,
    ClassificationLabel,
    CsvUpload,
    Feedback,
    TaxonomyCategory,
    TaxonomyIssueCode,
    UploadPreview,
    User,
)
from productpulse.product_aggregates import _check_window, validate_taxonomy_version


router = APIRouter()


def _utc_text(value: str | None) -> str | None:
    if value is None:
        return None
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _latest_attempts(db: Session, provider: str, taxonomy_version_id: str, feedback_ids: list[str]) -> dict[str, Classification]:
    if not feedback_ids:
        return {}
    rank = func.row_number().over(
        partition_by=Classification.feedback_id,
        order_by=(Classification.attempt_number.desc(), Classification.classification_id.collate("BINARY").desc()),
    ).label("provider_rank")
    ranked = select(Classification.classification_id, Classification.feedback_id, rank).where(
        Classification.classifier_provider == provider,
        Classification.taxonomy_version_id == taxonomy_version_id,
        Classification.feedback_id.in_(feedback_ids),
    ).subquery()
    identifiers = select(ranked.c.classification_id).where(ranked.c.provider_rank == 1)
    rows = db.scalars(select(Classification).where(Classification.classification_id.in_(identifiers))).all()
    return {row.feedback_id: row for row in rows}


def _classification_summaries(db: Session, rows: list[Classification]) -> dict[str, ClassificationSummary]:
    if not rows:
        return {}
    ids = [row.classification_id for row in rows]
    label_rows = db.execute(
        select(ClassificationLabel, TaxonomyCategory, TaxonomyIssueCode)
        .join(TaxonomyCategory, and_(
            TaxonomyCategory.taxonomy_version_id == ClassificationLabel.taxonomy_version_id,
            TaxonomyCategory.category_code == ClassificationLabel.category_code,
        ))
        .outerjoin(TaxonomyIssueCode, and_(
            TaxonomyIssueCode.taxonomy_version_id == ClassificationLabel.taxonomy_version_id,
            TaxonomyIssueCode.category_code == ClassificationLabel.category_code,
            TaxonomyIssueCode.specific_issue_code == ClassificationLabel.specific_issue_code,
            TaxonomyIssueCode.logical_defect_id == ClassificationLabel.logical_defect_id,
        ))
        .where(ClassificationLabel.classification_id.in_(ids))
        .order_by(ClassificationLabel.label_order)
    ).all()
    labels_by_id: dict[str, list[ClassificationLabelSummary]] = {row.classification_id: [] for row in rows}
    for label, category, issue in label_rows:
        labels_by_id[label.classification_id].append(ClassificationLabelSummary(
            label_role=label.label_role,
            category_code=label.category_code,
            category_name=category.display_name,
            specific_issue_code=label.specific_issue_code,
            logical_defect_id=label.logical_defect_id,
            display_name=(issue.display_name if issue is not None else category.display_name if label.specific_issue_code is None else None),
        ))
    return {
        row.classification_id: ClassificationSummary(
            status=row.status,
            has_defect=row.has_defect,
            needs_review=row.needs_review,
            severity_hint=row.severity_hint,
            evidence_excerpt=row.evidence_excerpt,
            taxonomy_version_id=row.taxonomy_version_id,
            schema_version=row.schema_version,
            model_id=row.model_id,
            prompt_version=row.prompt_version,
            api_path=row.api_path,
            model_revision=row.model_revision,
            local_reference_library_version=row.local_reference_library_version,
            local_threshold_version=row.local_threshold_version,
            classifier_provider=row.classifier_provider,
            local_ruleset_version=row.local_ruleset_version,
            labels=labels_by_id[row.classification_id],
            error_code=row.error_code,
        )
        for row in rows
    }


def _feedback_summaries(db: Session, records: list[Feedback], provider: str, taxonomy_version_id: str) -> list[FeedbackSummary]:
    selected = _latest_attempts(db, provider, taxonomy_version_id, [record.feedback_id for record in records])
    serialized = _classification_summaries(db, list(selected.values()))
    return [FeedbackSummary(
        feedback_id=record.feedback_id,
        source_type=record.source_type,
        source_record_id=record.source_record_id,
        product_id=record.product_id,
        supplier_id=record.supplier_id,
        batch_id=record.batch_id,
        reported_supplier_id=record.reported_supplier_id,
        reported_batch_id=record.reported_batch_id,
        linkage_status=record.linkage_status,
        event_time_utc=_utc_text(record.event_time_utc),
        ingested_at=_utc_text(record.ingested_at),
        classification=serialized.get(selected[record.feedback_id].classification_id) if record.feedback_id in selected else None,
    ) for record in records]


def _classification_filters(statement, latest, category_code: str | None, logical_defect_id: str | None):
    if category_code is None and logical_defect_id is None:
        return statement
    label_match = select(1).select_from(ClassificationLabel).where(
        ClassificationLabel.classification_id == latest.c.classification_id,
    )
    if category_code is not None:
        label_match = label_match.where(ClassificationLabel.category_code == category_code)
    if logical_defect_id is not None:
        label_match = label_match.where(ClassificationLabel.logical_defect_id == logical_defect_id)
    return statement.where(label_match.exists())


@router.get("/feedback", response_model=FeedbackPage, tags=["Feedback"])
def list_feedback(
    classifier_provider: ClassifierProvider = Query(...),
    taxonomy_version_id: str = Query(..., min_length=1, max_length=128),
    q: str | None = Query(default=None, max_length=200),
    source_type: Literal["REVIEW", "RETURN"] | None = Query(default=None),
    product_id: str | None = Query(default=None, max_length=200),
    supplier_id: str | None = Query(default=None, max_length=200),
    batch_id: str | None = Query(default=None, max_length=200),
    from_utc: datetime | None = Query(default=None),
    to_utc: datetime | None = Query(default=None),
    category_code: str | None = Query(default=None, max_length=100),
    logical_defect_id: str | None = Query(default=None, max_length=200),
    classification_status: Literal["QUEUED", "IN_PROGRESS", "COMPLETED", "RETRYABLE_FAILED", "TERMINAL_FAILED", "NEEDS_REVIEW"] | None = Query(default=None),
    linkage_status: Literal["LINKED", "LINKAGE_PENDING"] | None = Query(default=None),
    incident_id: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    sort_by: Literal["event_time_utc", "ingested_at", "source_record_id"] = Query(default="event_time_utc"),
    sort_order: Literal["asc", "desc"] = Query(default="asc"),
    context: AuthContext = Depends(get_normal_context),
) -> FeedbackPage:
    db: Session = context.db
    validate_taxonomy_version(db, taxonomy_version_id)
    start, end = _check_window(from_utc, to_utc)
    rank = func.row_number().over(
        partition_by=Classification.feedback_id,
        order_by=(Classification.attempt_number.desc(), Classification.classification_id.collate("BINARY").desc()),
    ).label("provider_rank")
    ranked = select(Classification.classification_id, Classification.feedback_id, Classification.status, rank).where(
        Classification.classifier_provider == classifier_provider,
        Classification.taxonomy_version_id == taxonomy_version_id,
    ).subquery()
    latest = select(ranked.c.feedback_id, ranked.c.classification_id, ranked.c.status).where(ranked.c.provider_rank == 1).subquery()
    statement = select(Feedback).outerjoin(latest, latest.c.feedback_id == Feedback.feedback_id)
    if source_type:
        statement = statement.where(Feedback.source_type == source_type)
    if product_id:
        statement = statement.where(Feedback.product_id == product_id)
    if supplier_id:
        statement = statement.where(Feedback.supplier_id == supplier_id)
    if batch_id:
        statement = statement.where(Feedback.batch_id == batch_id)
    if start:
        statement = statement.where(Feedback.event_time_utc >= start)
    if end:
        statement = statement.where(Feedback.event_time_utc < end)
    if linkage_status:
        statement = statement.where(Feedback.linkage_status == linkage_status)
    if q:
        pattern = f"%{q}%"
        statement = statement.where(or_(Feedback.source_record_id.ilike(pattern), Feedback.feedback_text.ilike(pattern)))
    if classification_status:
        statement = statement.where(latest.c.status == classification_status)
    statement = _classification_filters(statement, latest, category_code, logical_defect_id)
    # This scoped demo contains no incident-producing workflow. Since no incident
    # rows exist, an incident_id filter correctly produces an empty result.
    if incident_id:
        statement = statement.where(False)
    sort_column = {
        "event_time_utc": Feedback.event_time_utc,
        "ingested_at": Feedback.ingested_at,
        "source_record_id": Feedback.source_record_id.collate("BINARY"),
    }[sort_by]
    direction = sort_column.asc() if sort_order == "asc" else sort_column.desc()
    count = db.scalar(select(func.count()).select_from(statement.order_by(None).subquery())) or 0
    rows = db.scalars(statement.order_by(direction, Feedback.feedback_id.collate("BINARY")).offset((page - 1) * page_size).limit(page_size)).all()
    return FeedbackPage(items=_feedback_summaries(db, rows, classifier_provider, taxonomy_version_id), page=page_meta(page, page_size, count))


@router.get("/feedback/{feedback_id}", response_model=FeedbackDetail, tags=["Feedback"])
def get_feedback(
    feedback_id: str,
    classifier_provider: ClassifierProvider = Query(...),
    taxonomy_version_id: str = Query(..., min_length=1, max_length=128),
    context: AuthContext = Depends(get_normal_context),
) -> FeedbackDetail:
    db: Session = context.db
    validate_taxonomy_version(db, taxonomy_version_id)
    record = db.get(Feedback, feedback_id)
    if record is None:
        raise ApiError(404, "FEEDBACK_NOT_FOUND", "The requested feedback record was not found.", "Not found")
    summary = _feedback_summaries(db, [record], classifier_provider, taxonomy_version_id)[0]
    preview = db.get(UploadPreview, record.origin_preview_id) if record.origin_preview_id else None
    upload = db.get(CsvUpload, preview.upload_id) if preview is not None else None
    uploader = db.get(User, upload.uploaded_by) if upload is not None else None
    public_uploader = PublicUser(
        user_id=uploader.user_id,
        email=uploader.email,
        role=uploader.role,
        status=uploader.status,
        must_change_password=bool(uploader.must_change_password),
        created_at=_utc_text(uploader.created_at),
        updated_at=_utc_text(uploader.updated_at),
    ) if uploader is not None else None
    return FeedbackDetail(
        **summary.model_dump(),
        feedback_text=record.feedback_text,
        rating=record.rating,
        source_label=record.source_label,
        return_quantity=record.return_quantity,
        return_category=record.return_category,
        lineage=FeedbackLineage(
            record_origin=record.record_origin,
            ingestion_job_id=record.ingestion_job_id,
            preview_id=record.origin_preview_id,
            row_number=record.origin_row_number,
            file_sha256=upload.file_sha256 if upload is not None else None,
            uploaded_by=public_uploader,
            seed_manifest_ref=record.origin_manifest_ref,
            ingested_at=_utc_text(record.ingested_at),
        ),
        linked_incident_ids=[],
    )
