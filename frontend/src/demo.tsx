import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { apiFetch } from "./api";
import { tokens } from "./theme/tokens";
import { ActionButton } from "./components/ui/ActionButton";
import { StatusBadge, type StatusTone } from "./components/ui/StatusBadge";
import { useAnnounce } from "./components/ui/AccessibilityFoundation";
import { DisabledControlReason } from "./components/ui/DisabledControlReason";
import { ReadinessRail, type ReadinessResponse } from "./ReadinessRail";
import { AnalyticsChartCard, type AnalyticsChartPoint, type ChartPointInteractions, type ChartVisualizationMode } from "./AnalyticsChartCard";
import { OverviewStory } from "./OverviewStory";
import { DEFAULT_FEEDBACK_ROUTE_STATE, DEFAULT_PRODUCT_PAGE_SIZE, DEFAULT_PRODUCT_SORT_BY, DEFAULT_PRODUCT_SORT_ORDER, overviewFilterEntries, type FeedbackRouteState, type OverviewRouteFilters, type ProductListRouteState } from "./routeState";
import {
  Alert,
  Box,
  Card,
  Chip,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
} from "@mui/material";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  XAxis,
  YAxis,
  type BarShapeProps,
} from "recharts";

export type DemoContext = {
  classifier_provider: "" | "OPENAI" | "LOCAL_DEMO" | "LOCAL_HYBRID";
  taxonomy_version_id: string;
};

export const DEMO_TAXONOMY_VERSION_ID = "tax_local_demo_apparel_v1";
const DEMO_TAXONOMY_LABEL = "Apparel quality taxonomy v1";

type Kpi = { value: number | null; unit: string; definition_status: string; numerator?: number | null; denominator?: number | null };
export type DashboardSummary = {
  generated_at: string;
  applied_filters: { classifier_provider: string; taxonomy_version_id: string };
  kpis: Record<string, Kpi>;
  freshness: {
    last_successful_import_at?: string | null;
    last_successful_classification_at?: string | null;
    last_detection_recomputation_at?: string | null;
    queued_jobs: number;
    running_jobs: number;
    failed_jobs: number;
    stale: boolean;
    coverage_status: string;
    windows_awaiting_coverage: number;
  };
};
export type TrendPoint = {
  bucket_start_utc: string;
  bucket_end_utc: string;
  series_key: string | null;
  series_label: string | null;
  value: number;
  unit: string;
  coverage_state: string;
  linkage_status: string;
};
export type TrendResponse = {
  metric: string;
  bucket: string;
  unit: string;
  timezone: string;
  applied_filters: { from_utc?: string | null; to_utc?: string | null };
  points: TrendPoint[];
};
export type DemoTrend = {
  label: string;
  classifier_provider: string;
  taxonomy_version_id: string;
  local_ruleset_version: string;
  as_of_utc: string;
  observed_start_utc: string;
  observed_end_utc: string;
  baseline_start_utc: string;
  baseline_end_utc: string;
  observed_defect_feedback_count: number;
  baseline_defect_feedback_count: number;
  normalized_baseline_7d_count: number | null;
  ratio: number | null;
  source_coverage_state: string;
  classification_coverage_state: string;
  trend_state: string;
  feedback_ids: string[];
};
export type Product = {
  product_id: string;
  taxonomy_version_id: string;
  classifier_provider: string;
  name?: string | null;
  category?: string | null;
  defect_feedback_count: number;
  unclassified_feedback_count: number;
  return_record_count: number;
  returned_units?: number | null;
  linkage_pending_feedback_count: number;
  linkage_pending_defect_feedback_count: number;
  linkage_pending_unclassified_feedback_count: number;
  linkage_pending_return_record_count: number;
  linkage_pending_returned_units?: number | null;
};
type ProductPage = { items: Product[]; page?: { page: number; page_size: number; total_items: number; total_pages: number } };
const DEFAULT_PRODUCT_LIST_ROUTE_STATE: ProductListRouteState = {
  page: 1,
  page_size: DEFAULT_PRODUCT_PAGE_SIZE,
  sort_by: DEFAULT_PRODUCT_SORT_BY,
  sort_order: DEFAULT_PRODUCT_SORT_ORDER,
};
type ProductDetail = {
  product: Product;
  associations: Array<{ supplier_id: string; supplier_name?: string | null; batch_id: string; linked_feedback_count: number }>;
  defect_breakdown: Array<{ category_code: string; category_name: string; logical_defect_id: string; display_name: string; distinct_feedback_count: number; linkage_pending_distinct_feedback_count: number }>;
};
type Classification = {
  status: string;
  has_defect: boolean | null;
  needs_review: boolean | null;
  evidence_excerpt: string | null;
  taxonomy_version_id: string;
  classifier_provider: string;
  local_ruleset_version: string | null;
  model_id?: string | null;
  model_revision?: string | null;
  local_reference_library_version?: string | null;
  local_threshold_version?: string | null;
  labels: Array<{ category_code?: string; category_name: string; display_name: string | null; specific_issue_code: string | null; logical_defect_id?: string | null }>;
};
type FeedbackRow = {
  feedback_id: string;
  source_type: "REVIEW" | "RETURN";
  source_record_id: string;
  product_id: string;
  supplier_id: string | null;
  batch_id: string | null;
  reported_supplier_id: string | null;
  reported_batch_id: string | null;
  linkage_status: string;
  event_time_utc: string;
  classification: Classification | null;
};
type FeedbackDetail = FeedbackRow & {
  feedback_text: string;
  rating: number | null;
  source_label: string | null;
  return_quantity: number | null;
  return_category: string | null;
  classification: Classification | null;
  lineage: {
    record_origin: string;
    ingestion_job_id: string | null;
    preview_id: string | null;
    row_number: number | null;
    file_sha256: string | null;
    seed_manifest_ref: string | null;
    ingested_at: string;
  };
  linked_incident_ids?: string[];
};

async function getJson<T>(url: string): Promise<T> {
  const response = await apiFetch(url, { credentials: "include", headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`The request could not be completed (HTTP ${response.status}).`);
  return (await response.json()) as T;
}

function contextReady(context: DemoContext): boolean {
  return (context.classifier_provider === "OPENAI" || context.classifier_provider === "LOCAL_DEMO" || context.classifier_provider === "LOCAL_HYBRID") && context.taxonomy_version_id.length > 0;
}

function providerLabel(provider: string): string {
  if (provider === "LOCAL_DEMO") return "Local Classification Engine";
  if (provider === "LOCAL_HYBRID") return "Local Hybrid Classification";
  return provider === "OPENAI" ? "OpenAI" : provider;
}

function statusLabel(status: string | null | undefined): string {
  const labels: Record<string, string> = {
    COMPLETED: "Classified",
    NEEDS_REVIEW: "Needs review",
    FAILED: "Failed",
    QUEUED: "Queued",
    IN_PROGRESS: "In progress",
    LINKED: "Linked",
    LINKAGE_PENDING: "Linkage pending",
    REVIEW: "Review",
    RETURN: "Return",
    PENDING: "Pending",
    RESOLVED: "Resolved",
    DISMISSED: "Dismissed",
  };
  return status ? labels[status] ?? status.replaceAll("_", " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase()) : "Unclassified";
}

function statusTone(status: string | null | undefined): StatusTone {
  if (status === "COMPLETED" || status === "LINKED") return "success";
  if (status === "FAILED") return "error";
  if (status === "NEEDS_REVIEW" || status === "LINKAGE_PENDING") return "warning";
  return "neutral";
}

function ContextPrompt() {
  return <Alert severity="info">Choose an analysis engine and the explicit taxonomy version to load its stored results.</Alert>;
}

export function DemoContextSelector({ value, onChange }: { value: DemoContext; onChange: (next: DemoContext) => void }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1, minWidth: { xs: "100%", md: "auto" } }}>
      <FormControl size="small" sx={{ minWidth: { xs: "calc(50% - 4px)", md: 174 } }}>
        <InputLabel id="classifier-context-label">Analysis engine</InputLabel>
        <Select
          labelId="classifier-context-label"
          label="Analysis engine"
          value={value.classifier_provider}
          onChange={(event) => onChange({ classifier_provider: event.target.value as DemoContext["classifier_provider"], taxonomy_version_id: "" })}
        >
          <MenuItem value=""><em>Choose engine</em></MenuItem>
          <MenuItem value="OPENAI">OpenAI</MenuItem>
          <MenuItem value="LOCAL_DEMO">Local Classification</MenuItem>
          <MenuItem value="LOCAL_HYBRID">Local Hybrid Classification</MenuItem>
        </Select>
      </FormControl>
      <DisabledControlReason disabled={value.classifier_provider === ""} label="Taxonomy version" reason="Choose an analysis engine before selecting a taxonomy version.">
      <FormControl size="small" sx={{ minWidth: { xs: "calc(50% - 4px)", md: 220 } }} disabled={value.classifier_provider === ""}>
        <InputLabel id="taxonomy-context-label">Taxonomy version</InputLabel>
        <Select
          labelId="taxonomy-context-label"
          label="Taxonomy version"
          value={value.taxonomy_version_id}
          onChange={(event) => onChange({ ...value, taxonomy_version_id: event.target.value })}
        >
          <MenuItem value=""><em>Choose a version</em></MenuItem>
          <MenuItem value={DEMO_TAXONOMY_VERSION_ID}>{DEMO_TAXONOMY_LABEL} · v1</MenuItem>
        </Select>
      </FormControl>
      </DisabledControlReason>
    </Stack>
  );
}

function formatUtc(value: string | null | undefined): string {
  if (!value) return "Not available";
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : `${new Date(time).toISOString().replace("T", " ").replace(".000Z", " UTC").replace("Z", " UTC")}`;
}

function utcWindow(days: number) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  return { from_utc: start.toISOString(), to_utc: end.toISOString() };
}

function humanizeCode(value: string): string {
  return value.replaceAll("_", " ").replace(/\s+/g, " ").trim().toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function FocusableBar({ interactions, valueLabel, pointOverride, ...props }: BarShapeProps & { interactions: ChartPointInteractions; valueLabel?: string; pointOverride?: AnalyticsChartPoint | null }) {
  const point = pointOverride === null ? undefined : pointOverride ?? props.payload as AnalyticsChartPoint;
  if (!point) return <rect x={props.x} y={props.y} width={0} height={0} fill="none" aria-hidden="true" />;
  const value = typeof props.value === "number" ? props.value : point.value;
  const focusedPoint = value === point.value ? point : { ...point, value };
  const canActivate = Boolean(point.productId && interactions.canActivateProduct || point.feedbackFilters && interactions.canActivateFeedback);
  const accessibleName = `${point.label}${valueLabel ? ` · ${valueLabel}` : ""}: ${value} ${point.unit}. Code: ${point.code}. ${point.details?.join(". ") ?? ""}${canActivate ? ". Press Enter to open the matching records." : ""}`;
  const activate = (event: KeyboardEvent<SVGRectElement>) => {
    if (!canActivate || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    interactions.onActivatePoint(focusedPoint);
  };
  return <rect className="analytics-chart-point" x={props.x} y={props.y} width={props.width} height={props.height} fill={props.fill} rx={4} tabIndex={0} role={canActivate ? "button" : "img"} aria-label={accessibleName} style={{ cursor: canActivate ? "pointer" : "default" }} onClick={() => { if (canActivate) interactions.onActivatePoint(focusedPoint); }} onFocus={() => interactions.onFocusPoint(focusedPoint)} onBlur={interactions.onBlurPoint} onMouseEnter={() => interactions.onFocusPoint(focusedPoint)} onMouseLeave={interactions.onBlurPoint} onKeyDown={activate} />;
}

function chartAxisLabel(value: string, maxLength = 18): string {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

type BreakdownChartPoint = AnalyticsChartPoint & { linkedCount: number; pendingCount: number };

function productBreakdownChart(points: BreakdownChartPoint[], mode: ChartVisualizationMode, interactions: ChartPointInteractions): ReactNode {
  if (mode === "ranked-list") return null;
  return <ResponsiveContainer width="100%" height="100%"><BarChart data={points} layout="vertical" margin={{ top: 12, right: 20, left: 18, bottom: 8 }}>
    <CartesianGrid stroke={tokens.chart.grid} strokeDasharray="3 3" horizontal={false} />
    <XAxis type="number" allowDecimals={false} />
    <YAxis type="category" dataKey="label" width={132} tick={{ fontSize: 11 }} tickFormatter={(value: string) => chartAxisLabel(value)} />
    <Legend verticalAlign="top" height={24} />
    <Bar dataKey="linkedCount" name="Linked" fill={tokens.chart.primary} radius={[0, 5, 5, 0]} shape={(props) => <FocusableBar {...props} interactions={interactions} valueLabel="Linked" />} />
    <Bar dataKey="pendingCount" name="Linkage pending" fill={tokens.chart.secondary} radius={[0, 5, 5, 0]} shape={(props) => <FocusableBar {...props} interactions={interactions} valueLabel="Linkage pending" />} />
  </BarChart></ResponsiveContainer>;
}

type InsightContext = { feedback: FeedbackDetail[]; product: ProductDetail | null };

const EMPTY_OVERVIEW_FILTERS: OverviewRouteFilters = {};

export function OverviewDashboard({ context, onExploreFeedback, filters = EMPTY_OVERVIEW_FILTERS }: { context: DemoContext; onExploreFeedback: (filters?: Partial<FeedbackRouteState>, feedbackIds?: string[]) => void; onProductOpen?: (productId: string) => void; filters?: OverviewRouteFilters }) {
  const announce = useAnnounce();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [trend, setTrend] = useState<DemoTrend | null>(null);
  const [complaints, setComplaints] = useState<TrendResponse | null>(null);
  const [categories, setCategories] = useState<TrendResponse | null>(null);
  const [topProducts, setTopProducts] = useState<ProductPage | null>(null);
  const [supplierBatchTrend, setSupplierBatchTrend] = useState<TrendResponse | null>(null);
  const [supplierBatchLoading, setSupplierBatchLoading] = useState(false);
  const [supplierBatchError, setSupplierBatchError] = useState("");
  const [selectedProductId, setSelectedProductId] = useState(filters.product_id ?? "");
  const [overviewRange, setOverviewRange] = useState(() => utcWindow(30));
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(false);
  const [readinessError, setReadinessError] = useState("");
  const [insightContext, setInsightContext] = useState<InsightContext>({ feedback: [], product: null });
  const [insightDetailError, setInsightDetailError] = useState("");
  const [error, setError] = useState("");
  const [trendError, setTrendError] = useState("");
  const [chartError, setChartError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState("");
  const refreshingRef = useRef(false);
  const hasSummaryRef = useRef(false);
  const enabled = contextReady(context);

  const refresh = useCallback(async (announceResult = false) => {
    if (!enabled || refreshingRef.current) return;
    refreshingRef.current = true;
    setLoading(!hasSummaryRef.current);
    setError("");
    setTrendError("");
    setChartError("");
    setReadinessLoading(true);
    setReadinessError("");
    const common = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
    const range = { ...utcWindow(30), ...(filters.from_utc ? { from_utc: filters.from_utc } : {}), ...(filters.to_utc ? { to_utc: filters.to_utc } : {}) };
    setOverviewRange(range);
    const trendFilters = Object.fromEntries(overviewFilterEntries(filters).filter(([key]) => key !== "from_utc" && key !== "to_utc" && key !== "bucket"));
    const rangeParams = () => new URLSearchParams({ ...Object.fromEntries(common), ...range, bucket: "day", ...trendFilters });
    const summaryParams = new URLSearchParams({ ...Object.fromEntries(common), ...range, ...trendFilters });
    const summaryResult = getJson<DashboardSummary>(`/dashboard/summary?${summaryParams.toString()}`);
    const readinessResult = getJson<ReadinessResponse>("/readiness");
    const trendParams = new URLSearchParams({ ...Object.fromEntries(common), as_of_utc: new Date().toISOString(), ...Object.fromEntries(["product_id", "supplier_id", "batch_id"].flatMap((key) => filters[key as keyof OverviewRouteFilters] ? [[key, filters[key as keyof OverviewRouteFilters] as string]] : [])) });
    const provisionalTrend = context.classifier_provider === "LOCAL_DEMO"
      ? getJson<DemoTrend>(`/dashboard/provisional-demo-trends?${trendParams.toString()}`)
      : Promise.resolve(null);
    const [nextSummary, nextReadiness, nextTrend, nextComplaints, nextCategories, nextProducts] = await Promise.allSettled([
      summaryResult,
      readinessResult,
      provisionalTrend,
      getJson<TrendResponse>(`/dashboard/trends?${new URLSearchParams({ ...Object.fromEntries(rangeParams()), metric: "defect_complaints" }).toString()}`),
      getJson<TrendResponse>(`/dashboard/trends?${new URLSearchParams({ ...Object.fromEntries(rangeParams()), metric: "defect_category_breakdown" }).toString()}`),
      getJson<ProductPage>(`/products?${new URLSearchParams({ ...Object.fromEntries(common), ...range, page_size: "5", sort_by: "defect_feedback_count", sort_order: "desc" }).toString()}`),
    ]);
    if (nextReadiness.status === "fulfilled") setReadiness(nextReadiness.value);
    else setReadinessError("Readiness information could not be loaded.");
    try {
      if (nextSummary.status !== "fulfilled") throw nextSummary.reason;
      setSummary(nextSummary.value);
      hasSummaryRef.current = true;
      setRefreshedAt(nextSummary.value.generated_at);
      if (nextTrend.status === "fulfilled") setTrend(nextTrend.value);
      else {
        setTrend(null);
      }
      if (nextComplaints.status === "fulfilled") setComplaints(nextComplaints.value);
      else setComplaints(null);
      if (nextCategories.status === "fulfilled") setCategories(nextCategories.value);
      else setCategories(null);
      if (nextProducts.status === "fulfilled") setTopProducts(nextProducts.value);
      else setTopProducts(null);
      const chartsUnavailable = [nextComplaints, nextCategories, nextProducts].some((result) => result.status === "rejected");
      setTrendError(nextTrend.status === "rejected" ? "Emerging insights are unavailable right now." : "");
      setChartError(chartsUnavailable ? "Some visualizations are unavailable right now." : "");
      if (announceResult) announce(nextReadiness.status === "rejected" ? "Dashboard refreshed. Readiness information could not be loaded." : chartsUnavailable ? "Dashboard refreshed. Some visualizations are unavailable." : "Dashboard refreshed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dashboard data could not be loaded.");
      if (announceResult) announce("Dashboard could not be refreshed. See the error message.");
    } finally {
      setLoading(false);
      setReadinessLoading(false);
      refreshingRef.current = false;
    }
  }, [announce, context.classifier_provider, context.taxonomy_version_id, enabled, filters]);

  useEffect(() => {
    setSummary(null);
    setTrend(null);
    setComplaints(null);
    setCategories(null);
    setTopProducts(null);
    setReadiness(null);
    setInsightContext({ feedback: [], product: null });
    setError("");
    setTrendError("");
    setChartError("");
    setInsightDetailError("");
    hasSummaryRef.current = false;
    if (!enabled) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(timer);
  }, [context.classifier_provider, context.taxonomy_version_id, enabled, refresh]);

  useEffect(() => {
    setSelectedProductId(filters.product_id ?? "");
  }, [context.classifier_provider, context.taxonomy_version_id, filters.product_id]);

  useEffect(() => {
    if (filters.product_id || !topProducts?.items.length) return;
    setSelectedProductId((current) => topProducts.items.some((item) => item.product_id === current)
      ? current
      : topProducts.items[0].product_id);
  }, [filters.product_id, topProducts]);

  useEffect(() => {
    if (!enabled || !selectedProductId) {
      setSupplierBatchTrend(null);
      setSupplierBatchError("");
      setSupplierBatchLoading(false);
      return;
    }
    let active = true;
    const loadSupplierBatchTrend = async () => {
      setSupplierBatchLoading(true);
      setSupplierBatchError("");
      const common = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
      const trendFilters = Object.fromEntries(overviewFilterEntries(filters).filter(([key]) => !["from_utc", "to_utc", "bucket", "product_id"].includes(key)));
      const params = new URLSearchParams({
        ...Object.fromEntries(common),
        ...overviewRange,
        bucket: "day",
        ...trendFilters,
        product_id: selectedProductId,
        metric: "supplier_batch_comparison",
      });
      try {
        const result = await getJson<TrendResponse>(`/dashboard/trends?${params.toString()}`);
        if (active) setSupplierBatchTrend(result);
      } catch {
        if (active) {
          setSupplierBatchTrend(null);
          setSupplierBatchError("Supplier–batch concerns are unavailable right now.");
        }
      } finally {
        if (active) setSupplierBatchLoading(false);
      }
    };
    void loadSupplierBatchTrend();
    const timer = window.setInterval(() => void loadSupplierBatchTrend(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [context.classifier_provider, context.taxonomy_version_id, enabled, filters, overviewRange, selectedProductId]);

  useEffect(() => {
    let active = true;
    async function loadInsightMetadata() {
      if (!trend || trend.feedback_ids.length === 0) {
        setInsightContext({ feedback: [], product: null });
        setInsightDetailError("");
        return;
      }
      setInsightDetailError("");
      try {
        const feedback = await Promise.all(trend.feedback_ids.map((feedbackId) => {
          const params = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
          return getJson<FeedbackDetail>(`/feedback/${encodeURIComponent(feedbackId)}?${params.toString()}`);
        }));
        const productId = feedback[0]?.product_id;
        let product: ProductDetail | null = null;
        if (productId) {
          const params = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
          product = await getJson<ProductDetail>(`/products/${encodeURIComponent(productId)}?${params.toString()}`);
        }
        if (active) setInsightContext({ feedback, product });
      } catch {
        if (active) setInsightDetailError("Some insight details could not be loaded from stored records.");
      }
    }
    void loadInsightMetadata();
    return () => { active = false; };
  }, [context.classifier_provider, context.taxonomy_version_id, trend]);

  if (!enabled) return <ContextPrompt />;
  const insightLabels = [...new Map(insightContext.feedback.flatMap((item) => item.classification?.labels ?? []).map((label) => {
    const name = label.display_name || label.specific_issue_code || label.category_name;
    return [label.category_name + "/" + name, { category: label.category_name, name }];
  })).values()];
  const demoPairs = insightContext.feedback.map((item) => ({
    supplier: item.supplier_id ?? item.reported_supplier_id,
    batch: item.batch_id ?? item.reported_batch_id,
    linkage: item.linkage_status,
  }));
  const demoProductId = insightContext.feedback[0]?.product_id;
  const demoProduct = insightContext.product
    ? { productId: insightContext.product.product.product_id, name: insightContext.product.product.name || insightContext.product.product.product_id, category: insightContext.product.product.category || "Category not available" }
    : demoProductId ? { productId: demoProductId, name: demoProductId, category: "Category not available" } : null;

  return (
    <Stack data-testid="overview-dashboard" spacing={tokens.space.md} sx={{ minWidth: 0, width: "100%", maxWidth: "100%" }}>
      {error && <Alert role="alert" severity="error">{error}</Alert>}
      {loading && !summary && <Typography role="status">Loading dashboard data…</Typography>}
      <ReadinessRail
        context={context}
        summary={summary}
        windowData={complaints}
        readiness={readiness}
        readinessLoading={readinessLoading}
        readinessError={readinessError}
        onRetry={() => void refresh(true)}
      />
      {summary && <OverviewStory
        context={context}
        summary={summary}
        complaints={complaints}
        categories={categories}
        products={topProducts?.items ?? []}
        supplierBatch={supplierBatchTrend}
        supplierBatchLoading={supplierBatchLoading}
        supplierBatchError={supplierBatchError}
        selectedProductId={selectedProductId}
        onSelectedProductChange={setSelectedProductId}
        filters={filters}
        chartError={chartError}
        demoTrend={trend}
        demoTrendError={trendError}
        demoDetailError={insightDetailError}
        demoProduct={demoProduct}
        demoLabels={insightLabels}
        demoPairs={demoPairs}
        onExploreFeedback={onExploreFeedback}
      />}
      {summary && <Typography variant="caption" color="text.secondary">Updated from stored records at {formatUtc(refreshedAt || summary.generated_at)} · automatic refresh every 30 seconds.</Typography>}
    </Stack>
  );
}
export function ProductExplorer({ context, initialProductId, onExploreFeedback, productListState, onProductListStateChange, onProductSelect }: {
  context: DemoContext;
  initialProductId?: string;
  onExploreFeedback: (filters: Partial<FeedbackRouteState>) => void;
  productListState?: ProductListRouteState;
  onProductListStateChange?: (next: Partial<ProductListRouteState>, replace?: boolean) => void;
  onProductSelect?: (productId: string) => void;
}) {
  const announce = useAnnounce();
  const isNarrow = useMediaQuery("(max-width: 1023.95px)");
  const listRoute = productListState ?? DEFAULT_PRODUCT_LIST_ROUTE_STATE;
  const [products, setProducts] = useState<Product[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState<ProductDetail | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [focusProductId, setFocusProductId] = useState<string | null>(null);
  const [showNarrowDetail, setShowNarrowDetail] = useState(false);
  const enabled = contextReady(context);

  const loadProducts = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        classifier_provider: context.classifier_provider,
        taxonomy_version_id: context.taxonomy_version_id,
        page: String(listRoute.page),
        page_size: String(listRoute.page_size),
        sort_by: listRoute.sort_by,
        sort_order: listRoute.sort_order,
      });
      if (listRoute.from_utc) params.set("from_utc", listRoute.from_utc);
      if (listRoute.to_utc) params.set("to_utc", listRoute.to_utc);
      if (query.trim()) params.set("q", query.trim());
      const result = await getJson<ProductPage>(`/products?${params.toString()}`);
      setProducts(result.items);
      setTotalPages(Math.max(1, result.page?.total_pages ?? 1));
      announce(`Search complete. ${result.items.length} ${result.items.length === 1 ? "product" : "products"} found.`);
      if (initialProductId) {
        const detailParams = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
        if (listRoute.from_utc) detailParams.set("from_utc", listRoute.from_utc);
        if (listRoute.to_utc) detailParams.set("to_utc", listRoute.to_utc);
        const detail = await getJson<ProductDetail>(`/products/${encodeURIComponent(initialProductId)}?${detailParams.toString()}`);
        setSelected(detail);
        setShowNarrowDetail(true);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Products could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [announce, context.classifier_provider, context.taxonomy_version_id, enabled, initialProductId, listRoute.from_utc, listRoute.page, listRoute.page_size, listRoute.sort_by, listRoute.sort_order, listRoute.to_utc, query]);

  useEffect(() => {
    setSelected(null);
    setShowNarrowDetail(false);
    if (enabled) void loadProducts();
  }, [enabled, loadProducts]);

  useEffect(() => {
    if (showNarrowDetail || !focusProductId) return;
    document.getElementById(`product-select-${encodeURIComponent(focusProductId)}`)?.focus();
    setFocusProductId(null);
  }, [focusProductId, showNarrowDetail]);

  async function selectProduct(product: Product) {
    setError("");
    try {
      const params = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
      if (listRoute.from_utc) params.set("from_utc", listRoute.from_utc);
      if (listRoute.to_utc) params.set("to_utc", listRoute.to_utc);
      const detail = await getJson<ProductDetail>(`/products/${encodeURIComponent(product.product_id)}?${params.toString()}`);
      setSelected(detail);
      setShowNarrowDetail(true);
      onProductSelect?.(product.product_id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Product detail could not be loaded.");
    }
  }

  if (!enabled) return <ContextPrompt />;
  const breakdown = selected?.defect_breakdown ?? [];
  const breakdownChartData: BreakdownChartPoint[] = breakdown.map((row) => ({
    key: `${row.category_code}/${row.logical_defect_id}`,
    label: `${humanizeCode(row.category_name)} · ${humanizeCode(row.display_name)}`,
    code: `${row.category_code}/${row.logical_defect_id}`,
    value: row.distinct_feedback_count,
    unit: "feedback records",
    details: [`Category code: ${row.category_code}`, `Logical defect ID: ${row.logical_defect_id}`, `Linked: ${row.distinct_feedback_count} feedback records`, `Linkage pending: ${row.linkage_pending_distinct_feedback_count} feedback records`],
    linkedCount: row.distinct_feedback_count,
    pendingCount: row.linkage_pending_distinct_feedback_count,
  }));
  const selectedProductId = selected?.product.product_id;

  function backToProducts() {
    if (selectedProductId) setFocusProductId(selectedProductId);
    setShowNarrowDetail(false);
  }

  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      <Typography variant="body2" color="text.secondary">Product quality counts separate fully linked feedback from records with pending supplier or batch linkage.</Typography>
      {error && <Alert role="alert" severity="error">{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: isNarrow ? "minmax(0, 1fr)" : "minmax(0, .95fr) minmax(0, 1.35fr)", gap: 2, alignItems: "start", minWidth: 0 }}>
        {(!isNarrow || !showNarrowDetail) && <Box
          component="section"
          aria-label="Product list"
          sx={{
            display: "block",
            minWidth: 0,
            maxHeight: isNarrow ? undefined : "calc(100vh - 230px)",
            overflowY: isNarrow ? "visible" : "auto",
            p: 2,
            border: 1,
            borderColor: "divider",
            borderRadius: 2,
            bgcolor: "background.paper",
          }}
        >
          <Stack spacing={1.5}>
            <Typography component="h2" variant="h6">Products</Typography>
            <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1.25} onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (loading) return;
              if (listRoute.page !== 1) onProductListStateChange?.({ page: 1 });
              else void loadProducts();
            }}>
              <TextField label="Search products" value={query} onChange={(event) => setQuery(event.target.value)} size="small" fullWidth />
              <ActionButton type="submit" intent="primary" disabled={loading} disabledReason="Wait for the current product search to finish." sx={{ minWidth: { xs: "100%", sm: "auto" } }}>Search products</ActionButton>
            </Stack>
            {loading && <Typography role="status">Loading products…</Typography>}
            {!loading && products.length === 0 && <Alert severity="info">No products match this provider and taxonomy context.</Alert>}
            {products.length > 0 && (
              <Stack component="div" role="list" aria-label="Products" spacing={1} sx={{ minWidth: 0 }}>
                {products.map((product) => {
                  const isSelected = product.product_id === selectedProductId;
                  return (
                    <Box
                      key={product.product_id}
                      component="div"
                      role="listitem"
                      sx={{
                        p: 1.5,
                        minWidth: 0,
                        border: 1,
                        borderColor: isSelected ? "primary.main" : "divider",
                        borderRadius: 1.5,
                        bgcolor: isSelected ? "action.selected" : "transparent",
                      }}
                    >
                      <Stack spacing={1} sx={{ minWidth: 0 }}>
                        <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", minWidth: 0 }}>
                          <ActionButton
                            id={`product-select-${encodeURIComponent(product.product_id)}`}
                            intent="secondary"
                            aria-pressed={isSelected}
                            onClick={() => void selectProduct(product)}
                            sx={{ px: tokens.space.sm, minWidth: 0, minHeight: 36, justifyContent: "flex-start", textAlign: "left", whiteSpace: "normal", overflowWrap: "anywhere", flex: 1 }}
                          >{product.name || product.product_id}</ActionButton>
                          {isSelected && <Chip label="Selected" size="small" color="primary" variant="outlined" />}
                        </Stack>
                        <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{product.product_id} · {product.category || "Category not available"}</Typography>
                        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                          <Chip size="small" label={`Linked defects ${product.defect_feedback_count}`} variant="outlined" />
                          <Chip size="small" label={`Linked unclassified ${product.unclassified_feedback_count}`} variant="outlined" />
                          <Chip size="small" label={`Pending-link defects ${product.linkage_pending_defect_feedback_count}`} color="warning" variant="outlined" />
                          <Chip size="small" label={`Pending-link unclassified ${product.linkage_pending_unclassified_feedback_count}`} color="warning" variant="outlined" />
                          <Chip size="small" label={`Returns ${product.return_record_count} linked · ${product.linkage_pending_return_record_count} pending`} variant="outlined" />
                          <Chip size="small" label={`Returned units ${product.returned_units ?? "Unavailable"} linked · ${product.linkage_pending_returned_units ?? "Unavailable"} pending`} variant="outlined" />
                        </Box>
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            )}
            {products.length > 0 && (
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} useFlexGap sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", flexWrap: "wrap", pt: 1 }}>
                <Typography variant="caption" color="text.secondary">Page {Math.min(listRoute.page, totalPages)} of {totalPages}</Typography>
                <Stack direction="row" spacing={1.5} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <FormControl size="small" sx={{ minWidth: 145 }}>
                    <InputLabel id="product-page-size-label">Products per page</InputLabel>
                    <Select
                      labelId="product-page-size-label"
                      label="Products per page"
                      value={listRoute.page_size}
                      onChange={(event) => onProductListStateChange?.({ page: 1, page_size: Number(event.target.value) })}
                    >
                      {[10, 25, 50, 100, listRoute.page_size].filter((value, index, values) => values.indexOf(value) === index).sort((left, right) => left - right).map((size) => <MenuItem key={size} value={size}>{size}</MenuItem>)}
                    </Select>
                  </FormControl>
                  {totalPages > 1 && <Pagination
                    size="small"
                    count={totalPages}
                    page={Math.min(listRoute.page, totalPages)}
                    onChange={(_event, nextPage) => onProductListStateChange?.({ page: nextPage })}
                    aria-label="Product pages"
                  />}
                </Stack>
              </Stack>
            )}
          </Stack>
        </Box>}

        {(!isNarrow || showNarrowDetail) && <Box
          component="section"
          aria-label="Product detail"
          sx={{
            display: "block",
            minWidth: 0,
            maxHeight: isNarrow ? undefined : "calc(100vh - 230px)",
            overflowY: isNarrow ? "visible" : "auto",
            p: 2,
            border: 1,
            borderColor: "divider",
            borderRadius: 2,
            bgcolor: "background.paper",
          }}
        >
          {selected ? (
            <Stack spacing={2} sx={{ minWidth: 0 }}>
              {isNarrow && showNarrowDetail && <ActionButton intent="secondary" onClick={backToProducts} sx={{ alignSelf: "flex-start" }}>Back to products</ActionButton>}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, minWidth: 0 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography component="h2" variant="h5" sx={{ overflowWrap: "anywhere" }}>{selected.product.name || selected.product.product_id}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{selected.product.category || "Category not available"} · {selected.product.product_id}</Typography>
                </Box>
                <ActionButton intent="primary" onClick={() => onExploreFeedback({ product_id: selected.product.product_id })}>Investigate feedback</ActionButton>
              </Stack>
              <Typography variant="body2" color="text.secondary">{providerLabel(selected.product.classifier_provider)} · taxonomy {selected.product.taxonomy_version_id}</Typography>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(3, minmax(0, 1fr))" }, gap: 1.25, minWidth: 0 }}>
                {[
                  ["Linked defect feedback", selected.product.defect_feedback_count],
                  ["Linked unclassified feedback", selected.product.unclassified_feedback_count],
                  ["Pending-link defects", selected.product.linkage_pending_defect_feedback_count],
                  ["Pending-link unclassified", selected.product.linkage_pending_unclassified_feedback_count],
                  ["Linked return records", selected.product.return_record_count],
                  ["Linked returned units", selected.product.returned_units ?? "Unavailable"],
                  ["Pending-link return records", selected.product.linkage_pending_return_record_count],
                  ["Pending-link returned units", selected.product.linkage_pending_returned_units ?? "Unavailable"],
                ].map(([label, value]) => (
                  <Box key={String(label)} sx={{ p: 1.25, bgcolor: tokens.surface.subtle, borderRadius: 1.5, minWidth: 0 }}>
                    <Typography variant="caption" color="text.secondary">{label}</Typography>
                    <Typography variant="h6" sx={{ fontVariantNumeric: tokens.typography.numerals, overflowWrap: "anywhere" }}>{value}</Typography>
                  </Box>
                ))}
              </Box>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", xl: "minmax(0, 1.25fr) minmax(250px, .75fr)" }, gap: 2, minWidth: 0 }}>
                <AnalyticsChartCard
                  title="Defect category and issue breakdown"
                  description="Linked and pending-link feedback counts by returned logical defect code."
                  points={breakdownChartData}
                  chartModes={[{ value: "horizontal-bar", label: "Horizontal Bar" }, { value: "ranked-list", label: "Ranked List" }]}
                  tableHeaders={["Category", "Issue", "Category code", "Logical defect ID", "Linked feedback", "Linkage-pending feedback", "Unit"]}
                  tableRows={breakdown.map((row) => [humanizeCode(row.category_name), humanizeCode(row.display_name), row.category_code, row.logical_defect_id, String(row.distinct_feedback_count), String(row.linkage_pending_distinct_feedback_count), "feedback records"])}
                  emptyMessage="No defect category or issue breakdown is available."
                  renderChart={(mode, interactions) => productBreakdownChart(breakdownChartData, mode, interactions)}
                />
                <Box component="section" aria-label="Supplier and batch associations" sx={{ minWidth: 0 }}>
                  <Typography component="h3" variant="h6" sx={{ mb: 1 }}>Supplier and batch associations</Typography>
                  {selected.associations.length > 0 ? <Stack spacing={1}>{selected.associations.map((row) => (
                    <Box key={`${row.supplier_id}-${row.batch_id}`} sx={{ p: 1.5, bgcolor: tokens.surface.subtle, borderRadius: 1.5, minWidth: 0 }}>
                      <Typography variant="caption" color="text.secondary">Supplier</Typography>
                      <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>{row.supplier_name || row.supplier_id}</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>Supplier ID: {row.supplier_id}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: "block" }}>Batch</Typography>
                      <Typography sx={{ overflowWrap: "anywhere" }}>{row.batch_id}</Typography>
                      <Typography variant="body2">{row.linked_feedback_count} linked feedback records</Typography>
                      <ActionButton intent="secondary" size="small" sx={{ mt: 1 }} onClick={() => onExploreFeedback({ product_id: selected.product.product_id, supplier_id: row.supplier_id, batch_id: row.batch_id, linkage_status: "LINKED" })}>View linked feedback</ActionButton>
                    </Box>
                  ))}</Stack> : <Typography variant="body2" color="text.secondary">No linked supplier and batch associations are available.</Typography>}
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: "block" }}>Pending-link records remain separate and are not attributed to a supplier or batch.</Typography>
                </Box>
              </Box>
            </Stack>
          ) : (
            <Stack spacing={1} sx={{ minHeight: 180, justifyContent: "center", alignItems: "center", textAlign: "center" }}>
              <Typography component="h2" variant="h6">Select a product</Typography>
              <Typography variant="body2" color="text.secondary">Product details, returned counts, and linked supplier and batch associations will appear here.</Typography>
            </Stack>
          )}
        </Box>}
      </Box>
    </Stack>
  );
}

export function FeedbackExplorer({ context, initialFeedbackIds, routeState = DEFAULT_FEEDBACK_ROUTE_STATE, onRouteChange, onFeedbackSelect, onProductOpen }: {
  context: DemoContext;
  initialFeedbackIds?: string[];
  routeState?: FeedbackRouteState;
  onRouteChange?: (next: FeedbackRouteState, replace?: boolean) => void;
  onFeedbackSelect?: (feedbackId: string | undefined) => void;
  onProductOpen: (productId: string) => void;
}) {
  const announce = useAnnounce();
  const isNarrow = useMediaQuery("(max-width: 1023.95px)");
  const [items, setItems] = useState<FeedbackRow[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [selected, setSelected] = useState<FeedbackDetail | null>(null);
  const [draft, setDraft] = useState<FeedbackRouteState>(routeState);
  const [searchText, setSearchText] = useState("");
  const [appliedSearchText, setAppliedSearchText] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const selectedButton = useRef<HTMLButtonElement | null>(null);
  const lastSelectedFeedbackId = useRef<string | undefined>(undefined);
  const detailRequestId = useRef<string | undefined>(undefined);
  const enabled = contextReady(context);
  const hasSelection = Boolean(selected || routeState.feedbackId);

  useEffect(() => setDraft(routeState), [routeState]);

  const loadItems = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError("");
    try {
      if (initialFeedbackIds !== undefined) {
        const params = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
        const details = await Promise.all(initialFeedbackIds.map((feedbackId) => getJson<FeedbackDetail>(`/feedback/${encodeURIComponent(feedbackId)}?${params.toString()}`)));
        setItems(details);
        setTotalItems(details.length);
      } else {
        const params = new URLSearchParams({
          classifier_provider: context.classifier_provider,
          taxonomy_version_id: context.taxonomy_version_id,
          page: String(routeState.page), page_size: String(routeState.page_size),
          sort_by: routeState.sort_by, sort_order: routeState.sort_order,
        });
        if (appliedSearchText.trim()) params.set("q", appliedSearchText.trim());
        (["source_type", "product_id", "supplier_id", "batch_id", "from_utc", "to_utc", "category_code", "logical_defect_id", "classification_status", "linkage_status"] as const).forEach((key) => {
          const value = routeState[key];
          if (value) params.set(key, value);
        });
        const result = await getJson<{ items: FeedbackRow[]; page: { total_items: number; total_pages: number } }>(`/feedback?${params.toString()}`);
        setItems(result.items);
        setTotalItems(result.page.total_items);
        announce(`${result.page.total_items} feedback ${result.page.total_items === 1 ? "record" : "records"} found.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Feedback could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [announce, appliedSearchText, context.classifier_provider, context.taxonomy_version_id, enabled, initialFeedbackIds, routeState, routeState.batch_id, routeState.category_code, routeState.classification_status, routeState.from_utc, routeState.linkage_status, routeState.logical_defect_id, routeState.page, routeState.page_size, routeState.product_id, routeState.sort_by, routeState.sort_order, routeState.source_type, routeState.supplier_id, routeState.to_utc]);

  useEffect(() => { if (enabled) void loadItems(); }, [enabled, loadItems]);

  useEffect(() => {
    if (!enabled || !routeState.feedbackId) { setSelected(null); return; }
    lastSelectedFeedbackId.current = routeState.feedbackId;
    if (detailRequestId.current === routeState.feedbackId) return;
    let active = true;
    const params = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
    getJson<FeedbackDetail>(`/feedback/${encodeURIComponent(routeState.feedbackId)}?${params.toString()}`)
      .then((detail) => { if (active) setSelected(detail); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Feedback detail could not be loaded."); });
    return () => { active = false; };
  }, [context.classifier_provider, context.taxonomy_version_id, enabled, routeState.feedbackId]);

  function updateRoute(next: Partial<FeedbackRouteState>) {
    onRouteChange?.({ ...routeState, ...next });
  }

  function selectFeedback(feedbackId: string) {
    setSelected(null);
    lastSelectedFeedbackId.current = feedbackId;
    detailRequestId.current = feedbackId;
    onFeedbackSelect?.(feedbackId);
    const params = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
    void getJson<FeedbackDetail>(`/feedback/${encodeURIComponent(feedbackId)}?${params.toString()}`)
      .then((detail) => setSelected(detail))
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Feedback detail could not be loaded."))
      .finally(() => { if (detailRequestId.current === feedbackId) detailRequestId.current = undefined; });
  }

  function backToRecords() {
    setSelected(null);
    onFeedbackSelect?.(undefined);
    window.requestAnimationFrame(() => selectedButton.current?.focus());
  }

  if (!enabled) return <ContextPrompt />;
  const totalPages = Math.max(1, Math.ceil(totalItems / routeState.page_size));
  const categoryCodes = [...new Set(items.flatMap((item) => item.classification?.labels.map((label) => label.category_code).filter((value): value is string => Boolean(value)) ?? []))].sort();
  const logicalDefectIds = [...new Set(items.flatMap((item) => item.classification?.labels.map((label) => label.logical_defect_id).filter((value): value is string => Boolean(value)) ?? []))].sort();
  const activeFilters = [
    appliedSearchText.trim() ? `search: ${appliedSearchText.trim()}` : "",
    routeState.source_type ? `source: ${routeState.source_type}` : "",
    routeState.product_id ? `product: ${routeState.product_id}` : "",
    routeState.supplier_id ? `supplier: ${routeState.supplier_id}` : "",
    routeState.batch_id ? `batch: ${routeState.batch_id}` : "",
    routeState.from_utc || routeState.to_utc ? `UTC: ${routeState.from_utc ?? "any time"} – ${routeState.to_utc ?? "now"} (end exclusive)` : "",
    routeState.category_code ? `category: ${routeState.category_code}` : "",
    routeState.logical_defect_id ? `defect: ${routeState.logical_defect_id}` : "",
    routeState.classification_status ? `classification: ${routeState.classification_status}` : "",
    routeState.linkage_status ? `linkage: ${routeState.linkage_status}` : "",
  ].filter(Boolean);
  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">Browse source records and inspect the classification stored for this provider and taxonomy.</Typography>
      {initialFeedbackIds && <Typography color="text.secondary">Exact contributing records ({initialFeedbackIds.length}) · {providerLabel(context.classifier_provider)} · taxonomy {context.taxonomy_version_id}</Typography>}
      {!initialFeedbackIds && <Box component="form" onSubmit={(event: FormEvent) => { event.preventDefault(); setAppliedSearchText(searchText); updateRoute({ page: 1, feedbackId: undefined, ...Object.fromEntries(["source_type", "product_id", "supplier_id", "batch_id", "from_utc", "to_utc", "category_code", "logical_defect_id", "classification_status", "linkage_status"].map((key) => [key, draft[key as keyof FeedbackRouteState] || undefined])) }); }} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", xl: "repeat(4, minmax(0, 1fr))" }, gap: 1.25, alignItems: "end" }}>
        <TextField size="small" label="Search source ID or feedback" value={searchText} slotProps={{ htmlInput: { maxLength: 200 } }} onChange={(event) => setSearchText(event.target.value)} />
        <FormControl size="small"><InputLabel id="feedback-source-label">Source type</InputLabel><Select labelId="feedback-source-label" label="Source type" value={draft.source_type ?? ""} onChange={(event) => setDraft({ ...draft, source_type: (event.target.value || undefined) as FeedbackRouteState["source_type"] })}><MenuItem value="">All source types</MenuItem><MenuItem value="REVIEW">Reviews</MenuItem><MenuItem value="RETURN">Returns</MenuItem></Select></FormControl>
        <TextField size="small" label="Product ID" value={draft.product_id ?? ""} onChange={(event) => setDraft({ ...draft, product_id: event.target.value || undefined })} />
        <TextField size="small" label="Supplier ID" value={draft.supplier_id ?? ""} onChange={(event) => setDraft({ ...draft, supplier_id: event.target.value || undefined })} />
        <TextField size="small" label="Batch ID" value={draft.batch_id ?? ""} onChange={(event) => setDraft({ ...draft, batch_id: event.target.value || undefined })} />
        <TextField size="small" type="datetime-local" label="From (UTC)" slotProps={{ inputLabel: { shrink: true } }} value={(draft.from_utc ?? "").slice(0, 16)} onChange={(event) => setDraft({ ...draft, from_utc: event.target.value ? new Date(`${event.target.value}Z`).toISOString() : undefined })} />
        <TextField size="small" type="datetime-local" label="To (UTC, exclusive)" slotProps={{ inputLabel: { shrink: true } }} value={(draft.to_utc ?? "").slice(0, 16)} onChange={(event) => setDraft({ ...draft, to_utc: event.target.value ? new Date(`${event.target.value}Z`).toISOString() : undefined })} />
        <FormControl size="small"><InputLabel id="feedback-category-label">Category</InputLabel><Select labelId="feedback-category-label" label="Category" value={draft.category_code ?? ""} onChange={(event) => setDraft({ ...draft, category_code: event.target.value || undefined })}><MenuItem value="">All categories</MenuItem>{categoryCodes.map((code) => <MenuItem key={code} value={code}>{code}</MenuItem>)}</Select></FormControl>
        <FormControl size="small"><InputLabel id="feedback-defect-label">Logical defect</InputLabel><Select labelId="feedback-defect-label" label="Logical defect" value={draft.logical_defect_id ?? ""} onChange={(event) => setDraft({ ...draft, logical_defect_id: event.target.value || undefined })}><MenuItem value="">All defects</MenuItem>{logicalDefectIds.map((id) => <MenuItem key={id} value={id}>{id}</MenuItem>)}</Select></FormControl>
        <FormControl size="small"><InputLabel id="feedback-classification-label">Classification</InputLabel><Select labelId="feedback-classification-label" label="Classification" value={draft.classification_status ?? ""} onChange={(event) => setDraft({ ...draft, classification_status: (event.target.value || undefined) as FeedbackRouteState["classification_status"] })}><MenuItem value="">All statuses</MenuItem>{["QUEUED", "IN_PROGRESS", "COMPLETED", "RETRYABLE_FAILED", "TERMINAL_FAILED", "NEEDS_REVIEW"].map((value) => <MenuItem key={value} value={value}>{statusLabel(value)}</MenuItem>)}</Select></FormControl>
        <FormControl size="small"><InputLabel id="feedback-linkage-label">Linkage</InputLabel><Select labelId="feedback-linkage-label" label="Linkage" value={draft.linkage_status ?? ""} onChange={(event) => setDraft({ ...draft, linkage_status: (event.target.value || undefined) as FeedbackRouteState["linkage_status"] })}><MenuItem value="">All linkage states</MenuItem><MenuItem value="LINKED">Linked</MenuItem><MenuItem value="LINKAGE_PENDING">Linkage pending</MenuItem></Select></FormControl>
        <Stack direction="row" spacing={1} sx={{ gridColumn: { sm: "1 / -1" }, justifyContent: "flex-end" }}><ActionButton type="button" intent="secondary" onClick={() => { const clear = { ...DEFAULT_FEEDBACK_ROUTE_STATE }; setDraft(clear); setSearchText(""); setAppliedSearchText(""); updateRoute({ ...clear, feedbackId: undefined, source_type: undefined, product_id: undefined, supplier_id: undefined, batch_id: undefined, from_utc: undefined, to_utc: undefined, category_code: undefined, logical_defect_id: undefined, classification_status: undefined, linkage_status: undefined }); }}>Clear filters</ActionButton><ActionButton type="submit" intent="primary">Apply filters</ActionButton></Stack>
      </Box>}
      <Typography variant="body2" color="text.secondary">Active filters: {activeFilters.length ? activeFilters.join(" · ") : "None"}</Typography>
      {error && <Alert role="alert" severity="error">{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: selected ? "minmax(0, 0.9fr) minmax(0, 1.1fr)" : "1fr" }, gap: 2, minWidth: 0 }}>
        {(!isNarrow || !hasSelection) && <Stack spacing={1.25} component="section" aria-label="Feedback evidence ledger" sx={{ minWidth: 0 }}>
          {loading && <Typography role="status">Loading feedback…</Typography>}
          {!loading && items.length === 0 && <Alert severity="info">No feedback matches these filters.</Alert>}
          {items.length > 0 && <TableContainer
            component={Card}
            variant="outlined"
            role="region"
            aria-label="Scrollable feedback results"
            tabIndex={0}
            sx={{
              maxWidth: "100%",
              overflowX: "auto",
              "&:focus-visible": { outline: "3px solid", outlineColor: "primary.main", outlineOffset: 2 },
            }}
          >
            <Table size="small" aria-label="Feedback results"><TableHead><TableRow><TableCell>Source record</TableCell><TableCell>Type</TableCell><TableCell>Event time (UTC)</TableCell><TableCell>Product</TableCell><TableCell>Linkage</TableCell><TableCell>Classification</TableCell></TableRow></TableHead>
              <TableBody>{items.map((item) => <TableRow key={item.feedback_id} hover selected={routeState.feedbackId === item.feedback_id} aria-selected={routeState.feedbackId === item.feedback_id}>
                <TableCell><ActionButton ref={routeState.feedbackId === item.feedback_id || lastSelectedFeedbackId.current === item.feedback_id ? selectedButton : undefined} intent="secondary" aria-pressed={routeState.feedbackId === item.feedback_id} onClick={() => selectFeedback(item.feedback_id)} sx={{ px: tokens.space.sm, justifyContent: "flex-start" }}>{item.source_record_id}</ActionButton></TableCell>
                <TableCell>{statusLabel(item.source_type)}</TableCell><TableCell>{formatUtc(item.event_time_utc)}</TableCell>
                <TableCell><ActionButton intent="secondary" size="small" onClick={() => onProductOpen(item.product_id)}>{item.product_id}</ActionButton></TableCell>
                <TableCell><StatusBadge tone={statusTone(item.linkage_status)}>{statusLabel(item.linkage_status)}</StatusBadge></TableCell>
                <TableCell><StatusBadge tone={statusTone(item.classification?.status)}>{statusLabel(item.classification?.status)}</StatusBadge></TableCell>
              </TableRow>)}</TableBody>
            </Table>
          </TableContainer>}
          {!initialFeedbackIds && <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
            <Typography variant="body2" color="text.secondary">{totalItems} records · page {routeState.page} of {totalPages}</Typography>
            <Pagination count={totalPages} page={Math.min(routeState.page, totalPages)} onChange={(_, page) => updateRoute({ page, feedbackId: undefined })} color="primary" aria-label="Feedback pages" />
            <FormControl size="small" sx={{ minWidth: 120 }}><InputLabel id="feedback-page-size-label">Rows</InputLabel><Select labelId="feedback-page-size-label" label="Rows" value={routeState.page_size} onChange={(event) => updateRoute({ page: 1, page_size: Number(event.target.value), feedbackId: undefined })}>{[25, 50, 100].map((size) => <MenuItem key={size} value={size}>{size} rows</MenuItem>)}</Select></FormControl>
          </Stack>}
        </Stack>}
        {(!isNarrow || hasSelection) && <Box component="section" aria-label="Feedback detail" sx={{ minWidth: 0, p: 2, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "background.paper", maxHeight: isNarrow ? undefined : "calc(100vh - 230px)", overflowY: isNarrow ? "visible" : "auto" }}>
          {selected ? <Stack spacing={2} sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
            {isNarrow && <ActionButton intent="secondary" onClick={backToRecords} sx={{ alignSelf: "flex-start" }}>Back to records</ActionButton>}
            <Box><Typography component="h2" variant="h5" sx={{ overflowWrap: "anywhere" }}>Feedback {selected.source_record_id}</Typography><Typography variant="body2" color="text.secondary">{statusLabel(selected.source_type)} · {formatUtc(selected.event_time_utc)}</Typography></Box>
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}><Chip label={`Linkage: ${statusLabel(selected.linkage_status)}`} variant="outlined" /><Chip label={`Classification: ${statusLabel(selected.classification?.status)}`} variant="outlined" /></Stack>
            <Box><Typography component="h3" variant="subtitle1">Source record</Typography><Typography>{selected.source_label || "Source label not available"}</Typography><Typography variant="body2" color="text.secondary">Product {selected.product_id} · supplier {selected.supplier_id ?? selected.reported_supplier_id ?? "Not available"} · batch {selected.batch_id ?? selected.reported_batch_id ?? "Not available"}</Typography></Box>
            <Divider /><Box><Typography component="h3" variant="subtitle1">Original feedback</Typography><Box component="pre" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "inherit", m: 0, p: 1.5, bgcolor: tokens.surface.subtle, borderRadius: 1.5 }}>{selected.feedback_text}</Box></Box>
            {selected.classification ? <Box><Typography component="h3" variant="subtitle1">Classification evidence</Typography>{selected.classification.status === "NEEDS_REVIEW" && <Alert severity="warning" sx={{ my: 1 }}>Needs review — this result is not a confirmed no-defect outcome.</Alert>}<Stack spacing={0.5}><Typography>Status: {statusLabel(selected.classification.status)} · Provider: {providerLabel(selected.classification.classifier_provider)}</Typography><Typography>Taxonomy version: {selected.classification.taxonomy_version_id}</Typography><Typography>Labels: {selected.classification.labels.map((label) => label.display_name || label.category_name).join(", ") || "No definitive label"}</Typography><Typography>Evidence excerpt: {selected.classification.evidence_excerpt ?? "No definitive excerpt"}</Typography><Typography>Local ruleset: {selected.classification.local_ruleset_version ?? "Not available"}</Typography>{selected.classification.classifier_provider === "LOCAL_HYBRID" && <Typography>Model {selected.classification.model_id ?? "Not available"} · revision {selected.classification.model_revision ?? "Not available"} · reference library {selected.classification.local_reference_library_version ?? "Not available"} · threshold set {selected.classification.local_threshold_version ?? "Not available"}</Typography>}</Stack></Box> : <Alert severity="info">Unclassified for this provider and taxonomy. No matching classification attempt exists.</Alert>}
            {selected.linked_incident_ids?.length ? <Box><Typography component="h3" variant="subtitle1">Linked incidents</Typography>{selected.linked_incident_ids.map((incidentId) => <Typography key={incidentId}>{incidentId}</Typography>)}</Box> : null}
            <Divider /><Box><Typography component="h3" variant="subtitle1">Source lineage</Typography><Stack spacing={0.5}><Typography>Origin: {selected.lineage.record_origin} · ingestion job: {selected.lineage.ingestion_job_id ?? "Not available"}</Typography><Typography>Preview: {selected.lineage.preview_id ?? "Not available"} · row {selected.lineage.row_number ?? "Not available"}</Typography><Typography>File SHA-256: {selected.lineage.file_sha256 ?? "Not available"}</Typography>{selected.lineage.seed_manifest_ref && <Typography>Fixture manifest: {selected.lineage.seed_manifest_ref}</Typography>}<Typography>Ingested: {formatUtc(selected.lineage.ingested_at)}</Typography></Stack></Box>
            <ActionButton intent="secondary" sx={{ alignSelf: "flex-start" }} onClick={() => onProductOpen(selected.product_id)}>Open Product Intelligence</ActionButton>
          </Stack> : <Typography variant="body2" color="text.secondary">Select a source record to inspect its stored evidence and lineage.</Typography>}
        </Box>}
      </Box>
    </Stack>
  );
}
