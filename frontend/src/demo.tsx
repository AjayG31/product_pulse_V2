import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { apiFetch } from "./api";
import { tokens } from "./theme/tokens";
import { ActionButton } from "./components/ui/ActionButton";
import { StatusBadge, type StatusTone } from "./components/ui/StatusBadge";
import { RefreshIcon, useAnnounce } from "./components/ui/AccessibilityFoundation";
import { DisabledControlReason } from "./components/ui/DisabledControlReason";
import { ReadinessRail, type ReadinessResponse } from "./ReadinessRail";
import { AnalyticsChartCard, type AnalyticsChartPoint, type ChartPointInteractions, type ChartVisualizationMode } from "./AnalyticsChartCard";
import { DEFAULT_FEEDBACK_ROUTE_STATE, DEFAULT_PRODUCT_PAGE_SIZE, DEFAULT_PRODUCT_SORT_BY, DEFAULT_PRODUCT_SORT_ORDER, overviewFilterEntries, type FeedbackRouteState, type OverviewRouteFilters, type ProductListRouteState } from "./routeState";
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
  Line,
  LineChart,
  Legend,
  ResponsiveContainer,
  XAxis,
  YAxis,
  type BarShapeProps,
  type DotItemDotProps,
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

type MetricField = { key: string; label: string; icon: string; helper: string };
const PRIMARY_METRICS: MetricField[] = [
  { key: "feedback_records_analyzed", label: "Feedback records analyzed", icon: "records", helper: "Eligible source records" },
  { key: "classification_coverage", label: "Classification coverage", icon: "coverage", helper: "Classified eligible records" },
  { key: "unique_defect_feedback_records", label: "Defect-bearing feedback", icon: "defects", helper: "Unique feedback records" },
  { key: "unclassified_feedback_records", label: "Unclassified feedback", icon: "unclassified", helper: "Selected taxonomy version" },
  { key: "return_records", label: "Return records", icon: "returns", helper: "Distinct return records" },
  { key: "returned_units", label: "Returned units", icon: "units", helper: "Units, not records" },
];
function displayKpi(metric: Kpi | undefined): string {
  if (!metric) return "Unavailable";
  if (metric.value === null) return metric.definition_status === "PENDING_DEFINITION" ? "Definition pending" : "Unavailable";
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

type MetricGroup = { title: string; fields: [MetricField, MetricField] };
const METRIC_GROUPS: MetricGroup[] = [
  { title: "Analyzed & coverage", fields: [PRIMARY_METRICS[0], PRIMARY_METRICS[1]] },
  { title: "Defect-bearing vs. unclassified", fields: [PRIMARY_METRICS[2], PRIMARY_METRICS[3]] },
  { title: "Returns & units", fields: [PRIMARY_METRICS[4], PRIMARY_METRICS[5]] },
];

function MetricValue({ field, metric }: { field: MetricField; metric: Kpi | undefined }) {
  const hasCoverageDenominator = field.key === "classification_coverage"
    && metric?.numerator !== null && metric?.numerator !== undefined
    && metric.denominator !== null && metric.denominator !== undefined;
  const helper = hasCoverageDenominator
    ? `${new Intl.NumberFormat().format(metric.numerator as number)} of ${new Intl.NumberFormat().format(metric.denominator as number)} eligible records`
    : "";
  const unit = metric?.unit === "fraction" ? "" : metric?.unit.replaceAll("_", " ") ?? "";
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary">{field.label}</Typography>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: "baseline", flexWrap: "wrap" }}>
        <Typography component="p" variant="h5" sx={{ fontVariantNumeric: "tabular-nums" }}>{displayKpi(metric)}</Typography>
        {unit && <Typography variant="caption" color="text.secondary">{unit}</Typography>}
      </Stack>
      {helper && <Typography variant="caption" color="text.secondary">{helper}</Typography>}
    </Box>
  );
}

function MetricGroupCard({ group, summary }: { group: MetricGroup; summary: DashboardSummary }) {
  const headingId = `overview-metric-${group.title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`;
  return (
    <Card component="section" aria-labelledby={headingId} variant="outlined" sx={{ minWidth: 0, minHeight: 148, height: "100%" }}>
      <CardContent sx={{ display: "flex", flexDirection: "column", gap: 1, height: "100%", p: 1.75, "&:last-child": { pb: 1.75 } }}>
        <Typography id={headingId} component="h2" variant="subtitle1" sx={{ fontWeight: 650 }}>{group.title}</Typography>
        <Stack divider={<Divider flexItem />} spacing={0} sx={{ flex: 1, justifyContent: "space-around" }}>
          {group.fields.map((field) => <Box key={field.key} sx={{ py: 0.75 }}><MetricValue field={field} metric={summary.kpis[field.key]} /></Box>)}
        </Stack>
      </CardContent>
    </Card>
  );
}

function ProvisionalChangeCard({ trend, provider, error }: { trend: DemoTrend | null; provider: DemoContext["classifier_provider"]; error: string }) {
  return (
    <Card component="section" aria-labelledby="provisional-change-heading" variant="outlined" sx={{ minWidth: 0, minHeight: 148, height: "100%" }}>
      <CardContent sx={{ display: "flex", flexDirection: "column", gap: 1, height: "100%", p: 1.75, "&:last-child": { pb: 1.75 } }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <Typography id="provisional-change-heading" component="h2" variant="subtitle1" sx={{ fontWeight: 650 }}>Provisional change</Typography>
          {trend && <Chip size="small" label="Provisional" color="warning" variant="outlined" />}
        </Stack>
        {trend ? <>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{trendLabel(trend.trend_state)}</Typography>
          <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
            <Box><Typography variant="caption" color="text.secondary">Observation · 7 days</Typography><Typography component="p" variant="h6" sx={{ fontVariantNumeric: "tabular-nums" }}>{new Intl.NumberFormat().format(trend.observed_defect_feedback_count)} <Typography component="span" variant="caption" color="text.secondary">feedback records</Typography></Typography></Box>
            <Box><Typography variant="caption" color="text.secondary">Normalized baseline · 7 days</Typography><Typography component="p" variant="h6" sx={{ fontVariantNumeric: "tabular-nums" }}>{trend.normalized_baseline_7d_count === null ? "Unavailable" : new Intl.NumberFormat().format(trend.normalized_baseline_7d_count)}{trend.normalized_baseline_7d_count !== null && <Typography component="span" variant="caption" color="text.secondary"> feedback records</Typography>}</Typography></Box>
          </Stack>
          <Typography variant="caption" color="text.secondary">Preceding 28-day baseline: {new Intl.NumberFormat().format(trend.baseline_defect_feedback_count)} feedback records · contributing feedback: {trend.feedback_ids.length}</Typography>
          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", mt: "auto" }}>
            <Chip size="small" label={`Source: ${coverageLabel(trend.source_coverage_state)}`} color={statusColor(trend.source_coverage_state)} variant="outlined" />
            <Chip size="small" label={`Classification: ${coverageLabel(trend.classification_coverage_state)}`} color={statusColor(trend.classification_coverage_state)} variant="outlined" />
          </Stack>
        </> : <Typography variant="body2" color="text.secondary">{provider === "LOCAL_DEMO" ? error || "Provisional comparison is unavailable right now." : "Provisional comparison is available for Local Classification only."}</Typography>}
      </CardContent>
    </Card>
  );
}

function humanizeCode(value: string): string {
  return value.replaceAll("_", " ").replace(/\s+/g, " ").trim().toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function chartLabel(label: string | null | undefined, code: string): string {
  const raw = label?.trim() || code;
  return raw === code || raw.includes("_") ? humanizeCode(raw) : raw;
}

function uniqueValues(values: string[]): string {
  return [...new Set(values.filter(Boolean))].join(", ") || "UNKNOWN";
}

type TrendChartPoint = AnalyticsChartPoint & { start: string; end: string; coverage: string; linkage: string };
type TrendBucketRow = Record<string, unknown> & { key: string; label: string; pointsByLinkage: Record<string, AnalyticsChartPoint> };
type CategoryChartPoint = AnalyticsChartPoint & { coverage: string; linkage: string };
type ProductChartPoint = AnalyticsChartPoint & { productId: string };
type BreakdownChartPoint = AnalyticsChartPoint & { linkedCount: number; pendingCount: number };

function linkageLabel(status: string): string {
  const labels: Record<string, string> = { ALL: "Feedback records", LINKED: "Linked", LINKAGE_PENDING: "Linkage pending", MIXED: "Mixed", NOT_APPLICABLE: "Not applicable" };
  return labels[status] ?? humanizeCode(status || "");
}

function complaintRows(points: TrendPoint[]): TrendChartPoint[] {
  return points.map((point) => ({
    key: `${point.bucket_start_utc}:${point.linkage_status}:${point.series_key ?? ""}`,
    label: dayLabel(point.bucket_start_utc),
    code: point.series_key ?? point.bucket_start_utc,
    value: point.value,
    unit: humanizeCode(point.unit),
    details: [`UTC bucket start: ${point.bucket_start_utc}`, `UTC bucket end: ${point.bucket_end_utc}`, `Coverage: ${point.coverage_state}`, `Linkage: ${point.linkage_status}`],
    start: point.bucket_start_utc,
    end: point.bucket_end_utc,
    coverage: point.coverage_state,
    linkage: point.linkage_status,
  })).sort((left, right) => left.start.localeCompare(right.start) || left.linkage.localeCompare(right.linkage));
}

function trendBucketRows(points: AnalyticsChartPoint[]): { data: TrendBucketRow[]; linkages: string[] } {
  const trendPoints = points.filter((point): point is TrendChartPoint => "linkage" in point);
  if (trendPoints.length === 0) {
    return {
      data: points.map((point) => ({ key: point.key, label: point.label, value_ALL: point.value, pointsByLinkage: { ALL: point } })),
      linkages: ["ALL"],
    };
  }
  const buckets = new Map<string, TrendBucketRow>();
  for (const point of trendPoints) {
    const row = buckets.get(point.start) ?? { key: point.start, label: dayLabel(point.start), pointsByLinkage: {} };
    row[`value_${point.linkage}`] = point.value;
    row.pointsByLinkage[point.linkage] = point;
    buckets.set(point.start, row);
  }
  return {
    data: [...buckets.values()].sort((left, right) => left.key.localeCompare(right.key)),
    linkages: [...new Set(trendPoints.map((point) => point.linkage))],
  };
}

function categoryRows(points: TrendPoint[], fromUtc: string | null | undefined, toUtc: string | null | undefined): CategoryChartPoint[] {
  const map = new Map<string, { code: string; label: string; count: number; units: string[]; coverage: string[]; linkage: string }>();
  for (const point of points) {
    if (!point.series_key) continue;
    const key = `${point.series_key}:${point.linkage_status}`;
    const current = map.get(key) ?? { code: point.series_key, label: point.series_label || point.series_key, count: 0, units: [], coverage: [], linkage: point.linkage_status };
    current.count += point.value;
    current.units.push(point.unit);
    current.coverage.push(point.coverage_state);
    map.set(key, current);
  }
  return [...map.values()].map((row) => {
    const coverage = uniqueValues(row.coverage);
    return {
      key: `${row.code}:${row.linkage}`,
      code: row.code,
      label: `${chartLabel(row.label, row.code)} (${linkageLabel(row.linkage)})`,
      value: row.count,
      unit: humanizeCode(uniqueValues(row.units)),
      details: [
        ...(fromUtc ? [`Window start: ${fromUtc}`] : []),
        ...(toUtc ? [`Window end (exclusive): ${toUtc}`] : []),
        `Coverage: ${coverage}`,
        `Linkage: ${row.linkage}`,
      ],
      coverage,
      linkage: row.linkage,
      feedbackFilters: {
        category_code: row.code,
        ...(fromUtc ? { from_utc: fromUtc } : {}), ...(toUtc ? { to_utc: toUtc } : {}),
        ...(row.linkage === "LINKED" || row.linkage === "LINKAGE_PENDING" ? { linkage_status: row.linkage as "LINKED" | "LINKAGE_PENDING" } : {}),
      },
    };
  }).sort((left, right) => right.value - left.value);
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

function FocusableDot({ interactions, pointOverride, ...props }: DotItemDotProps & { interactions: ChartPointInteractions; pointOverride?: AnalyticsChartPoint | null }) {
  const point = pointOverride === null ? undefined : pointOverride ?? props.payload as AnalyticsChartPoint;
  if (!point) return null;
  const canActivate = Boolean(point.productId && interactions.canActivateProduct || point.feedbackFilters && interactions.canActivateFeedback);
  const activate = (event: KeyboardEvent<SVGCircleElement>) => {
    if (!canActivate || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    interactions.onActivatePoint(point);
  };
  return <circle className="analytics-chart-point" cx={props.cx} cy={props.cy} r={5} fill={tokens.chart.primary} stroke={tokens.text.inverse} strokeWidth={2} tabIndex={0} role={canActivate ? "button" : "img"} aria-label={`${point.label}: ${point.value} ${point.unit}. Code: ${point.code}. ${point.details?.join(". ") ?? ""}${canActivate ? ". Press Enter to open the matching records." : ""}`} style={{ cursor: canActivate ? "pointer" : "default" }} onClick={() => { if (canActivate) interactions.onActivatePoint(point); }} onFocus={() => interactions.onFocusPoint(point)} onBlur={interactions.onBlurPoint} onMouseEnter={() => interactions.onFocusPoint(point)} onMouseLeave={interactions.onBlurPoint} onKeyDown={activate} />;
}

function chartAxisLabel(value: string, maxLength = 18): string {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function linkageColor(status: string): string {
  if (status === "LINKAGE_PENDING") return tokens.status.warning.foreground;
  if (status === "MIXED") return tokens.chart.secondary;
  if (status === "NOT_APPLICABLE") return tokens.status.neutral.foreground;
  return tokens.chart.primary;
}

function TrendChart({ points, mode, interactions, xAxisTitle }: { points: AnalyticsChartPoint[]; mode: ChartVisualizationMode; interactions: ChartPointInteractions; xAxisTitle: string }) {
  const { data, linkages } = trendBucketRows(points);
  if (mode === "line") {
    return <ResponsiveContainer width="100%" height="100%"><LineChart data={data} margin={{ top: 18, right: 18, left: 4, bottom: 22 }}>
      <CartesianGrid stroke={tokens.chart.grid} strokeDasharray="3 3" vertical={false} />
      <XAxis dataKey="label" tick={{ fontSize: 11 }} label={{ value: xAxisTitle, position: "insideBottom", offset: -14, fontSize: 11 }} />
      <YAxis allowDecimals={false} width={48} label={{ value: "Feedback records", angle: -90, position: "insideLeft", fontSize: 11 }} />
      {linkages.length > 1 && <Legend verticalAlign="top" height={24} />}{linkages.map((linkage) => <Line key={linkage} type="monotone" dataKey={`value_${linkage}`} name={linkageLabel(linkage)} stroke={linkageColor(linkage)} strokeWidth={2.5} strokeDasharray={linkage === "LINKAGE_PENDING" ? "5 4" : undefined} dot={(props) => <FocusableDot {...props} interactions={interactions} pointOverride={(props.payload as TrendBucketRow).pointsByLinkage[linkage] ?? null} />} />)}
    </LineChart></ResponsiveContainer>;
  }
  return <ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ top: 18, right: 18, left: 4, bottom: 22 }}>
    <CartesianGrid stroke={tokens.chart.grid} strokeDasharray="3 3" vertical={false} />
    <XAxis dataKey="label" tick={{ fontSize: 11 }} label={{ value: xAxisTitle, position: "insideBottom", offset: -14, fontSize: 11 }} />
    <YAxis allowDecimals={false} width={48} label={{ value: "Feedback records", angle: -90, position: "insideLeft", fontSize: 11 }} />
    {linkages.length > 1 && <Legend verticalAlign="top" height={24} />}{linkages.map((linkage) => <Bar key={linkage} dataKey={`value_${linkage}`} name={linkageLabel(linkage)} fill={linkageColor(linkage)} radius={[5, 5, 0, 0]} shape={(props) => <FocusableBar {...props} interactions={interactions} valueLabel={linkageLabel(linkage)} pointOverride={(props.payload as TrendBucketRow).pointsByLinkage[linkage] ?? null} />} />)}
  </BarChart></ResponsiveContainer>;
}

function RankingChart({ points, interactions, dataKey = "value" }: { points: AnalyticsChartPoint[]; interactions: ChartPointInteractions; dataKey?: string }) {
  return <ResponsiveContainer width="100%" height="100%"><BarChart data={points} layout="vertical" margin={{ top: 12, right: 20, left: 18, bottom: 8 }}>
    <CartesianGrid stroke={tokens.chart.grid} strokeDasharray="3 3" horizontal={false} />
    <XAxis type="number" allowDecimals={false} />
    <YAxis type="category" dataKey="label" width={132} tick={{ fontSize: 11 }} tickFormatter={(value: string) => chartAxisLabel(value)} />
    <Bar dataKey={dataKey} name="Feedback records" fill={tokens.chart.primary} radius={[0, 5, 5, 0]} shape={(props) => <FocusableBar {...props} interactions={interactions} />} />
  </BarChart></ResponsiveContainer>;
}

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

export function OverviewDashboard({ context, onExploreFeedback, onProductOpen, filters = EMPTY_OVERVIEW_FILTERS }: { context: DemoContext; onExploreFeedback: (filters?: Partial<FeedbackRouteState>, feedbackIds?: string[]) => void; onProductOpen?: (productId: string) => void; filters?: OverviewRouteFilters }) {
  const announce = useAnnounce();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [trend, setTrend] = useState<DemoTrend | null>(null);
  const [complaints, setComplaints] = useState<TrendResponse | null>(null);
  const [categories, setCategories] = useState<TrendResponse | null>(null);
  const [topProducts, setTopProducts] = useState<ProductPage | null>(null);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(false);
  const [readinessError, setReadinessError] = useState("");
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
    setReadinessLoading(true);
    setReadinessError("");
    const common = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
    const range = { ...utcWindow(30), ...(filters.from_utc ? { from_utc: filters.from_utc } : {}), ...(filters.to_utc ? { to_utc: filters.to_utc } : {}) };
    const trendFilters = Object.fromEntries(overviewFilterEntries(filters).filter(([key]) => key !== "from_utc" && key !== "to_utc" && key !== "bucket"));
    const rangeParams = () => new URLSearchParams({ ...Object.fromEntries(common), ...range, bucket: filters.bucket ?? "day", ...trendFilters });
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
      setTrendError(nextTrend.status === "rejected" ? "Emerging insights are unavailable right now." : chartsUnavailable ? "Some visualizations are unavailable right now." : "");
      if (announceResult) announce(nextReadiness.status === "rejected" ? "Dashboard refreshed. Readiness information could not be loaded." : chartsUnavailable ? "Dashboard refreshed. Some visualizations are unavailable." : "Dashboard refreshed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dashboard data could not be loaded.");
      if (announceResult) announce("Dashboard could not be refreshed. See the error message.");
    } finally {
      setLoading(false);
      setRefreshing(false);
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
  const complaintData = complaints ? complaintRows(complaints.points) : [];
  const categoryData = categories ? categoryRows(categories.points, categories.applied_filters.from_utc, categories.applied_filters.to_utc) : [];
  const categoryTableRows = (categories?.points ?? []).flatMap((point) => point.series_key ? [[chartLabel(point.series_label, point.series_key), point.series_key, point.bucket_start_utc, point.bucket_end_utc, String(point.value), point.unit, point.coverage_state, point.linkage_status]] : []);
  const categoryFeedbackActions = (categories?.points ?? []).flatMap((point) => point.series_key ? [{
    label: point.series_key,
    filters: { category_code: point.series_key, from_utc: point.bucket_start_utc, to_utc: point.bucket_end_utc, ...(point.linkage_status === "LINKED" || point.linkage_status === "LINKAGE_PENDING" ? { linkage_status: point.linkage_status as "LINKED" | "LINKAGE_PENDING" } : {}) },
  }] : []);
  const productData: ProductChartPoint[] = (topProducts?.items ?? []).filter((product) => product.defect_feedback_count > 0).map((product) => ({
    key: product.product_id,
    label: product.name || product.product_id,
    code: product.product_id,
    value: product.defect_feedback_count,
    unit: "feedback records",
    productId: product.product_id,
    details: [`Linkage-pending defects: ${product.linkage_pending_defect_feedback_count}`],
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
  const baselinePoints: AnalyticsChartPoint[] = trend && showBaselineChart ? [
    { key: "observed-7d", label: "Observed · 7 days", code: "OBSERVED_7D", value: trend.observed_defect_feedback_count, unit: "feedback records", details: [`UTC bucket start: ${trend.observed_start_utc}`, `UTC bucket end: ${trend.observed_end_utc}`, `Source coverage: ${trend.source_coverage_state}`, `Classification coverage: ${trend.classification_coverage_state}`] },
    { key: "baseline-7d", label: "Normalized baseline · 7 days", code: "NORMALIZED_BASELINE_7D", value: trend.normalized_baseline_7d_count as number, unit: "feedback records", details: [`UTC bucket start: ${trend.baseline_start_utc}`, `UTC bucket end: ${trend.baseline_end_utc}`, `Source coverage: ${trend.source_coverage_state}`, `Classification coverage: ${trend.classification_coverage_state}`] },
  ] : [];

  return (
    <Stack spacing={2}>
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
      <ReadinessRail
        context={context}
        summary={summary}
        windowData={complaints}
        readiness={readiness}
        readinessLoading={readinessLoading}
        readinessError={readinessError}
        onRetry={() => void refresh(true)}
      />
      {summary && <Box component="section" aria-label="Dashboard signal strip" sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(4, minmax(0, 1fr))" }, gap: 1.25 }}>
        {METRIC_GROUPS.map((group) => <MetricGroupCard key={group.title} group={group} summary={summary} />)}
        <ProvisionalChangeCard trend={trend} provider={context.classifier_provider} error={trendError} />
      </Box>}
      {complaintData.some((point) => point.coverage.split(", ").some((coverage) => !coverage.startsWith("SUFFICIENT"))) && <Alert severity="warning">Coverage is incomplete or unknown for part of this window; counts reflect stored records and may be incomplete. They do not indicate risk.</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
        <AnalyticsChartCard
          title="Complaint trends"
          description={`Defect-bearing feedback · ${complaints?.bucket ?? "daily"} UTC buckets · ${complaints?.applied_filters.from_utc ? formatUtc(complaints.applied_filters.from_utc) : "window start unavailable"} through ${complaints?.applied_filters.to_utc ? formatUtc(complaints.applied_filters.to_utc) : "window end unavailable"} (end exclusive).`}
          points={complaintData}
          chartModes={[{ value: "line", label: "Line" }, { value: "bar", label: "Bar" }]}
          tableHeaders={["UTC bucket start", "UTC bucket end", "Feedback count", "Unit", "Coverage state", "Linkage status"]}
          tableRows={(complaints?.points ?? []).map((point) => [point.bucket_start_utc, point.bucket_end_utc, String(point.value), point.unit, point.coverage_state, point.linkage_status])}
          emptyMessage="Complaint trend visualization is unavailable for this selection."
          renderChart={(mode, interactions) => <TrendChart points={complaintData} mode={mode} interactions={interactions} xAxisTitle="Event date (UTC)" />}
        />
        <AnalyticsChartCard
          title="Defect category breakdown"
          description="Stored defect feedback by API-returned category for the selected 30-day UTC window."
          points={categoryData}
          chartModes={[{ value: "horizontal-bar", label: "Horizontal Bar" }, { value: "ranked-list", label: "Ranked List" }]}
          tableHeaders={["Category", "Category code", "UTC bucket start", "UTC bucket end", "Feedback count", "Unit", "Coverage state", "Linkage status"]}
          tableRows={categoryTableRows}
          tableFeedbackActions={categoryFeedbackActions}
          emptyMessage="No category breakdown is available for this selection."
          onFeedbackOpen={(nextFilters) => onExploreFeedback(nextFilters)}
          renderChart={(_mode, interactions) => <RankingChart points={categoryData} interactions={interactions} />}
        />
        <AnalyticsChartCard
          title="Top affected products"
          description="Defect-bearing feedback records sorted by the backend for the selected 30-day UTC window."
          points={productData}
          chartModes={[{ value: "horizontal-bar", label: "Horizontal Bar" }, { value: "ranked-list", label: "Ranked List" }]}
          tableHeaders={["Product", "Product ID", "Linked defect count", "Pending-link defect count", "Unit"]}
          tableRows={productData.map((row) => [row.label, row.code, String(row.value), row.details?.[0].replace("Linkage-pending defects: ", "") ?? "0", row.unit])}
          tableProductActions={productData.map((row) => ({ label: row.label, productId: row.productId }))}
          emptyMessage="No affected products were returned for this time window."
          onProductOpen={onProductOpen}
          renderChart={(_mode, interactions) => <RankingChart points={productData} interactions={interactions} />}
        />
      </Box>
      {(trendError || insightDetailError) && <Alert severity="warning">{trendError || insightDetailError}</Alert>}
      {trend && <Stack component="section" aria-labelledby="emerging-defect-insights-title" spacing={2}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
              <Box><Typography id="emerging-defect-insights-title" component="h2" variant="h5">Emerging Defect Insights</Typography><Typography variant="body2" color="text.secondary">Read-only local trend evidence from synthetic source data.</Typography></Box>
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
            {showBaselineChart ? <AnalyticsChartCard
              title="Observation and baseline"
              description="Provisional local comparison with source and classification coverage complete. Counts remain separate from production detection."
              points={baselinePoints}
              chartModes={[{ value: "line", label: "Line" }, { value: "bar", label: "Bar" }]}
              tableHeaders={["Window", "UTC start", "UTC end", "Feedback count", "Unit", "Source coverage", "Classification coverage"]}
              tableRows={baselinePoints.map((point) => [point.label, point.details?.[0].replace("UTC bucket start: ", "") ?? "", point.details?.[1].replace("UTC bucket end: ", "") ?? "", String(point.value), point.unit, trend.source_coverage_state, trend.classification_coverage_state])}
              emptyMessage="Baseline comparison is unavailable because source or classification coverage is incomplete or unknown."
              renderChart={(mode, interactions) => <TrendChart points={baselinePoints} mode={mode} interactions={interactions} xAxisTitle="Comparison window" />}
            /> : <Alert severity="warning">Baseline comparison is unavailable because source or classification coverage is incomplete or unknown. Counts remain visible; no ratio is shown.</Alert>}
            <ActionButton intent="secondary" onClick={() => onExploreFeedback({ product_id: insightContext.feedback[0]?.product_id }, trend.feedback_ids)} disabled={!trend.feedback_ids.length} disabledReason="No contributing feedback is available for this insight.">
              View contributing feedback ({trend.feedback_ids.length})
            </ActionButton>
          </Stack>}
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
                            sx={{ px: 0, minWidth: 0, minHeight: 36, justifyContent: "flex-start", textAlign: "left", whiteSpace: "normal", overflowWrap: "anywhere", flex: 1 }}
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
                <TableCell><ActionButton ref={routeState.feedbackId === item.feedback_id || lastSelectedFeedbackId.current === item.feedback_id ? selectedButton : undefined} intent="secondary" aria-pressed={routeState.feedbackId === item.feedback_id} onClick={() => selectFeedback(item.feedback_id)} sx={{ px: 0, justifyContent: "flex-start" }}>{item.source_record_id}</ActionButton></TableCell>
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
