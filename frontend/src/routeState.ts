export type WorkspaceView = "overview" | "products" | "feedback";
export type ClassifierProvider = "" | "OPENAI" | "LOCAL_DEMO" | "LOCAL_HYBRID";
export type ProductSortBy = "product_id" | "name" | "defect_feedback_count" | "return_record_count";
export type SortOrder = "asc" | "desc";

export type OverviewRouteFilters = {
  from_utc?: string;
  to_utc?: string;
  bucket?: "day" | "week";
  product_id?: string;
  category_code?: string;
  supplier_id?: string;
  batch_id?: string;
  logical_defect_id?: string;
  severity?: "MEDIUM" | "HIGH" | "CRITICAL";
  incident_status?: "NEW" | "ACKNOWLEDGED" | "INVESTIGATING" | "RESOLVED" | "REOPENED";
  source_type?: "REVIEW" | "RETURN";
};

export type ProductListRouteState = {
  page: number;
  page_size: number;
  sort_by: ProductSortBy;
  sort_order: SortOrder;
  from_utc?: string;
  to_utc?: string;
};

export type FeedbackRouteState = {
  page: number;
  page_size: number;
  sort_by: "event_time_utc" | "ingested_at" | "source_record_id";
  sort_order: SortOrder;
  feedbackId?: string;
  source_type?: "REVIEW" | "RETURN";
  product_id?: string;
  supplier_id?: string;
  batch_id?: string;
  from_utc?: string;
  to_utc?: string;
  category_code?: string;
  logical_defect_id?: string;
  classification_status?: "QUEUED" | "IN_PROGRESS" | "COMPLETED" | "RETRYABLE_FAILED" | "TERMINAL_FAILED" | "NEEDS_REVIEW";
  linkage_status?: "LINKED" | "LINKAGE_PENDING";
};

export type WorkspaceRouteState = {
  view: WorkspaceView;
  classifier_provider: ClassifierProvider;
  taxonomy_version_id: string;
  productId?: string;
  overviewFilters: OverviewRouteFilters;
  productList: ProductListRouteState;
  feedback: FeedbackRouteState;
};

export const DEFAULT_PRODUCT_PAGE_SIZE = 50;
export const DEFAULT_PRODUCT_SORT_BY: ProductSortBy = "defect_feedback_count";
export const DEFAULT_PRODUCT_SORT_ORDER: SortOrder = "desc";
export const DEFAULT_FEEDBACK_PAGE_SIZE = 50;
export const DEFAULT_FEEDBACK_SORT_BY: FeedbackRouteState["sort_by"] = "event_time_utc";
export const DEFAULT_FEEDBACK_SORT_ORDER: SortOrder = "desc";
export const DEFAULT_FEEDBACK_ROUTE_STATE: FeedbackRouteState = {
  page: 1,
  page_size: DEFAULT_FEEDBACK_PAGE_SIZE,
  sort_by: DEFAULT_FEEDBACK_SORT_BY,
  sort_order: DEFAULT_FEEDBACK_SORT_ORDER,
};

const providers = new Set<ClassifierProvider>(["OPENAI", "LOCAL_DEMO", "LOCAL_HYBRID"]);
const productSortFields = new Set<ProductSortBy>(["product_id", "name", "defect_feedback_count", "return_record_count"]);
const severities = new Set<NonNullable<OverviewRouteFilters["severity"]>>(["MEDIUM", "HIGH", "CRITICAL"]);
const incidentStatuses = new Set<NonNullable<OverviewRouteFilters["incident_status"]>>(["NEW", "ACKNOWLEDGED", "INVESTIGATING", "RESOLVED", "REOPENED"]);
const sourceTypes = new Set<NonNullable<OverviewRouteFilters["source_type"]>>(["REVIEW", "RETURN"]);
const feedbackStatuses = new Set<NonNullable<FeedbackRouteState["classification_status"]>>(["QUEUED", "IN_PROGRESS", "COMPLETED", "RETRYABLE_FAILED", "TERMINAL_FAILED", "NEEDS_REVIEW"]);
const linkageStatuses = new Set<NonNullable<FeedbackRouteState["linkage_status"]>>(["LINKED", "LINKAGE_PENDING"]);
const feedbackSortFields = new Set<FeedbackRouteState["sort_by"]>(["event_time_utc", "ingested_at", "source_record_id"]);
const isoDateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/i;

function boundedValue(value: string | null, maxLength: number): string | undefined {
  const normalized = value?.trim();
  if (!normalized || normalized.length > maxLength || /[\u0000-\u001f\u007f]/.test(normalized)) return undefined;
  return normalized;
}

function dateTime(value: string | null): string | undefined {
  const normalized = boundedValue(value, 40);
  if (!normalized || !isoDateTimePattern.test(normalized)) return undefined;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
}

function positiveInteger(value: string | null, fallback: number, maximum = Number.MAX_SAFE_INTEGER): number {
  if (!value || !/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= maximum ? parsed : fallback;
}

function validRange(from: string | undefined, to: string | undefined): { from_utc?: string; to_utc?: string } {
  if (from && to && Date.parse(from) >= Date.parse(to)) return {};
  return { ...(from ? { from_utc: from } : {}), ...(to ? { to_utc: to } : {}) };
}

function enumValue<T extends string>(value: string | null, allowed: Set<T>): T | undefined {
  return value && allowed.has(value as T) ? value as T : undefined;
}

export function parseWorkspaceRoute(search: string): WorkspaceRouteState {
  const params = new URLSearchParams(search);
  const requestedView = params.get("view");
  const view: WorkspaceView = requestedView === "products" ? "products" : requestedView === "feedback" ? "feedback" : "overview";
  const classifier_provider = enumValue(params.get("classifier_provider"), providers) ?? "";
  const taxonomy_version_id = boundedValue(params.get("taxonomy_version_id"), 128) ?? "";
  const productId = view === "products" ? boundedValue(params.get("productId"), 200) : undefined;
  const from_utc = dateTime(params.get("from_utc"));
  const to_utc = dateTime(params.get("to_utc"));
  const dateRange = validRange(from_utc, to_utc);

  const page_size = positiveInteger(params.get("page_size"), DEFAULT_PRODUCT_PAGE_SIZE, 100);
  const sort_by = enumValue(params.get("sort_by"), productSortFields) ?? DEFAULT_PRODUCT_SORT_BY;
  const sort_order = enumValue(params.get("sort_order"), new Set<SortOrder>(["asc", "desc"])) ?? DEFAULT_PRODUCT_SORT_ORDER;

  const productList: ProductListRouteState = {
    page: positiveInteger(params.get("page"), 1),
    page_size,
    sort_by,
    sort_order,
    ...dateRange,
  };

  const feedback: FeedbackRouteState = view === "feedback" ? {
    page: positiveInteger(params.get("page"), 1),
    page_size: positiveInteger(params.get("page_size"), DEFAULT_FEEDBACK_PAGE_SIZE, 100),
    sort_by: enumValue(params.get("sort_by"), feedbackSortFields) ?? DEFAULT_FEEDBACK_SORT_BY,
    sort_order: enumValue(params.get("sort_order"), new Set<SortOrder>(["asc", "desc"])) ?? DEFAULT_FEEDBACK_SORT_ORDER,
    feedbackId: boundedValue(params.get("feedbackId"), 200),
    source_type: enumValue(params.get("source_type"), sourceTypes),
    product_id: boundedValue(params.get("product_id"), 200),
    supplier_id: boundedValue(params.get("supplier_id"), 200),
    batch_id: boundedValue(params.get("batch_id"), 200),
    ...dateRange,
    category_code: boundedValue(params.get("category_code"), 100),
    logical_defect_id: boundedValue(params.get("logical_defect_id"), 200),
    classification_status: enumValue(params.get("classification_status"), feedbackStatuses),
    linkage_status: enumValue(params.get("linkage_status"), linkageStatuses),
  } : DEFAULT_FEEDBACK_ROUTE_STATE;

  const overviewFilters: OverviewRouteFilters = view === "overview" ? {
    ...dateRange,
    bucket: params.get("bucket") === "week" ? "week" : params.get("bucket") === "day" ? "day" : undefined,
    product_id: boundedValue(params.get("product_id"), 200),
    category_code: boundedValue(params.get("category_code"), 100),
    supplier_id: boundedValue(params.get("supplier_id"), 200),
    batch_id: boundedValue(params.get("batch_id"), 200),
    logical_defect_id: boundedValue(params.get("logical_defect_id"), 200),
    severity: enumValue(params.get("severity"), severities),
    incident_status: enumValue(params.get("incident_status"), incidentStatuses),
    source_type: enumValue(params.get("source_type"), sourceTypes),
  } : {};

  return {
    view,
    classifier_provider,
    taxonomy_version_id,
    ...(productId ? { productId } : {}),
    overviewFilters,
    productList,
    feedback,
  };
}

export function serializeWorkspaceRoute(state: WorkspaceRouteState): string {
  const params = new URLSearchParams();
  if (state.view !== "overview") params.set("view", state.view);
  if (state.classifier_provider) params.set("classifier_provider", state.classifier_provider);
  if (state.taxonomy_version_id) params.set("taxonomy_version_id", state.taxonomy_version_id);

  if (state.view === "products") {
    if (state.productId) params.set("productId", state.productId);
    if (state.productList.page > 1) params.set("page", String(state.productList.page));
    if (state.productList.page_size !== DEFAULT_PRODUCT_PAGE_SIZE) params.set("page_size", String(state.productList.page_size));
    if (state.productList.sort_by !== DEFAULT_PRODUCT_SORT_BY) params.set("sort_by", state.productList.sort_by);
    if (state.productList.sort_order !== DEFAULT_PRODUCT_SORT_ORDER) params.set("sort_order", state.productList.sort_order);
    if (state.productList.from_utc) params.set("from_utc", state.productList.from_utc);
    if (state.productList.to_utc) params.set("to_utc", state.productList.to_utc);
  } else if (state.view === "feedback") {
    const filters = state.feedback;
    if (filters.page > 1) params.set("page", String(filters.page));
    if (filters.page_size !== DEFAULT_FEEDBACK_PAGE_SIZE) params.set("page_size", String(filters.page_size));
    if (filters.sort_by !== DEFAULT_FEEDBACK_SORT_BY) params.set("sort_by", filters.sort_by);
    if (filters.sort_order !== DEFAULT_FEEDBACK_SORT_ORDER) params.set("sort_order", filters.sort_order);
    if (filters.feedbackId) params.set("feedbackId", filters.feedbackId);
    if (filters.source_type) params.set("source_type", filters.source_type);
    if (filters.product_id) params.set("product_id", filters.product_id);
    if (filters.supplier_id) params.set("supplier_id", filters.supplier_id);
    if (filters.batch_id) params.set("batch_id", filters.batch_id);
    if (filters.from_utc) params.set("from_utc", filters.from_utc);
    if (filters.to_utc) params.set("to_utc", filters.to_utc);
    if (filters.category_code) params.set("category_code", filters.category_code);
    if (filters.logical_defect_id) params.set("logical_defect_id", filters.logical_defect_id);
    if (filters.classification_status) params.set("classification_status", filters.classification_status);
    if (filters.linkage_status) params.set("linkage_status", filters.linkage_status);
  } else {
    const filters = state.overviewFilters;
    if (filters.from_utc) params.set("from_utc", filters.from_utc);
    if (filters.to_utc) params.set("to_utc", filters.to_utc);
    if (filters.bucket) params.set("bucket", filters.bucket);
    if (filters.product_id) params.set("product_id", filters.product_id);
    if (filters.category_code) params.set("category_code", filters.category_code);
    if (filters.supplier_id) params.set("supplier_id", filters.supplier_id);
    if (filters.batch_id) params.set("batch_id", filters.batch_id);
    if (filters.logical_defect_id) params.set("logical_defect_id", filters.logical_defect_id);
    if (filters.severity) params.set("severity", filters.severity);
    if (filters.incident_status) params.set("incident_status", filters.incident_status);
    if (filters.source_type) params.set("source_type", filters.source_type);
  }

  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

export function overviewFilterEntries(filters: OverviewRouteFilters): Array<[string, string]> {
  return Object.entries(filters).filter((entry): entry is [string, string] => typeof entry[1] === "string");
}
