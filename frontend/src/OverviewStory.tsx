import { Fragment, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type SyntheticEvent } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Drawer,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  Tab,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { apiFetch } from "./api";
import type { DemoContext, DashboardSummary, DemoTrend, Product, TrendPoint, TrendResponse } from "./demo";
import { overviewFilterEntries, type FeedbackRouteState, type OverviewRouteFilters } from "./routeState";
import { tokens } from "./theme/tokens";

const ELIGIBLE_HELP = "Eligible records are validated feedback records in the selected UTC date range and filters. Coverage = classified ÷ eligible.";
const LINKAGE_STATES = ["LINKED", "LINKAGE_PENDING"] as const;
type LinkageState = string;
type StoryTab = "products" | "categories" | "pairs";
type StoryMode = "visual" | "table";
type ChangeMode = "heatmap" | "pulse" | "table";
type FeedbackFilters = Partial<Pick<FeedbackRouteState, "source_type" | "product_id" | "supplier_id" | "batch_id" | "from_utc" | "to_utc" | "category_code" | "logical_defect_id" | "classification_status" | "linkage_status">>;
type EvidenceRow = {
  feedback_id: string;
  source_record_id: string;
  source_type: "REVIEW" | "RETURN";
  event_time_utc: string;
  product_id: string;
  supplier_id: string | null;
  batch_id: string | null;
  reported_supplier_id: string | null;
  reported_batch_id: string | null;
  linkage_status: string;
  classification: { status: string; labels: Array<{ category_code?: string; category_name: string; display_name?: string | null }> } | null;
  feedback_text?: string;
  source_label?: string | null;
  rating?: number | null;
  return_quantity?: number | null;
  return_category?: string | null;
};
type RankedConcern = {
  key: string;
  label: string;
  code: string;
  metadata?: string;
  linked: number | null;
  pending: number | null;
  filters: FeedbackFilters;
  linkedCoverage?: string;
  pendingCoverage?: string;
  productId?: string;
  supplierId?: string;
  batchId?: string;
};
type PulseDay = { start: string; end: string; points: Record<string, TrendPoint> };
type OverviewStoryProps = {
  context: DemoContext;
  summary: DashboardSummary | null;
  complaints: TrendResponse | null;
  categories: TrendResponse | null;
  products: Product[];
  supplierBatch: TrendResponse | null;
  supplierBatchLoading: boolean;
  supplierBatchError: string;
  selectedProductId: string;
  onSelectedProductChange: (productId: string) => void;
  filters: OverviewRouteFilters;
  chartError: string;
  demoTrend: DemoTrend | null;
  demoTrendError: string;
  demoDetailError: string;
  demoProduct: { productId: string; name: string; category: string } | null;
  demoLabels: Array<{ category: string; name: string }>;
  demoPairs: Array<{ supplier: string | null; batch: string | null; linkage: string }>;
  onExploreFeedback: (filters?: Partial<FeedbackRouteState>, feedbackIds?: string[]) => void;
};

function kpiText(metric: { value: number | null; unit: string; definition_status: string } | undefined): string {
  if (!metric) return "Unavailable";
  if (metric.value === null) return metric.definition_status === "PENDING_DEFINITION" ? "Definition pending" : "Unavailable";
  if (metric.unit === "fraction") return `${(metric.value * 100).toFixed(1)}%`;
  return new Intl.NumberFormat().format(metric.value);
}

function dateLabel(value: string): string {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(parsed);
}

function dateTimeLabel(value: string | null | undefined): string {
  if (!value) return "Unavailable";
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? value : new Intl.DateTimeFormat(undefined, { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }).format(parsed) + " UTC";
}

function shortDay(value: string): string {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? value : new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "short", day: "numeric" }).format(parsed);
}

function coveragePattern(state: string): CSSProperties {
  if (state.startsWith("SUFFICIENT")) return { background: tokens.brand.primary, border: `1px solid ${tokens.brand.dark}` };
  if (state === "INSUFFICIENT") return { background: `repeating-linear-gradient(135deg, ${tokens.status.warning.foreground} 0 2px, ${tokens.status.warning.background} 2px 5px)`, border: `1px solid ${tokens.status.warning.foreground}` };
  return { background: "transparent", border: `1px dashed ${tokens.control.boundary}` };
}

function coverageWord(state: string | undefined): string {
  if (!state || state === "UNKNOWN") return "Unknown";
  if (state.startsWith("SUFFICIENT")) return "Sufficient";
  if (state === "INSUFFICIENT") return "Insufficient";
  return humanize(state);
}

function coverageSummary(value: string | undefined): string {
  if (!value) return "Coverage unavailable";
  const labels = [...new Set(value.split(",").map((state) => coverageWord(state.trim())))];
  return `Coverage ${labels.join(" / ")}`;
}

function canvasLinkage(status: string): string {
  return status === "LINKAGE_PENDING" ? "Linkage pending" : humanize(status);
}

function apiStatusDetail(status: string): string {
  return `raw linkage_status: ${status}`;
}

function arcSegmentPath(cx: number, cy: number, radius: number, startDegrees: number, endDegrees: number): string {
  const point = (degrees: number) => {
    const radians = degrees * Math.PI / 180;
    return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
  };
  const start = point(startDegrees);
  const end = point(endDegrees);
  const largeArc = endDegrees - startDegrees > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function apiPointDetail(point: TrendPoint): string {
  return `API bucket start: ${point.bucket_start_utc}; API bucket end: ${point.bucket_end_utc}; linkage_status: ${point.linkage_status}; coverage_state: ${point.coverage_state}; value: ${point.value} ${point.unit}.`;
}

function apiPointTooltip(point: TrendPoint): string {
  return `${dateLabel(point.bucket_start_utc)} · ${new Intl.NumberFormat().format(point.value)} ${humanize(point.unit)} · ${canvasLinkage(point.linkage_status)} · Coverage ${coverageWord(point.coverage_state).toLowerCase()}.`;
}

function dayGroups(points: TrendPoint[]): PulseDay[] {
  const map = new Map<string, PulseDay>();
  for (const point of points) {
    const group = map.get(point.bucket_start_utc) ?? { start: point.bucket_start_utc, end: point.bucket_end_utc, points: {} };
    group.points[point.linkage_status] = point;
    map.set(point.bucket_start_utc, group);
  }
  return [...map.values()].sort((a, b) => a.start.localeCompare(b.start));
}

function buildPulsePath(points: Array<TrendPoint | undefined>, maxValue: number): string {
  let path = "";
  let previousX: number | null = null;
  for (const [index, point] of points.entries()) {
    if (!point) { previousX = null; continue; }
    const x = points.length <= 1 ? 500 : 16 + (index / (points.length - 1)) * 968;
    const y = 46 - (point.value / Math.max(1, maxValue)) * 30;
    if (previousX === null) path += `M ${x} ${y}`;
    else path += ` H ${x} V ${y}`;
    previousX = x;
  }
  return path;
}

function buildPulseAreaPath(points: Array<TrendPoint | undefined>, maxValue: number): string {
  let path = "";
  let segment: Array<{ x: number; y: number }> = [];
  const flush = () => {
    if (segment.length > 1) {
      path += ` M ${segment[0].x} 52 L ${segment[0].x} ${segment[0].y}`;
      for (const point of segment.slice(1)) path += ` H ${point.x} V ${point.y}`;
      path += ` L ${segment[segment.length - 1].x} 52 Z`;
    }
    segment = [];
  };
  for (const [index, point] of points.entries()) {
    if (!point) { flush(); continue; }
    const x = points.length <= 1 ? 500 : 16 + (index / (points.length - 1)) * 968;
    const y = 46 - (point.value / Math.max(1, maxValue)) * 30;
    segment.push({ x, y });
  }
  flush();
  return path;
}

function categoryConcerns(points: TrendPoint[], filters: OverviewRouteFilters, fromUtc?: string | null, toUtc?: string | null): RankedConcern[] {
  const grouped = new Map<string, RankedConcern>();
  for (const point of points) {
    if (!point.series_key) continue;
    const status = point.linkage_status;
    const row = grouped.get(point.series_key) ?? {
      key: point.series_key,
      label: humanize(point.series_label || point.series_key),
      code: point.series_key,
      linked: null,
      pending: null,
      filters: {
        ...(filters.product_id ? { product_id: filters.product_id } : {}),
        ...(filters.supplier_id ? { supplier_id: filters.supplier_id } : {}),
        ...(filters.batch_id ? { batch_id: filters.batch_id } : {}),
        ...(fromUtc ? { from_utc: fromUtc } : {}),
        ...(toUtc ? { to_utc: toUtc } : {}),
        category_code: point.series_key,
      },
    };
    if (status === "LINKED") { row.linked = (row.linked ?? 0) + point.value; row.linkedCoverage = row.linkedCoverage ? `${row.linkedCoverage}, ${point.coverage_state}` : point.coverage_state; }
    else if (status === "LINKAGE_PENDING") { row.pending = (row.pending ?? 0) + point.value; row.pendingCoverage = row.pendingCoverage ? `${row.pendingCoverage}, ${point.coverage_state}` : point.coverage_state; }
    grouped.set(point.series_key, row);
  }
  return [...grouped.values()];
}

function pairConcerns(points: TrendPoint[], filters: OverviewRouteFilters, productId: string, fromUtc?: string | null, toUtc?: string | null): RankedConcern[] {
  const grouped = new Map<string, RankedConcern>();
  for (const point of points) {
    if (!point.series_key) continue;
    const split = point.series_key.indexOf(":");
    if (split < 1 || split >= point.series_key.length - 1) continue;
    const supplierId = point.series_key.slice(0, split);
    const batchId = point.series_key.slice(split + 1);
    const row = grouped.get(point.series_key) ?? {
      key: point.series_key,
      label: humanize(point.series_label || `${supplierId} · ${batchId}`),
      code: point.series_key,
      metadata: `Batch ${humanize(batchId)}`,
      linked: null,
      pending: null,
      productId,
      supplierId,
      batchId,
      filters: {
        ...(filters.source_type ? { source_type: filters.source_type } : {}),
        product_id: productId,
        supplier_id: supplierId,
        batch_id: batchId,
        ...(fromUtc ? { from_utc: fromUtc } : {}),
        ...(toUtc ? { to_utc: toUtc } : {}),
        ...(filters.category_code ? { category_code: filters.category_code } : {}),
        ...(filters.logical_defect_id ? { logical_defect_id: filters.logical_defect_id } : {}),
      },
    };
    if (point.linkage_status === "LINKED") { row.linked = (row.linked ?? 0) + point.value; row.linkedCoverage = row.linkedCoverage ? `${row.linkedCoverage}, ${point.coverage_state}` : point.coverage_state; }
    else if (point.linkage_status === "LINKAGE_PENDING") { row.pending = (row.pending ?? 0) + point.value; row.pendingCoverage = row.pendingCoverage ? `${row.pendingCoverage}, ${point.coverage_state}` : point.coverage_state; }
    grouped.set(point.series_key, row);
  }
  return [...grouped.values()];
}

function unsupportedPairRows(points: TrendPoint[], filters: OverviewRouteFilters, productId: string): RankedConcern[] {
  return points.map((point, index) => ({
    key: `api-series-${point.bucket_start_utc}-${point.linkage_status}-${index}`,
    label: point.series_label ? humanize(point.series_label) : "Supplier–batch series returned",
    code: point.series_key ?? "Series identifier unavailable",
    linked: point.linkage_status === "LINKED" ? point.value : null,
    pending: point.linkage_status === "LINKAGE_PENDING" ? point.value : null,
    linkedCoverage: point.linkage_status === "LINKED" ? point.coverage_state : undefined,
    pendingCoverage: point.linkage_status === "LINKAGE_PENDING" ? point.coverage_state : undefined,
    productId,
    filters: {
      ...(filters.source_type ? { source_type: filters.source_type } : {}),
      ...(productId ? { product_id: productId } : {}),
      ...(filters.category_code ? { category_code: filters.category_code } : {}),
      ...(filters.logical_defect_id ? { logical_defect_id: filters.logical_defect_id } : {}),
      from_utc: point.bucket_start_utc,
      to_utc: point.bucket_end_utc,
    },
  }));
}

function productConcerns(products: Product[], filters: OverviewRouteFilters, fromUtc?: string | null, toUtc?: string | null): RankedConcern[] {
  return products.filter((product) => product.defect_feedback_count > 0 || product.linkage_pending_defect_feedback_count > 0).map((product) => ({
    key: product.product_id,
    label: product.name || "Product name unavailable",
    code: product.product_id,
    metadata: product.category || undefined,
    linked: product.defect_feedback_count,
    pending: product.linkage_pending_defect_feedback_count,
    productId: product.product_id,
    filters: {
      ...(filters.source_type ? { source_type: filters.source_type } : {}),
      product_id: product.product_id,
      ...(filters.category_code ? { category_code: filters.category_code } : {}),
      ...(filters.logical_defect_id ? { logical_defect_id: filters.logical_defect_id } : {}),
      ...(fromUtc ? { from_utc: fromUtc } : {}),
      ...(toUtc ? { to_utc: toUtc } : {}),
    },
  }));
}

function evidenceParams(context: DemoContext, filters: FeedbackFilters, page = 1): URLSearchParams {
  const params = new URLSearchParams({
    classifier_provider: context.classifier_provider,
    taxonomy_version_id: context.taxonomy_version_id,
    page: String(page),
    page_size: "8",
    sort_by: "event_time_utc",
    sort_order: "desc",
  });
  for (const key of ["source_type", "product_id", "supplier_id", "batch_id", "from_utc", "to_utc", "category_code", "logical_defect_id", "classification_status", "linkage_status"] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  return params;
}

function providerName(provider: string): string {
  if (provider === "LOCAL_DEMO") return "Local Classification";
  if (provider === "LOCAL_HYBRID") return "Local Hybrid Classification";
  return provider === "OPENAI" ? "OpenAI" : humanize(provider);
}

function humanize(value: string): string {
  return value.replaceAll("_", " ").replace(/\s+/g, " ").trim().toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function ContextTooltip({ children, label = "Eligible records definition" }: { children: ReactNode; label?: string }) {
  return <Tooltip title={children} describeChild enterTouchDelay={0}><IconButton size="small" aria-label={label} sx={{ width: 32, height: 32, p: tokens.space.xs }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.7"/><path d="M10 9v5m0-8h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></IconButton></Tooltip>;
}

function CoverageStrip({ summary }: { summary: DashboardSummary }) {
  const coverage = summary.kpis.classification_coverage;
  const denominator = coverage?.denominator;
  const classified = coverage?.numerator;
  const unclassified = summary.kpis.unclassified_feedback_records?.value;
  const canScale = denominator !== null && denominator !== undefined && denominator > 0;
  const classifiedWidth = canScale && classified !== null && classified !== undefined
    ? Math.max(0, Math.min(100, classified / denominator * 100))
    : null;
  const unclassifiedWidth = canScale && unclassified !== null && unclassified !== undefined
    ? Math.max(0, Math.min(100, unclassified / denominator * 100))
    : null;
  return <Stack spacing={tokens.space.xs}>
    <Box role="img" aria-label={`Coverage strip. Classified API segment ${classified ?? "unavailable"}; unclassified API segment ${unclassified ?? "unavailable"}; eligible denominator ${denominator ?? "unavailable"}. Any unfilled track has no assigned count.`} sx={{ display: "flex", height: 6, borderRadius: 999, overflow: "hidden", bgcolor: tokens.surface.subtle, border: `1px solid ${tokens.surface.hairline}` }}>
      {classifiedWidth !== null && <Box data-testid="coverage-segment-classified" sx={{ width: `${classifiedWidth}%`, flexShrink: 0, bgcolor: tokens.brand.primary }} />}
      {unclassifiedWidth !== null && <Box data-testid="coverage-segment-unclassified" sx={{ width: `${unclassifiedWidth}%`, flexShrink: 0, background: `repeating-linear-gradient(135deg, ${tokens.text.secondary} 0 2px, ${tokens.surface.hairline} 2px 5px)` }} />}
    </Box>
    {(classifiedWidth === null || unclassifiedWidth === null) && <Typography variant="caption" color="text.secondary">Coverage segments are unavailable; no missing count is inferred.</Typography>}
  </Stack>;
}

function QualitySparkline({ points }: { points: TrendPoint[] }) {
  const [activeNode, setActiveNode] = useState("");
  const linkedPoints = points.filter((point) => point.linkage_status === "LINKED").sort((a, b) => a.bucket_start_utc.localeCompare(b.bucket_start_utc));
  const firstTime = linkedPoints.length ? Date.parse(linkedPoints[0].bucket_start_utc) : 0;
  const lastTime = linkedPoints.length ? Date.parse(linkedPoints[linkedPoints.length - 1].bucket_start_utc) : 0;
  const maxValue = Math.max(1, ...linkedPoints.map((point) => point.value));
  const plotted = linkedPoints.map((point) => ({
    point,
    x: linkedPoints.length <= 1 || lastTime === firstTime ? 12 + (linkedPoints.length - 1) * 2 : 12 + ((Date.parse(point.bucket_start_utc) - firstTime) / (lastTime - firstTime)) * 256,
    y: 48 - point.value / maxValue * 34,
  }));
  const linePath = plotted.length > 1
    ? plotted.slice(1).reduce((path, current, index) => {
      const previous = plotted[index];
      const midX = (previous.x + current.x) / 2;
      const midY = (previous.y + current.y) / 2;
      return `${path} Q ${previous.x} ${previous.y} ${midX} ${midY}`;
    }, `M ${plotted[0].x} ${plotted[0].y}`) + ` Q ${plotted[plotted.length - 1].x} ${plotted[plotted.length - 1].y} ${plotted[plotted.length - 1].x} ${plotted[plotted.length - 1].y}`
    : "";
  const areaPath = linePath && plotted.length > 1
    ? `${linePath} L ${plotted[plotted.length - 1].x} 58 L ${plotted[0].x} 58 Z`
    : "";

  return <Box data-testid="quality-sparkline" role="group" aria-label="Linked defect trend from returned UTC buckets" sx={{ minWidth: 0, width: "100%" }}>
    {linkedPoints.length ? <svg viewBox="0 0 280 64" role="img" aria-label={`${linkedPoints.length} linked UTC trend buckets returned`} style={{ display: "block", width: "100%", height: 64, overflow: "visible" }}>
      <defs><linearGradient id="quality-sparkline-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={tokens.brand.accent} stopOpacity="0.28" /><stop offset="100%" stopColor={tokens.brand.accent} stopOpacity="0.015" /></linearGradient></defs>
      {areaPath && <path d={areaPath} fill="url(#quality-sparkline-fill)" />}
      {linePath && <path d={linePath} fill="none" stroke={tokens.brand.accent} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
      {plotted.filter(({ point }) => point.value > 0).map(({ point, x, y }) => {
        const key = `${point.bucket_start_utc}-${point.linkage_status}`;
        const label = `${shortDay(point.bucket_start_utc)} · ${new Intl.NumberFormat().format(point.value)} ${point.value === 1 ? "Defect" : "Defects"} · Linked`;
        return <Tooltip key={key} describeChild title={label}>
          <g tabIndex={0} aria-label={label} data-testid="quality-sparkline-node" style={{ cursor: "help", outline: "none" }} onFocus={() => setActiveNode(key)} onBlur={() => setActiveNode("")} onMouseEnter={() => setActiveNode(key)} onMouseLeave={() => setActiveNode("")}>
            <circle cx={x} cy={y} r="12" fill="transparent" />
            <circle data-sparkline-visible-node="true" cx={x} cy={y} r="4" fill={tokens.brand.accent} stroke={tokens.surface.primary} strokeWidth="2" />
            <circle cx={x} cy={y} r="9" fill="none" stroke={activeNode === key ? tokens.focus.onLight : "transparent"} strokeWidth="2" />
          </g>
        </Tooltip>;
      })}
    </svg> : <Typography variant="caption" color="text.secondary">No linked trend buckets returned</Typography>}
  </Box>;
}

function QualitySignalCard({ summary, points }: { summary: DashboardSummary; points: TrendPoint[] }) {
  const kpis = summary.kpis;
  const coverage = kpis.classification_coverage;
  return <Card component="section" aria-labelledby="quality-signal-heading" variant="outlined" sx={{ height: "100%", borderRadius: "12px" }}>
    <CardContent sx={{ p: { xs: tokens.space.md, md: tokens.space.xl }, "&:last-child": { pb: { xs: tokens.space.md, md: tokens.space.xl } } }}>
      <Stack spacing={{ xs: tokens.space.md, md: tokens.space.lg }}>
        <Typography id="quality-signal-heading" component="h2" variant="subtitle1" sx={{ fontWeight: 700 }}>Quality Signal &amp; Coverage</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0,1fr)", sm: "minmax(150px,0.9fr) minmax(0,1.1fr)" }, alignItems: "center", gap: { xs: tokens.space.sm, md: tokens.space.lg } }}>
          <Box>
            <Typography variant="caption" color="text.secondary">Unique defect concerns</Typography>
            <Typography data-testid="unique-defect-value" variant="h3" sx={{ fontSize: { xs: "2.25rem", sm: "2.45rem" }, lineHeight: 1.08, fontWeight: 750, fontVariantNumeric: "tabular-nums" }}>
              {kpiText(kpis.unique_defect_feedback_records)}
            </Typography>
            <Stack direction="row" spacing={tokens.space.xs} sx={{ alignItems: "center" }}>
              <Typography variant="caption" color="text.secondary">Coverage</Typography>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: "primary.dark", fontVariantNumeric: "tabular-nums" }}>{kpiText(coverage)}</Typography>
              <ContextTooltip label="Coverage definition">{ELIGIBLE_HELP}</ContextTooltip>
            </Stack>
          </Box>
          <Box sx={{ minWidth: 0, borderLeft: { sm: 1 }, borderColor: "divider", pl: { sm: tokens.space.md } }}><QualitySparkline points={points} /></Box>
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: { xs: tokens.space.sm, sm: tokens.space.md }, pt: tokens.space.sm, borderTop: 1, borderColor: "divider" }}>
          <SignalMetric label="Classified" value={kpiText(kpis.feedback_records_analyzed)} />
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={tokens.space.xs} sx={{ alignItems: "center", minHeight: 20 }}><Typography variant="caption" color="text.secondary">Eligible records</Typography><ContextTooltip>{ELIGIBLE_HELP}</ContextTooltip></Stack>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" }}>{coverage?.denominator == null ? "Unavailable" : new Intl.NumberFormat().format(coverage.denominator)}</Typography>
          </Box>
          <SignalMetric label="Unclassified" value={kpiText(kpis.unclassified_feedback_records)} />
        </Box>
        <CoverageStrip summary={summary} />
      </Stack>
    </CardContent>
  </Card>;
}

function SignalMetric({ label, value }: { label: string; value: string }) {
  return <Box sx={{ minWidth: 0 }}><Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{label}</Typography><Typography variant="subtitle2" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" }}>{value}</Typography></Box>;
}

function ReturnsFreshnessCard({ summary, context, filters, appliedFrom, appliedTo }: { summary: DashboardSummary; context: DemoContext; filters: OverviewRouteFilters; appliedFrom?: string | null; appliedTo?: string | null }) {
  const [reasonsOpen, setReasonsOpen] = useState(false);
  const [reasonsLoading, setReasonsLoading] = useState(false);
  const [reasonsError, setReasonsError] = useState("");
  const [reasonPoints, setReasonPoints] = useState<TrendPoint[] | null>(null);
  async function toggleReasons() {
    const nextOpen = !reasonsOpen;
    setReasonsOpen(nextOpen);
    if (!nextOpen || reasonPoints) return;
    setReasonsLoading(true);
    setReasonsError("");
    const query = new URLSearchParams({
      classifier_provider: context.classifier_provider,
      taxonomy_version_id: context.taxonomy_version_id,
      metric: "returns_by_reason",
      bucket: "day",
      ...(appliedFrom ? { from_utc: appliedFrom } : {}),
      ...(appliedTo ? { to_utc: appliedTo } : {}),
      ...Object.fromEntries(overviewFilterEntries(filters).filter(([key]) => !["from_utc", "to_utc", "bucket"].includes(key))),
    });
    try {
      const response = await apiFetch(`/dashboard/trends?${query.toString()}`, { credentials: "include", headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Return reasons could not be loaded.");
      const result = await response.json() as TrendResponse;
      setReasonPoints(result.points);
    } catch (cause) {
      setReasonsError(cause instanceof Error ? cause.message : "Return reasons could not be loaded.");
    } finally {
      setReasonsLoading(false);
    }
  }

  const reasonRows = new Map<string, { label: string; count: number }>();
  for (const point of reasonPoints ?? []) {
    if (!point.series_key && !point.series_label) continue;
    const key = `${point.series_key ?? point.series_label} · ${point.linkage_status}`;
    const current = reasonRows.get(key);
    reasonRows.set(key, { label: humanize(point.series_label || point.series_key || "Reason unavailable"), count: (current?.count ?? 0) + point.value });
  }

  const lastClassified = summary.freshness.last_successful_classification_at;
  const freshnessLabel = summary.freshness.stale ? "Stale" : lastClassified ? "Current" : "Unavailable";
  const freshnessDate = lastClassified ? dateLabel(lastClassified) : "No successful classification time returned";

  return <Card component="section" aria-labelledby="returns-heading" variant="outlined" sx={{ height: "100%", borderRadius: "12px" }}>
    <CardContent sx={{ p: { xs: tokens.space.md, md: tokens.space.xl }, "&:last-child": { pb: { xs: tokens.space.md, md: tokens.space.xl } } }}>
      <Stack spacing={{ xs: tokens.space.md, md: tokens.space.lg }}>
        <Typography id="returns-heading" component="h2" variant="subtitle1" sx={{ fontWeight: 700 }}>Returns &amp; Freshness</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: tokens.space.sm, pb: tokens.space.sm, borderBottom: 1, borderColor: "divider" }}>
          <SignalMetric label="Return records" value={kpiText(summary.kpis.return_records)} />
          <SignalMetric label="Returned units" value={kpiText(summary.kpis.returned_units)} />
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">Classification freshness</Typography>
          <Stack direction="row" spacing={tokens.space.sm} sx={{ alignItems: "baseline", flexWrap: "wrap" }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>{freshnessLabel}</Typography>
            {lastClassified ? <Tooltip describeChild title={`Exact UTC timestamp: ${lastClassified}`}><Typography component="time" dateTime={lastClassified} tabIndex={0} aria-label={`Last successful classification: ${lastClassified}`} variant="caption" color="text.secondary" sx={{ borderRadius: 0.5, "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 2 } }}>{freshnessDate}</Typography></Tooltip> : <Typography variant="caption" color="text.secondary">{freshnessDate}</Typography>}
          </Stack>
        </Box>
        <Box>
          <Button size="small" aria-expanded={reasonsOpen} onClick={() => void toggleReasons()} sx={{ minHeight: 28, px: tokens.space.xs }}>
            {reasonsOpen ? "Hide reasons" : "View reasons"}
          </Button>
          {reasonsOpen && <Box sx={{ mt: tokens.space.sm }}>
            {reasonsLoading && <CircularProgress size={18} aria-label="Loading return reasons" />}
            {reasonsError && <Alert severity="warning">{reasonsError}</Alert>}
            {!reasonsLoading && !reasonsError && reasonPoints && (reasonRows.size ? <Stack direction="row" spacing={tokens.space.sm} useFlexGap sx={{ flexWrap: "wrap" }}>
              {[...reasonRows].map(([exact, reason]) => <Tooltip key={exact} describeChild title={`Exact returned reason series and linkage status: ${exact}`}><Chip tabIndex={0} size="small" variant="outlined" label={`${reason.label} · ${new Intl.NumberFormat().format(reason.count)}`} /></Tooltip>)}
            </Stack> : <Typography variant="body2" color="text.secondary">No return reasons were returned for this window.</Typography>)}
          </Box>}
        </Box>
      </Stack>
    </CardContent>
  </Card>;
}

function pointHeatStyle(point: TrendPoint, maxValue: number): CSSProperties {
  const palette = tokens.chart.heatmap;
  const level = point.value <= 0 ? 0 : Math.max(1, Math.min(palette.length - 1, Math.ceil(point.value / Math.max(1, maxValue) * (palette.length - 1))));
  const texture = point.coverage_state === "INSUFFICIENT"
    ? `repeating-linear-gradient(135deg, ${tokens.status.warning.foreground} 0 2px, ${tokens.status.warning.background} 2px 5px)`
    : point.coverage_state === "UNKNOWN"
      ? `radial-gradient(${tokens.status.warning.foreground} 0.7px, transparent 0.9px)`
      : undefined;
  return {
    backgroundColor: palette[level],
    backgroundImage: texture,
    backgroundSize: point.coverage_state === "UNKNOWN" ? "5px 5px" : undefined,
    border: point.linkage_status === "LINKAGE_PENDING" ? `2px dashed ${tokens.status.warning.foreground}` : `1px solid ${tokens.brand.dark}`,
  };
}

function pointFilters(filters: OverviewRouteFilters, point: TrendPoint): FeedbackFilters {
  return {
    ...filters,
    from_utc: point.bucket_start_utc,
    to_utc: point.bucket_end_utc,
    ...(point.linkage_status === "LINKED" || point.linkage_status === "LINKAGE_PENDING" ? { linkage_status: point.linkage_status } : {}),
  };
}

function Heatmap({ points, filters, onOpenEvidence }: { points: TrendPoint[]; filters: OverviewRouteFilters; onOpenEvidence: (filters: FeedbackFilters, title: string) => void }) {
  const compactCalendar = useMediaQuery("(max-width:1199.95px)");
  const narrowCalendar = useMediaQuery("(max-width:599.95px)");
  if (!points.length) return <Typography role="status" variant="body2" color="text.secondary">No returned UTC buckets are available for this selection.</Typography>;
  const maxValue = Math.max(1, ...points.map((point) => point.value));
  const pointsByDate = new Map<string, TrendPoint[]>();
  const monthStarts = new Map<string, Date>();
  const unplacedPoints: TrendPoint[] = [];
  for (const point of points) {
    const timestamp = Date.parse(point.bucket_start_utc);
    if (Number.isNaN(timestamp)) { unplacedPoints.push(point); continue; }
    const date = new Date(timestamp);
    const monthKey = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    const dateKey = `${monthKey}-${String(date.getUTCDate()).padStart(2, "0")}`;
    pointsByDate.set(dateKey, [...(pointsByDate.get(dateKey) ?? []), point]);
    monthStarts.set(monthKey, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)));
  }
  const monthKeys = [...monthStarts.keys()].sort();
  const returnedDateKeys = [...pointsByDate.keys()].sort();
  const firstDate = returnedDateKeys.length ? new Date(`${returnedDateKeys[0]}T00:00:00Z`) : null;
  const lastDate = returnedDateKeys.length ? new Date(`${returnedDateKeys[returnedDateKeys.length - 1]}T00:00:00Z`) : null;
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const mondayOffset = (date: Date) => (date.getUTCDay() + 6) % 7;
  const calendarStart = firstDate ? new Date(firstDate.getTime() - mondayOffset(firstDate) * 24 * 60 * 60 * 1000) : null;
  const lastWeekStart = lastDate ? new Date(lastDate.getTime() - mondayOffset(lastDate) * 24 * 60 * 60 * 1000) : null;
  const weekCount = calendarStart && lastWeekStart ? Math.floor((lastWeekStart.getTime() - calendarStart.getTime()) / weekMs) + 1 : 0;
  const monthLabelsByWeek = new Map<number, Array<{ key: string; short: string; full: string }>>();
  for (const monthKey of monthKeys) {
    const monthStart = monthStarts.get(monthKey)!;
    const weekIndex = calendarStart ? Math.floor((new Date(monthStart.getTime() - mondayOffset(monthStart) * 24 * 60 * 60 * 1000).getTime() - calendarStart.getTime()) / weekMs) : -1;
    const full = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "long", year: "numeric" }).format(monthStart);
    const short = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "short" }).format(monthStart);
    monthLabelsByWeek.set(weekIndex, [...(monthLabelsByWeek.get(weekIndex) ?? []), { key: monthKey, short, full }]);
  }
  const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weekColumnWidth = narrowCalendar ? 38 : compactCalendar ? 42 : 64;
  return <Stack spacing={tokens.space.sm}>
    <Stack direction="row" spacing={tokens.space.sm} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
      <Typography variant="caption" color="text.secondary">Fewer</Typography>
      <Box aria-hidden="true" sx={{ display: "flex", gap: tokens.space.xs }}>{tokens.chart.heatmap.map((color) => <Box key={color} sx={{ width: 16, height: 10, bgcolor: color, border: 1, borderColor: "divider" }} />)}</Box>
      <Typography variant="caption" color="text.secondary">More returned records</Typography>
      <Typography variant="caption" color="text.secondary">Hatch: insufficient coverage · dots: coverage unknown · dashed outline: linkage pending</Typography>
    </Stack>
    <Box data-testid="heatmap-grid" data-week-count={weekCount} sx={{ display: "grid", gridTemplateColumns: `32px repeat(${weekCount}, ${weekColumnWidth}px)`, gridTemplateRows: `16px repeat(7, minmax(24px, auto))`, alignItems: "stretch", justifyContent: "start", width: "fit-content", maxWidth: "100%", minWidth: 0 }}>
      <Box aria-hidden="true" />
      {Array.from({ length: weekCount }, (_, weekIndex) => <Stack key={`month-header-${weekIndex}`} sx={{ minWidth: 0, alignItems: "flex-start", justifyContent: "flex-end" }}>
        {(monthLabelsByWeek.get(weekIndex) ?? []).map((month) => <Tooltip key={month.key} describeChild title={month.full}><Typography data-testid="heatmap-month-header" data-month={month.key} aria-label={month.full} component="span" variant="caption" sx={{ fontSize: 10, lineHeight: 1, fontWeight: 700, whiteSpace: "nowrap" }}>{month.short}</Typography></Tooltip>)}
      </Stack>)}
      {weekdayLabels.map((weekday, weekdayIndex) => <Fragment key={weekday}>
        <Typography data-testid="heatmap-weekday" aria-label={weekday} variant="caption" sx={{ minHeight: 24, display: "flex", alignItems: "center", fontSize: 10, color: "text.secondary" }}>{weekday}</Typography>
        {Array.from({ length: weekCount }, (_, weekIndex) => {
          if (!calendarStart) return <Box key={`${weekday}-${weekIndex}`} data-testid="heatmap-empty-slot" aria-hidden="true" sx={{ minHeight: 24 }} />;
          const date = new Date(calendarStart.getTime() + (weekIndex * 7 + weekdayIndex) * 24 * 60 * 60 * 1000);
          const dateKey = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
          const returnedPoints = pointsByDate.get(dateKey) ?? [];
          if (!returnedPoints.length) return <Box key={`${weekday}-${weekIndex}`} data-testid="heatmap-empty-slot" aria-hidden="true" sx={{ minHeight: 24 }} />;
          return <Stack key={`${weekday}-${weekIndex}`} data-testid="heatmap-returned-cell" data-returned-day={date.getUTCDate()} direction={compactCalendar ? "column" : "row"} spacing={tokens.space.xs} sx={{ minHeight: 24, minWidth: 0, alignItems: "center", justifyContent: "center" }}>
            <Typography aria-hidden="true" variant="caption" sx={{ display: narrowCalendar ? "none" : "block", fontSize: 9, lineHeight: 1, color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>{date.getUTCDate()}</Typography>
            <Stack direction={compactCalendar ? "column" : "row"} spacing={tokens.space.xs}>
              {returnedPoints.map((point, index) => <Tooltip key={`${point.bucket_start_utc}-${point.linkage_status}-${index}`} describeChild title={apiPointTooltip(point)}>
                <button data-testid="heatmap-tile" data-bucket-start={point.bucket_start_utc} data-returned-value={point.value} data-linkage-status={point.linkage_status} type="button" aria-label={`Inspect ${apiPointTooltip(point)}`} aria-description={`Technical details: ${apiPointDetail(point)}`} onClick={() => onOpenEvidence(pointFilters(filters, point), `${canvasLinkage(point.linkage_status)} · ${dateLabel(point.bucket_start_utc)}`)} style={{ width: 24, height: 24, minWidth: 24, minHeight: 24, padding: 0, borderRadius: 4, cursor: "pointer", ...pointHeatStyle(point, maxValue) }} />
              </Tooltip>)}
            </Stack>
          </Stack>;
        })}
      </Fragment>)}
    </Box>
    {unplacedPoints.length > 0 && <Stack spacing={tokens.space.xs}>
      <Typography variant="caption" color="text.secondary">Returned buckets with an unavailable UTC date</Typography>
      {unplacedPoints.map((point, index) => <Tooltip key={`${point.bucket_start_utc}-${point.linkage_status}-${index}`} describeChild title={`${new Intl.NumberFormat().format(point.value)} ${humanize(point.unit)} · ${canvasLinkage(point.linkage_status)} · Coverage ${coverageWord(point.coverage_state).toLowerCase()} · Date unavailable`}><button data-testid="heatmap-tile" data-bucket-start={point.bucket_start_utc} data-returned-value={point.value} data-linkage-status={point.linkage_status} type="button" aria-label={`Returned bucket; date unavailable. ${new Intl.NumberFormat().format(point.value)} ${humanize(point.unit)}; ${canvasLinkage(point.linkage_status)}; coverage ${coverageWord(point.coverage_state)}.`} aria-description={`Technical details: ${apiPointDetail(point)}`} onClick={() => onOpenEvidence(pointFilters(filters, point), `${canvasLinkage(point.linkage_status)} · Returned bucket`)} style={{ width: 24, height: 24, minWidth: 24, minHeight: 24, padding: 0, borderRadius: 4, cursor: "pointer", ...pointHeatStyle(point, maxValue) }} /></Tooltip>)}
    </Stack>}
  </Stack>;
}

function PulseRibbon({ days, statuses }: { days: PulseDay[]; statuses: string[] }) {
  if (!days.length || !statuses.length) return <Typography variant="caption" color="text.secondary">Coverage ribbon unavailable; the API returned no daily points.</Typography>;
  return <Stack spacing={tokens.space.xs} aria-label="Coverage ribbon">
    {statuses.map((status) => <Box key={status} sx={{ display: "grid", gridTemplateColumns: { xs: "92px minmax(0,1fr)", md: "112px minmax(0,1fr)" }, alignItems: "center", gap: tokens.space.xs }}>
      <Typography variant="caption" sx={{ fontSize: 10, whiteSpace: "nowrap" }}>{canvasLinkage(status)}</Typography>
      <Box sx={{ display: "grid", gridTemplateColumns: `repeat(${days.length}, minmax(0,1fr))`, gap: "2px" }}>
        {days.map((day) => {
          const point = day.points[status];
          return point
            ? <Tooltip key={`${status}-${day.start}`} describeChild title={apiPointTooltip(point)}><Box tabIndex={0} aria-label={`Coverage ${coverageWord(point.coverage_state)} for ${canvasLinkage(status)}. Technical details: ${apiPointDetail(point)}`} sx={{ height: 8, minWidth: 2, borderRadius: 0.5, ...coveragePattern(point.coverage_state), "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 1 } }} /></Tooltip>
            : <Box key={`${status}-${day.start}`} aria-hidden="true" sx={{ height: 8 }} />;
        })}
      </Box>
    </Box>)}
  </Stack>;
}

function PulsePlot({ days, statuses, filters, onOpenEvidence }: { days: PulseDay[]; statuses: string[]; filters: OverviewRouteFilters; onOpenEvidence: (filters: FeedbackFilters, title: string) => void }) {
  const maxValue = Math.max(1, ...days.flatMap((day) => statuses.map((status) => day.points[status]?.value ?? 0)));
  if (!days.length || !statuses.length) return <Box role="status" sx={{ py: tokens.space.lg }}><Typography variant="body2" color="text.secondary">Daily defect points are unavailable for this selection.</Typography></Box>;
  return <>
    <Box sx={{ display: { xs: "none", md: "block" } }}>
      <Stack spacing={tokens.space.xs}>
        {statuses.map((status) => {
          const points = days.map((day) => day.points[status]);
          return <Box key={status} sx={{ display: "grid", gridTemplateColumns: "112px minmax(0,1fr)", alignItems: "center", gap: tokens.space.xs }}>
            <Typography variant="caption" sx={{ fontSize: 10, fontWeight: 650 }}>{canvasLinkage(status)}</Typography>
            <Box sx={{ position: "relative", height: 52, minWidth: 0 }}>
              <svg aria-hidden="true" viewBox="0 0 1000 56" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
                <defs><linearGradient id={`pulse-area-${status.replace(/[^a-z0-9-]/gi, "-")}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={status === "LINKED" ? tokens.chart.primary : tokens.text.secondary} stopOpacity="0.28" /><stop offset="100%" stopColor={status === "LINKED" ? tokens.chart.primary : tokens.text.secondary} stopOpacity="0.02" /></linearGradient></defs>
                <line x1="0" y1="48" x2="1000" y2="48" stroke={tokens.chart.grid} strokeWidth="1" />
                <path d={buildPulseAreaPath(points, maxValue)} fill={`url(#pulse-area-${status.replace(/[^a-z0-9-]/gi, "-")})`} />
                <path d={buildPulsePath(points, maxValue)} fill="none" stroke={status === "LINKED" ? tokens.chart.primary : tokens.text.secondary} strokeWidth="2" strokeDasharray={status === "LINKAGE_PENDING" ? "5 4" : undefined} />
              </svg>
              {points.map((point, index) => {
                if (!point || point.value <= 0) return null;
                const x = days.length <= 1 ? 50 : (index / (days.length - 1)) * 100;
                const y = 46 - (point.value / maxValue) * 30;
                const style: CSSProperties = { left: `calc(14px + ${x}% - 14px)`, top: `${Math.max(0, y - 14)}px` };
                return <Tooltip key={`${status}-${point.bucket_start_utc}`} describeChild title={apiPointTooltip(point)}>
                  <button type="button" aria-label={`Inspect ${apiPointTooltip(point)}`} aria-description={`Technical details: ${apiPointDetail(point)}`} onClick={() => onOpenEvidence(pointFilters(filters, point), `${canvasLinkage(status)} · ${dateLabel(point.bucket_start_utc)}`)} style={{ ...style, position: "absolute", width: 28, height: 28, padding: 0, borderRadius: "50%", background: "transparent", border: 0, cursor: "pointer", display: "grid", placeItems: "center" }}>
                    <span aria-hidden="true" style={{ width: 13, height: 13, borderRadius: "50%", background: status === "LINKED" ? tokens.chart.primary : tokens.surface.primary, border: status === "LINKED" ? `2px solid ${tokens.chart.primary}` : `2px dashed ${tokens.text.secondary}` }} />
                  </button>
                </Tooltip>;
              })}
            </Box>
          </Box>;
        })}
      </Stack>
      <Box aria-hidden="true" sx={{ display: "grid", gridTemplateColumns: "112px minmax(0,1fr)", gap: tokens.space.xs }}><span /><Box sx={{ display: "grid", gridTemplateColumns: `repeat(${days.length}, minmax(0,1fr))` }}>{days.map((day, index) => <Typography key={day.start} variant="caption" sx={{ fontSize: 9, textAlign: "center", whiteSpace: "nowrap" }}>{index % 5 === 0 || index === days.length - 1 ? shortDay(day.start) : ""}</Typography>)}</Box></Box>
    </Box>
    <Box sx={{ display: { xs: "block", md: "none" } }}>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: tokens.space.xs }}>
        {days.flatMap((day) => statuses.flatMap((status) => {
          const point = day.points[status];
          if (!point) return [];
          return <Tooltip key={`${status}-${day.start}`} describeChild title={apiPointTooltip(point)}>
            <Button type="button" variant="outlined" aria-label={`Inspect ${apiPointTooltip(point)}`} aria-description={`Technical details: ${apiPointDetail(point)}`} onClick={() => onOpenEvidence(pointFilters(filters, point), `${canvasLinkage(status)} · ${dateLabel(point.bucket_start_utc)}`)} sx={{ justifyContent: "space-between", minHeight: 32, px: tokens.space.xs, fontSize: 12, borderStyle: status === "LINKAGE_PENDING" ? "dashed" : "solid" }}>
              <span>{dateLabel(point.bucket_start_utc)} · {canvasLinkage(status)}</span><strong>{point.value}</strong>
            </Button>
          </Tooltip>;
        }))}
      </Box>
    </Box>
  </>;
}

function TrendTable({ points, filters, page, pageCount, onPageChange, onOpenEvidence }: { points: TrendPoint[]; filters: OverviewRouteFilters; page: number; pageCount: number; onPageChange: (page: number) => void; onOpenEvidence: (filters: FeedbackFilters, title: string) => void }) {
  if (!points.length) return <Typography role="status" variant="body2" color="text.secondary">No returned UTC buckets are available for this selection.</Typography>;
  return <Stack spacing={tokens.space.sm}>
    <Table size="small" aria-label="Daily defect trend table" sx={{ tableLayout: "fixed", "& th, & td": { p: { xs: tokens.space.xs, sm: tokens.space.sm }, overflowWrap: "anywhere", verticalAlign: "middle" }, "& th": { fontSize: 12 }, "& th:nth-of-type(1)": { width: "29%" }, "& th:nth-of-type(2)": { width: "20%" }, "& th:nth-of-type(3)": { width: "21%" }, "& th:nth-of-type(4)": { width: "16%" }, "& th:nth-of-type(5)": { width: "14%" } }}>
      <TableHead><TableRow><TableCell>UTC date</TableCell><TableCell>Count</TableCell><TableCell>Coverage</TableCell><TableCell>Linkage</TableCell><TableCell>Inspect</TableCell></TableRow></TableHead>
      <TableBody>{points.map((point, index) => <TableRow key={`${point.bucket_start_utc}-${point.linkage_status}-${index}`}>
        <TableCell><Tooltip describeChild title={apiPointDetail(point)}><Typography component="span" tabIndex={0} aria-label={`UTC bucket start ${point.bucket_start_utc}; exclusive end ${point.bucket_end_utc}.`} variant="caption" sx={{ borderRadius: 0.5, "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 1 } }}>{dateLabel(point.bucket_start_utc)}</Typography></Tooltip></TableCell>
        <TableCell><Typography variant="caption" sx={{ fontVariantNumeric: "tabular-nums" }}>{new Intl.NumberFormat().format(point.value)} {humanize(point.unit)}</Typography></TableCell>
        <TableCell><Tooltip describeChild title={`Raw coverage_state: ${point.coverage_state}`}><Typography component="span" tabIndex={0} variant="caption" sx={{ borderRadius: 0.5, "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 1 } }}>{coverageWord(point.coverage_state)}</Typography></Tooltip></TableCell>
        <TableCell><Tooltip describeChild title={`Raw linkage_status: ${point.linkage_status}`}><Typography component="span" tabIndex={0} variant="caption" sx={{ borderRadius: 0.5, "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 1 } }}>{canvasLinkage(point.linkage_status)}</Typography></Tooltip></TableCell>
        <TableCell><Button size="small" onClick={() => onOpenEvidence(pointFilters(filters, point), `${canvasLinkage(point.linkage_status)} · ${dateLabel(point.bucket_start_utc)}`)} sx={{ minHeight: 28, px: tokens.space.xs }}>Inspect</Button></TableCell>
      </TableRow>)}</TableBody>
    </Table>
    <Pagination count={pageCount} page={page} onChange={(_, value) => onPageChange(value)} size="small" aria-label="Trend table pages" />
  </Stack>;
}

function ChangeCard({ complaints, filters, onOpenEvidence }: { complaints: TrendResponse | null; filters: OverviewRouteFilters; onOpenEvidence: (filters: FeedbackFilters, title: string) => void }) {
  const [mode, setMode] = useState<ChangeMode>("heatmap");
  const [page, setPage] = useState(1);
  const points = complaints?.points ?? [];
  const days = dayGroups(points);
  const statuses = [...new Set(points.map((point) => point.linkage_status))];
  const pageSize = 4;
  const pageCount = Math.max(1, Math.ceil(points.length / pageSize));
  const visibleRows = points.slice((page - 1) * pageSize, page * pageSize);

  return <Card component="section" aria-labelledby="change-heading" variant="outlined" sx={{ borderRadius: "12px" }}>
    <CardContent sx={{ p: { xs: tokens.space.md, md: tokens.space.xl }, "&:last-child": { pb: { xs: tokens.space.md, md: tokens.space.xl } } }}>
      <Stack spacing={tokens.space.md}>
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: tokens.space.md }}>
          <Box><Typography id="change-heading" component="h2" variant="subtitle1" sx={{ fontWeight: 700, fontSize: 16 }}>See What Is Changing</Typography><Typography variant="caption" color="text.secondary" sx={{ display: { xs: "block", lg: "none" } }}>Daily defect buckets returned by the selected UTC window</Typography></Box>
          <ToggleButtonGroup size="small" exclusive value={mode} aria-label="Change view" onChange={(_, next: ChangeMode | null) => { if (next) { setMode(next); setPage(1); } }}>
            <ToggleButton value="heatmap" aria-label="Heatmap view" sx={{ minHeight: 32, px: tokens.space.sm }}>Heatmap</ToggleButton>
            <ToggleButton value="pulse" aria-label="Pulse view" sx={{ minHeight: 32, px: tokens.space.sm }}>Pulse</ToggleButton>
            <ToggleButton value="table" aria-label="Trend table view" sx={{ minHeight: 32, px: tokens.space.sm }}>Table</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        <Box data-testid="signal-pulse-frame" role="group" aria-label={`${humanize(mode)} daily defect view`} sx={{ minHeight: mode === "table" ? 220 : 184, minWidth: 0, overflow: "visible" }}>
          {mode === "heatmap" && <Heatmap points={points} filters={filters} onOpenEvidence={onOpenEvidence} />}
          {mode === "pulse" && <Stack spacing={tokens.space.xs}>
            <PulsePlot days={days} statuses={statuses} filters={filters} onOpenEvidence={onOpenEvidence} />
            <PulseRibbon days={days} statuses={statuses} />
          </Stack>}
          {mode === "table" && <TrendTable points={visibleRows} filters={filters} page={page} pageCount={pageCount} onPageChange={setPage} onOpenEvidence={onOpenEvidence} />}
          {!complaints && <Typography role="status" variant="body2" color="text.secondary">Trend data is unavailable for this selection.</Typography>}
        </Box>
      </Stack>
    </CardContent>
  </Card>;
}

function statusCount(row: RankedConcern, status: LinkageState): number | null {
  return status === "LINKED" ? row.linked : row.pending;
}

function InvestigationPlot({ rows, total, onOpenEvidence }: { rows: RankedConcern[]; total: string; onOpenEvidence: (filters: FeedbackFilters, title: string) => void }) {
  const [activeArc, setActiveArc] = useState("");
  if (!rows.length) return <Typography role="status" variant="body2" color="text.secondary" sx={{ py: tokens.space.sm }}>No concerns were returned for this selection.</Typography>;
  const maxValue = Math.max(1, ...rows.flatMap((row) => [row.linked ?? 0, row.pending ?? 0]));
  const center = 110;
  return <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "160px minmax(0,1fr)" }, gap: tokens.space.md, alignItems: "center" }}>
    <Box sx={{ width: { xs: "min(100%, 220px)", md: "min(100%, 160px)" }, mx: "auto" }}>
      <svg viewBox="0 0 220 220" role="group" aria-label={`Multi-ring comparison for the returned ${rows.length} concerns; center unique defect records ${total}.`} style={{ display: "block", width: "100%", height: "auto", overflow: "visible" }}>
        {rows.slice(0, 5).map((row, index) => {
          const radius = 84 - index * 12;
          const concernColor = tokens.chart.concern[index % tokens.chart.concern.length];
          return <g key={row.key}>
      <circle cx={center} cy={center} r={radius} fill="none" stroke={tokens.surface.hairline} strokeWidth="3" />
            {LINKAGE_STATES.map((status) => {
              const value = statusCount(row, status);
              if (value === null || value === undefined || value <= 0) return null;
              const ratio = Math.min(1, value / maxValue);
              const arcRadius = status === "LINKAGE_PENDING" ? radius - 4 : radius + 1;
              const arcCircumference = 2 * Math.PI * arcRadius;
              const arc = arcCircumference * ratio;
              const coverage = status === "LINKED" ? row.linkedCoverage : row.pendingCoverage;
              const label = `Inspect ${canvasLinkage(status)} evidence for ${row.label}: ${value} feedback records; ${coverageSummary(coverage)}.`;
              const primaryTooltip = `${new Intl.NumberFormat().format(value)} feedback records · ${canvasLinkage(status)} · ${coverageSummary(coverage)}.`;
              const technicalDetail = `${primaryTooltip} Exact API identifier: ${row.code}; ${apiStatusDetail(status)}${coverage ? `; raw coverage_state: ${coverage}` : ""}.`;
              const activate = () => onOpenEvidence({ ...row.filters, linkage_status: status }, `${canvasLinkage(status)} · ${row.label}`);
              const handleArcKey = (event: KeyboardEvent<SVGGElement>) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  activate();
                }
              };
              const arcKey = `${row.key}:${status}`;
              const highlighted = activeArc === arcKey;
              if (status === "LINKAGE_PENDING") {
                const dashCount = Math.max(1, Math.floor(arc / 7));
                return <Tooltip key={status} describeChild title={primaryTooltip}><g data-testid="radial-arc-control" data-linkage-status={status} role="button" tabIndex={0} aria-label={label} aria-description={`Technical details: ${technicalDetail}`} style={{ cursor: "pointer", filter: highlighted ? `drop-shadow(0 0 3px ${tokens.focus.onLight})` : undefined }} onClick={activate} onKeyDown={handleArcKey} onFocus={() => setActiveArc(arcKey)} onBlur={() => setActiveArc("")} onMouseEnter={() => setActiveArc(arcKey)} onMouseLeave={() => setActiveArc("")}>
                  <circle data-testid="radial-arc-target" cx={center} cy={center} r={arcRadius} fill="none" stroke="transparent" strokeWidth="24" strokeDasharray={`${arc} ${arcCircumference}`} strokeDashoffset={arcCircumference * 0.25} pointerEvents="stroke" aria-hidden="true" />
                  {highlighted && <circle cx={center} cy={center} r={arcRadius} fill="none" stroke={tokens.focus.onLight} strokeWidth="6" strokeDasharray={`${arc} ${arcCircumference}`} strokeDashoffset={arcCircumference * 0.25} pointerEvents="none" />}
                  {Array.from({ length: dashCount }, (_, dashIndex) => {
                    const turn = 360 * ratio / dashCount;
                    const startAngle = -90 + dashIndex * turn;
                    const endAngle = startAngle + turn * 0.55;
                    return <path key={dashIndex} d={arcSegmentPath(center, center, arcRadius, startAngle, endAngle)} fill="none" stroke={highlighted ? tokens.focus.onLight : concernColor} strokeWidth={highlighted ? "5" : "2.5"} strokeLinecap="round" pointerEvents="none" />;
                  })}
                </g></Tooltip>;
              }
              return <Tooltip key={status} describeChild title={primaryTooltip}><g data-testid="radial-arc-control" data-linkage-status={status} role="button" tabIndex={0} aria-label={label} aria-description={`Technical details: ${technicalDetail}`} style={{ cursor: "pointer", filter: highlighted ? `drop-shadow(0 0 3px ${tokens.focus.onLight})` : undefined }} onClick={activate} onKeyDown={handleArcKey} onFocus={() => setActiveArc(arcKey)} onBlur={() => setActiveArc("")} onMouseEnter={() => setActiveArc(arcKey)} onMouseLeave={() => setActiveArc("")}>
                <circle data-testid="radial-arc-target" cx={center} cy={center} r={arcRadius} fill="none" stroke="transparent" strokeWidth="24" strokeDasharray={`${arc} ${arcCircumference}`} strokeDashoffset={arcCircumference * 0.25} pointerEvents="stroke" aria-hidden="true" />
                <circle cx={center} cy={center} r={arcRadius} fill="none" stroke={highlighted ? tokens.focus.onLight : concernColor} strokeWidth={highlighted ? "7" : "3"} strokeLinecap="round" strokeDasharray={`${arc} ${arcCircumference}`} strokeDashoffset={arcCircumference * 0.25} pointerEvents="none" />
              </g></Tooltip>;
            })}
          </g>;
        })}
        <circle cx={center} cy={center} r="25" fill={tokens.surface.primary} stroke={tokens.surface.hairline} strokeWidth="1" />
        <text x={center} y="105" textAnchor="middle" fill={tokens.text.secondary} fontSize="6.5">Defect Concerns</text>
        <text x={center} y="119" textAnchor="middle" fill={tokens.text.primary} fontSize="11" fontWeight="700">{total}</text>
      </svg>
      <Stack direction="row" spacing={tokens.space.sm} useFlexGap sx={{ justifyContent: "center", flexWrap: "wrap", mt: tokens.space.micro }}>
        <Typography variant="caption"><Box component="span" aria-hidden="true" sx={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", bgcolor: tokens.status.success.signal, border: `1px solid ${tokens.brand.dark}`, verticalAlign: "middle", mr: tokens.space.xs }} />Linked</Typography><Typography variant="caption"><Box component="span" aria-hidden="true" sx={{ color: tokens.status.warning.foreground }}>┄</Box> Pending link</Typography>
      </Stack>
    </Box>
    <Stack component="ol" aria-label="Returned concerns in API order" spacing={tokens.space.md} sx={{ m: 0, p: 0, listStyle: "none" }}>
      {rows.slice(0, 5).map((row, index) => <Card component="li" key={row.key} variant="outlined" sx={{ borderRadius: 1, boxShadow: "none" }}>
        <CardContent sx={{ p: { xs: tokens.space.sm, md: tokens.space.md }, "&:last-child": { pb: { xs: tokens.space.sm, md: tokens.space.md } } }}>
          <Stack spacing={tokens.space.sm}>
            <Stack direction="row" spacing={tokens.space.xs} sx={{ alignItems: "center", minWidth: 0 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{index + 1}.</Typography>
              <Typography variant="caption" sx={{ fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.label}</Typography>
              <Tooltip describeChild title={`Exact API identifier: ${row.code}`}><Typography component="span" tabIndex={0} variant="caption" color="text.secondary" sx={{ ml: "auto", maxWidth: 112, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flexShrink: 0, px: tokens.space.xs, borderRadius: 0.5, bgcolor: tokens.surface.subtle, "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 1 } }}>{tabLabelCode(row.code)}</Typography></Tooltip>
            </Stack>
            <Stack direction="row" spacing={tokens.space.xs} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
              {row.metadata && <Typography variant="caption" color="text.secondary" sx={{ mr: "auto", maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.metadata}</Typography>}
              <Chip size="small" label={row.linked == null ? "Linked unavailable" : `${row.linked} Linked`} sx={{ height: 22, bgcolor: tokens.status.success.background, color: tokens.status.success.foreground, "& .MuiChip-label": { px: tokens.space.compact, fontSize: 12, fontVariantNumeric: tokens.typography.numerals } }} />
              <Chip size="small" label={row.pending == null ? "Pending unavailable" : `${row.pending} Pending`} sx={{ height: 22, bgcolor: tokens.status.warning.background, color: tokens.status.warning.foreground, "& .MuiChip-label": { px: tokens.space.compact, fontSize: 12, fontVariantNumeric: tokens.typography.numerals } }} />
              <Button size="small" aria-label={`Investigate feedback for ${row.label}`} onClick={() => onOpenEvidence(row.filters, `Matching filters · ${row.label}`)} sx={{ ml: "auto", minHeight: 24, px: tokens.space.xs, flexShrink: 0, whiteSpace: "nowrap", fontSize: 12 }}>Investigate feedback ›</Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>)}
    </Stack>
  </Box>;
}

function tabLabelCode(value: string): string {
  return humanize(value);
}

function InvestigationTable({ rows, tab, onOpenEvidence, onShowPairs }: { rows: RankedConcern[]; tab: StoryTab; onOpenEvidence: (filters: FeedbackFilters, title: string) => void; onShowPairs: (productId: string) => void }) {
  if (!rows.length) return <Typography role="status" variant="body2" color="text.secondary" sx={{ py: tokens.space.sm }}>No concerns were returned for this selection.</Typography>;
  return <Table size="small" aria-label="Investigation concerns by linkage status" sx={{ tableLayout: "fixed", "& th, & td": { p: { xs: tokens.space.xs, sm: tokens.space.sm }, overflowWrap: "anywhere", verticalAlign: "middle" }, "& th": { fontSize: 11 } }}>
    <TableHead><TableRow><TableCell>Concern / API code</TableCell><TableCell>Linked</TableCell><TableCell>Pending</TableCell><TableCell>Actions</TableCell>{tab === "products" && <TableCell>Pairs</TableCell>}</TableRow></TableHead>
    <TableBody>{rows.map((row) => <TableRow key={row.key}>
      <TableCell><Typography variant="caption" sx={{ fontWeight: 600 }}>{row.label}</Typography><Typography component="code" variant="caption" sx={{ display: "block", color: "text.secondary", overflowWrap: "anywhere" }}>{row.code}</Typography></TableCell>
      {LINKAGE_STATES.map((status) => {
        const value = statusCount(row, status);
        return <TableCell key={status}>{value === null || value === undefined ? <Typography variant="caption">Unavailable</Typography> : <Tooltip describeChild title={`Raw linkage_status: ${status}`}><Button size="small" aria-label={`Inspect ${canvasLinkage(status)} evidence for ${row.label}: ${value} feedback records`} onClick={() => onOpenEvidence({ ...row.filters, linkage_status: status }, `${canvasLinkage(status)} · ${row.label}`)} sx={{ minHeight: 30, px: tokens.space.compact }}>{new Intl.NumberFormat().format(value)}</Button></Tooltip>}</TableCell>;
      })}
      <TableCell><Button size="small" aria-label={`Investigate feedback for ${row.label}`} onClick={() => onOpenEvidence(row.filters, `Matching filters · ${row.label}`)} sx={{ minHeight: 30, px: tokens.space.xs }}>Investigate feedback ›</Button></TableCell>
      {tab === "products" && <TableCell>{row.productId && <Button size="small" onClick={() => onShowPairs(row.productId!)} sx={{ minHeight: 30, px: tokens.space.xs }}>Pairs</Button>}</TableCell>}
    </TableRow>)}</TableBody>
  </Table>;
}

function EvidenceDrawer({ open, filters, title, context, onClose, onExploreFeedback }: { open: boolean; filters: FeedbackFilters; title: string; context: DemoContext; onClose: () => void; onExploreFeedback: (filters?: Partial<FeedbackRouteState>, feedbackIds?: string[]) => void }) {
  const [rows, setRows] = useState<EvidenceRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const drawerRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError("");
    apiFetch(`/feedback?${evidenceParams(context, filters, page).toString()}`, { credentials: "include", headers: { Accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Matching evidence could not be loaded (HTTP ${response.status}).`);
        return await response.json() as { items: EvidenceRow[]; page?: { total_items?: number; total_pages?: number } };
      })
      .then(async (result) => {
        const details = await Promise.all(result.items.map(async (row) => {
          const query = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
          try {
            const response = await apiFetch(`/feedback/${encodeURIComponent(row.feedback_id)}?${query.toString()}`, { credentials: "include", headers: { Accept: "application/json" } });
            return response.ok ? await response.json() as Partial<EvidenceRow> : {};
          } catch {
            return {};
          }
        }));
        if (active) {
          setRows(result.items.map((row, index) => ({ ...row, ...details[index] })));
          setTotal(result.page?.total_items ?? result.items.length);
          setTotalPages(Math.max(1, result.page?.total_pages ?? 1));
        }
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Matching evidence could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [context, filters, open, page]);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", closeOnEscape, true);
    return () => document.removeEventListener("keydown", closeOnEscape, true);
  }, [open, onClose]);

  useEffect(() => {
    if (open) window.requestAnimationFrame(() => drawerRef.current?.focus());
    else setPage(1);
  }, [open]);

  const filterTokens: Array<[string, string | undefined]> = [
    ["Source", filters.source_type ? humanize(filters.source_type) : undefined],
    ["Product", filters.product_id],
    ["Supplier", filters.supplier_id],
    ["Batch", filters.batch_id],
    ["Category", filters.category_code],
    ["Defect", filters.logical_defect_id],
    ["Classification", filters.classification_status ? humanize(filters.classification_status) : undefined],
    ["Linkage", filters.linkage_status ? canvasLinkage(filters.linkage_status) : undefined],
    ["From UTC", filters.from_utc ? dateLabel(filters.from_utc) : undefined],
    ["To UTC", filters.to_utc ? dateLabel(filters.to_utc) : undefined],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const rangeTotal = total ?? rows.length;
  const rangeStart = rangeTotal === 0 ? 0 : (page - 1) * 8 + 1;
  const rangeEnd = Math.min(page * 8, rangeTotal);

  return <Drawer anchor="right" open={open} onClose={onClose} transitionDuration={reducedMotion ? 0 : 225} ModalProps={{ keepMounted: false }} slotProps={{ paper: { ref: drawerRef, tabIndex: -1, role: "dialog", "aria-modal": true, "aria-labelledby": "matching-evidence-title", onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } }, sx: { width: { xs: "100vw", sm: 420 }, maxWidth: "100vw", height: "100dvh", display: "flex", flexDirection: "column", overflow: "hidden", bgcolor: "background.paper" } } }}>
    <Box data-testid="matching-evidence-scroll" sx={{ flex: 1, minHeight: 0, overflowY: "auto", p: tokens.space.lg }}>
      <Stack spacing={tokens.space.comfortable}>
        <Stack direction="row" spacing={tokens.space.sm} sx={{ alignItems: "center", justifyContent: "space-between" }}><Box><Typography component="h2" id="matching-evidence-title" variant="h6">Matching Evidence</Typography><Typography variant="body2" color="text.secondary">{title}</Typography></Box><Button onClick={onClose} sx={{ minHeight: 36 }}>Close</Button></Stack>
        <Box component="section" aria-label="Applied filters and provenance">
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: tokens.space.xs }}>Applied filters · {providerName(context.classifier_provider)} · taxonomy {context.taxonomy_version_id}</Typography>
          {filterTokens.length ? <Stack direction="row" spacing={tokens.space.xs} useFlexGap sx={{ flexWrap: "wrap" }}>{filterTokens.map(([label, value]) => {
            const rawUtcValue = label === "From UTC" ? filters.from_utc : label === "To UTC" ? filters.to_utc : undefined;
            const filterLabel = `${label}: ${value}`;
            const accessibleLabel = rawUtcValue ? `${filterLabel}; exact UTC value: ${rawUtcValue}` : filterLabel;
            return <Tooltip key={label} describeChild title={rawUtcValue ? `Exact UTC filter value: ${rawUtcValue}` : filterLabel}>
              <Chip tabIndex={0} aria-label={accessibleLabel} size="small" variant="outlined" label={filterLabel} />
            </Tooltip>;
          })}</Stack> : <Typography variant="caption" color="text.secondary">No additional filters are applied.</Typography>}
        </Box>
        <Alert severity="info" sx={{ py: 0 }}>This list shows feedback matching the applied filters. It does not claim exact membership in a trend or concern.</Alert>
        {loading && <Box role="status"><CircularProgress size={20} aria-label="Loading matching evidence" /></Box>}
        {error && <Alert severity="error">{error}</Alert>}
        {!loading && !error && <>
          <Typography variant="body2" sx={{ fontWeight: 650 }}>{total === null ? rows.length : new Intl.NumberFormat().format(total)} matching feedback records</Typography>
          {rows.length ? <Stack component="ul" spacing={tokens.space.compact} sx={{ p: 0, m: 0, listStyle: "none" }}>
            {rows.map((row) => <Box component="li" key={row.feedback_id} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, p: tokens.space.sm }}>
              <Typography variant="body2" sx={{ fontWeight: 650, overflowWrap: "anywhere" }}>{row.product_id} · {humanize(row.source_type)} · {dateTimeLabel(row.event_time_utc)}</Typography>
              <Tooltip describeChild title={`Exact event time UTC: ${row.event_time_utc}`}><Typography component="span" tabIndex={0} aria-label={`Exact event time UTC: ${row.event_time_utc}`} variant="caption" color="text.secondary" sx={{ borderRadius: 0.5, "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 1 } }}>Event time detail</Typography></Tooltip>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", overflowWrap: "anywhere" }}>Source record {row.source_record_id} · {canvasLinkage(row.linkage_status)} · {row.supplier_id ?? row.reported_supplier_id ?? "Supplier unavailable"} / {row.batch_id ?? row.reported_batch_id ?? "Batch unavailable"}</Typography>
              {row.classification ? <Tooltip describeChild title={`Raw classification status: ${row.classification.status}${row.classification.labels.map((label) => label.category_code ? `; category_code: ${label.category_code}` : "").join("")}`}><Typography component="span" tabIndex={0} variant="caption" sx={{ display: "block", width: "fit-content", borderRadius: 0.5, "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 1 } }}>{humanize(row.classification.status)} · {row.classification.labels.map((label) => label.display_name || label.category_name).join(", ") || "No returned label"}</Typography></Tooltip> : <Typography variant="caption" color="text.secondary">No matching classification summary</Typography>}
              <Typography variant="body2" sx={{ mt: tokens.space.xs, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{row.feedback_text ?? "Feedback text unavailable in the returned record."}</Typography>
            </Box>)}
          </Stack> : <Typography role="status" color="text.secondary">No feedback records match these filters.</Typography>}
        </>}
      </Stack>
    </Box>
    <Box data-testid="matching-evidence-footer" sx={{ flexShrink: 0, p: tokens.space.md, borderTop: 1, borderColor: "divider", bgcolor: "background.paper" }}>
      <Stack spacing={tokens.space.compact}>
        <Stack direction="row" spacing={tokens.space.sm} sx={{ minWidth: 0, alignItems: "center", justifyContent: "space-between" }}>
          <Typography variant="caption" aria-live="polite" sx={{ fontVariantNumeric: "tabular-nums", minWidth: 0 }}>
            {loading ? "Loading matching evidence…" : error ? "Evidence range unavailable" : `Showing ${rangeStart}–${rangeEnd} of ${new Intl.NumberFormat().format(rangeTotal)} matching records`}
          </Typography>
          {totalPages > 1 && <Pagination count={totalPages} page={page} onChange={(_, value) => setPage(value)} size="small" aria-label="Matching evidence pages" disabled={loading || Boolean(error)} sx={{ flexShrink: 0 }} />}
        </Stack>
        <Button fullWidth variant="contained" onClick={() => { onClose(); onExploreFeedback(filters); }} sx={{ minHeight: 44 }}>Open in Feedback Explorer</Button>
      </Stack>
    </Box>
  </Drawer>;
}

export function OverviewStory(props: OverviewStoryProps) {
  const { context, summary, complaints, categories, products, supplierBatch, supplierBatchLoading, supplierBatchError, selectedProductId, onSelectedProductChange, filters, chartError, demoTrend, demoTrendError, demoDetailError, demoProduct, demoLabels, demoPairs, onExploreFeedback } = props;
  const [tab, setTab] = useState<StoryTab>("products");
  const [mode, setMode] = useState<StoryMode>("visual");
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState<{ filters: FeedbackFilters; title: string } | null>(null);
  const lastEvidenceActionRef = useRef<HTMLElement | SVGElement | null>(null);
  const drawerTriggerRef = useRef<HTMLElement | SVGElement | null>(null);
  const pageSize = mode === "table" ? 4 : 5;
  if (!summary) return null;
  const fromUtc = complaints?.applied_filters.from_utc ?? filters.from_utc;
  const toUtc = complaints?.applied_filters.to_utc ?? filters.to_utc;
  const parsedPairRows = pairConcerns(supplierBatch?.points ?? [], filters, selectedProductId, supplierBatch?.applied_filters.from_utc ?? fromUtc, supplierBatch?.applied_filters.to_utc ?? toUtc);
  const pairShapeUnsupported = Boolean(supplierBatch?.points.length && parsedPairRows.length === 0);
  const rowsByTab: Record<StoryTab, RankedConcern[]> = {
    products: productConcerns(products, filters, fromUtc, toUtc),
    categories: categoryConcerns(categories?.points ?? [], filters, categories?.applied_filters.from_utc ?? fromUtc, categories?.applied_filters.to_utc ?? toUtc),
    pairs: pairShapeUnsupported ? unsupportedPairRows(supplierBatch?.points ?? [], filters, selectedProductId) : parsedPairRows,
  };
  const activeRows = rowsByTab[tab];
  const pageCount = Math.max(1, Math.ceil(activeRows.length / pageSize));
  const visibleRows = activeRows.slice((page - 1) * pageSize, page * pageSize);
  function rememberEvidenceAction(target: EventTarget | null) {
    if (!(target instanceof Element)) return;
    const control = target.closest("button, [role='button']");
    if (control instanceof HTMLElement || control instanceof SVGElement) lastEvidenceActionRef.current = control;
  }
  function showEvidence(nextFilters: FeedbackFilters, title: string) {
    const activeElement = document.activeElement;
    drawerTriggerRef.current = lastEvidenceActionRef.current?.isConnected
      ? lastEvidenceActionRef.current
      : activeElement instanceof HTMLElement || activeElement instanceof SVGElement ? activeElement : null;
    lastEvidenceActionRef.current = null;
    setDrawer({
      filters: {
        ...(filters.source_type ? { source_type: filters.source_type } : {}),
        ...(filters.product_id ? { product_id: filters.product_id } : {}),
        ...(filters.supplier_id ? { supplier_id: filters.supplier_id } : {}),
        ...(filters.batch_id ? { batch_id: filters.batch_id } : {}),
        ...(filters.category_code ? { category_code: filters.category_code } : {}),
        ...(filters.logical_defect_id ? { logical_defect_id: filters.logical_defect_id } : {}),
        ...(fromUtc ? { from_utc: fromUtc } : {}),
        ...(toUtc ? { to_utc: toUtc } : {}),
        ...nextFilters,
      },
      title,
    });
  }
  function closeEvidence() {
    const trigger = drawerTriggerRef.current;
    setDrawer(null);
    if (!trigger) return;
    window.setTimeout(() => {
      if (trigger.isConnected) trigger.focus();
      if (drawerTriggerRef.current === trigger) drawerTriggerRef.current = null;
    }, 250);
  }

  function selectTab(_event: SyntheticEvent, next: StoryTab | null) {
    if (next) { setTab(next); setPage(1); }
  }

  return <Stack data-testid="overview-story" onClickCapture={(event) => rememberEvidenceAction(event.target)} onFocusCapture={(event) => rememberEvidenceAction(event.target)} spacing={{ xs: tokens.space.lg, md: tokens.space.xl }} sx={{ width: "100%", maxWidth: "100%", minWidth: 0 }}>
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.62fr) minmax(320px, 1fr)" }, gap: { xs: tokens.space.md, md: tokens.space.lg } }}>
      <QualitySignalCard summary={summary} points={complaints?.points ?? []} />
      <ReturnsFreshnessCard summary={summary} context={context} filters={filters} appliedFrom={fromUtc} appliedTo={toUtc} />
    </Box>
    <ChangeCard complaints={complaints} filters={filters} onOpenEvidence={showEvidence} />
    <Card component="section" aria-labelledby="investigation-heading" variant="outlined" sx={{ borderRadius: "12px" }}>
      <CardContent sx={{ p: { xs: tokens.space.md, md: tokens.space.xl }, "&:last-child": { pb: { xs: tokens.space.md, md: tokens.space.xl } } }}>
        <Stack spacing={tokens.space.md}>
          <Stack direction={{ xs: "column", sm: "row" }} sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, gap: tokens.space.md }}>
            <Box><Typography id="investigation-heading" component="h2" variant="subtitle1" sx={{ fontWeight: 700, fontSize: 16 }}>Where to Investigate</Typography><Typography variant="caption" color="text.secondary" sx={{ display: { xs: "block", lg: "none" } }}>Explore returned concerns and inspect records matching the applied filters.</Typography></Box>
            <ToggleButtonGroup size="small" exclusive value={mode} aria-label="Investigation display" onChange={(_, next: StoryMode | null) => { if (next) { setMode(next); setPage(1); } }}>
              <ToggleButton value="visual" aria-label="Visual investigation view" sx={{ minHeight: 32, px: tokens.space.sm }}>Visual</ToggleButton>
              <ToggleButton value="table" aria-label="Table investigation view" sx={{ minHeight: 32, px: tokens.space.sm }}>Table</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
          <Tabs value={tab} onChange={selectTab} variant="fullWidth" aria-label="Investigation dimensions" sx={{ minHeight: 32, "& .MuiTab-root": { minHeight: 32, py: tokens.space.micro, px: tokens.space.xs, fontSize: { xs: 11, sm: 13 }, textTransform: "none" } }}>
            <Tab value="products" label="Products" aria-label="Products tab" />
            <Tab value="categories" label="Defect Categories" aria-label="Defect categories tab" />
            <Tab value="pairs" label="Supplier–Batch Pairs" aria-label="Supplier–batch pairs tab" />
          </Tabs>
          {tab === "pairs" && <Stack direction={{ xs: "column", sm: "row" }} spacing={tokens.space.md} sx={{ alignItems: { sm: "center" } }}>
            <FormControl size="small" sx={{ minWidth: { xs: "100%", sm: 280 } }}>
              <InputLabel id="supplier-batch-product-label">Product</InputLabel>
              <Select labelId="supplier-batch-product-label" label="Product" value={selectedProductId} onChange={(event) => { onSelectedProductChange(event.target.value); setPage(1); }}>
                {!products.some((product) => product.product_id === selectedProductId) && selectedProductId && <MenuItem value={selectedProductId}>{selectedProductId}</MenuItem>}
                {products.map((product) => <MenuItem key={product.product_id} value={product.product_id}>{product.name || product.product_id}</MenuItem>)}
              </Select>
            </FormControl>
            <Typography variant="caption" color="text.secondary">The selected product, date window, engine, and taxonomy scope the returned comparison.</Typography>
          </Stack>}
          <Box data-testid="investigation-frame" role="tabpanel" aria-label={`${humanize(tab)} ${humanize(mode)} investigation`} sx={{ minHeight: 160, minWidth: 0, overflow: "visible" }}>
            {tab === "pairs" && supplierBatchLoading && <Typography role="status" variant="caption">Loading supplier–batch concerns…</Typography>}
            {tab === "pairs" && supplierBatchError && <Alert severity="warning">{supplierBatchError}</Alert>}
            {tab === "pairs" && !selectedProductId && <Typography role="status" variant="body2" color="text.secondary">Choose a product to view its supplier–batch comparison.</Typography>}
            {tab === "pairs" && selectedProductId && !supplierBatchLoading && !supplierBatchError && !supplierBatch?.points.length && <Typography role="status" variant="body2" color="text.secondary">No supplier–batch trend rows were returned for this product and window.</Typography>}
            {tab === "pairs" && pairShapeUnsupported && !supplierBatchLoading && !supplierBatchError && mode === "visual" && <Alert severity="info">The API returned trend rows without the supported supplier–batch key shape. The visual is unavailable; Table shows the returned values without inferring pair identities.</Alert>}
            {!(tab === "pairs" && (supplierBatchLoading || supplierBatchError || !selectedProductId || !supplierBatch?.points.length || pairShapeUnsupported && mode === "visual")) && mode === "visual" && <InvestigationPlot rows={visibleRows} total={kpiText(summary.kpis.unique_defect_feedback_records)} onOpenEvidence={showEvidence} />}
            {!(tab === "pairs" && (supplierBatchLoading || supplierBatchError || !selectedProductId || !supplierBatch?.points.length)) && mode === "table" && <InvestigationTable rows={visibleRows} tab={tab} onOpenEvidence={showEvidence} onShowPairs={(productId) => { onSelectedProductChange(productId); setTab("pairs"); setPage(1); }} />}
          </Box>
          {pageCount > 1 && <Pagination count={pageCount} page={page} onChange={(_, value) => setPage(value)} size="small" aria-label={`${humanize(tab)} investigation pages`} />}
          {chartError && <Alert severity="warning">{chartError}</Alert>}
        </Stack>
      </CardContent>
    </Card>
    {context.classifier_provider === "LOCAL_DEMO" && !demoTrend && demoTrendError && <Alert severity="warning">{demoTrendError}</Alert>}
    {context.classifier_provider === "LOCAL_DEMO" && demoTrend && <Accordion disableGutters variant="outlined" sx={{ borderRadius: 1, "&:before": { display: "none" } }}>
      <AccordionSummary expandIcon={<span aria-hidden="true">⌄</span>} aria-controls="emerging-insights-details" id="emerging-insights-summary" sx={{ minHeight: 44, "& .MuiAccordionSummary-content": { my: tokens.space.xs } }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={tokens.space.xs} sx={{ alignItems: { sm: "center" } }}><Typography component="h2" variant="subtitle2" sx={{ fontWeight: 700 }}>Emerging Defect Insights</Typography><Chip size="small" label="Provisional · synthetic source data" color="warning" variant="outlined" /></Stack>
      </AccordionSummary>
      <AccordionDetails id="emerging-insights-details" sx={{ pt: 0 }}>
        <Stack spacing={tokens.space.sm}>
          <Alert severity="warning">Local Classification uses deterministic rules on synthetic source data. This comparison does not assign risk, activate production detection, create incidents, or send notifications.</Alert>
          {demoDetailError && <Typography variant="caption" color="text.secondary">{demoDetailError}</Typography>}
          <Typography variant="body2"><strong>{demoTrend.trend_state.replaceAll("_", " ")}</strong> · Observation: {demoTrend.observed_defect_feedback_count} feedback records · Normalized baseline: {demoTrend.normalized_baseline_7d_count ?? "Unavailable"} · Prior 28-day baseline: {demoTrend.baseline_defect_feedback_count}.</Typography>
          <Typography variant="caption">Observed UTC window: {demoTrend.observed_start_utc} through {demoTrend.observed_end_utc} · Baseline: {demoTrend.baseline_start_utc} through {demoTrend.baseline_end_utc}</Typography>
          <Stack direction="row" spacing={tokens.space.sm} useFlexGap sx={{ flexWrap: "wrap" }}><Chip size="small" label={`Source coverage · ${demoTrend.source_coverage_state}`} variant="outlined" /><Chip size="small" label={`Classification coverage · ${demoTrend.classification_coverage_state}`} variant="outlined" /><Chip size="small" label={`Ruleset · ${demoTrend.local_ruleset_version}`} variant="outlined" /><Chip size="small" label={`${demoTrend.feedback_ids.length} contributing records`} variant="outlined" /></Stack>
          <Typography variant="caption">Product: {demoProduct?.name || "Not available"} · {demoProduct?.category || "Category not available"}</Typography>
          <Typography variant="caption">Defect labels: {demoLabels.length ? demoLabels.map((item) => `${item.category} / ${item.name}`).join(" · ") : "Not available"}</Typography>
          <Typography variant="caption">Supplier–batch: {demoPairs.length ? demoPairs.map((item) => `${item.supplier ?? "Not available"} / ${item.batch ?? "Not available"} · ${item.linkage}`).join(" · ") : "Not available"}</Typography>
          <Button variant="outlined" disabled={!demoTrend.feedback_ids.length} onClick={() => onExploreFeedback({ product_id: demoProduct?.productId }, demoTrend.feedback_ids)} sx={{ minHeight: 36, alignSelf: "flex-start" }}>View contributing feedback ({demoTrend.feedback_ids.length})</Button>
        </Stack>
      </AccordionDetails>
    </Accordion>}
    <EvidenceDrawer open={Boolean(drawer)} filters={drawer?.filters ?? {}} title={drawer?.title ?? ""} context={context} onClose={closeEvidence} onExploreFeedback={onExploreFeedback} />
  </Stack>;
}
