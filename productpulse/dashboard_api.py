"""Read-only database-backed dashboard views for one provider/version context."""

from __future__ import annotations

import json
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, or_, select

from productpulse.api_schemas import (
    ClassifierProvider,
    DashboardFilters,
    DashboardFreshness,
    DashboardKpis,
    DashboardSummary,
    KpiValue,
    ProvisionalDemoTrend,
    TrendPoint,
    TrendResponse,
)
from productpulse.auth_api import AuthContext, get_normal_context
from productpulse.demo_fixture import DEMO_RULESET_VERSION, load_demo_manifest
from productpulse.models import (
    BackgroundJob,
    Classification,
    ClassificationLabel,
    Feedback,
    IngestionJob,
    SourceCoverage,
    TaxonomyCategory,
    TaxonomyIssueCode,
)
from productpulse.product_aggregates import _check_window, latest_qualifying_classifications, validate_taxonomy_version


router = APIRouter()
_DEMO_SCOPE = {"product_id": "P1001", "supplier_id": "SUP01", "batch_id": "B101"}
_DEMO_SCOPE_KEY = json.dumps(_DEMO_SCOPE, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _parse_utc(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(UTC)


def _filters(
    taxonomy_version_id: str,
    classifier_provider: str,
    from_utc: datetime | None,
    to_utc: datetime | None,
    product_id: str | None,
    category_code: str | None,
    supplier_id: str | None,
    batch_id: str | None,
    logical_defect_id: str | None,
    severity: str | None,
    incident_status: str | None,
    source_type: str | None,
) -> DashboardFilters:
    start, end = _check_window(from_utc, to_utc)
    return DashboardFilters(
        taxonomy_version_id=taxonomy_version_id,
        classifier_provider=classifier_provider,
        from_utc=start,
        to_utc=end,
        product_id=product_id,
        category_code=category_code,
        supplier_id=supplier_id,
        batch_id=batch_id,
        logical_defect_id=logical_defect_id,
        severity=severity,
        incident_status=incident_status,
        source_type=source_type,
    )


def _source_rows(db, filters: DashboardFilters) -> list[Feedback]:
    # Incident severity/status filters select records attached to matching
    # incidents. This demo read slice has no incident-producing/model path.
    if filters.severity is not None or filters.incident_status is not None:
        return []
    statement = select(Feedback)
    if filters.from_utc:
        statement = statement.where(Feedback.event_time_utc >= filters.from_utc)
    if filters.to_utc:
        statement = statement.where(Feedback.event_time_utc < filters.to_utc)
    for column, value in (
        (Feedback.product_id, filters.product_id),
        (Feedback.supplier_id, filters.supplier_id),
        (Feedback.batch_id, filters.batch_id),
        (Feedback.source_type, filters.source_type),
    ):
        if value is not None:
            statement = statement.where(column == value)
    return db.scalars(statement.order_by(Feedback.event_time_utc, Feedback.feedback_id)).all()


def _label_rows(db, classifications: list[Classification]):
    ids = [item.classification_id for item in classifications]
    if not ids:
        return []
    return db.execute(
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


def _matches_label_filters(db, selected: list[Classification], category_code: str | None, logical_defect_id: str | None) -> dict[str, Classification]:
    by_feedback = {item.feedback_id: item for item in selected}
    if category_code is None and logical_defect_id is None:
        return by_feedback
    allowed_ids = {
        label.classification_id
        for label, _category, _issue in _label_rows(db, selected)
        if (category_code is None or label.category_code == category_code)
        and (logical_defect_id is None or label.logical_defect_id == logical_defect_id)
    }
    return {feedback_id: item for feedback_id, item in by_feedback.items() if item.classification_id in allowed_ids}


def _coverage_state(db, filters: DashboardFilters) -> tuple[str, int]:
    if not (filters.product_id and filters.supplier_id and filters.batch_id and filters.source_type == "REVIEW"
            and filters.from_utc and filters.to_utc):
        return "UNKNOWN", 1
    exact_scope = json.dumps(_DEMO_SCOPE, sort_keys=True, separators=(",", ":"))
    if (filters.product_id, filters.supplier_id, filters.batch_id) != tuple(_DEMO_SCOPE[key] for key in ("product_id", "supplier_id", "batch_id")):
        return "UNKNOWN", 1
    rows = db.scalars(select(SourceCoverage).where(
        SourceCoverage.source_type == "REVIEW",
        SourceCoverage.scope_type == "PRODUCT_SUPPLIER_BATCH",
        SourceCoverage.scope_key == exact_scope,
    )).all()
    window_start, window_end = _parse_utc(filters.from_utc), _parse_utc(filters.to_utc)
    matches = [row for row in rows if _parse_utc(row.window_start_utc) <= window_start and _parse_utc(row.window_end_utc) >= window_end]
    if any(row.completeness_status == "COMPLETE" for row in matches):
        return "SUFFICIENT", 0
    return ("INSUFFICIENT", 1) if rows else ("UNKNOWN", 1)


def _background_job_freshness(db, provider: str, taxonomy_version_id: str) -> tuple[list[BackgroundJob], list[BackgroundJob], list[BackgroundJob]]:
    jobs = db.scalars(select(BackgroundJob).where(
        BackgroundJob.job_type.in_(("INGESTION", "CLASSIFICATION")),
    )).all()
    relevant_ids: set[str] = set()
    for job in jobs:
        if job.job_type == "CLASSIFICATION":
            exists_for_provider = db.scalar(select(Classification.classification_id).where(
                Classification.background_job_id == job.background_job_id,
                Classification.classifier_provider == provider,
                Classification.taxonomy_version_id == taxonomy_version_id,
            ).limit(1))
            if exists_for_provider:
                relevant_ids.add(job.background_job_id)
        elif job.ingestion_job_id:
            import_job = db.get(IngestionJob, job.ingestion_job_id)
            if import_job is not None and (
                (provider == "LOCAL_DEMO" and import_job.processing_mode == "LOCAL_DEMO")
                or (provider == "OPENAI" and import_job.processing_mode in {"HISTORICAL_BATCH", "INCREMENTAL_RESPONSES"})
            ):
                relevant_ids.add(job.background_job_id)
    selected = [job for job in jobs if job.background_job_id in relevant_ids]
    queued = [job for job in selected if job.status in {"QUEUED", "RETRY_WAIT"}]
    running = [job for job in selected if job.status == "RUNNING"]
    failed = [job for job in selected if job.status in {"FAILED", "PARTIAL"}]
    return queued, running, failed


def _last_value(db, model, column, *conditions) -> str | None:
    value = db.scalar(select(column).where(*conditions).order_by(column.desc()).limit(1))
    return value


def dashboard_summary(
    context: AuthContext,
    filters: DashboardFilters,
) -> DashboardSummary:
    db = context.db
    validate_taxonomy_version(db, filters.taxonomy_version_id)
    records = _source_rows(db, filters)
    selected = latest_qualifying_classifications(
        db, filters.taxonomy_version_id, filters.classifier_provider, [record.feedback_id for record in records]
    )
    selected_by_feedback = _matches_label_filters(db, selected, filters.category_code, filters.logical_defect_id)
    if filters.category_code is not None or filters.logical_defect_id is not None:
        records = [record for record in records if record.feedback_id in selected_by_feedback]
    outcomes = {feedback_id: bool(item.has_defect) for feedback_id, item in selected_by_feedback.items()}
    record_ids = {record.feedback_id for record in records}
    classified = record_ids.intersection(outcomes)
    defects = {feedback_id for feedback_id in classified if outcomes[feedback_id]}
    returns = [record for record in records if record.source_type == "RETURN"]
    known_units = [record.return_quantity for record in returns if record.return_quantity is not None]
    queued, running, failed = _background_job_freshness(db, filters.classifier_provider, filters.taxonomy_version_id)
    latest_import = None
    if filters.classifier_provider == "LOCAL_DEMO":
        latest_import = _last_value(db, IngestionJob, IngestionJob.completed_at,
            IngestionJob.processing_mode == "LOCAL_DEMO", IngestionJob.status == "COMPLETED")
    elif filters.classifier_provider == "LOCAL_HYBRID":
        latest_import = _last_value(db, IngestionJob, IngestionJob.completed_at,
            IngestionJob.processing_mode == "LOCAL_HYBRID", IngestionJob.status == "COMPLETED")
    else:
        latest_import = _last_value(db, IngestionJob, IngestionJob.completed_at,
            IngestionJob.processing_mode.in_(("HISTORICAL_BATCH", "INCREMENTAL_RESPONSES")), IngestionJob.status == "COMPLETED")
    latest_classification = db.scalar(select(func.max(Classification.completed_at)).where(
        Classification.classifier_provider == filters.classifier_provider,
        Classification.taxonomy_version_id == filters.taxonomy_version_id,
        Classification.status == "COMPLETED",
        Classification.needs_review.is_(False),
        Classification.feedback_id.in_(record_ids or {""}),
    ))
    coverage, awaiting = _coverage_state(db, filters)
    denominator = len(records)
    classified_count = len(classified)
    kpis = DashboardKpis(
        feedback_records_analyzed=KpiValue(value=classified_count, unit="feedback_records", definition_status="DEFINED_BY_PRD"),
        classification_coverage=KpiValue(value=classified_count / denominator if denominator else None, unit="fraction", definition_status="DEFINED_BY_PRD", numerator=classified_count, denominator=denominator),
        unique_defect_feedback_records=KpiValue(value=len(defects), unit="feedback_records", definition_status="DEFINED_BY_PRD"),
        unclassified_feedback_records=KpiValue(value=denominator - classified_count, unit="feedback_records", definition_status="DEFINED_BY_PRD"),
        return_records=KpiValue(value=len(returns), unit="return_records", definition_status="DEFINED_BY_PRD"),
        returned_units=KpiValue(value=sum(known_units) if known_units else (0 if not returns else None), unit="returned_units", definition_status="DEFINED_BY_PRD"),
        active_warnings=KpiValue(value=None, unit="incidents", definition_status="PENDING_DEFINITION"),
        critical_warnings=KpiValue(value=None, unit="incidents", definition_status="PENDING_DEFINITION"),
        products_at_risk=KpiValue(value=None, unit="products", definition_status="PENDING_DEFINITION"),
    )
    return DashboardSummary(
        generated_at=_iso(datetime.now(UTC)),
        applied_filters=filters,
        kpis=kpis,
        freshness=DashboardFreshness(
            last_successful_import_at=latest_import,
            last_successful_classification_at=latest_classification,
            last_detection_recomputation_at=None,
            queued_jobs=len(queued),
            running_jobs=len(running),
            failed_jobs=len(failed),
            oldest_queued_at=min((job.scheduled_at for job in queued), default=None),
            stale=bool(queued or running or failed),
            coverage_status=coverage,
            windows_awaiting_coverage=awaiting,
        ),
    )


def _summary_route(
    taxonomy_version_id: str,
    classifier_provider: ClassifierProvider,
    from_utc: datetime | None,
    to_utc: datetime | None,
    product_id: str | None,
    category_code: str | None,
    supplier_id: str | None,
    batch_id: str | None,
    logical_defect_id: str | None,
    severity: str | None,
    incident_status: str | None,
    source_type: Literal["REVIEW", "RETURN"] | None,
    context: AuthContext,
) -> DashboardSummary:
    filters = _filters(taxonomy_version_id, classifier_provider, from_utc, to_utc, product_id, category_code,
                       supplier_id, batch_id, logical_defect_id, severity, incident_status, source_type)
    return dashboard_summary(context, filters)


@router.get("/dashboard/summary", response_model=DashboardSummary, tags=["Dashboard"])
def get_dashboard_summary(
    taxonomy_version_id: str = Query(..., min_length=1, max_length=128),
    classifier_provider: ClassifierProvider = Query(...),
    from_utc: datetime | None = Query(default=None),
    to_utc: datetime | None = Query(default=None),
    product_id: str | None = Query(default=None, max_length=200),
    category_code: str | None = Query(default=None, max_length=100),
    supplier_id: str | None = Query(default=None, max_length=200),
    batch_id: str | None = Query(default=None, max_length=200),
    logical_defect_id: str | None = Query(default=None, max_length=200),
    severity: Literal["MEDIUM", "HIGH", "CRITICAL"] | None = Query(default=None),
    incident_status: Literal["NEW", "ACKNOWLEDGED", "INVESTIGATING", "RESOLVED", "REOPENED"] | None = Query(default=None),
    source_type: Literal["REVIEW", "RETURN"] | None = Query(default=None),
    context: AuthContext = Depends(get_normal_context),
) -> DashboardSummary:
    return _summary_route(taxonomy_version_id, classifier_provider, from_utc, to_utc, product_id, category_code,
                          supplier_id, batch_id, logical_defect_id, severity, incident_status, source_type, context)


def _bucket_bounds(value: datetime, bucket: str) -> tuple[datetime, datetime]:
    day = value.astimezone(UTC).date()
    start_day = day if bucket == "day" else day - timedelta(days=day.weekday())
    start = datetime.combine(start_day, time.min, tzinfo=UTC)
    return start, start + timedelta(days=1 if bucket == "day" else 7)


@router.get("/dashboard/trends", response_model=TrendResponse, tags=["Dashboard"])
def get_dashboard_trends(
    taxonomy_version_id: str = Query(..., min_length=1, max_length=128),
    classifier_provider: ClassifierProvider = Query(...),
    metric: Literal["defect_complaints", "defect_category_breakdown", "top_affected_products", "supplier_batch_comparison", "returns_by_reason", "severity_distribution", "unclassified_feedback_records"] = Query(...),
    bucket: Literal["day", "week"] = Query(default="day"),
    from_utc: datetime | None = Query(default=None),
    to_utc: datetime | None = Query(default=None),
    product_id: str | None = Query(default=None, max_length=200),
    category_code: str | None = Query(default=None, max_length=100),
    supplier_id: str | None = Query(default=None, max_length=200),
    batch_id: str | None = Query(default=None, max_length=200),
    logical_defect_id: str | None = Query(default=None, max_length=200),
    severity: Literal["MEDIUM", "HIGH", "CRITICAL"] | None = Query(default=None),
    incident_status: Literal["NEW", "ACKNOWLEDGED", "INVESTIGATING", "RESOLVED", "REOPENED"] | None = Query(default=None),
    source_type: Literal["REVIEW", "RETURN"] | None = Query(default=None),
    context: AuthContext = Depends(get_normal_context),
) -> TrendResponse:
    filters = _filters(taxonomy_version_id, classifier_provider, from_utc, to_utc, product_id, category_code,
                       supplier_id, batch_id, logical_defect_id, severity, incident_status, source_type)
    validate_taxonomy_version(context.db, taxonomy_version_id)
    unit: Literal["feedback_records", "return_records", "returned_units", "incidents", "products"] = "incidents" if metric == "severity_distribution" else "return_records" if metric == "returns_by_reason" else "feedback_records"
    points: list[TrendPoint] = []
    if from_utc is not None and to_utc is not None and metric != "severity_distribution":
        start = from_utc.astimezone(UTC)
        end = to_utc.astimezone(UTC)
        records = _source_rows(context.db, filters)
        selected = latest_qualifying_classifications(context.db, taxonomy_version_id, classifier_provider,
                                                       [record.feedback_id for record in records])
        by_feedback = _matches_label_filters(context.db, selected, category_code, logical_defect_id)
        label_rows = _label_rows(context.db, list(by_feedback.values()))
        label_groups: dict[str, set[str]] = defaultdict(set)
        for label, _category, _issue in label_rows:
            if label.label_role == "PRIMARY":
                label_groups[label.classification_id].add(label.category_code)
        series_counts: dict[tuple[datetime, str | None, str | None, str], int] = defaultdict(int)
        source_counts: dict[tuple[datetime, str], int] = defaultdict(int)
        classified_counts: dict[tuple[datetime, str], int] = defaultdict(int)
        for record in records:
            timestamp = datetime.fromisoformat(record.event_time_utc.replace("Z", "+00:00")).astimezone(UTC)
            if timestamp < start or timestamp >= end:
                continue
            bounds = _bucket_bounds(timestamp, bucket)
            chosen = by_feedback.get(record.feedback_id)
            source_counts[(bounds[0], record.linkage_status)] += 1
            if chosen is not None:
                classified_counts[(bounds[0], record.linkage_status)] += 1
            is_defect = chosen is not None and bool(chosen.has_defect)
            is_classified = chosen is not None
            if metric == "unclassified_feedback_records" and is_classified:
                continue
            if metric not in {"unclassified_feedback_records", "returns_by_reason"} and not is_defect:
                continue
            if metric == "returns_by_reason" and record.source_type != "RETURN":
                continue
            if metric == "defect_category_breakdown":
                labels = label_groups.get(chosen.classification_id, set()) if chosen is not None else set()
                for code in labels:
                    series_counts[(bounds[0], code, code, record.linkage_status)] += 1
            elif metric == "top_affected_products":
                series_counts[(bounds[0], record.product_id, record.product_id, record.linkage_status)] += 1
            elif metric == "supplier_batch_comparison":
                if record.supplier_id and record.batch_id:
                    key = f"{record.supplier_id}:{record.batch_id}"
                    series_counts[(bounds[0], key, key, record.linkage_status)] += 1
            elif metric == "returns_by_reason":
                reason = record.return_category or "UNKNOWN"
                series_counts[(bounds[0], reason, reason, record.linkage_status)] += 1
            else:
                series_counts[(bounds[0], None, None, record.linkage_status)] += 1
        cursor = _bucket_bounds(start, bucket)[0]
        bucket_starts: list[datetime] = []
        while cursor < end:
            bucket_starts.append(cursor)
            cursor += timedelta(days=1 if bucket == "day" else 7)
        series = sorted({(key, label, linkage) for (_begin, key, label, linkage) in series_counts}, key=lambda item: (item[0] or "", item[2]))
        if not series:
            series = [(None, None, "NOT_APPLICABLE")]
        source_coverage, _awaiting = _coverage_state(context.db, filters)
        for begin in bucket_starts:
            finish = begin + timedelta(days=1 if bucket == "day" else 7)
            if finish <= start or begin >= end:
                continue
            for key, label, linkage in series:
                value = series_counts.get((begin, key, label, linkage), 0)
                statuses = [linkage] if linkage in {"LINKED", "LINKAGE_PENDING"} else [status for bucket_start, status in source_counts if bucket_start == begin]
                classification_complete = all(
                    classified_counts.get((begin, status), 0) == source_counts.get((begin, status), 0)
                    for status in statuses
                )
                if source_coverage == "SUFFICIENT" and classification_complete:
                    point_coverage = "SUFFICIENT_NONZERO" if value else "SUFFICIENT_ZERO"
                elif source_coverage == "UNKNOWN":
                    point_coverage = "UNKNOWN"
                else:
                    point_coverage = "INSUFFICIENT"
                points.append(TrendPoint(
                    bucket_start_utc=_iso(begin), bucket_end_utc=_iso(finish),
                    series_key=key, series_label=label, value=value, unit=unit,
                    coverage_state=point_coverage,
                    linkage_status=linkage,
                ))
    return TrendResponse(metric=metric, bucket=bucket, unit=unit, applied_filters=filters, points=points)


@router.get("/dashboard/provisional-demo-trends", response_model=ProvisionalDemoTrend, tags=["Dashboard"])
def get_provisional_demo_trends(
    classifier_provider: Literal["LOCAL_DEMO"] = Query(...),
    taxonomy_version_id: str = Query(..., min_length=1, max_length=128),
    as_of_utc: datetime = Query(...),
    product_id: str | None = Query(default=None, max_length=200),
    supplier_id: str | None = Query(default=None, max_length=200),
    batch_id: str | None = Query(default=None, max_length=200),
    context: AuthContext = Depends(get_normal_context),
) -> ProvisionalDemoTrend:
    db = context.db
    validate_taxonomy_version(db, taxonomy_version_id)
    if as_of_utc.tzinfo is None:
        from productpulse.api_common import ApiError
        raise ApiError(422, "UTC_OFFSET_REQUIRED", "as_of_utc must include an explicit UTC offset.", "Validation failed")
    try:
        load_demo_manifest()
    except ValueError as error:
        from productpulse.api_common import ApiError
        raise ApiError(503, "DEMO_FIXTURE_UNAVAILABLE", "The approved demo fixture could not be verified.", "Service unavailable") from error
    as_of = as_of_utc.astimezone(UTC)
    observed_start = as_of - timedelta(days=7)
    baseline_start = as_of - timedelta(days=35)
    scope_matches = all(value is None or value == _DEMO_SCOPE[key] for key, value in (
        ("product_id", product_id), ("supplier_id", supplier_id), ("batch_id", batch_id)
    ))
    coverage_rows = db.scalars(select(SourceCoverage).where(
        SourceCoverage.source_type == "REVIEW",
        SourceCoverage.scope_type == "PRODUCT_SUPPLIER_BATCH",
        SourceCoverage.scope_key == _DEMO_SCOPE_KEY,
    )).all() if scope_matches else []
    coverage_rows = [row for row in coverage_rows if _parse_utc(row.window_start_utc) <= baseline_start and _parse_utc(row.window_end_utc) >= as_of]
    if any(row.completeness_status == "COMPLETE" for row in coverage_rows):
        source_state = "COMPLETE"
    elif coverage_rows:
        source_state = "INCOMPLETE"
    else:
        source_state = "UNKNOWN"
    if scope_matches:
        demo_job_ids = db.scalars(select(IngestionJob.job_id).where(IngestionJob.processing_mode == "LOCAL_DEMO")).all()
        candidates = db.scalars(select(Feedback).where(
            Feedback.source_type == "REVIEW",
            Feedback.product_id == _DEMO_SCOPE["product_id"],
            or_(Feedback.supplier_id == _DEMO_SCOPE["supplier_id"], Feedback.reported_supplier_id == _DEMO_SCOPE["supplier_id"]),
            or_(Feedback.batch_id == _DEMO_SCOPE["batch_id"], Feedback.reported_batch_id == _DEMO_SCOPE["batch_id"]),
            Feedback.ingestion_job_id.in_(demo_job_ids or [""]),
        ).order_by(Feedback.event_time_utc, Feedback.feedback_id)).all()
        records = [record for record in candidates if baseline_start <= _parse_utc(record.event_time_utc) < as_of]
    else:
        records = []
    ids = [record.feedback_id for record in records]
    selected = latest_qualifying_classifications(db, taxonomy_version_id, "LOCAL_DEMO", ids)
    selected_by_feedback = {item.feedback_id: item for item in selected}
    observed_records = [record for record in records if _parse_utc(record.event_time_utc) >= observed_start]
    baseline_records = [record for record in records if _parse_utc(record.event_time_utc) < observed_start]
    observed_complete = sum(record.feedback_id in selected_by_feedback for record in observed_records)
    baseline_complete = sum(record.feedback_id in selected_by_feedback for record in baseline_records)
    observed_classification = "UNKNOWN" if source_state != "COMPLETE" else "COMPLETE" if observed_complete == len(observed_records) else "INCOMPLETE"
    baseline_classification = "UNKNOWN" if source_state != "COMPLETE" else "COMPLETE" if baseline_complete == len(baseline_records) else "INCOMPLETE"
    classification_state = "UNKNOWN" if "UNKNOWN" in {observed_classification, baseline_classification} else "COMPLETE" if observed_classification == baseline_classification == "COMPLETE" else "INCOMPLETE"
    observed_defects = [record for record in observed_records if record.feedback_id in selected_by_feedback and selected_by_feedback[record.feedback_id].has_defect]
    baseline_defects = [record for record in baseline_records if record.feedback_id in selected_by_feedback and selected_by_feedback[record.feedback_id].has_defect]
    observed_count = len(observed_defects)
    baseline_count = len(baseline_defects)
    enough = source_state == "COMPLETE" and classification_state == "COMPLETE"
    normalized = baseline_count / 4.0 if enough else None
    ratio = observed_count / normalized if enough and normalized else None
    if not enough:
        trend_state = "INSUFFICIENT_COVERAGE" if source_state != "COMPLETE" else "INCOMPLETE_CLASSIFICATION"
    elif normalized == 0:
        trend_state = "ZERO_BASELINE"
    elif observed_count > normalized:
        trend_state = "PROVISIONAL_INCREASE"
    elif observed_count < normalized:
        trend_state = "PROVISIONAL_DECREASE"
    else:
        trend_state = "PROVISIONAL_NO_CHANGE"
    return ProvisionalDemoTrend(
        taxonomy_version_id=taxonomy_version_id,
        local_ruleset_version=DEMO_RULESET_VERSION,
        as_of_utc=_iso(as_of),
        observed_start_utc=_iso(observed_start),
        observed_end_utc=_iso(as_of),
        baseline_start_utc=_iso(baseline_start),
        baseline_end_utc=_iso(observed_start),
        observed_defect_feedback_count=observed_count,
        baseline_defect_feedback_count=baseline_count,
        normalized_baseline_7d_count=normalized,
        ratio=ratio,
        source_coverage_state=source_state,
        classification_coverage_state=classification_state,
        trend_state=trend_state,
        feedback_ids=[record.feedback_id for record in observed_defects],
    )
