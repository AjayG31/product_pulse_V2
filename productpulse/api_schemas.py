from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class ReadinessDetection(StrictModel):
    activation_state: Literal["ACTIVE", "INACTIVE", "UNKNOWN"]
    coverage_state: Literal["SUFFICIENT", "INSUFFICIENT", "UNKNOWN"]


class ReadinessNotifications(StrictModel):
    automatic_activation_state: Literal["ACTIVE", "INACTIVE", "UNKNOWN"]
    manual_confirmation_state: Literal["ENABLED", "DISABLED", "UNKNOWN"]
    email_provider_state: Literal["AVAILABLE", "UNAVAILABLE", "UNKNOWN"]


class ReadinessResponse(StrictModel):
    generated_at: datetime
    detection: ReadinessDetection
    processing_state: Literal["HEALTHY", "DEGRADED", "UNKNOWN"]
    local_hybrid_model_state: Literal["READY", "SETUP_REQUIRED", "INVALID", "UNKNOWN"]
    local_hybrid_model_revision: str | None
    notifications: ReadinessNotifications


class PublicUser(StrictModel):
    user_id: str
    email: str
    role: Literal["ADMIN", "BUSINESS_USER"]
    status: Literal["ACTIVE", "DEACTIVATED"]
    must_change_password: bool
    created_at: str
    updated_at: str


class LoginRequest(StrictModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=128, json_schema_extra={"writeOnly": True})


class PasswordChangeRequest(StrictModel):
    current_password: str = Field(min_length=1, max_length=128, json_schema_extra={"writeOnly": True})
    new_password: str = Field(min_length=15, max_length=128, json_schema_extra={"writeOnly": True})


class LoginResponse(StrictModel):
    user: PublicUser
    csrf_token: str


class PreLoginCsrfResponse(StrictModel):
    csrf_token: str


class CreateUserRequest(StrictModel):
    email: str = Field(min_length=3, max_length=320)
    role: Literal["ADMIN", "BUSINESS_USER"]
    initial_password: str = Field(min_length=15, max_length=128, json_schema_extra={"writeOnly": True})


class ResetUserPasswordRequest(StrictModel):
    temporary_password: str = Field(min_length=15, max_length=128, json_schema_extra={"writeOnly": True})


class DeactivateUserRequest(StrictModel):
    reason: str | None = Field(default=None, max_length=1000)


class PageMeta(StrictModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int


ClassifierProvider = Literal["OPENAI", "LOCAL_DEMO", "LOCAL_HYBRID"]
ClassificationStatus = Literal["QUEUED", "IN_PROGRESS", "COMPLETED", "RETRYABLE_FAILED", "TERMINAL_FAILED", "NEEDS_REVIEW"]
LinkageStatus = Literal["LINKED", "LINKAGE_PENDING"]
SourceType = Literal["REVIEW", "RETURN"]


class KpiValue(StrictModel):
    value: int | float | None
    unit: Literal["feedback_records", "return_records", "returned_units", "incidents", "products", "fraction"]
    definition_status: Literal["DEFINED_BY_PRD", "PROVISIONAL", "PENDING_DEFINITION"]
    numerator: int | None = None
    denominator: int | None = None


class DashboardFilters(StrictModel):
    taxonomy_version_id: str
    classifier_provider: ClassifierProvider
    from_utc: str | None = None
    to_utc: str | None = None
    product_id: str | None = None
    category_code: str | None = None
    supplier_id: str | None = None
    batch_id: str | None = None
    logical_defect_id: str | None = None
    severity: str | None = None
    incident_status: str | None = None
    source_type: SourceType | None = None


class DashboardKpis(StrictModel):
    feedback_records_analyzed: KpiValue
    classification_coverage: KpiValue
    unique_defect_feedback_records: KpiValue
    unclassified_feedback_records: KpiValue
    return_records: KpiValue
    returned_units: KpiValue
    active_warnings: KpiValue
    critical_warnings: KpiValue
    products_at_risk: KpiValue


class DashboardFreshness(StrictModel):
    last_successful_import_at: str | None = None
    last_successful_classification_at: str | None = None
    last_detection_recomputation_at: str | None = None
    queued_jobs: int
    running_jobs: int
    failed_jobs: int
    oldest_queued_at: str | None = None
    stale: bool
    coverage_status: Literal["SUFFICIENT", "INSUFFICIENT", "UNKNOWN"]
    windows_awaiting_coverage: int


class DashboardSummary(StrictModel):
    generated_at: str
    applied_filters: DashboardFilters
    kpis: DashboardKpis
    freshness: DashboardFreshness


class ProvisionalDemoTrend(StrictModel):
    label: Literal["PROVISIONAL_DEMO_TREND"] = "PROVISIONAL_DEMO_TREND"
    classifier_provider: Literal["LOCAL_DEMO"] = "LOCAL_DEMO"
    taxonomy_version_id: str
    local_ruleset_version: str
    as_of_utc: str
    observed_start_utc: str
    observed_end_utc: str
    baseline_start_utc: str
    baseline_end_utc: str
    observed_defect_feedback_count: int
    baseline_defect_feedback_count: int
    normalized_baseline_7d_count: float | None
    ratio: float | None
    source_coverage_state: Literal["COMPLETE", "INCOMPLETE", "UNKNOWN"]
    classification_coverage_state: Literal["COMPLETE", "INCOMPLETE", "UNKNOWN"]
    trend_state: Literal["PROVISIONAL_INCREASE", "PROVISIONAL_DECREASE", "PROVISIONAL_NO_CHANGE", "ZERO_BASELINE", "INSUFFICIENT_COVERAGE", "INCOMPLETE_CLASSIFICATION"]
    feedback_ids: list[str]


class TrendPoint(StrictModel):
    bucket_start_utc: str
    bucket_end_utc: str
    series_key: str | None = None
    series_label: str | None = None
    value: int
    unit: Literal["feedback_records", "return_records", "returned_units", "incidents", "products"]
    coverage_state: Literal["SUFFICIENT_NONZERO", "SUFFICIENT_ZERO", "INSUFFICIENT", "UNKNOWN", "NOT_APPLICABLE"]
    linkage_status: Literal["LINKED", "LINKAGE_PENDING", "MIXED", "NOT_APPLICABLE"]


class TrendResponse(StrictModel):
    metric: Literal["defect_complaints", "defect_category_breakdown", "top_affected_products", "supplier_batch_comparison", "returns_by_reason", "severity_distribution", "unclassified_feedback_records"]
    bucket: Literal["day", "week"]
    unit: Literal["feedback_records", "return_records", "returned_units", "incidents", "products"]
    timezone: Literal["UTC"] = "UTC"
    applied_filters: DashboardFilters
    points: list[TrendPoint]


class ClassificationLabelSummary(StrictModel):
    label_role: Literal["PRIMARY", "SECONDARY"]
    category_code: str
    category_name: str
    specific_issue_code: str | None = None
    logical_defect_id: str | None = None
    display_name: str | None = None


class ClassificationSummary(StrictModel):
    status: ClassificationStatus
    has_defect: bool | None = None
    needs_review: bool | None = None
    severity_hint: Literal["low", "medium", "high", "critical"] | None = None
    evidence_excerpt: str | None = None
    taxonomy_version_id: str
    schema_version: str | None = None
    model_id: str | None = None
    prompt_version: str | None = None
    api_path: Literal["RESPONSES", "BATCH", "LOCAL_DEMO", "LOCAL_HYBRID"] | None = None
    model_revision: str | None
    local_reference_library_version: str | None
    local_threshold_version: str | None
    classifier_provider: ClassifierProvider
    local_ruleset_version: str | None
    labels: list[ClassificationLabelSummary]
    error_code: str | None = None


class FeedbackSummary(StrictModel):
    feedback_id: str
    source_type: SourceType
    source_record_id: str
    product_id: str
    supplier_id: str | None = None
    batch_id: str | None = None
    reported_supplier_id: str | None = None
    reported_batch_id: str | None = None
    linkage_status: LinkageStatus
    event_time_utc: str
    ingested_at: str
    classification: ClassificationSummary | None = None


class FeedbackLineage(StrictModel):
    record_origin: Literal["CSV_UPLOAD", "SYNTHETIC_SEED"]
    ingestion_job_id: str | None = None
    preview_id: str | None = None
    row_number: int | None = None
    file_sha256: str | None = None
    uploaded_by: PublicUser | None = None
    seed_manifest_ref: str | None = None
    ingested_at: str


class FeedbackDetail(FeedbackSummary):
    feedback_text: str
    rating: int | None = None
    source_label: str | None = None
    return_quantity: int | None = None
    return_category: str | None = None
    lineage: FeedbackLineage
    linked_incident_ids: list[str]


class FeedbackPage(StrictModel):
    items: list[FeedbackSummary]
    page: PageMeta


class UserPage(StrictModel):
    items: list[PublicUser]
    page: PageMeta


UploadKind = Literal["REVIEWS", "RETURNS", "PRODUCT_REFERENCE", "SUPPLIER_REFERENCE", "BATCH_REFERENCE"]
PreviewState = Literal["READY", "INVALID", "CONFIRMED", "EXPIRED"]
PreviewRowStatus = Literal["ACCEPTED", "REJECTED", "DUPLICATE_NOOP", "CONFLICT"]


class UploadColumnMapping(StrictModel):
    source_column_index: int = Field(ge=0)
    source_header: str = Field(min_length=1, max_length=1024)
    target_field: str = Field(min_length=1, max_length=40)


class UploadPreviewCounts(StrictModel):
    total_rows: int = Field(ge=0, le=50000)
    accepted_rows: int = Field(ge=0)
    rejected_rows: int = Field(ge=0)
    duplicate_noop_rows: int = Field(ge=0)
    conflict_rows: int = Field(ge=0)


class RejectionReportLink(StrictModel):
    available: bool
    href: str | None = None
    content_type: str | None = None


class UploadPreviewResponse(StrictModel):
    preview_id: str
    upload_id: str
    upload_kind: UploadKind
    original_filename: str
    file_size_bytes: int = Field(ge=1, le=20000000)
    verified_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    local_demo_eligible: bool = False
    parser_contract_version: str
    column_mappings: list[UploadColumnMapping]
    state: PreviewState
    counts: UploadPreviewCounts
    rejection_report: RejectionReportLink | None = None
    uploaded_by: str | None = None
    created_at: str
    confirmed_by: str | None = None
    confirmed_at: str | None = None


class PreviewReferenceOutcome(StrictModel):
    reference_type: Literal["PRODUCT", "SUPPLIER", "BATCH"]
    source_identifier: str | None = None
    outcome: Literal["CREATE_ON_CONFIRM", "REUSE", "LINKAGE_PENDING", "CONFLICT"]
    reason_code: str


class UploadPreviewRowResponse(StrictModel):
    preview_id: str
    row_number: int = Field(ge=1, le=50000)
    row_status: PreviewRowStatus
    source_type: Literal["REVIEW", "RETURN"] | None = None
    source_record_id: str | None = None
    rejection_codes: list[str]
    rejection_detail: str | None = None
    reference_outcomes: list[PreviewReferenceOutcome] = Field(default_factory=list)


class UploadPreviewRowPage(StrictModel):
    items: list[UploadPreviewRowResponse]
    page: PageMeta


ConflictKind = Literal["SOURCE_PAYLOAD", "REFERENCE_MAPPING"]
ConflictState = Literal["PENDING", "RESOLVED", "DISMISSED"]
ConflictDecision = Literal["KEEP_EXISTING", "APPLY_INCOMING_REFERENCE", "DISMISS"]


class IngestionConflictResponse(StrictModel):
    conflict_id: str
    preview_id: str
    row_number: int = Field(ge=1, le=50000)
    conflict_kind: ConflictKind
    existing_feedback_id: str | None = None
    source_type: Literal["REVIEW", "RETURN"] | None = None
    source_record_id: str | None = None
    existing_value_hash: str | None = None
    incoming_value_hash: str | None = None
    mapping_key: str | None = None
    state: ConflictState
    resolution_note: str | None = None
    created_at: str
    resolved_by: str | None = None
    resolved_at: str | None = None


class IngestionConflictPage(StrictModel):
    items: list[IngestionConflictResponse]
    page: PageMeta


class ResolveConflictRequest(StrictModel):
    decision: ConflictDecision
    expected_existing_value_hash: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    resolution_note: str = Field(min_length=1, max_length=2000)


ImportProcessingMode = Literal["HISTORICAL_BATCH", "INCREMENTAL_RESPONSES", "LOCAL_DEMO", "LOCAL_HYBRID"]
IngestionJobStatus = Literal["QUEUED", "RUNNING", "COMPLETED", "PARTIAL", "FAILED"]
RetryEligibilityReason = Literal[
    "ELIGIBLE", "NOT_FAILED", "WORK_IN_PROGRESS", "NO_RETRYABLE_WORK", "BLOCKING_CAUSE_UNRESOLVED",
    "RETRY_POLICY_BLOCKED", "PERMANENT_FAILURE", "OUTCOME_UNKNOWN", "NOT_RETRYABLE",
]


class ConfirmPreviewRequest(StrictModel):
    verified_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    processing_mode: ImportProcessingMode | None = None
    synthetic_data_acknowledged: bool = False


class IngestionJobCounts(StrictModel):
    total_rows: int = Field(ge=0)
    accepted_rows: int = Field(ge=0)
    rejected_rows: int = Field(ge=0)
    duplicate_noop_rows: int = Field(ge=0)
    conflict_rows: int = Field(ge=0)
    persisted_feedback: int = Field(ge=0)


class RetryEligibility(StrictModel):
    eligible: bool
    reason_code: RetryEligibilityReason


class IngestionJobResponse(StrictModel):
    job_id: str
    preview_id: str
    idempotency_key: str
    processing_mode: ImportProcessingMode | None
    synthetic_data_acknowledged: bool
    status: IngestionJobStatus
    counts: IngestionJobCounts
    retry_eligibility: RetryEligibility
    created_at: str
    started_at: str | None = None
    completed_at: str | None = None
    last_error_code: str | None = None
    rejection_report: RejectionReportLink | None = None


class IngestionJobPage(StrictModel):
    items: list[IngestionJobResponse]
    page: PageMeta


BackgroundJobType = Literal["INGESTION", "CLASSIFICATION", "BATCH_POLL", "DETECTION", "RECONCILIATION"]
BackgroundJobStatus = Literal["QUEUED", "RUNNING", "RETRY_WAIT", "COMPLETED", "PARTIAL", "FAILED"]


class BackgroundJobResponse(StrictModel):
    background_job_id: str
    job_type: BackgroundJobType
    status: BackgroundJobStatus
    ingestion_job_id: str | None = None
    attempt_count: int = Field(ge=0)
    max_attempts: int | None = Field(default=None, ge=1)
    scheduled_at: str
    next_attempt_at: str | None = None
    provider_batch_id: str | None = None
    last_error_code: str | None = None
    last_error_summary: str | None = None
    retry_eligibility: RetryEligibility
    created_at: str
    started_at: str | None = None
    completed_at: str | None = None


class IngestionRetryResponse(StrictModel):
    ingestion_job: IngestionJobResponse
    run: BackgroundJobResponse


LinkageStatus = Literal["LINKED", "LINKAGE_PENDING"]


class FeedbackLinkageRequest(StrictModel):
    expected_linkage_status: LinkageStatus
    expected_supplier_id: str | None
    expected_batch_id: str | None
    supplier_id: str = Field(min_length=1, max_length=256)
    batch_id: str = Field(min_length=1, max_length=256)
    reason: str = Field(min_length=1, max_length=1000)


class FeedbackLinkageResponse(StrictModel):
    feedback_id: str
    linkage_status: LinkageStatus
    supplier_id: str
    batch_id: str
    linkage_event_id: str
    recompute_job_id: str
    updated_at: str


class ProductSummary(StrictModel):
    product_id: str
    taxonomy_version_id: str
    classifier_provider: ClassifierProvider
    name: str | None = None
    category: str | None = None
    defect_feedback_count: int = Field(ge=0)
    unclassified_feedback_count: int = Field(ge=0)
    return_record_count: int = Field(ge=0)
    returned_units: int | None = Field(default=None, ge=0)
    linkage_pending_feedback_count: int = Field(ge=0)
    linkage_pending_defect_feedback_count: int = Field(ge=0)
    linkage_pending_unclassified_feedback_count: int = Field(ge=0)
    linkage_pending_return_record_count: int = Field(ge=0)
    linkage_pending_returned_units: int | None = Field(default=None, ge=0)


class ProductPage(StrictModel):
    taxonomy_version_id: str
    classifier_provider: ClassifierProvider
    items: list[ProductSummary]
    page: PageMeta


class ProductAssociation(StrictModel):
    product_id: str
    supplier_id: str
    supplier_name: str | None = None
    batch_id: str
    linked_feedback_count: int = Field(ge=0)


class DefectBreakdown(StrictModel):
    taxonomy_version_id: str
    category_code: str
    category_name: str
    logical_defect_id: str
    display_name: str
    distinct_feedback_count: int = Field(ge=0)
    linkage_pending_distinct_feedback_count: int = Field(ge=0)


class ProductDetail(StrictModel):
    product: ProductSummary
    associations: list[ProductAssociation]
    defect_breakdown: list[DefectBreakdown]
    generated_at: str

