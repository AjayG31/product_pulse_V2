import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { ThemeProvider } from "@mui/material";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DemoContextSelector, OverviewDashboard, type DemoContext } from "./demo";
import { LiveAnnouncerProvider } from "./components/ui/AccessibilityFoundation";
import { theme } from "./theme/theme";

const context: DemoContext = { classifier_provider: "LOCAL_DEMO", taxonomy_version_id: "tax_local_demo_apparel_v1" };
const start = "2026-11-07T00:00:00.000Z";
const end = "2026-12-07T00:00:00.000Z";

const summary = {
  generated_at: "2026-12-07T00:00:00Z",
  applied_filters: { classifier_provider: "LOCAL_DEMO", taxonomy_version_id: context.taxonomy_version_id },
  kpis: {
    feedback_records_analyzed: { value: 18, unit: "feedback_records", definition_status: "DEFINED_BY_PRD" },
    classification_coverage: { value: 0.9, unit: "fraction", definition_status: "DEFINED_BY_PRD", numerator: 18, denominator: 20 },
    unique_defect_feedback_records: { value: 6, unit: "feedback_records", definition_status: "DEFINED_BY_PRD" },
    unclassified_feedback_records: { value: 2, unit: "feedback_records", definition_status: "DEFINED_BY_PRD" },
    return_records: { value: 1, unit: "return_records", definition_status: "DEFINED_BY_PRD" },
    returned_units: { value: 1, unit: "returned_units", definition_status: "DEFINED_BY_PRD" },
    active_warnings: { value: null, unit: "incidents", definition_status: "PENDING_DEFINITION" },
    critical_warnings: { value: null, unit: "incidents", definition_status: "PENDING_DEFINITION" },
    products_at_risk: { value: null, unit: "products", definition_status: "PENDING_DEFINITION" },
  },
  freshness: {
    queued_jobs: 0,
    running_jobs: 0,
    failed_jobs: 0,
    stale: false,
    coverage_status: "UNKNOWN",
    windows_awaiting_coverage: 1,
    last_successful_import_at: "2026-12-07T00:00:00Z",
    last_successful_classification_at: "2026-12-07T00:00:00Z",
    last_detection_recomputation_at: null,
  },
};

const readiness = {
  generated_at: "2026-12-07T00:00:00Z",
  detection: { activation_state: "INACTIVE", coverage_state: "UNKNOWN" },
  processing_state: "UNKNOWN",
  local_hybrid_model_state: "UNKNOWN",
  local_hybrid_model_revision: null,
  notifications: { automatic_activation_state: "INACTIVE", manual_confirmation_state: "UNKNOWN", email_provider_state: "UNKNOWN" },
};

const trend = {
  label: "PROVISIONAL_DEMO_TREND",
  classifier_provider: "LOCAL_DEMO",
  taxonomy_version_id: context.taxonomy_version_id,
  local_ruleset_version: "local-demo-rules-v1",
  as_of_utc: "2026-12-07T00:00:00Z",
  observed_start_utc: "2026-11-30T00:00:00Z",
  observed_end_utc: "2026-12-07T00:00:00Z",
  baseline_start_utc: "2026-11-02T00:00:00Z",
  baseline_end_utc: "2026-11-30T00:00:00Z",
  observed_defect_feedback_count: 3,
  baseline_defect_feedback_count: 4,
  normalized_baseline_7d_count: 1,
  ratio: 3,
  source_coverage_state: "COMPLETE",
  classification_coverage_state: "COMPLETE",
  trend_state: "PROVISIONAL_INCREASE",
  feedback_ids: ["fdb_1"],
};

const complaints = {
  metric: "defect_complaints",
  bucket: "day",
  unit: "feedback_records",
  timezone: "UTC",
  applied_filters: { from_utc: start, to_utc: end },
  points: [
    { bucket_start_utc: "2026-12-01T00:00:00Z", bucket_end_utc: "2026-12-02T00:00:00Z", series_key: null, series_label: null, value: 2, unit: "feedback_records", coverage_state: "SUFFICIENT_NONZERO", linkage_status: "LINKED" },
    { bucket_start_utc: "2026-12-01T00:00:00Z", bucket_end_utc: "2026-12-02T00:00:00Z", series_key: null, series_label: null, value: 4, unit: "feedback_records", coverage_state: "UNKNOWN", linkage_status: "LINKAGE_PENDING" },
    { bucket_start_utc: "2026-12-02T00:00:00Z", bucket_end_utc: "2026-12-03T00:00:00Z", series_key: null, series_label: null, value: 1, unit: "feedback_records", coverage_state: "SUFFICIENT_NONZERO", linkage_status: "LINKED" },
    { bucket_start_utc: "2026-12-02T00:00:00Z", bucket_end_utc: "2026-12-03T00:00:00Z", series_key: null, series_label: null, value: 0, unit: "feedback_records", coverage_state: "UNKNOWN", linkage_status: "LINKAGE_PENDING" },
  ],
};

const categories = {
  ...complaints,
  metric: "defect_category_breakdown",
  points: [
    { bucket_start_utc: "2026-12-01T00:00:00Z", bucket_end_utc: "2026-12-02T00:00:00Z", series_key: "SEAM", series_label: "SEAM", value: 2, unit: "feedback_records", coverage_state: "SUFFICIENT_NONZERO", linkage_status: "LINKED" },
    { bucket_start_utc: "2026-12-01T00:00:00Z", bucket_end_utc: "2026-12-02T00:00:00Z", series_key: "ZIPPER", series_label: "ZIPPER", value: 1, unit: "feedback_records", coverage_state: "SUFFICIENT_NONZERO", linkage_status: "LINKED" },
    { bucket_start_utc: "2026-12-01T00:00:00Z", bucket_end_utc: "2026-12-02T00:00:00Z", series_key: "SEAM_FAILURE", series_label: "seam_failure", value: 1, unit: "feedback_records", coverage_state: "UNKNOWN", linkage_status: "LINKAGE_PENDING" },
    { bucket_start_utc: "2026-12-01T00:00:00Z", bucket_end_utc: "2026-12-02T00:00:00Z", series_key: "SEAM", series_label: "SEAM", value: 4, unit: "feedback_records", coverage_state: "UNKNOWN", linkage_status: "LINKAGE_PENDING" },
  ],
};

const feedback = {
  feedback_id: "fdb_1", source_type: "REVIEW", source_record_id: "r1", product_id: "P1001",
  supplier_id: "SUP01", batch_id: "B101", reported_supplier_id: null, reported_batch_id: null,
  linkage_status: "LINKED", event_time_utc: "2026-12-01T00:00:00Z", feedback_text: "A zipper broke.",
  rating: 1, source_label: "synthetic", return_quantity: null, return_category: null,
  classification: { status: "COMPLETED", has_defect: true, needs_review: false, evidence_excerpt: "zipper broke",
    taxonomy_version_id: context.taxonomy_version_id, classifier_provider: "LOCAL_DEMO", local_ruleset_version: "local-demo-rules-v1",
    labels: [{ category_name: "Zipper", display_name: "Zipper failure" }] },
  lineage: { record_origin: "CSV_UPLOAD", ingestion_job_id: "ing_1", preview_id: "prv_1", row_number: 2, file_sha256: "a".repeat(64), seed_manifest_ref: null, ingested_at: "2026-12-07T00:00:00Z" },
};

const productDetail = {
  product: { product_id: "P1001", name: "Trail jacket", category: "Outerwear", classifier_provider: "LOCAL_DEMO", taxonomy_version_id: context.taxonomy_version_id, defect_feedback_count: 3, unclassified_feedback_count: 0, return_record_count: 0, linkage_pending_feedback_count: 0, linkage_pending_defect_feedback_count: 0, linkage_pending_unclassified_feedback_count: 0, linkage_pending_return_record_count: 0 },
  associations: [{ supplier_id: "SUP01", supplier_name: "Northwind Apparel", batch_id: "B101", linked_feedback_count: 3 }],
  defect_breakdown: [{ category_code: "ZIPPER", category_name: "Zipper", logical_defect_id: "ZIPPER_FAILURE", display_name: "Zipper failure", distinct_feedback_count: 3, linkage_pending_distinct_feedback_count: 0 }],
};

function jsonResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
}

function mockDashboard(extraTrend: unknown = trend, extraSummary: unknown = summary) {
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    calls.push(url);
    if (url === "/readiness") return jsonResponse(readiness);
    if (url.startsWith("/dashboard/summary?")) return jsonResponse(extraSummary);
    if (url.startsWith("/dashboard/provisional-demo-trends?")) {
      if (extraTrend instanceof Error) throw extraTrend;
      return jsonResponse(extraTrend);
    }
    if (url.includes("metric=defect_complaints")) return jsonResponse(complaints);
    if (url.includes("metric=defect_category_breakdown")) return jsonResponse(categories);
    if (url.startsWith("/products?")) return jsonResponse({ items: [{ ...productDetail.product, defect_feedback_count: 3 }] });
    if (url === `/feedback/fdb_1?classifier_provider=LOCAL_DEMO&taxonomy_version_id=${context.taxonomy_version_id}`) return jsonResponse(feedback);
    if (url.startsWith("/products/P1001?")) return jsonResponse(productDetail);
    throw new Error(`Unexpected request ${url}`);
  });
  return calls;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("quality overview dashboard", () => {
  it("offers Local Hybrid and scopes stored analytics without requesting provisional Demo trends", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    const onChange = vi.fn();
    render(<DemoContextSelector value={{ classifier_provider: "", taxonomy_version_id: "" }} onChange={onChange} />);
    await user.click(screen.getByRole("combobox", { name: "Analysis engine" }));
    expect(screen.getByRole("option", { name: "OpenAI" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Local Hybrid Classification" })).toBeVisible();
    await user.click(screen.getByRole("option", { name: "Local Hybrid Classification" }));
    expect(onChange).toHaveBeenCalledWith({ classifier_provider: "LOCAL_HYBRID", taxonomy_version_id: "" });
    await user.click(screen.getByRole("combobox", { name: "Analysis engine" }));
    await user.click(screen.getByRole("option", { name: "OpenAI" }));
    expect(onChange).toHaveBeenLastCalledWith({ classifier_provider: "OPENAI", taxonomy_version_id: "" });

    cleanup();
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "/readiness") return jsonResponse(readiness);
      if (url.startsWith("/dashboard/summary?")) return jsonResponse(summary);
      if (url.includes("metric=defect_complaints")) return jsonResponse(complaints);
      if (url.includes("metric=defect_category_breakdown")) return jsonResponse(categories);
      if (url.startsWith("/products?")) return jsonResponse({ items: [] });
      throw new Error(`Unexpected request ${url}`);
    });
    const hybridContext: DemoContext = { classifier_provider: "LOCAL_HYBRID", taxonomy_version_id: context.taxonomy_version_id };
    render(<OverviewDashboard context={hybridContext} onExploreFeedback={vi.fn()} />);
    expect(await screen.findByText("Local Hybrid Classification")).toBeVisible();
    expect(screen.getByRole("region", { name: "Provisional change" })).toHaveTextContent("Provisional comparison is available for Local Classification only.");
    expect(screen.queryByRole("heading", { name: "Emerging Defect Insights" })).not.toBeInTheDocument();
    expect(calls.some((url) => url.startsWith("/dashboard/provisional-demo-trends?"))).toBe(false);
    expect(calls.filter((url) => url !== "/readiness").every((url) => url.includes("classifier_provider=LOCAL_HYBRID"))).toBe(true);
  });

  it("keeps OpenAI selectable as a distinct provider-scoped read context", async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "/readiness") return jsonResponse(readiness);
      if (url.startsWith("/dashboard/summary?")) {
        return jsonResponse({ ...summary, applied_filters: { classifier_provider: "OPENAI", taxonomy_version_id: context.taxonomy_version_id } });
      }
      if (url.includes("metric=defect_complaints")) return jsonResponse(complaints);
      if (url.includes("metric=defect_category_breakdown")) return jsonResponse(categories);
      if (url.startsWith("/products?")) return jsonResponse({ items: [] });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<OverviewDashboard context={{ classifier_provider: "OPENAI", taxonomy_version_id: context.taxonomy_version_id }} onExploreFeedback={vi.fn()} />);
    expect(await screen.findByText("OpenAI")).toBeVisible();
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((url) => url !== "/readiness").every((url) => url.includes("classifier_provider=OPENAI"))).toBe(true);
    expect(calls.some((url) => url.startsWith("/dashboard/provisional-demo-trends?"))).toBe(false);
  });

  it("requests the authenticated readiness projection without query parameters", async () => {
    const requests: Array<[RequestInfo | URL, RequestInit | undefined]> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      requests.push([input, init]);
      const url = String(input);
      if (url === "/readiness") return jsonResponse(readiness);
      if (url.startsWith("/dashboard/summary?")) return jsonResponse(summary);
      return jsonResponse({}, 404);
    });

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    expect(await screen.findByText("Detection · INACTIVE")).toBeVisible();

    const readinessCalls = requests.filter(([input]) => String(input).startsWith("/readiness"));
    expect(readinessCalls).toHaveLength(1);
    expect(String(readinessCalls[0][0])).toBe("/readiness");
    expect(readinessCalls[0][1]?.credentials).toBe("include");
  });

  it("renders API-backed metrics and charts, keeps pending values honest, and preserves exact insight drill-down and refresh", async () => {
    const user = userEvent.setup();
    const calls = mockDashboard();
    const interval = vi.spyOn(window, "setInterval");
    const onExploreFeedback = vi.fn();

    render(<LiveAnnouncerProvider><ThemeProvider theme={theme}><OverviewDashboard context={context} onExploreFeedback={onExploreFeedback} /></ThemeProvider></LiveAnnouncerProvider>);

    const signalStrip = await screen.findByRole("region", { name: "Dashboard signal strip" });
    expect(signalStrip.querySelectorAll(":scope > .MuiCard-root")).toHaveLength(4);
    const readinessRail = screen.getByRole("region", { name: "Overview context and readiness" });
    const complaintCardForOrder = screen.getByRole("region", { name: "Complaint trends" });
    expect(readinessRail.compareDocumentPosition(signalStrip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(signalStrip.compareDocumentPosition(complaintCardForOrder) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const analyzedCard = within(signalStrip).getByRole("region", { name: "Analyzed & coverage" });
    const feedbackCount = within(analyzedCard).getByText("18", { selector: "p" });
    expect(feedbackCount).toBeVisible();
    expect(getComputedStyle(feedbackCount).fontVariantNumeric).toBe("tabular-nums");
    expect(within(analyzedCard).getByText("feedback records")).toBeVisible();
    expect(within(analyzedCard).getByText("90.0%")).toBeVisible();
    expect(within(analyzedCard).getByText("18 of 20 eligible records")).toBeVisible();
    const defectsCard = within(signalStrip).getByRole("region", { name: "Defect-bearing vs. unclassified" });
    expect(defectsCard).toHaveTextContent("Defect-bearing feedback");
    expect(defectsCard).toHaveTextContent("Unclassified feedback");
    expect(within(signalStrip).getByRole("region", { name: "Returns & units" })).toHaveTextContent("returned units");
    const provisionalCard = within(signalStrip).getByRole("region", { name: "Provisional change" });
    expect(within(provisionalCard).getByText("Provisional increase")).toBeVisible();
    expect(provisionalCard).toHaveTextContent("Observation · 7 days");
    expect(provisionalCard).toHaveTextContent("Normalized baseline · 7 days");
    expect(provisionalCard).toHaveTextContent("Preceding 28-day baseline: 4 feedback records");
    expect(screen.getByRole("heading", { name: "Complaint trends" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Defect category breakdown" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Top affected products" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Emerging Defect Insights" })).toBeVisible();
    expect(within(provisionalCard).getByText("Provisional increase")).toBeVisible();
    const provisionalAlert = screen.getAllByRole("alert").find((alert) => alert.textContent?.includes("Provisional comparison only."));
    expect(provisionalAlert).toBeDefined();
    expect(provisionalAlert!).toHaveTextContent("Provisional comparison only");
    expect(provisionalAlert!.querySelector("svg")).not.toBeNull();
    expect(screen.queryByText("Definition pending")).not.toBeInTheDocument();
    const categoryCard = screen.getByRole("region", { name: "Defect category breakdown" });
    await user.click(within(categoryCard).getByRole("button", { name: "Ranked List visualization for Defect category breakdown" }));
    await user.click(within(categoryCard).getAllByRole("button", { name: "View feedback" })[0]);
    expect(onExploreFeedback).toHaveBeenCalledWith({ category_code: "SEAM", from_utc: categories.applied_filters.from_utc, to_utc: categories.applied_filters.to_utc, linkage_status: "LINKAGE_PENDING" });
    await user.click(within(categoryCard).getByRole("button", { name: "Table view for Defect category breakdown" }));
    await user.click(within(categoryCard).getAllByRole("button", { name: "View feedback for SEAM" })[0]);
    expect(onExploreFeedback).toHaveBeenLastCalledWith({ category_code: "SEAM", from_utc: "2026-12-01T00:00:00Z", to_utc: "2026-12-02T00:00:00Z", linkage_status: "LINKED" });
    onExploreFeedback.mockClear();
    await user.click(screen.getByRole("button", { name: "Data window & readiness details" }));
    expect(screen.getAllByText("Definition pending")).toHaveLength(3);
    const lastImport = screen.getByLabelText("Last successful import: 2026-12-07T00:00:00Z");
    expect(getComputedStyle(lastImport).fontVariantNumeric).toBe("tabular-nums");
    await user.click(screen.getByRole("button", { name: "Close details" }));
    expect(screen.getByText(/Source coverage: Complete/)).toBeVisible();
    expect(screen.getByText(/Classification coverage: Complete/)).toBeVisible();
    const baselineCard = screen.getByRole("region", { name: "Observation and baseline" });
    expect(baselineCard).toBeVisible();
    await user.click(within(baselineCard).getByRole("button", { name: "Table view for Observation and baseline" }));
    const observedRow = within(baselineCard).getByRole("row", { name: /Observed · 7 days/ });
    expect(within(observedRow).getByRole("cell", { name: trend.observed_start_utc })).toBeVisible();
    expect(within(observedRow).getByRole("cell", { name: trend.observed_end_utc })).toBeVisible();
    expect(screen.queryByText(/Ratio:/)).not.toBeInTheDocument();
    expect(interval).toHaveBeenCalledWith(expect.any(Function), 30_000);

    await user.click(screen.getByRole("button", { name: "View contributing feedback (1)" }));
    expect(onExploreFeedback).toHaveBeenCalledWith({ product_id: "P1001" }, trend.feedback_ids);

    await user.click(screen.getByRole("button", { name: "Refresh dashboard" }));
    await waitFor(() => expect(calls.filter((url) => url.startsWith("/dashboard/summary?")).length).toBe(2));
    expect(await screen.findByText("Dashboard refreshed.")).toBeInTheDocument();
    expect(calls.filter((url) => url.startsWith("/readiness"))).toEqual(["/readiness", "/readiness"]);
    const queryUrls = calls.filter((url) => url !== "/readiness" && !url.startsWith("/feedback/"));
    expect(queryUrls.every((url) => url.includes("classifier_provider=LOCAL_DEMO") && url.includes(context.taxonomy_version_id))).toBe(true);
    const complaintUrl = new URL(calls.find((url) => url.includes("metric=defect_complaints")) ?? "", "http://localhost");
    expect(complaintUrl.searchParams.get("from_utc")).toBeTruthy();
    expect(complaintUrl.searchParams.get("to_utc")).toBeTruthy();
    const trendUrl = new URL(calls.find((url) => url.startsWith("/dashboard/provisional-demo-trends?")) ?? "", "http://localhost");
    expect(trendUrl.searchParams.get("as_of_utc")).not.toBe("2026-12-07T00:00:00Z");
  });

  it("shows unavailable baseline comparisons for incomplete coverage and never invents a ratio", async () => {
    const incompleteTrend = { ...trend, normalized_baseline_7d_count: null, ratio: null, trend_state: "INSUFFICIENT_COVERAGE", source_coverage_state: "UNKNOWN", classification_coverage_state: "UNKNOWN" };
    mockDashboard(incompleteTrend);

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    const provisionalCard = await screen.findByRole("region", { name: "Provisional change" });
    expect(within(provisionalCard).getByText("Insufficient source coverage")).toBeVisible();
    expect(screen.getByText("Baseline comparison is unavailable because source or classification coverage is incomplete or unknown. Counts remain visible; no ratio is shown.")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Observation and baseline" })).not.toBeInTheDocument();
    expect(screen.getByText(/Source coverage: Unknown/)).toBeVisible();
    expect(screen.queryByText(/Ratio:/)).not.toBeInTheDocument();
  });

  it("keeps the zero-baseline state and does not fill a missing normalized count with zero", async () => {
    const zeroBaselineTrend = { ...trend, baseline_defect_feedback_count: 0, normalized_baseline_7d_count: null, ratio: null, trend_state: "ZERO_BASELINE" };
    mockDashboard(zeroBaselineTrend);

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    const provisionalCard = await screen.findByRole("region", { name: "Provisional change" });
    expect(provisionalCard).toHaveTextContent("No prior complaints in the baseline window");
    expect(provisionalCard).toHaveTextContent("Preceding 28-day baseline: 0 feedback records");
    expect(provisionalCard).toHaveTextContent("Normalized baseline · 7 days");
    expect(within(provisionalCard).getByText("Unavailable")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Observation and baseline" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Ratio:/)).not.toBeInTheDocument();
  });

  it("keeps the signal strip pending until the dashboard summary returns", async () => {
    let resolveSummary!: (response: Response) => void;
    const summaryResponse = new Promise<Response>((resolve) => { resolveSummary = resolve; });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/readiness") return jsonResponse(readiness);
      if (url.startsWith("/dashboard/summary?")) return summaryResponse;
      if (url.startsWith("/dashboard/provisional-demo-trends?")) return jsonResponse(trend);
      if (url.includes("metric=defect_complaints")) return jsonResponse(complaints);
      if (url.includes("metric=defect_category_breakdown")) return jsonResponse(categories);
      if (url.startsWith("/products?")) return jsonResponse({ items: [{ ...productDetail.product, defect_feedback_count: 3 }] });
      if (url === `/feedback/fdb_1?classifier_provider=LOCAL_DEMO&taxonomy_version_id=${context.taxonomy_version_id}`) return jsonResponse(feedback);
      if (url.startsWith("/products/P1001?")) return jsonResponse(productDetail);
      throw new Error(`Unexpected request ${url}`);
    });

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    expect(screen.getByText("Loading dashboard data…")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Dashboard signal strip" })).not.toBeInTheDocument();
    resolveSummary(jsonResponse(summary));
    expect(await screen.findByRole("region", { name: "Dashboard signal strip" })).toBeVisible();
  });

  it("keeps stale coverage visibly amber in the context rail", async () => {
    const staleSummary = { ...summary, freshness: { ...summary.freshness, stale: true, coverage_status: "INSUFFICIENT" } };
    mockDashboard(trend, staleSummary);

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    const freshness = await screen.findByRole("group", { name: "Summary coverage: INSUFFICIENT; Processing freshness: STALE" });
    const badge = within(freshness).getByText("Coverage · INSUFFICIENT · Freshness · STALE");
    expect(badge.closest("[data-status-tone]")).toHaveAttribute("data-status-tone", "warning");
  });

  it("shows the API summary error without replacing missing metrics with zero", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/readiness") return jsonResponse(readiness);
      if (url.startsWith("/dashboard/summary?")) return jsonResponse({}, 503);
      if (url.startsWith("/dashboard/provisional-demo-trends?")) return jsonResponse(trend);
      if (url.includes("metric=defect_complaints")) return jsonResponse(complaints);
      if (url.includes("metric=defect_category_breakdown")) return jsonResponse(categories);
      if (url.startsWith("/products?")) return jsonResponse({ items: [] });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("The request could not be completed (HTTP 503).");
    expect(screen.queryByRole("region", { name: "Dashboard signal strip" })).not.toBeInTheDocument();
  });

  it("shows an unavailable provisional state when its API request fails", async () => {
    mockDashboard(new Error("provisional endpoint unavailable"));

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    const provisionalCard = await screen.findByRole("region", { name: "Provisional change" });
    expect(provisionalCard).toHaveTextContent("Emerging insights are unavailable right now.");
    expect(provisionalCard).not.toHaveTextContent("Provisional increase");
  });

  it("keeps exact API codes in the data table and routes returned product ids only to Product Intelligence", async () => {
    const user = userEvent.setup();
    const calls = mockDashboard();
    const onProductOpen = vi.fn();
    const onExploreFeedback = vi.fn();

    render(<LiveAnnouncerProvider><ThemeProvider theme={theme}><OverviewDashboard context={{ classifier_provider: "LOCAL_HYBRID", taxonomy_version_id: context.taxonomy_version_id }} onExploreFeedback={onExploreFeedback} onProductOpen={onProductOpen} /></ThemeProvider></LiveAnnouncerProvider>);

    const complaintCard = await screen.findByRole("region", { name: "Complaint trends" });
    await user.click(within(complaintCard).getByRole("button", { name: "Table view for Complaint trends" }));
    const complaintRows = within(complaintCard).getAllByRole("row").slice(1);
    expect(complaintRows).toHaveLength(complaints.points.length);
    expect(complaintRows.map((row) => within(row).getAllByRole("cell")[2].textContent).sort()).toEqual(["0", "1", "2", "4"]);
    const pendingComplaintRow = complaintRows.find((row) => within(row).queryByRole("cell", { name: /^LINKAGE_PENDING$/ }));
    expect(pendingComplaintRow).toBeDefined();
    expect(within(pendingComplaintRow!).getByRole("cell", { name: /^4$/ })).toBeVisible();
    expect(within(pendingComplaintRow!).getByRole("cell", { name: /^UNKNOWN$/ })).toBeVisible();

    const categoryCard = screen.getByRole("region", { name: "Defect category breakdown" });
    await user.click(within(categoryCard).getByRole("button", { name: "Ranked List visualization for Defect category breakdown" }));
    expect(within(categoryCard).getByText("Seam (Linked)")).toBeVisible();
    expect(within(categoryCard).getByText("Seam (Linkage pending)")).toBeVisible();
    expect(within(categoryCard).getAllByText("Code: SEAM")).toHaveLength(2);
    expect(within(categoryCard).getByText("Seam Failure (Linkage pending)")).toBeVisible();
    expect(within(categoryCard).getByText("Code: SEAM_FAILURE")).toBeVisible();
    await user.click(within(categoryCard).getByRole("button", { name: "Table view for Defect category breakdown" }));
    const categoryRows = within(categoryCard).getAllByRole("row").slice(1);
    expect(categoryRows).toHaveLength(categories.points.length);
    const seamRows = categoryRows.filter((row) => within(row).queryByRole("cell", { name: /^SEAM$/ }));
    expect(seamRows).toHaveLength(2);
    const pendingSeamRow = seamRows.find((row) => within(row).queryByRole("cell", { name: /^LINKAGE_PENDING$/ }));
    expect(pendingSeamRow).toBeDefined();
    expect(within(pendingSeamRow!).getByRole("cell", { name: /^4$/ })).toBeVisible();
    const snakeCodeRow = within(categoryCard).getByRole("row", { name: /Seam Failure/ });
    expect(within(snakeCodeRow).getByRole("cell", { name: "SEAM_FAILURE" })).toBeVisible();
    expect(within(snakeCodeRow).getByRole("cell", { name: /UNKNOWN/ })).toBeVisible();
    expect(within(snakeCodeRow).getByRole("cell", { name: /LINKAGE_PENDING/ })).toBeVisible();

    const productCard = screen.getByRole("region", { name: "Top affected products" });
    await user.click(within(productCard).getByRole("button", { name: "Ranked List visualization for Top affected products" }));
    const productAction = within(productCard).getByRole("button", { name: "Open Trail jacket in Product Intelligence: 3 feedback records" });
    await user.keyboard("{Tab}");
    expect(productAction).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onProductOpen).toHaveBeenCalledExactlyOnceWith("P1001");
    await user.click(within(productCard).getByRole("button", { name: "Table view for Top affected products" }));
    const tableProductAction = within(productCard).getByRole("button", { name: "Open Trail jacket in Product Intelligence" });
    await user.tab();
    expect(tableProductAction).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onProductOpen).toHaveBeenNthCalledWith(2, "P1001");
    expect(onExploreFeedback).not.toHaveBeenCalled();
    expect(calls.some((url) => url.startsWith("/feedback/"))).toBe(false);
  });
});
