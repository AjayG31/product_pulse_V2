import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";

export type DemoContext = {
  classifier_provider: "" | "LOCAL_DEMO";
  taxonomy_version_id: string;
};

export const DEMO_TAXONOMY_VERSION_ID = "tax_local_demo_apparel_v1";
const DEMO_TAXONOMY_LABEL = "Synthetic apparel taxonomy review v1";

type Kpi = { value: number | null; unit: string; definition_status: string; numerator?: number | null; denominator?: number | null };
type DashboardSummary = {
  generated_at: string;
  applied_filters: { classifier_provider: string; taxonomy_version_id: string };
  kpis: Record<string, Kpi>;
  freshness: {
    last_successful_import_at?: string | null;
    last_successful_classification_at?: string | null;
    queued_jobs: number;
    running_jobs: number;
    failed_jobs: number;
    stale: boolean;
    coverage_status: string;
    windows_awaiting_coverage: number;
  };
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
  const response = await fetch(url, { credentials: "include", headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`The request could not be completed (HTTP ${response.status}).`);
  return (await response.json()) as T;
}

function contextReady(context: DemoContext): boolean {
  return context.classifier_provider === "LOCAL_DEMO" && context.taxonomy_version_id.length > 0;
}

function ContextPrompt() {
  return <Alert severity="info">Choose LOCAL_DEMO and an explicit taxonomy version to load stored results.</Alert>;
}

export function DemoContextSelector({ value, onChange }: { value: DemoContext; onChange: (next: DemoContext) => void }) {
  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ my: 2, maxWidth: 900 }}>
      <FormControl fullWidth size="small">
        <InputLabel id="classifier-context-label">Classifier stream</InputLabel>
        <Select
          labelId="classifier-context-label"
          label="Classifier stream"
          value={value.classifier_provider}
          onChange={(event) => onChange({ classifier_provider: event.target.value as DemoContext["classifier_provider"], taxonomy_version_id: "" })}
        >
          <MenuItem value=""><em>Choose a stream</em></MenuItem>
          <MenuItem value="LOCAL_DEMO">LOCAL_DEMO — synthetic demo</MenuItem>
        </Select>
      </FormControl>
      <FormControl fullWidth size="small" disabled={value.classifier_provider !== "LOCAL_DEMO"}>
        <InputLabel id="taxonomy-context-label">Taxonomy version</InputLabel>
        <Select
          labelId="taxonomy-context-label"
          label="Taxonomy version"
          value={value.taxonomy_version_id}
          onChange={(event) => onChange({ ...value, taxonomy_version_id: event.target.value })}
        >
          <MenuItem value=""><em>Choose a taxonomy version</em></MenuItem>
          <MenuItem value={DEMO_TAXONOMY_VERSION_ID}>{DEMO_TAXONOMY_LABEL} ({DEMO_TAXONOMY_VERSION_ID})</MenuItem>
        </Select>
      </FormControl>
    </Stack>
  );
}

const KPI_FIELDS: Array<[string, string]> = [
  ["feedback_records_analyzed", "Feedback records analyzed"],
  ["classification_coverage", "Classification coverage"],
  ["unique_defect_feedback_records", "Unique defect feedback records"],
  ["unclassified_feedback_records", "Unclassified feedback records"],
  ["return_records", "Return records"],
  ["returned_units", "Returned units"],
  ["active_warnings", "Active warnings"],
  ["critical_warnings", "Critical warnings"],
  ["products_at_risk", "Products at risk"],
];

function displayKpi(metric: Kpi): string {
  if (metric.value === null) return metric.definition_status === "PENDING_DEFINITION" ? "Definition pending" : "Not available";
  if (metric.unit === "fraction") return `${(metric.value * 100).toFixed(1)}%`;
  return new Intl.NumberFormat().format(metric.value);
}

function trendLabel(state: string): string {
  const labels: Record<string, string> = {
    PROVISIONAL_INCREASE: "Provisional increase",
    PROVISIONAL_DECREASE: "Provisional decrease",
    PROVISIONAL_NO_CHANGE: "Provisional no change",
    ZERO_BASELINE: "Baseline is zero; counts shown without a ratio",
    INSUFFICIENT_COVERAGE: "Insufficient source coverage; comparison unavailable",
    INCOMPLETE_CLASSIFICATION: "Classification coverage is incomplete; comparison unavailable",
  };
  return labels[state] ?? "Trend status unavailable";
}

export function OverviewDashboard({ context, onExploreFeedback }: { context: DemoContext; onExploreFeedback: (productId?: string, feedbackIds?: string[]) => void }) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [trend, setTrend] = useState<DemoTrend | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [requestNumber, setRequestNumber] = useState(0);
  const refreshingRef = useRef(false);
  const hasSummaryRef = useRef(false);
  const enabled = contextReady(context);

  const refresh = useCallback(async () => {
    if (!enabled || refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setLoading(!hasSummaryRef.current);
    setError("");
    const common = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id });
    try {
      const [nextSummary, nextTrend] = await Promise.all([
        getJson<DashboardSummary>(`/dashboard/summary?${common.toString()}`),
        getJson<DemoTrend>(`/dashboard/provisional-demo-trends?${common.toString()}&as_of_utc=2026-12-07T00%3A00%3A00Z`),
      ]);
      setSummary(nextSummary);
      setTrend(nextTrend);
      hasSummaryRef.current = true;
      setRequestNumber((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dashboard data could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
      refreshingRef.current = false;
    }
  }, [context.classifier_provider, context.taxonomy_version_id, enabled]);

  useEffect(() => {
    setSummary(null);
    setTrend(null);
    setError("");
    hasSummaryRef.current = false;
    if (!enabled) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(timer);
  }, [context.classifier_provider, context.taxonomy_version_id, enabled, refresh]);

  if (!enabled) return <ContextPrompt />;
  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
        <Box>
          <Typography component="h1" variant="h4">Overview Dashboard</Typography>
          <Typography color="text.secondary">LOCAL_DEMO — synthetic demo · {context.taxonomy_version_id}</Typography>
        </Box>
        <Button variant="outlined" onClick={() => void refresh()} disabled={refreshing} aria-label="Refresh dashboard">
          {refreshing ? "Refreshing…" : "Refresh"}
        </Button>
      </Stack>
      {error && <Alert role="alert" severity="error">{error}</Alert>}
      {loading && <Typography role="status">Loading dashboard data…</Typography>}
      {summary && (
        <>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)" }, gap: 1.5 }}>
            {KPI_FIELDS.map(([key, label]) => {
              const metric = summary.kpis[key];
              return (
                <Card variant="outlined" key={key}>
                  <CardContent>
                    <Typography color="text.secondary">{label}</Typography>
                    <Typography component="p" variant="h5" sx={{ mt: 1 }}>{displayKpi(metric)}</Typography>
                    {metric.value !== null && <Typography variant="caption">{metric.unit.replaceAll("_", " ")}</Typography>}
                    {metric.definition_status === "PENDING_DEFINITION" && <Chip size="small" label="Pending definition" sx={{ mt: 1 }} />}
                  </CardContent>
                </Card>
              );
            })}
          </Box>
          <Card variant="outlined">
            <CardContent>
              <Typography component="h2" variant="h6">Freshness and coverage</Typography>
              <Typography>Coverage: {summary.freshness.coverage_status}; windows awaiting coverage: {summary.freshness.windows_awaiting_coverage}</Typography>
              <Typography>Queued {summary.freshness.queued_jobs} · running {summary.freshness.running_jobs} · failed {summary.freshness.failed_jobs}</Typography>
              <Typography>Last successful import: {summary.freshness.last_successful_import_at ?? "Not available"}</Typography>
              <Typography>Last successful classification: {summary.freshness.last_successful_classification_at ?? "Not available"}</Typography>
              <Typography color="text.secondary" variant="body2">
                {summary.freshness.stale ? "Processing work is pending or failed." : "No queued, running, or failed processing work."}
              </Typography>
            </CardContent>
          </Card>
        </>
      )}
      {trend && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={1}>
              <Typography component="h2" variant="h6">Provisional demo trend</Typography>
              <Typography color="text.secondary">7-day observation compared with the preceding normalized 28-day baseline. This view does not create alerts or incidents.</Typography>
              <Typography><strong>{trendLabel(trend.trend_state)}</strong></Typography>
              <Typography>Observed defect feedback: {trend.observed_defect_feedback_count}</Typography>
              <Typography>Baseline defect feedback (28 days): {trend.baseline_defect_feedback_count}</Typography>
              <Typography>Normalized baseline (7 days): {trend.normalized_baseline_7d_count ?? "Unavailable"}</Typography>
              <Typography>Ratio: {trend.ratio === null ? "Unavailable" : `${trend.ratio.toFixed(2)}×`}</Typography>
              <Typography>Source coverage: {trend.source_coverage_state} · classification coverage: {trend.classification_coverage_state}</Typography>
              <Typography variant="body2">Ruleset: {trend.local_ruleset_version} · as of {trend.as_of_utc}</Typography>
              <Button variant="outlined" onClick={() => onExploreFeedback("P1001", trend.feedback_ids)} disabled={!trend.feedback_ids.length}>
                View contributing feedback ({trend.feedback_ids.length})
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}
      <Typography variant="caption" color="text.secondary">Updated from stored records · refresh cycle 30 seconds · refresh {requestNumber}</Typography>
    </Stack>
  );
}

export function ProductExplorer({ context, initialProductId, onExploreFeedback }: { context: DemoContext; initialProductId?: string; onExploreFeedback: (productId?: string, batchId?: string) => void }) {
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
      const params = new URLSearchParams({ classifier_provider: context.classifier_provider, taxonomy_version_id: context.taxonomy_version_id, page_size: "50" });
      if (query.trim()) params.set("q", query.trim());
      const result = await getJson<{ items: Product[] }>(`/products?${params.toString()}`);
      setProducts(result.items);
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
  }, [context.classifier_provider, context.taxonomy_version_id, enabled, initialProductId, query]);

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
  return (
    <Stack spacing={2}>
      <Typography component="h1" variant="h4">Product Intelligence</Typography>
      <Typography color="text.secondary">Product counts separate fully linked records from linkage-pending records.</Typography>
      <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1} onSubmit={(event: FormEvent) => { event.preventDefault(); void loadProducts(); }}>
        <TextField label="Search products" value={query} onChange={(event) => setQuery(event.target.value)} size="small" />
        <Button type="submit" variant="outlined" disabled={loading}>Search</Button>
      </Stack>
      {error && <Alert role="alert" severity="error">{error}</Alert>}
      {loading && <Typography role="status">Loading products…</Typography>}
      {!loading && products.length === 0 && <Alert severity="info">No products match this provider and taxonomy context.</Alert>}
      {products.length > 0 && (
        <Table size="small" aria-label="Product list">
          <TableHead><TableRow><TableCell>Product</TableCell><TableCell>Category</TableCell><TableCell>Linked defects</TableCell><TableCell>Pending-link defects</TableCell><TableCell>Returns</TableCell></TableRow></TableHead>
          <TableBody>{products.map((product) => (
            <TableRow key={product.product_id} hover>
              <TableCell><Button onClick={() => void selectProduct(product)}>{product.name || product.product_id}</Button></TableCell>
              <TableCell>{product.category ?? "—"}</TableCell>
              <TableCell>{product.defect_feedback_count}</TableCell>
              <TableCell>{product.linkage_pending_defect_feedback_count}</TableCell>
              <TableCell>{product.return_record_count} linked · {product.linkage_pending_return_record_count} pending link</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      )}
      {selected && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={1}>
              <Typography component="h2" variant="h6">{selected.product.name || selected.product.product_id} detail</Typography>
              <Typography>Provider: {selected.product.classifier_provider} · taxonomy: {selected.product.taxonomy_version_id}</Typography>
              <Typography>Linked defect records: {selected.product.defect_feedback_count} · unclassified: {selected.product.unclassified_feedback_count}</Typography>
              <Typography>Pending-link defect records: {selected.product.linkage_pending_defect_feedback_count} · pending-link unclassified: {selected.product.linkage_pending_unclassified_feedback_count}</Typography>
              {selected.defect_breakdown.length > 0 ? selected.defect_breakdown.map((row) => (
                <Typography key={`${row.category_name}-${row.display_name}`}>{row.category_name} / {row.display_name}: {row.distinct_feedback_count} linked · {row.linkage_pending_distinct_feedback_count} pending link</Typography>
              )) : <Typography color="text.secondary">No linked defect breakdown is available.</Typography>}
              {selected.associations.map((row) => (
                <Typography key={`${row.supplier_id}-${row.batch_id}`}>{row.supplier_name || row.supplier_id} · batch {row.batch_id} · {row.linked_feedback_count} linked feedback</Typography>
              ))}
              <Button variant="outlined" onClick={() => onExploreFeedback(selected.product.product_id)}>Explore this product’s feedback</Button>
            </Stack>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}

export function FeedbackExplorer({ context, initialProductId, initialFeedbackIds, onProductOpen }: { context: DemoContext; initialProductId?: string; initialFeedbackIds?: string[]; onProductOpen: (productId: string) => void }) {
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
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Feedback could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [context.classifier_provider, context.taxonomy_version_id, enabled, initialFeedbackIds, initialProductId, query, sourceType]);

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
    <Stack spacing={2}>
      <Typography component="h1" variant="h4">Feedback Explorer</Typography>
      <Typography color="text.secondary">Source text and exact stored evidence are shown only in this authenticated detail view.</Typography>
      {initialProductId && <Chip label={`Product ${initialProductId}`} sx={{ alignSelf: "flex-start" }} />}
      {initialFeedbackIds !== undefined ? (
        <Typography color="text.secondary">
          Exact contributing records ({initialFeedbackIds.length}) · {context.classifier_provider} · taxonomy {context.taxonomy_version_id}
        </Typography>
      ) : (
        <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1} onSubmit={(event: FormEvent) => { event.preventDefault(); void loadItems(); }}>
          <TextField label="Search source ID or feedback" value={query} onChange={(event) => setQuery(event.target.value)} size="small" />
          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel id="feedback-source-type-label">Source type</InputLabel>
            <Select labelId="feedback-source-type-label" label="Source type" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
              <MenuItem value="">All source types</MenuItem><MenuItem value="REVIEW">Reviews</MenuItem><MenuItem value="RETURN">Returns</MenuItem>
            </Select>
          </FormControl>
          <Button type="submit" variant="outlined" disabled={loading}>Search feedback</Button>
        </Stack>
      )}
      {error && <Alert role="alert" severity="error">{error}</Alert>}
      {loading && <Typography role="status">Loading feedback…</Typography>}
      {!loading && items.length === 0 && <Alert severity="info">No feedback matches these filters.</Alert>}
      {items.length > 0 && (
        <Table size="small" aria-label="Feedback results">
          <TableHead><TableRow><TableCell>Source record</TableCell><TableCell>Type</TableCell><TableCell>Event time</TableCell><TableCell>Product</TableCell><TableCell>Linkage</TableCell><TableCell>Classification</TableCell></TableRow></TableHead>
          <TableBody>{items.map((item) => (
            <TableRow key={item.feedback_id} hover>
              <TableCell><Button onClick={() => void selectFeedback(item.feedback_id)}>{item.source_record_id}</Button></TableCell>
              <TableCell>{item.source_type}</TableCell><TableCell>{item.event_time_utc}</TableCell>
              <TableCell><Button size="small" onClick={() => onProductOpen(item.product_id)}>{item.product_id}</Button></TableCell>
              <TableCell>{item.linkage_status}</TableCell>
              <TableCell>{item.classification?.status ?? "Unclassified"}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      )}
      {selected && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={1}>
              <Typography component="h2" variant="h6">Feedback {selected.source_record_id}</Typography>
              <Typography>Source identity: {selected.source_type} · {selected.source_record_id} · {selected.event_time_utc}</Typography>
              <Typography>Product: {selected.product_id} · linkage: {selected.linkage_status}</Typography>
              <Typography>Supplier/batch: {selected.supplier_id ?? selected.reported_supplier_id ?? "—"} / {selected.batch_id ?? selected.reported_batch_id ?? "—"}</Typography>
              <Typography component="h3" variant="subtitle1">Original feedback</Typography>
              <Box component="pre" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "inherit", m: 0 }}>{selected.feedback_text}</Box>
              {selected.classification ? (
                <>
                  <Typography component="h3" variant="subtitle1">Classification</Typography>
                  {selected.classification.status === "NEEDS_REVIEW" && <Alert severity="warning">Needs review — this result is not a confirmed no-defect outcome.</Alert>}
                  <Typography>Status: {selected.classification.status} · provider: {selected.classification.classifier_provider}</Typography>
                  <Typography>Taxonomy: {selected.classification.taxonomy_version_id} · ruleset: {selected.classification.local_ruleset_version ?? "—"}</Typography>
                  <Typography>Labels: {selected.classification.labels.map((label) => label.display_name || label.category_name).join(", ") || "No definitive label"}</Typography>
                  <Typography>Evidence excerpt: {selected.classification.evidence_excerpt ?? "No definitive excerpt"}</Typography>
                </>
              ) : <Alert severity="info">No classification exists for the selected provider.</Alert>}
              <Typography component="h3" variant="subtitle1">Source lineage</Typography>
              <Typography>Origin: {selected.lineage.record_origin} · ingestion job: {selected.lineage.ingestion_job_id ?? "—"}</Typography>
              <Typography>Preview: {selected.lineage.preview_id ?? "—"} · row {selected.lineage.row_number ?? "—"}</Typography>
              <Typography>File SHA-256: {selected.lineage.file_sha256 ?? "—"}</Typography>
              <Button variant="outlined" onClick={() => onProductOpen(selected.product_id)}>Open Product Intelligence</Button>
            </Stack>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
