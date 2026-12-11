import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { apiFetch } from "./api";
import { tokens } from "./theme/tokens";
import { ActionButton } from "./components/ui/ActionButton";
import { StatusBadge, type StatusTone } from "./components/ui/StatusBadge";
import { RefreshIcon, useAnnounce } from "./components/ui/AccessibilityFoundation";
import { DisabledControlReason } from "./components/ui/DisabledControlReason";
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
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
} from "@mui/material";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type DemoContext = {
  classifier_provider: "" | "OPENAI" | "LOCAL_DEMO" | "LOCAL_HYBRID";
  taxonomy_version_id: string;
};

export const DEMO_TAXONOMY_VERSION_ID = "tax_local_demo_apparel_v1";
const DEMO_TAXONOMY_LABEL = "Apparel quality taxonomy v1";

type Kpi = { value: number | null; unit: string; definition_status: string; numerator?: number | null; denominator?: number | null };
type DashboardSummary = {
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
type TrendPoint = {
  bucket_start_utc: string;
  bucket_end_utc: string;
  series_key: string | null;
  series_label: string | null;
  value: number;
  unit: string;
  coverage_state: string;
  linkage_status: string;
};
type TrendResponse = {
  metric: string;
  bucket: string;
  unit: string;
  timezone: string;
  applied_filters: { from_utc?: string | null; to_utc?: string | null };
  points: TrendPoint[];
};
type DemoTrend = {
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
type Product = {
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
type ProductPage = { items: Product[] };
type ProductDetail = {
  product: Product;
  associations: Array<{ supplier_id: string; supplier_name?: string | null; batch_id: string; linked_feedback_count: number }>;
  defect_breakdown: Array<{ category_name: string; display_name: string; distinct_feedback_count: number; linkage_pending_distinct_feedback_count: number }>;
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
  labels: Array<{ category_name: string; display_name: string | null; specific_issue_code: string | null }>;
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

type MetricField = { key: string; label: string; icon: string; helper: string };
const PRIMARY_METRICS: MetricField[] = [
  { key: "feedback_records_analyzed", label: "Feedback records analyzed", icon: "records", helper: "Eligible source records" },
  { key: "classification_coverage", label: "Classification coverage", icon: "coverage", helper: "Classified eligible records" },
  { key: "unique_defect_feedback_records", label: "Defect-bearing feedback", icon: "defects", helper: "Unique feedback records" },
  { key: "unclassified_feedback_records", label: "Unclassified feedback", icon: "unclassified", helper: "Selected taxonomy version" },
  { key: "return_records", label: "Return records", icon: "returns", helper: "Distinct return records" },
  { key: "returned_units", label: "Returned units", icon: "units", helper: "Units, not records" },
];
const SECONDARY_METRICS: Array<[string, string]> = [
  ["active_warnings", "Active warnings"],
  ["critical_warnings", "Critical warnings"],
  ["products_at_risk", "Products at risk"],
];

function displayKpi(metric: Kpi | undefined): string {
  if (!metric || metric.value === null) return "Unavailable";
  if (metric.unit === "fraction") return `${(metric.value * 100).toFixed(1)}%`;
  return new Intl.NumberFormat().format(metric.value);
}

function formatUtc(value: string | null | undefined): string {
  if (!value) return "Not available";
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : `${new Date(time).toISOString().replace("T", " ").replace(".000Z", " UTC").replace("Z", " UTC")}`;
}

function dayLabel(value: string): string {
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "short", day: "numeric" }).format(time);
}

function utcWindow(days: number) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  return { from_utc: start.toISOString(), to_utc: end.toISOString() };
}

function trendLabel(state: string): string {
  const labels: Record<string, string> = {
    PROVISIONAL_INCREASE: "Provisional increase",
    PROVISIONAL_DECREASE: "Provisional decrease",
    PROVISIONAL_NO_CHANGE: "Provisional no change",
    ZERO_BASELINE: "No prior complaints in the baseline window",
    INSUFFICIENT_COVERAGE: "Insufficient source coverage",
    INCOMPLETE_CLASSIFICATION: "Classification coverage is incomplete",
  };
  return labels[state] ?? "Trend status unavailable";
}

function coverageLabel(state: string): string {
  if (state === "COMPLETE" || state.startsWith("SUFFICIENT")) return "Complete";
  if (state === "INCOMPLETE" || state === "INSUFFICIENT") return "Incomplete";
  return "Unknown";
}

function statusColor(state: string): "success" | "warning" | "default" {
  return state === "COMPLETE" || state.startsWith("SUFFICIENT") ? "success" : state === "INCOMPLETE" || state === "INSUFFICIENT" ? "warning" : "default";
}

function KpiGlyph({ name }: { name: string }) {
  const shapes: Record<string, ReactNode> = {
    records: <><path d="M7 4h10l3 3v13H7z" /><path d="M17 4v4h4M10 12h7M10 16h7" /></>,
    coverage: <><circle cx="12" cy="12" r="9" /><path d="m7.5 12 3 3 6-6" /></>,
    defects: <><path d="M12 3 3 20h18L12 3Z" /><path d="M12 9v5m0 3h.01" /></>,
    unclassified: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9a2.5 2.5 0 1 1 4.7 1.1c-.7 1.1-2.3 1.3-2.3 3M12 17h.01" /></>,
    returns: <><path d="M4 7h13a3 3 0 0 1 3 3v2" /><path d="m8 3-4 4 4 4M20 17H7a3 3 0 0 1-3-3v-2" /><path d="m16 21 4-4-4-4" /></>,
    units: <><path d="m12 3 8 4v10l-8 4-8-4V7l8-4Z" /><path d="m4.5 7.3 7.5 4 7.5-4M12 11.5V21" /></>,
  };
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{shapes[name] ?? shapes.records}</svg>;
}

function MetricCard({ field, metric }: { field: MetricField; metric: Kpi | undefined }) {
  const helper = field.key === "classification_coverage" && metric?.numerator !== undefined && metric.denominator !== undefined
    ? `${new Intl.NumberFormat().format(metric.numerator ?? 0)} of ${new Intl.NumberFormat().format(metric.denominator ?? 0)} eligible records`
    : field.helper;
  return (
    <Card variant="outlined" sx={{ minHeight: 150 }}>
      <CardContent sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <Typography color="text.secondary" variant="body2" sx={{ fontWeight: 600 }}>{field.label}</Typography>
          <Box sx={{ width: 38, height: 38, borderRadius: 2, display: "grid", placeItems: "center", color: "text.secondary", bgcolor: "background.default", flexShrink: 0 }}><KpiGlyph name={field.icon} /></Box>
        </Stack>
        <Typography component="p" variant="h4" sx={{ mt: 1.25, fontSize: { xs: 25, md: 29 } }}>{displayKpi(metric)}</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ mt: "auto", pt: 0.5 }}>{metric?.unit === "fraction" ? helper : metric?.unit?.replaceAll("_", " ") ?? field.helper}</Typography>
      </CardContent>
    </Card>
  );
}

function ChartTable({ title, headers, rows }: { title: string; headers: string[]; rows: string[][] }) {
  return (
    <details>
      <summary style={{ cursor: "pointer", color: tokens.text.secondary, fontSize: 12, marginTop: 10 }}>View accessible data table</summary>
      <TableContainer sx={{ mt: 1, maxHeight: 190 }}>
        <Table size="small" aria-label={`${title} data table`}>
          <TableHead><TableRow>{headers.map((header) => <TableCell key={header}>{header}</TableCell>)}</TableRow></TableHead>
          <TableBody>{rows.map((row, index) => <TableRow key={`${title}-${index}`}>{row.map((cell, cellIndex) => <TableCell key={`${index}-${cellIndex}`}>{cell}</TableCell>)}</TableRow>)}</TableBody>
        </Table>
      </TableContainer>
    </details>
  );
}

function ChartCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <Card variant="outlined"><CardContent><Stack spacing={1.5}><Box><Typography component="h2" variant="h6">{title}</Typography><Typography variant="body2" color="text.secondary">{description}</Typography></Box>{children}</Stack></CardContent></Card>;
}

function complaintRows(points: TrendPoint[]) {
  const map = new Map<string, { start: string; end: string; count: number; coverage: string }>();
  for (const point of points) {
    const current = map.get(point.bucket_start_utc) ?? { start: point.bucket_start_utc, end: point.bucket_end_utc, count: 0, coverage: point.coverage_state };
    current.count += point.value;
    if (point.coverage_state !== "SUFFICIENT_NONZERO" && point.coverage_state !== "SUFFICIENT_ZERO") current.coverage = point.coverage_state;
    map.set(point.bucket_start_utc, current);
  }
  return [...map.values()].sort((left, right) => left.start.localeCompare(right.start)).map((row) => ({ ...row, day: dayLabel(row.start) }));
}

function categoryRows(points: TrendPoint[]) {
  const map = new Map<string, number>();
  for (const point of points) {
    if (point.series_key) map.set(point.series_label || point.series_key, (map.get(point.series_label || point.series_key) ?? 0) + point.value);
  }
  return [...map.entries()].map(([category, count]) => ({ category, count })).sort((left, right) => right.count - left.count);
}

type InsightContext = { feedback: FeedbackDetail[]; product: ProductDetail | null };

export function OverviewDashboard({ context, onExploreFeedback }: { context: DemoContext; onExploreFeedback: (productId?: string, feedbackIds?: string[]) => void }) {
  const announce = useAnnounce();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [trend, setTrend] = useState<DemoTrend | null>(null);
  const [complaints, setComplaints] = useState<TrendResponse | null>(null);
  const [categories, setCategories] = useState<TrendResponse | null>(null);
  const [topProducts, setTopProducts] = useState<ProductPage | null>(null);
  const [insightContext, setInsightContext] = useState<InsightContext>({ feedback: [], product: null });
  const [insightDetailError, setInsightDetailError] = useState("");
  const [error, setError] = useState("");
  const [trendError, setTrendError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState("");
  const refreshingRef = useRef(false);
  const hasSummaryRef = useRef(false);
  const enabled = contextReady(context);

  const refresh = useCallback(async (announceResult = false) => {
    if (!enabled || refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setLoading(!hasSummaryRef.current);
    setError("");
    setTrendError("");
    const common = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
    const range = utcWindow(30);
    const rangeParams = () => new URLSearchParams({ ...Object.fromEntries(common), bucket: "day", ...range });
    const summaryResult = getJson<DashboardSummary>(`/dashboard/summary?${common.toString()}`);
    const trendParams = new URLSearchParams({ ...Object.fromEntries(common), as_of_utc: new Date().toISOString() });
    const provisionalTrend = context.classifier_provider === "LOCAL_DEMO"
      ? getJson<DemoTrend>(`/dashboard/provisional-demo-trends?${trendParams.toString()}`)
      : Promise.resolve(null);
    const [nextSummary, nextTrend, nextComplaints, nextCategories, nextProducts] = await Promise.allSettled([
      summaryResult,
      provisionalTrend,
      getJson<TrendResponse>(`/dashboard/trends?${new URLSearchParams({ ...Object.fromEntries(rangeParams()), metric: "defect_complaints" }).toString()}`),
      getJson<TrendResponse>(`/dashboard/trends?${new URLSearchParams({ ...Object.fromEntries(rangeParams()), metric: "defect_category_breakdown" }).toString()}`),
      getJson<ProductPage>(`/products?${new URLSearchParams({ ...Object.fromEntries(common), ...range, page_size: "5", sort_by: "defect_feedback_count", sort_order: "desc" }).toString()}`),
    ]);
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
      setTrendError(nextTrend.status === "rejected" ? "Emerging insights are unavailable right now." : chartsUnavailable ? "Some visualizations are unavailable right now." : "");
      if (announceResult) announce(chartsUnavailable ? "Dashboard refreshed. Some visualizations are unavailable." : "Dashboard refreshed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dashboard data could not be loaded.");
      if (announceResult) announce("Dashboard could not be refreshed. See the error message.");
    } finally {
      setLoading(false);
      setRefreshing(false);
      refreshingRef.current = false;
    }
  }, [announce, context.classifier_provider, context.taxonomy_version_id, enabled]);

  useEffect(() => {
    setSummary(null);
    setTrend(null);
    setComplaints(null);
    setCategories(null);
    setTopProducts(null);
    setInsightContext({ feedback: [], product: null });
    setError("");
    setTrendError("");
    setInsightDetailError("");
    hasSummaryRef.current = false;
    if (!enabled) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(timer);
  }, [context.classifier_provider, context.taxonomy_version_id, enabled, refresh]);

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
          const params = new URLSearchParams({ classifier_provider: context.classifier_provider });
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
  const complaintData = complaints ? complaintRows(complaints.points) : [];
  const categoryData = categories ? categoryRows(categories.points) : [];
  const productData = (topProducts?.items ?? []).filter((product) => product.defect_feedback_count > 0).map((product) => ({
    product: product.name || product.product_id,
    product_id: product.product_id,
    count: product.defect_feedback_count,
  }));
  const insightLabels = [...new Map(insightContext.feedback.flatMap((item) => item.classification?.labels ?? []).map((label) => {
    const name = label.display_name || label.specific_issue_code || label.category_name;
    return [`${label.category_name}/${name}`, { category: label.category_name, name }];
  })).values()];
  const supplierBatch = insightContext.feedback.map((item) => ({
    supplier: item.supplier_id ?? item.reported_supplier_id,
    batch: item.batch_id ?? item.reported_batch_id,
    linkage: item.linkage_status,
  }));
  const observedWindow = trend ? `${formatUtc(trend.observed_start_utc)} – ${formatUtc(trend.observed_end_utc)}` : "";
  const baselineWindow = trend ? `${formatUtc(trend.baseline_start_utc)} – ${formatUtc(trend.baseline_end_utc)}` : "";
  const showBaselineChart = trend?.normalized_baseline_7d_count !== null
    && trend?.normalized_baseline_7d_count !== undefined
    && trend.source_coverage_state === "COMPLETE"
    && trend.classification_coverage_state === "COMPLETE";
  const baselineData = trend && showBaselineChart ? [
    { period: "Observed · 7 days", count: trend.observed_defect_feedback_count },
    { period: "Normalized baseline · 7 days", count: trend.normalized_baseline_7d_count as number },
  ] : [];

  return (
    <Stack spacing={2.5}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
        <Box>
          <Typography variant="body1" sx={{ fontWeight: 600 }}>Quality Overview</Typography>
          <Typography variant="body2" color="text.secondary">Stored feedback and classification results for the selected taxonomy.</Typography>
        </Box>
        <ActionButton intent="tertiary" startIcon={<RefreshIcon />} onClick={() => void refresh(true)} disabled={refreshing} disabledReason="The dashboard is refreshing." aria-label="Refresh dashboard">
          {refreshing ? "Refreshing…" : "Refresh"}
        </ActionButton>
      </Stack>
      {error && <Alert role="alert" severity="error">{error}</Alert>}
      {loading && !summary && <Typography role="status">Loading dashboard data…</Typography>}
      {summary && <>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))", xl: "repeat(6, minmax(0, 1fr))" }, gap: 1.5 }}>
          {PRIMARY_METRICS.map((field) => <MetricCard key={field.key} field={field} metric={summary.kpis[field.key]} />)}
        </Box>
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={1.25}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Typography component="h2" variant="h6">Operational status</Typography><Chip size="small" label="Production warning metrics pending" color="warning" variant="outlined" /></Stack>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 1.25 }}>
                {SECONDARY_METRICS.map(([key, label]) => <Box key={key} sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: tokens.surface.subtle }}>
                  <Typography variant="body2" color="text.secondary">{label}</Typography>
                  <Typography sx={{ fontWeight: 650, mt: 0.5 }}>{summary.kpis[key]?.definition_status === "PENDING_DEFINITION" ? "Definition pending" : displayKpi(summary.kpis[key])}</Typography>
                  <Typography variant="caption" color="text.secondary">No numeric value is defined.</Typography>
                </Box>)}
              </Box>
              <Divider />
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 1.25 }}>
                <Typography variant="body2">Coverage status: <strong>{coverageLabel(summary.freshness.coverage_status)}</strong> · {summary.freshness.windows_awaiting_coverage} windows awaiting coverage</Typography>
                <Typography variant="body2">Processing: {summary.freshness.queued_jobs} queued · {summary.freshness.running_jobs} running · {summary.freshness.failed_jobs} failed</Typography>
                <Typography variant="body2">Last successful import: {formatUtc(summary.freshness.last_successful_import_at)}</Typography>
                <Typography variant="body2">Last successful classification: {formatUtc(summary.freshness.last_successful_classification_at)}</Typography>
                <Typography variant="body2">Last detection recomputation: {formatUtc(summary.freshness.last_detection_recomputation_at)}</Typography>
                <Typography variant="body2" color={summary.freshness.stale ? "warning.dark" : "text.secondary"}>{summary.freshness.stale ? "Processing work is pending or failed." : "No queued, running, or failed processing work."}</Typography>
              </Box>
            </Stack>
          </CardContent>
        </Card>
      </>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
        <ChartCard title="Complaint trends" description="Defect-bearing feedback · daily UTC buckets over the last 30 days.">
          {complaints && complaintData.length > 0 ? <>
            {complaintData.some((point) => !point.coverage.startsWith("SUFFICIENT")) && <Alert severity="warning">Coverage is {coverageLabel(complaintData.find((point) => !point.coverage.startsWith("SUFFICIENT"))?.coverage ?? "UNKNOWN").toLowerCase()}; chart values reflect stored records and may be incomplete. They do not indicate risk.</Alert>}
            <Box sx={{ width: "100%", height: 270, minWidth: 0 }} role="img" aria-label="Daily defect-bearing feedback counts over the last 30 days in UTC">
              <ResponsiveContainer width="100%" height="100%"><LineChart data={complaintData} margin={{ top: 8, right: 16, left: 6, bottom: 22 }}>
                <CartesianGrid stroke={tokens.chart.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} label={{ value: "Event date (UTC)", position: "insideBottom", offset: -14, fontSize: 11 }} />
                <YAxis allowDecimals={false} width={45} label={{ value: "Feedback records", angle: -90, position: "insideLeft", fontSize: 11 }} />
                <Tooltip formatter={(value) => [value, "Feedback records"]} />
                <Line type="monotone" dataKey="count" name="Stored defect feedback" stroke={tokens.chart.primary} strokeWidth={2.5} dot={{ r: 2.5 }} activeDot={{ r: 5 }} />
              </LineChart></ResponsiveContainer>
            </Box>
            <ChartTable title="Complaint trends" headers={["UTC bucket start", "Defect feedback records", "Coverage"]} rows={complaintData.map((row) => [row.start, String(row.count), coverageLabel(row.coverage)])} />
          </> : <Alert severity="info">Complaint trend visualization is unavailable for this selection.</Alert>}
          {complaints && <Typography variant="caption" color="text.secondary">Window: {formatUtc(complaints.applied_filters.from_utc)} through {formatUtc(complaints.applied_filters.to_utc)} (end exclusive) · unit: {complaints.unit.replaceAll("_", " ")}</Typography>}
        </ChartCard>
        <ChartCard title="Defect category breakdown" description="Unique feedback records by API-returned category code · same 30-day UTC window.">
          {categories && categoryData.length > 0 ? <>
            <Box sx={{ width: "100%", height: 270, minWidth: 0 }} role="img" aria-label="Defect-bearing feedback by returned category code">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={categoryData} layout="vertical" margin={{ top: 4, right: 16, left: 30, bottom: 6 }}>
                <CartesianGrid stroke={tokens.chart.grid} strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} label={{ value: "Feedback records", position: "insideBottom", offset: -2, fontSize: 11 }} />
                <YAxis type="category" dataKey="category" width={105} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value) => [value, "Feedback records"]} />
                <Bar dataKey="count" name="Defect feedback" fill={tokens.chart.primary} radius={[0, 5, 5, 0]} />
              </BarChart></ResponsiveContainer>
            </Box>
            <ChartTable title="Defect category breakdown" headers={["Category code", "Feedback records"]} rows={categoryData.map((row) => [row.category, String(row.count)])} />
          </> : <Alert severity="info">No category breakdown is available for this selection.</Alert>}
        </ChartCard>
        <ChartCard title="Top affected products" description="Defect-bearing feedback records · sorted by the backend for the same 30-day window.">
          {productData.length > 0 ? <>
            <Box sx={{ width: "100%", height: 270, minWidth: 0 }} role="img" aria-label="Top affected products by defect-bearing feedback records">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={productData} layout="vertical" margin={{ top: 4, right: 16, left: 30, bottom: 6 }}>
                <CartesianGrid stroke={tokens.chart.grid} strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} label={{ value: "Feedback records", position: "insideBottom", offset: -2, fontSize: 11 }} />
                <YAxis type="category" dataKey="product" width={115} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value) => [value, "Feedback records"]} />
                <Bar dataKey="count" name="Defect feedback" fill={tokens.chart.primary} radius={[0, 5, 5, 0]} />
              </BarChart></ResponsiveContainer>
            </Box>
            <ChartTable title="Top affected products" headers={["Product", "Product ID", "Feedback records"]} rows={productData.map((row) => [row.product, row.product_id, String(row.count)])} />
          </> : <Alert severity="info">No affected products were returned for this time window.</Alert>}
        </ChartCard>
        <ChartCard title="Data window" description="UTC window used for complaint, category, and product visualizations.">
          <Stack spacing={1}>
            <Typography variant="body2"><strong>Start:</strong> {complaints ? formatUtc(complaints.applied_filters.from_utc) : "Unavailable"}</Typography>
            <Typography variant="body2"><strong>End:</strong> {complaints ? formatUtc(complaints.applied_filters.to_utc) : "Unavailable"} (exclusive)</Typography>
            <Typography variant="body2"><strong>Bucket:</strong> Daily · UTC</Typography>
            <Typography variant="body2"><strong>Provider:</strong> {providerLabel(context.classifier_provider)}</Typography>
            <Typography variant="body2"><strong>Taxonomy:</strong> {context.taxonomy_version_id}</Typography>
            <Typography variant="caption" color="text.secondary">No rate or missing value is derived in the browser. Incomplete or unknown coverage stays visible on each visualization.</Typography>
          </Stack>
        </ChartCard>
      </Box>
      {(trendError || insightDetailError) && <Alert severity="warning">{trendError || insightDetailError}</Alert>}
      {trend && <Card variant="outlined">
        <CardContent>
          <Stack spacing={2}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
              <Box><Typography component="h2" variant="h5">Emerging Defect Insights</Typography><Typography variant="body2" color="text.secondary">Read-only local trend evidence from synthetic source data.</Typography></Box>
              <Stack direction="row" spacing={1}><Chip label="Provisional" color="warning" variant="outlined" /><Chip size="small" label={trendLabel(trend.trend_state)} /></Stack>
            </Stack>
            <Alert severity="warning">Provisional comparison only. It does not assign severity or risk, activate production detection, create incidents, or send notifications.</Alert>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, gap: 1.5 }}>
              <Box sx={{ p: 1.75, bgcolor: tokens.surface.subtle, borderRadius: 2 }}>
                <Typography variant="overline" color="text.secondary">Product</Typography>
                <Typography sx={{ fontWeight: 650 }}>{insightContext.product?.product.name || insightContext.feedback[0]?.product_id || "Not available"}</Typography>
                <Typography variant="body2" color="text.secondary">{insightContext.product?.product.category || "Category not available"}</Typography>
                {insightLabels.length > 0 ? <Typography variant="body2" sx={{ mt: 1 }}>Defect category and issue: {insightLabels.map((item) => `${item.category} / ${item.name}`).join(" · ")}</Typography> : <Typography variant="body2" sx={{ mt: 1 }} color="text.secondary">Defect category and issue not available from contributing records.</Typography>}
              </Box>
              <Box sx={{ p: 1.75, bgcolor: tokens.surface.subtle, borderRadius: 2 }}>
                <Typography variant="overline" color="text.secondary">Supplier and batch</Typography>
                {supplierBatch.length > 0 ? supplierBatch.map((item, index) => {
                  const association = insightContext.product?.associations.find((row) => row.supplier_id === item.supplier && row.batch_id === item.batch);
                  const supplier = association?.supplier_name || item.supplier || "Not available";
                  const batch = item.batch || "Not available";
                  return <Typography key={`${item.supplier}-${item.batch}-${index}`} variant="body2">{supplier} · batch {batch}{item.linkage === "LINKAGE_PENDING" ? " · reported linkage pending" : ""}</Typography>;
                }) : <Typography variant="body2" color="text.secondary">Supplier and batch details not available.</Typography>}
                <Typography variant="body2" sx={{ mt: 1 }}>Local ruleset: {trend.local_ruleset_version}</Typography>
              </Box>
            </Box>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" }, gap: 1.25 }}>
              <Box sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}><Typography variant="caption" color="text.secondary">Observation · 7 days</Typography><Typography variant="h5">{trend.observed_defect_feedback_count}</Typography><Typography variant="caption">{observedWindow}</Typography></Box>
              <Box sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}><Typography variant="caption" color="text.secondary">Baseline · preceding 28 days</Typography><Typography variant="h5">{trend.baseline_defect_feedback_count}</Typography><Typography variant="caption">{baselineWindow}</Typography></Box>
              <Box sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}><Typography variant="caption" color="text.secondary">Normalized baseline · 7 days</Typography><Typography variant="h5">{trend.normalized_baseline_7d_count === null ? "Unavailable" : trend.normalized_baseline_7d_count}</Typography><Typography variant="caption">Contributing feedback: {trend.feedback_ids.length}</Typography></Box>
            </Box>
            <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <Chip label={`Source coverage: ${coverageLabel(trend.source_coverage_state)}`} color={statusColor(trend.source_coverage_state)} variant="outlined" />
              <Chip label={`Classification coverage: ${coverageLabel(trend.classification_coverage_state)}`} color={statusColor(trend.classification_coverage_state)} variant="outlined" />
              <Typography variant="caption" color="text.secondary">Local Classification Engine · as of {formatUtc(trend.as_of_utc)}</Typography>
            </Stack>
            {showBaselineChart ? <>
              <Box sx={{ width: "100%", height: 230, minWidth: 0 }} role="img" aria-label="Observed seven-day defect feedback compared with normalized seven-day baseline">
                <ResponsiveContainer width="100%" height="100%"><BarChart data={baselineData} margin={{ top: 8, right: 16, left: 8, bottom: 28 }}>
                  <CartesianGrid stroke={tokens.chart.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} label={{ value: "Feedback records", angle: -90, position: "insideLeft", fontSize: 11 }} />
                  <Tooltip formatter={(value) => [value, "Feedback records"]} />
                  <Bar dataKey="count" name="Defect feedback" fill={tokens.chart.primary} radius={[5, 5, 0, 0]} />
                </BarChart></ResponsiveContainer>
              </Box>
              <ChartTable title="Observation and baseline" headers={["Window", "Defect feedback records"]} rows={baselineData.map((row) => [row.period, String(row.count)])} />
            </> : <Alert severity="warning">Baseline comparison is unavailable because source or classification coverage is incomplete or unknown. Counts remain visible; no ratio is shown.</Alert>}
            <ActionButton intent="secondary" onClick={() => onExploreFeedback(insightContext.feedback[0]?.product_id, trend.feedback_ids)} disabled={!trend.feedback_ids.length} disabledReason="No contributing feedback is available for this insight.">
              View contributing feedback ({trend.feedback_ids.length})
            </ActionButton>
          </Stack>
        </CardContent>
      </Card>}
      {summary && <Typography variant="caption" color="text.secondary">Updated from stored records at {formatUtc(refreshedAt || summary.generated_at)} · automatic refresh every 30 seconds.</Typography>}
    </Stack>
  );
}

export function ProductExplorer({ context, initialProductId, onExploreFeedback }: { context: DemoContext; initialProductId?: string; onExploreFeedback: (productId?: string, batchId?: string) => void }) {
  const announce = useAnnounce();
  const [products, setProducts] = useState<Product[]>([]);
  const [selected, setSelected] = useState<ProductDetail | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const enabled = contextReady(context);

  const loadProducts = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id, page_size: "50", sort_by: "defect_feedback_count", sort_order: "desc" });
      if (query.trim()) params.set("q", query.trim());
      const result = await getJson<{ items: Product[] }>(`/products?${params.toString()}`);
      setProducts(result.items);
      announce(`Search complete. ${result.items.length} ${result.items.length === 1 ? "product" : "products"} found.`);
      if (initialProductId) {
        const detailParams = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
        const detail = await getJson<ProductDetail>(`/products/${encodeURIComponent(initialProductId)}?${detailParams.toString()}`);
        setSelected(detail);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Products could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [announce, context.classifier_provider, context.taxonomy_version_id, enabled, initialProductId, query]);

  useEffect(() => {
    setSelected(null);
    if (enabled) void loadProducts();
  }, [enabled, loadProducts]);

  async function selectProduct(product: Product) {
    setError("");
    try {
      const params = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
      const detail = await getJson<ProductDetail>(`/products/${encodeURIComponent(product.product_id)}?${params.toString()}`);
      setSelected(detail);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Product detail could not be loaded.");
    }
  }

  if (!enabled) return <ContextPrompt />;
  const breakdown = selected?.defect_breakdown ?? [];
  return (
    <Stack spacing={2.5}>
      <Typography variant="body2" color="text.secondary">Product quality counts separate fully linked feedback from records with pending supplier or batch linkage.</Typography>
      <Card variant="outlined"><CardContent>
        <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1.25} onSubmit={(event: FormEvent) => { event.preventDefault(); if (!loading) void loadProducts(); }}>
          <TextField label="Search products" value={query} onChange={(event) => setQuery(event.target.value)} size="small" fullWidth />
          <ActionButton type="submit" intent="primary" disabled={loading} disabledReason="Wait for the current product search to finish." sx={{ minWidth: { xs: "100%", sm: "auto" } }}>Search products</ActionButton>
        </Stack>
      </CardContent></Card>
      {error && <Alert role="alert" severity="error">{error}</Alert>}
      {loading && <Typography role="status">Loading products…</Typography>}
      {!loading && products.length === 0 && <Alert severity="info">No products match this provider and taxonomy context.</Alert>}
      {products.length > 0 && (
        <TableContainer component={Card} variant="outlined">
          <Table size="small" aria-label="Product list">
            <TableHead><TableRow><TableCell>Product</TableCell><TableCell>Category</TableCell><TableCell>Linked defects</TableCell><TableCell>Pending-link defects</TableCell><TableCell>Returns</TableCell></TableRow></TableHead>
            <TableBody>{products.map((product) => (
              <TableRow key={product.product_id} hover>
                <TableCell><ActionButton intent="secondary" onClick={() => void selectProduct(product)} sx={{ px: 0, justifyContent: "flex-start" }}>{product.name || product.product_id}</ActionButton><Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{product.product_id}</Typography></TableCell>
                <TableCell>{product.category ?? "Not available"}</TableCell>
                <TableCell><Chip size="small" label={product.defect_feedback_count} color="primary" variant="outlined" /></TableCell>
                <TableCell><Chip size="small" label={product.linkage_pending_defect_feedback_count} color="warning" variant="outlined" /></TableCell>
                <TableCell>{product.return_record_count} linked · {product.linkage_pending_return_record_count} pending linkage</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        </TableContainer>
      )}
      {selected && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
                <Box><Typography component="h2" variant="h5">{selected.product.name || selected.product.product_id}</Typography><Typography variant="body2" color="text.secondary">{selected.product.category || "Category not available"} · {selected.product.product_id}</Typography></Box>
                <ActionButton intent="primary" onClick={() => onExploreFeedback(selected.product.product_id)}>Investigate feedback</ActionButton>
              </Stack>
              <Typography variant="body2" color="text.secondary">{providerLabel(selected.product.classifier_provider)} · taxonomy {selected.product.taxonomy_version_id}</Typography>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(4, minmax(0, 1fr))" }, gap: 1.25 }}>
                {[
                  ["Linked defect feedback", selected.product.defect_feedback_count],
                  ["Unclassified feedback", selected.product.unclassified_feedback_count],
                  ["Pending-link defects", selected.product.linkage_pending_defect_feedback_count],
                  ["Pending-link unclassified", selected.product.linkage_pending_unclassified_feedback_count],
                ].map(([label, value]) => <Box key={String(label)} sx={{ p: 1.5, bgcolor: tokens.surface.subtle, borderRadius: 2 }}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography variant="h5">{value}</Typography></Box>)}
              </Box>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.25fr) minmax(260px, .75fr)" }, gap: 2 }}>
                <Box>
                  <Typography component="h3" variant="h6" sx={{ mb: 1 }}>Defect category and issue breakdown</Typography>
                  {breakdown.length > 0 ? <>
                    <Box sx={{ width: "100%", height: Math.max(170, Math.min(310, breakdown.length * 44)), minWidth: 0 }} role="img" aria-label="Linked and pending-link defect counts by issue">
                      <ResponsiveContainer width="100%" height="100%"><BarChart data={breakdown} layout="vertical" margin={{ top: 4, right: 12, left: 32, bottom: 4 }}>
                        <CartesianGrid stroke={tokens.chart.grid} strokeDasharray="3 3" horizontal={false} />
                        <XAxis type="number" allowDecimals={false} />
                        <YAxis type="category" dataKey="display_name" width={120} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(value) => [value, "Feedback records"]} />
                        <Bar dataKey="distinct_feedback_count" name="Linked" fill={tokens.chart.primary} radius={[0, 4, 4, 0]} />
                        <Bar dataKey="linkage_pending_distinct_feedback_count" name="Linkage pending" fill={tokens.chart.secondary} radius={[0, 4, 4, 0]} />
                      </BarChart></ResponsiveContainer>
                    </Box>
                    <ChartTable title="Product defect breakdown" headers={["Category / issue", "Linked", "Linkage pending"]} rows={breakdown.map((row) => [`${row.category_name} / ${row.display_name}`, String(row.distinct_feedback_count), String(row.linkage_pending_distinct_feedback_count)])} />
                  </> : <Alert severity="info">No defect category or issue breakdown is available.</Alert>}
                </Box>
                <Box>
                  <Typography component="h3" variant="h6" sx={{ mb: 1 }}>Supplier and batch associations</Typography>
                  {selected.associations.length > 0 ? <Stack spacing={1}>{selected.associations.map((row) => <Box key={`${row.supplier_id}-${row.batch_id}`} sx={{ p: 1.5, bgcolor: tokens.surface.subtle, borderRadius: 2 }}><Typography sx={{ fontWeight: 600 }}>{row.supplier_name || row.supplier_id}</Typography><Typography variant="body2" color="text.secondary">Batch {row.batch_id}</Typography><Typography variant="caption">{row.linked_feedback_count} linked feedback records</Typography></Box>)}</Stack> : <Typography variant="body2" color="text.secondary">No linked supplier and batch associations are available.</Typography>}
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: "block" }}>Pending-link records remain separate and are not attributed to a supplier or batch.</Typography>
                </Box>
              </Box>
            </Stack>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}

export function FeedbackExplorer({ context, initialProductId, initialFeedbackIds, onProductOpen }: { context: DemoContext; initialProductId?: string; initialFeedbackIds?: string[]; onProductOpen: (productId: string) => void }) {
  const announce = useAnnounce();
  const [query, setQuery] = useState("");
  const [sourceType, setSourceType] = useState("");
  const [items, setItems] = useState<FeedbackRow[]>([]);
  const [selected, setSelected] = useState<FeedbackDetail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const enabled = contextReady(context);

  const loadItems = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError("");
    try {
      if (initialFeedbackIds !== undefined) {
        const params = new URLSearchParams({ classifier_provider: context.classifier_provider });
        const details = await Promise.all(initialFeedbackIds.map((feedbackId) =>
          getJson<FeedbackDetail>(`/feedback/${encodeURIComponent(feedbackId)}?${params.toString()}`),
        ));
        const contextMismatch = details.some((detail) =>
          detail.classification?.classifier_provider !== context.classifier_provider
          || detail.classification?.taxonomy_version_id !== context.taxonomy_version_id,
        );
        if (contextMismatch) throw new Error("A contributing record is unavailable in the selected provider and taxonomy context.");
        setItems(details);
        return;
      }
      const params = new URLSearchParams({ classifier_provider: context.classifier_provider, page_size: "50", sort_by: "event_time_utc", sort_order: "desc" });
      if (query.trim()) params.set("q", query.trim());
      if (sourceType) params.set("source_type", sourceType);
      if (initialProductId) params.set("product_id", initialProductId);
      const result = await getJson<{ items: FeedbackRow[] }>(`/feedback?${params.toString()}`);
      setItems(result.items);
      announce(`Search complete. ${result.items.length} feedback ${result.items.length === 1 ? "record" : "records"} found.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Feedback could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [announce, context.classifier_provider, context.taxonomy_version_id, enabled, initialFeedbackIds, initialProductId, query, sourceType]);

  useEffect(() => {
    setSelected(null);
    if (enabled) void loadItems();
  }, [enabled, loadItems]);

  async function selectFeedback(feedbackId: string) {
    setError("");
    try {
      const params = new URLSearchParams({ classifier_provider: context.classifier_provider });
      const detail = await getJson<FeedbackDetail>(`/feedback/${encodeURIComponent(feedbackId)}?${params.toString()}`);
      setSelected(detail);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Feedback detail could not be loaded.");
    }
  }

  if (!enabled) return <ContextPrompt />;
  return (
    <Stack spacing={2.5}>
      <Typography variant="body2" color="text.secondary">Search reviews and returns, then inspect stored classification evidence and source lineage.</Typography>
      {initialProductId && <Chip label={`Product ${initialProductId}`} sx={{ alignSelf: "flex-start" }} />}
      {initialFeedbackIds !== undefined ? (
        <Typography color="text.secondary">
          Exact contributing records ({initialFeedbackIds.length}) · {providerLabel(context.classifier_provider)} · taxonomy {context.taxonomy_version_id}
        </Typography>
      ) : (
        <Card variant="outlined"><CardContent>
          <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1.25} onSubmit={(event: FormEvent) => { event.preventDefault(); if (!loading) void loadItems(); }}>
            <TextField label="Search source ID or feedback" value={query} onChange={(event) => setQuery(event.target.value)} size="small" fullWidth />
            <FormControl size="small" sx={{ minWidth: { xs: "100%", sm: 180 } }}>
              <InputLabel id="feedback-source-type-label">Source type</InputLabel>
              <Select labelId="feedback-source-type-label" label="Source type" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
                <MenuItem value="">All source types</MenuItem><MenuItem value="REVIEW">Reviews</MenuItem><MenuItem value="RETURN">Returns</MenuItem>
              </Select>
            </FormControl>
            <ActionButton type="submit" intent="primary" disabled={loading} disabledReason="Wait for the current feedback search to finish." sx={{ minWidth: { xs: "100%", sm: "auto" } }}>Search feedback</ActionButton>
          </Stack>
        </CardContent></Card>
      )}
      {error && <Alert role="alert" severity="error">{error}</Alert>}
      {loading && <Typography role="status">Loading feedback…</Typography>}
      {!loading && items.length === 0 && <Alert severity="info">No feedback matches these filters.</Alert>}
      {items.length > 0 && (
        <TableContainer component={Card} variant="outlined">
          <Table size="small" aria-label="Feedback results">
            <TableHead><TableRow><TableCell>Source record</TableCell><TableCell>Type</TableCell><TableCell>Event time (UTC)</TableCell><TableCell>Product</TableCell><TableCell>Linkage</TableCell><TableCell>Classification</TableCell></TableRow></TableHead>
            <TableBody>{items.map((item) => (
              <TableRow key={item.feedback_id} hover>
                <TableCell><ActionButton intent="secondary" onClick={() => void selectFeedback(item.feedback_id)} sx={{ px: 0, justifyContent: "flex-start" }}>{item.source_record_id}</ActionButton></TableCell>
                <TableCell><Chip size="small" label={statusLabel(item.source_type)} variant="outlined" /></TableCell>
                <TableCell>{formatUtc(item.event_time_utc)}</TableCell>
                <TableCell><ActionButton intent="secondary" size="small" onClick={() => onProductOpen(item.product_id)}>{item.product_id}</ActionButton></TableCell>
                <TableCell><StatusBadge tone={statusTone(item.linkage_status)}>{statusLabel(item.linkage_status)}</StatusBadge></TableCell>
                <TableCell><StatusBadge tone={statusTone(item.classification?.status)}>{statusLabel(item.classification?.status)}</StatusBadge></TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        </TableContainer>
      )}
      {selected && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
                <Box><Typography component="h2" variant="h5">Feedback {selected.source_record_id}</Typography><Typography variant="body2" color="text.secondary">{statusLabel(selected.source_type)} · {formatUtc(selected.event_time_utc)}</Typography></Box>
                <Chip label={statusLabel(selected.linkage_status)} color={selected.linkage_status === "LINKAGE_PENDING" ? "warning" : "success"} variant="outlined" />
              </Stack>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, gap: 1.25 }}>
                <Box sx={{ p: 1.5, bgcolor: tokens.surface.subtle, borderRadius: 2 }}><Typography variant="overline" color="text.secondary">Product</Typography><Typography>{selected.product_id}</Typography><Typography variant="body2" color="text.secondary">Supplier {selected.supplier_id ?? selected.reported_supplier_id ?? "Not available"} · batch {selected.batch_id ?? selected.reported_batch_id ?? "Not available"}</Typography></Box>
                <Box sx={{ p: 1.5, bgcolor: tokens.surface.subtle, borderRadius: 2 }}><Typography variant="overline" color="text.secondary">Source record</Typography><Typography>{selected.source_type} · {selected.source_record_id}</Typography><Typography variant="body2" color="text.secondary">{selected.source_label || "Source label not available"}</Typography></Box>
              </Box>
              <Divider />
              <Box><Typography component="h3" variant="h6" sx={{ mb: 0.75 }}>Original feedback</Typography><Box component="pre" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "inherit", m: 0, p: 1.5, bgcolor: tokens.surface.subtle, borderRadius: 2 }}>{selected.feedback_text}</Box></Box>
              {selected.classification ? (
                <Box><Typography component="h3" variant="h6" sx={{ mb: 0.75 }}>Classification</Typography>
                  {selected.classification.status === "NEEDS_REVIEW" && <Alert severity="warning" sx={{ mb: 1 }}>Needs review — this result is not a confirmed no-defect outcome.</Alert>}
                  <Stack spacing={0.75}>
                    <Typography>Status: <strong>{statusLabel(selected.classification.status)}</strong> · Provider: {providerLabel(selected.classification.classifier_provider)}</Typography>
                    <Typography>Taxonomy version: {selected.classification.taxonomy_version_id}</Typography>
                    <Typography>Local ruleset: {selected.classification.local_ruleset_version ?? "Not available"}</Typography>
                    {selected.classification.classifier_provider === "LOCAL_HYBRID" && <>
                      <Typography>Model: {selected.classification.model_id ?? "Not available"} · revision {selected.classification.model_revision ?? "Not available"}</Typography>
                      <Typography>Reference library: {selected.classification.local_reference_library_version ?? "Not available"}</Typography>
                      <Typography>Threshold set: {selected.classification.local_threshold_version ?? "Not available"}</Typography>
                    </>}
                    <Typography>Labels: {selected.classification.labels.map((label) => label.display_name || label.category_name).join(", ") || "No definitive label"}</Typography>
                    <Typography>Evidence excerpt: {selected.classification.evidence_excerpt ?? "No definitive excerpt"}</Typography>
                  </Stack>
                </Box>
              ) : <Alert severity="info">No classification exists for the selected engine.</Alert>}
              <Divider />
              <Box><Typography component="h3" variant="h6" sx={{ mb: 0.75 }}>Source lineage</Typography>
                <Stack spacing={0.5}>
                  <Typography>Origin: {selected.lineage.record_origin} · ingestion job: {selected.lineage.ingestion_job_id ?? "Not available"}</Typography>
                  <Typography>Preview: {selected.lineage.preview_id ?? "Not available"} · row {selected.lineage.row_number ?? "Not available"}</Typography>
                  <Typography>File SHA-256: {selected.lineage.file_sha256 ?? "Not available"}</Typography>
                  {selected.lineage.seed_manifest_ref && <Typography>Fixture manifest: {selected.lineage.seed_manifest_ref}</Typography>}
                  <Typography>Ingested: {formatUtc(selected.lineage.ingested_at)}</Typography>
                </Stack>
              </Box>
              <ActionButton intent="secondary" sx={{ alignSelf: "flex-start" }} onClick={() => onProductOpen(selected.product_id)}>Open Product Intelligence</ActionButton>
            </Stack>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
