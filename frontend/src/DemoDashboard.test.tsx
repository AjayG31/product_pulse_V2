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
    { bucket_start_utc: "2026-12-04T00:00:00Z", bucket_end_utc: "2026-12-05T00:00:00Z", series_key: null, series_label: null, value: 3, unit: "feedback_records", coverage_state: "INSUFFICIENT", linkage_status: "LINKED" },
    { bucket_start_utc: "2026-12-08T00:00:00Z", bucket_end_utc: "2026-12-09T00:00:00Z", series_key: null, series_label: null, value: 1, unit: "feedback_records", coverage_state: "UNKNOWN", linkage_status: "LINKAGE_PENDING" },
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

function mockDashboard(extraTrend: unknown = trend, extraSummary: unknown = summary, evidencePages = 1, extraFeedback = feedback) {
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
    if (url.includes("metric=supplier_batch_comparison")) return jsonResponse({ ...complaints, metric: "supplier_batch_comparison", points: [
      { bucket_start_utc: "2026-12-01T00:00:00Z", bucket_end_utc: "2026-12-02T00:00:00Z", series_key: "SUP01:B101", series_label: "SUP01:B101", value: 3, unit: "feedback_records", coverage_state: "SUFFICIENT_NONZERO", linkage_status: "LINKED" },
      { bucket_start_utc: "2026-12-01T00:00:00Z", bucket_end_utc: "2026-12-02T00:00:00Z", series_key: "SUP01:B101", series_label: "SUP01:B101", value: 2, unit: "feedback_records", coverage_state: "UNKNOWN", linkage_status: "LINKAGE_PENDING" },
    ] });
    if (url.startsWith("/feedback?")) {
      const page = Number(new URL(url, "http://localhost").searchParams.get("page") ?? "1");
      return jsonResponse({ items: [{ ...feedback, feedback_text: undefined }], page: { page, page_size: 8, total_items: evidencePages * 8, total_pages: evidencePages } });
    }
    if (url.includes("metric=returns_by_reason")) return jsonResponse({ ...complaints, metric: "returns_by_reason", points: [
      { bucket_start_utc: "2026-12-01T00:00:00Z", bucket_end_utc: "2026-12-02T00:00:00Z", series_key: "FIT", series_label: "FIT", value: 1, unit: "return_records", coverage_state: "UNKNOWN", linkage_status: "LINKED" },
    ] });
    if (url.startsWith("/products?")) return jsonResponse({ items: [{ ...productDetail.product, defect_feedback_count: 3 }] });
    if (url === `/feedback/fdb_1?classifier_provider=LOCAL_DEMO&taxonomy_version_id=${context.taxonomy_version_id}`) return jsonResponse(extraFeedback);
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
    expect(screen.queryByText(/Provisional comparison is available for Local Classification only/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Emerging Defect Insights" })).not.toBeInTheDocument();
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
    expect(await screen.findByRole("button", { name: "Readiness details" })).toBeVisible();
    await userEvent.setup().click(screen.getByRole("button", { name: "Readiness details" }));
    expect(await screen.findByRole("dialog", { name: "Readiness details" })).toHaveTextContent("INACTIVE");

    const readinessCalls = requests.filter(([input]) => String(input).startsWith("/readiness"));
    expect(readinessCalls).toHaveLength(1);
    expect(String(readinessCalls[0][0])).toBe("/readiness");
    expect(readinessCalls[0][1]?.credentials).toBe("include");
  });

  it("maps the two-card hero, honest Heatmap, four-row table, and evidence drawer to returned API data", async () => {
    const user = userEvent.setup();
    const calls = mockDashboard();
    const onExploreFeedback = vi.fn();
    render(<LiveAnnouncerProvider><ThemeProvider theme={theme}><OverviewDashboard context={context} onExploreFeedback={onExploreFeedback} /></ThemeProvider></LiveAnnouncerProvider>);

    const quality = await screen.findByRole("region", { name: "Quality Signal & Coverage" });
    const returns = screen.getByRole("region", { name: "Returns & Freshness" });
    const qualityCardContent = quality.querySelector(".MuiCardContent-root");
    const returnsCardContent = returns.querySelector(".MuiCardContent-root");
    expect(qualityCardContent).not.toBeNull();
    expect(returnsCardContent).not.toBeNull();
    expect(getComputedStyle(qualityCardContent!).paddingTop).toBe("24px");
    expect(getComputedStyle(returnsCardContent!).paddingTop).toBe("24px");
    expect(within(quality).getByText("Unique defect concerns")).toBeVisible();
    expect(within(quality).getByTestId("unique-defect-value")).toHaveTextContent("6");
    expect(within(quality).getByText("Coverage", { exact: true })).toBeVisible();
    expect(within(quality).getByText("90.0%")).toBeVisible();
    expect(within(quality).getByText("Classified")).toBeVisible();
    expect(within(quality).getByText("Eligible records")).toBeVisible();
    expect(within(quality).getByText("Unclassified")).toBeVisible();
    expect(within(quality).getAllByText("Classified")).toHaveLength(1);
    expect(within(quality).getAllByText("Eligible records")).toHaveLength(1);
    expect(within(quality).getAllByText("Unclassified")).toHaveLength(1);
    expect(within(quality).getByTestId("coverage-segment-classified")).toBeInTheDocument();
    expect(within(quality).getByTestId("coverage-segment-unclassified")).toBeInTheDocument();
    expect(within(quality).getByRole("img", { name: /Any unfilled track has no assigned count/ })).toBeVisible();
    const sparkline = within(quality).getByTestId("quality-sparkline");
    const sparklineNodes = within(sparkline).getAllByTestId("quality-sparkline-node");
    expect(sparklineNodes).toHaveLength(3);
    expect(sparklineNodes.map((node) => node.getAttribute("aria-label"))).toEqual([
      "Dec 1 · 2 Defects · Linked", "Dec 2 · 1 Defect · Linked", "Dec 4 · 3 Defects · Linked",
    ]);
    sparklineNodes[0].focus();
    expect(await screen.findByRole("tooltip", { name: /Dec 1 · 2 Defects · Linked/ })).toHaveTextContent("Dec 1 · 2 Defects · Linked");
    sparklineNodes[0].blur();
    expect(within(returns).getByText("Return records")).toBeVisible();
    expect(within(returns).getByText("Returned units")).toBeVisible();
    expect(within(returns).getByText("Current")).toBeVisible();
    const info = within(quality).getByRole("button", { name: "Eligible records definition" });
    await user.hover(info);
    expect(await screen.findByRole("tooltip", { name: /Eligible records are validated feedback records/ })).toHaveTextContent("Eligible records are validated feedback records in the selected UTC date range and filters. Coverage = classified ÷ eligible.");
    info.focus();
    expect(await screen.findByRole("tooltip", { name: /Eligible records are validated feedback records/ })).toBeVisible();
    const coverageHelp = within(quality).getByRole("button", { name: "Coverage definition" });
    coverageHelp.focus();
    expect(coverageHelp).toHaveFocus();
    expect(await screen.findByRole("tooltip", { name: /Eligible records are validated feedback records/ })).toHaveTextContent("Eligible records are validated feedback records in the selected UTC date range and filters. Coverage = classified ÷ eligible.");

    expect(calls.some((url) => url.includes("metric=returns_by_reason"))).toBe(false);
    await user.click(within(returns).getByRole("button", { name: "View reasons" }));
    expect(await within(returns).findByText("Fit · 1")).toBeVisible();
    const reasonRequest = new URL(calls.find((url) => url.includes("metric=returns_by_reason")) ?? "", "http://localhost");
    expect(reasonRequest.searchParams.get("classifier_provider")).toBe("LOCAL_DEMO");
    expect(reasonRequest.searchParams.get("taxonomy_version_id")).toBe(context.taxonomy_version_id);
    expect(reasonRequest.searchParams.get("from_utc")).toBe(start);
    expect(reasonRequest.searchParams.get("to_utc")).toBe(end);

    expect(screen.getByRole("button", { name: "Heatmap view" })).toHaveAttribute("aria-pressed", "true");
    const overviewStory = screen.getByTestId("overview-story");
    expect(getComputedStyle(overviewStory).width).toBe("100%");
    expect(getComputedStyle(overviewStory).maxWidth).toBe("100%");
    expect(getComputedStyle(overviewStory).minWidth).toBe("0px");
    const dashboard = screen.getByTestId("overview-dashboard");
    expect(getComputedStyle(dashboard).width).toBe("100%");
    expect(getComputedStyle(dashboard).maxWidth).toBe("100%");
    const heatmapFrame = screen.getByTestId("signal-pulse-frame");
    expect(getComputedStyle(heatmapFrame).minHeight).toBe("184px");
    expect(getComputedStyle(heatmapFrame).overflow).toBe("visible");
    const changeCard = screen.getByRole("region", { name: "See What Is Changing" });
    expect(getComputedStyle(changeCard.querySelector(".MuiCardContent-root")!).paddingTop).toBe("24px");
    const investigationFrame = screen.getByTestId("investigation-frame");
    expect(getComputedStyle(investigationFrame).minHeight).toBe("160px");
    expect(getComputedStyle(investigationFrame).overflow).toBe("visible");
    const investigationCard = screen.getByRole("region", { name: "Where to Investigate" });
    expect(getComputedStyle(investigationCard.querySelector(".MuiCardContent-root")!).paddingTop).toBe("24px");
    const rankedRows = screen.getByRole("list", { name: "Returned concerns in API order" });
    expect(getComputedStyle(rankedRows.querySelector(".MuiCardContent-root")!).paddingTop).toBe("12px");
    const productAction = await within(investigationFrame).findByRole("button", { name: "Investigate feedback for Trail jacket" });
    expect(within(investigationFrame).getByText("Outerwear")).toBeVisible();
    await user.click(productAction);
    const productDrawer = await screen.findByRole("dialog", { name: "Matching Evidence" });
    const productEvidence = new URL(calls.filter((url) => url.startsWith("/feedback?")).at(-1) ?? "", "http://localhost");
    expect(productEvidence.searchParams.get("product_id")).toBe("P1001");
    await user.click(within(productDrawer).getByRole("button", { name: "Close" }));
    for (const element of [overviewStory, dashboard, heatmapFrame, investigationFrame]) {
      expect(["auto", "scroll"]).not.toContain(getComputedStyle(element).overflowX);
    }
    expect(screen.queryByText(/Unique defect records/)).not.toBeInTheDocument();
    const monthHeaders = screen.getAllByTestId("heatmap-month-header");
    expect(monthHeaders.map((header) => header.textContent)).toEqual(["Dec"]);
    expect(monthHeaders.map((header) => header.getAttribute("aria-label"))).toEqual(["December 2026"]);
    expect(screen.getAllByTestId("heatmap-weekday").map((label) => label.textContent)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    const tiles = screen.getAllByTestId("heatmap-tile");
    expect(tiles).toHaveLength(6);
    expect(tiles.map((tile) => `${tile.getAttribute("data-bucket-start")}|${tile.getAttribute("data-linkage-status")}|${tile.getAttribute("data-returned-value")}`).sort()).toEqual([
      "2026-12-01T00:00:00Z|LINKED|2", "2026-12-01T00:00:00Z|LINKAGE_PENDING|4", "2026-12-02T00:00:00Z|LINKED|1", "2026-12-02T00:00:00Z|LINKAGE_PENDING|0", "2026-12-04T00:00:00Z|LINKED|3", "2026-12-08T00:00:00Z|LINKAGE_PENDING|1",
    ].sort());
    expect(tiles.map((tile) => tile.getAttribute("data-returned-value"))).toContain("0");
    expect(tiles.every((tile) => tile.tabIndex === 0 && getComputedStyle(tile).width === "24px" && getComputedStyle(tile).height === "24px" && tile.textContent === "")).toBe(true);
    expect(screen.getAllByTestId("heatmap-returned-cell").map((cell) => Number(cell.getAttribute("data-returned-day"))).sort((left, right) => left - right)).toEqual([1, 2, 4, 8]);
    const blankCalendarSlots = screen.getAllByTestId("heatmap-empty-slot");
    expect(blankCalendarSlots.length).toBeGreaterThan(0);
    expect(blankCalendarSlots.every((slot) => slot.getAttribute("aria-hidden") === "true" && slot.textContent === "" && !slot.hasAttribute("data-returned-day"))).toBe(true);
    tiles[0].focus();
    expect(tiles[0]).toHaveFocus();
    expect(await screen.findByRole("tooltip", { name: /Dec 1, 2026 · 2 Feedback records · Linked · Coverage sufficient/i })).toBeVisible();
    expect(tiles[0].getAttribute("aria-description")).toMatch(/Technical details: API bucket start: 2026-12-01T00:00:00Z; API bucket end: 2026-12-02T00:00:00Z; linkage_status: LINKED/);

    const firstPendingTile = tiles.find((tile) => tile.getAttribute("data-bucket-start") === "2026-12-01T00:00:00Z" && tile.getAttribute("data-returned-value") === "4");
    expect(firstPendingTile).toBeDefined();
    await user.click(firstPendingTile!);
    const evidenceDrawer = await screen.findByRole("dialog", { name: "Matching Evidence" });
    expect(within(evidenceDrawer).getByText(/matching the applied filters/i)).toBeVisible();
    expect(within(evidenceDrawer).getByText("A zipper broke.")).toBeVisible();
    expect(evidenceDrawer).toHaveFocus();
    const fromUtcChip = within(evidenceDrawer).getByLabelText(/From UTC: Dec 1, 2026; exact UTC value: 2026-12-01T00:00:00Z/);
    expect(fromUtcChip).toBeVisible();
    expect(fromUtcChip).not.toHaveTextContent("2026-12-01T00:00:00Z");
    await user.hover(fromUtcChip);
    expect(await screen.findByRole("tooltip", { name: "Exact UTC filter value: 2026-12-01T00:00:00Z" })).toBeVisible();
    const evidenceCall = new URL(calls.filter((url) => url.startsWith("/feedback?")).at(-1) ?? "", "http://localhost");
    expect(evidenceCall.searchParams.get("from_utc")).toBe("2026-12-01T00:00:00Z");
    expect(evidenceCall.searchParams.get("to_utc")).toBe("2026-12-02T00:00:00Z");
    expect(evidenceCall.searchParams.get("linkage_status")).toBe("LINKAGE_PENDING");
    expect(evidenceCall.searchParams.get("classifier_provider")).toBe("LOCAL_DEMO");
    expect(evidenceCall.searchParams.get("taxonomy_version_id")).toBe(context.taxonomy_version_id);
    await user.click(within(evidenceDrawer).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(firstPendingTile).toHaveFocus());
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "Matching Evidence" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.keyboard(" ");
    expect(await screen.findByRole("dialog", { name: "Matching Evidence" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Open in Feedback Explorer" }));
    expect(onExploreFeedback).toHaveBeenCalledWith(expect.objectContaining({ linkage_status: "LINKAGE_PENDING" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Matching Evidence" })).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Pulse view" }));
    expect(screen.getByRole("group", { name: "Pulse daily defect view" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /LINKED, 2 feedback_records/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Trend table view" }));
    const trendTable = screen.getByRole("table", { name: "Daily defect trend table" });
    expect(trendTable).toBeVisible();
    expect(within(trendTable).getAllByRole("row")).toHaveLength(5);
    expect(within(trendTable).getAllByText("Dec 1, 2026")).toHaveLength(2);
    expect(within(trendTable).getAllByLabelText("UTC bucket start 2026-12-01T00:00:00Z; exclusive end 2026-12-02T00:00:00Z.")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Go to page 2" }));
    expect(within(screen.getByRole("table", { name: "Daily defect trend table" })).getAllByRole("row")).toHaveLength(3);
    expect(within(screen.getByRole("table", { name: "Daily defect trend table" })).getAllByRole("button", { name: "Inspect" })).toHaveLength(2);

    await user.click(screen.getByRole("tab", { name: "Defect categories tab" }));
    const linkedArc = screen.getByRole("button", { name: /Inspect Linked evidence for Seam: 2 feedback records/ });
    const pendingMark = screen.getByRole("button", { name: /Inspect Linkage pending evidence for Seam: 4 feedback records/ });
    expect(linkedArc).toHaveAccessibleName(/Coverage Sufficient/);
    expect(pendingMark).toHaveAccessibleName(/Coverage Unknown/);
    expect(linkedArc.getAttribute("aria-label")).not.toMatch(/LINKED|UNKNOWN/);
    expect(pendingMark.getAttribute("aria-label")).not.toMatch(/LINKAGE_PENDING|UNKNOWN/);
    for (const [arc, status] of [[linkedArc, "LINKED"], [pendingMark, "LINKAGE_PENDING"]] as const) {
      expect(arc).toHaveAttribute("tabindex", "0");
      expect(arc).toHaveAttribute("data-linkage-status", status);
      expect(within(arc).getByTestId("radial-arc-target")).toHaveAttribute("stroke-width", "24");
      await user.hover(arc);
      expect(arc.getAttribute("style")).toContain("drop-shadow");
      arc.focus();
      expect(arc).toHaveFocus();
      expect(arc.getAttribute("style")).toContain("drop-shadow");
      expect(await screen.findByRole("tooltip", { name: /feedback records · .*Coverage/i })).toBeVisible();
      expect(arc.getAttribute("aria-description")).toMatch(/Technical details: .*Exact API identifier: SEAM/);
    }
    await user.keyboard("{Enter}");
    const drawer = await screen.findByRole("dialog", { name: "Matching Evidence" });
    expect(within(drawer).getByText(/Source record r1/)).toBeVisible();
    expect(within(drawer).getByText("A zipper broke.")).toBeVisible();
    expect(within(drawer).getByText(/does not claim exact membership/)).toBeVisible();
    const pendingCall = new URL(calls.filter((url) => url.startsWith("/feedback?")).at(-1) ?? "", "http://localhost");
    expect(pendingCall.searchParams.get("category_code")).toBe("SEAM");
    expect(pendingCall.searchParams.get("linkage_status")).toBe("LINKAGE_PENDING");
    expect(pendingCall.searchParams.get("from_utc")).toBe(start);
    expect(pendingCall.searchParams.get("to_utc")).toBe(end);
    expect(pendingCall.searchParams.get("classifier_provider")).toBe("LOCAL_DEMO");
    expect(pendingCall.searchParams.get("taxonomy_version_id")).toBe(context.taxonomy_version_id);
    await waitFor(() => expect(drawer).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(pendingMark).toHaveFocus());
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Matching Evidence" })).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Table investigation view" }));
    const seamRow = within(screen.getByTestId("investigation-frame")).getByRole("row", { name: /Seam SEAM/ });
    await user.click(within(seamRow).getByRole("button", { name: "Investigate feedback for Seam" }));
    const rowDrawer = await screen.findByRole("dialog", { name: "Matching Evidence" });
    expect(within(rowDrawer).getByText(/matching feedback records/)).toBeVisible();
    const rowCall = new URL(calls.filter((url) => url.startsWith("/feedback?")).at(-1) ?? "", "http://localhost");
    expect(rowCall.searchParams.get("category_code")).toBe("SEAM");
    expect(rowCall.searchParams.get("classifier_provider")).toBe("LOCAL_DEMO");
    expect(rowCall.searchParams.get("taxonomy_version_id")).toBe(context.taxonomy_version_id);
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Matching Evidence" })).not.toBeInTheDocument());
    expect(screen.getAllByRole("heading", { name: "Emerging Defect Insights" })).toHaveLength(1);
  });

  it("paginates filter-matched drawer records, safely renders feedback text, and restores focus on Escape", async () => {
    const user = userEvent.setup();
    const hostileText = "<img src=x onerror=alert(1)> A synthetic note";
    const calls = mockDashboard(trend, summary, 2, { ...feedback, feedback_text: hostileText });
    render(<OverviewDashboard context={context} filters={{ product_id: "P1001" }} onExploreFeedback={vi.fn()} />);
    const trigger = (await screen.findAllByTestId("heatmap-tile"))[0];
    await user.click(trigger);

    const drawer = await screen.findByRole("dialog", { name: "Matching Evidence" });
    expect(drawer).toHaveFocus();
    expect(within(drawer).getByText(hostileText)).toBeVisible();
    expect(within(drawer).queryByRole("img")).not.toBeInTheDocument();
    expect(within(drawer).getByText(/Product: P1001/)).toBeVisible();
    expect(within(drawer).getByText(/does not claim exact membership/)).toBeVisible();
    const pinnedFooter = within(drawer).getByTestId("matching-evidence-footer");
    const scrollableEvidence = within(drawer).getByTestId("matching-evidence-scroll");
    expect(pinnedFooter).toHaveTextContent("Showing 1–8 of 16 matching records");
    const pagination = within(pinnedFooter).getByRole("button", { name: "Go to page 2" });
    expect(pinnedFooter).toContainElement(pagination);
    expect(scrollableEvidence).not.toContainElement(pagination);
    expect(getComputedStyle(pinnedFooter).flexShrink).toBe("0");
    expect(getComputedStyle(scrollableEvidence).overflowY).toBe("auto");
    const pageOneRequest = new URL(calls.filter((url) => url.startsWith("/feedback?")).at(-1) ?? "", "http://localhost");
    expect(pageOneRequest.searchParams.get("page")).toBe("1");
    expect(pageOneRequest.searchParams.get("page_size")).toBe("8");

    await user.click(within(drawer).getByRole("button", { name: "Go to page 2" }));
    await waitFor(() => {
      const pageTwoRequest = new URL(calls.filter((url) => url.startsWith("/feedback?")).at(-1) ?? "", "http://localhost");
      expect(pageTwoRequest.searchParams.get("page")).toBe("2");
    });
    await waitFor(() => expect(pinnedFooter).toHaveTextContent("Showing 9–16 of 16 matching records"));
    expect(pinnedFooter).toContainElement(within(pinnedFooter).getByRole("button", { name: "Go to page 1" }));
    expect(within(drawer).getByRole("button", { name: "Open in Feedback Explorer" })).toBeVisible();
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Matching Evidence" })).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("shows unavailable baseline comparisons for incomplete coverage and never invents a ratio", async () => {
    const user = userEvent.setup();
    const incompleteTrend = { ...trend, normalized_baseline_7d_count: null, ratio: null, trend_state: "INSUFFICIENT_COVERAGE", source_coverage_state: "UNKNOWN", classification_coverage_state: "UNKNOWN" };
    mockDashboard(incompleteTrend);

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: /Emerging Defect Insights/ }));
    expect(screen.getByText("INSUFFICIENT COVERAGE")).toBeVisible();
    expect(screen.getByText(/Normalized baseline: Unavailable/)).toBeVisible();
    expect(screen.getByText("Source coverage · UNKNOWN")).toBeVisible();
    expect(screen.queryByText(/Ratio:/)).not.toBeInTheDocument();
  });

  it("keeps the zero-baseline state and does not fill a missing normalized count with zero", async () => {
    const user = userEvent.setup();
    const zeroBaselineTrend = { ...trend, baseline_defect_feedback_count: 0, normalized_baseline_7d_count: null, ratio: null, trend_state: "ZERO_BASELINE" };
    mockDashboard(zeroBaselineTrend);

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: /Emerging Defect Insights/ }));
    expect(screen.getByText("ZERO BASELINE")).toBeVisible();
    expect(screen.getByText(/Prior 28-day baseline: 0/)).toBeVisible();
    expect(screen.getByText(/Normalized baseline: Unavailable/)).toBeVisible();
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
    expect(screen.queryByRole("region", { name: "Quality Signal & Coverage" })).not.toBeInTheDocument();
    resolveSummary(jsonResponse(summary));
    expect(await screen.findByRole("region", { name: "Quality Signal & Coverage" })).toBeVisible();
  });

  it("shows stale freshness in the Returns & Freshness card without a raw enum banner", async () => {
    const staleSummary = { ...summary, freshness: { ...summary.freshness, stale: true, coverage_status: "INSUFFICIENT" } };
    mockDashboard(trend, staleSummary);

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    const freshness = await screen.findByRole("region", { name: "Returns & Freshness" });
    expect(within(freshness).getByText("Stale")).toBeVisible();
    expect(screen.queryByText("INSUFFICIENT")).not.toBeInTheDocument();
  });

  it("keeps unavailable KPI segments and null returned units unavailable", async () => {
    const nullSummary = {
      ...summary,
      kpis: {
        ...summary.kpis,
        classification_coverage: { ...summary.kpis.classification_coverage, value: null, numerator: null, denominator: null },
        unclassified_feedback_records: { ...summary.kpis.unclassified_feedback_records, value: null },
        returned_units: { ...summary.kpis.returned_units, value: null },
      },
    };
    const calls = mockDashboard(trend, nullSummary);
    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);

    const quality = await screen.findByRole("region", { name: "Quality Signal & Coverage" });
    const returns = screen.getByRole("region", { name: "Returns & Freshness" });
    expect(within(quality).getByText("Coverage", { exact: true })).toBeVisible();
    expect(within(quality).getAllByText("Unavailable").length).toBeGreaterThanOrEqual(2);
    expect(within(quality).queryByTestId("coverage-segment-classified")).not.toBeInTheDocument();
    expect(within(quality).queryByTestId("coverage-segment-unclassified")).not.toBeInTheDocument();
    expect(within(quality).getByRole("img", { name: /classified API segment unavailable.*eligible denominator unavailable/i })).toBeVisible();
    expect(within(returns).getByText("Unavailable")).toBeVisible();
    expect(calls.some((url) => url.includes("metric=returns_by_reason"))).toBe(false);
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
    expect(screen.queryByRole("region", { name: "Quality Signal & Coverage" })).not.toBeInTheDocument();
  });

  it("shows an unavailable provisional state when its API request fails", async () => {
    mockDashboard(new Error("provisional endpoint unavailable"));

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Emerging insights are unavailable right now.");
    expect(screen.queryByText("PROVISIONAL INCREASE")).not.toBeInTheDocument();
  });

  it("uses the filtered supplier–batch trend and opens evidence from both visual marks and table rows", async () => {
    const user = userEvent.setup();
    const calls = mockDashboard();
    const onExploreFeedback = vi.fn();
    render(<OverviewDashboard context={context} onExploreFeedback={onExploreFeedback} />);

    await waitFor(() => expect(calls.some((url) => url.includes("metric=supplier_batch_comparison"))).toBe(true));
    const complaintRequest = new URL(calls.find((url) => url.includes("metric=defect_complaints")) ?? "", "http://localhost");
    const pairRequest = new URL(calls.find((url) => url.includes("metric=supplier_batch_comparison")) ?? "", "http://localhost");
    expect(pairRequest.searchParams.get("product_id")).toBe("P1001");
    expect(pairRequest.searchParams.get("from_utc")).toBe(complaintRequest.searchParams.get("from_utc"));
    expect(pairRequest.searchParams.get("to_utc")).toBe(complaintRequest.searchParams.get("to_utc"));
    expect(pairRequest.searchParams.get("classifier_provider")).toBe("LOCAL_DEMO");
    expect(pairRequest.searchParams.get("taxonomy_version_id")).toBe(context.taxonomy_version_id);

    await user.click(screen.getByRole("tab", { name: "Supplier–batch pairs tab" }));
    const linkedMark = await screen.findByRole("button", { name: /Inspect Linked evidence for Sup01:B101: 3 feedback records/ });
    await user.click(linkedMark);
    const drawer = await screen.findByRole("dialog", { name: "Matching Evidence" });
    expect(within(drawer).getByText(/Source record r1/)).toBeVisible();
    const visualEvidence = new URL(calls.filter((url) => url.startsWith("/feedback?")).at(-1) ?? "", "http://localhost");
    expect(visualEvidence.searchParams.get("product_id")).toBe("P1001");
    expect(visualEvidence.searchParams.get("supplier_id")).toBe("SUP01");
    expect(visualEvidence.searchParams.get("batch_id")).toBe("B101");
    expect(visualEvidence.searchParams.get("linkage_status")).toBe("LINKED");
    expect(visualEvidence.searchParams.get("from_utc")).toBe(start);
    expect(visualEvidence.searchParams.get("to_utc")).toBe(end);
    expect(visualEvidence.searchParams.get("classifier_provider")).toBe("LOCAL_DEMO");
    expect(visualEvidence.searchParams.get("taxonomy_version_id")).toBe(context.taxonomy_version_id);
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Matching Evidence" })).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Table investigation view" }));
    await user.click(within(screen.getByTestId("investigation-frame")).getByRole("button", { name: "Investigate feedback for Sup01:B101" }));
    const rowDrawer = await screen.findByRole("dialog", { name: "Matching Evidence" });
    expect(within(rowDrawer).getByText(/matching feedback records/)).toBeVisible();
    const rowEvidence = new URL(calls.filter((url) => url.startsWith("/feedback?")).at(-1) ?? "", "http://localhost");
    expect(rowEvidence.searchParams.get("product_id")).toBe("P1001");
    expect(rowEvidence.searchParams.get("supplier_id")).toBe("SUP01");
    expect(rowEvidence.searchParams.get("batch_id")).toBe("B101");
    expect(rowEvidence.searchParams.get("from_utc")).toBe(start);
    expect(rowEvidence.searchParams.get("to_utc")).toBe(end);
  });

});
