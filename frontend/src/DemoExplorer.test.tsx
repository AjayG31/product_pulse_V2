import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FeedbackExplorer, ProductExplorer, type DemoContext } from "./demo";
import { LiveAnnouncerProvider } from "./components/ui/AccessibilityFoundation";
import { DEFAULT_FEEDBACK_ROUTE_STATE, type FeedbackRouteState } from "./routeState";

const context: DemoContext = { classifier_provider: "LOCAL_DEMO", taxonomy_version_id: "tax_local_demo_apparel_v1" };
const originalMatchMedia = window.matchMedia;

function setViewport(width: number) {
  Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: vi.fn((query: string) => ({
    matches: query.includes("max-width: 1023.95px") && width <= 1023.95,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  } as MediaQueryList)) });
}

function jsonResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (originalMatchMedia) {
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: originalMatchMedia });
  } else {
    Reflect.deleteProperty(window, "matchMedia");
  }
});

describe("demo product and feedback explorers", () => {
  it("loads provider-scoped product detail and separates linked from pending records", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("/products?")) return jsonResponse({ items: [{
        product_id: "P1001", name: "Trail jacket", category: "Outerwear",
        classifier_provider: "LOCAL_DEMO", taxonomy_version_id: context.taxonomy_version_id,
        defect_feedback_count: 2, unclassified_feedback_count: 1, return_record_count: 0,
        linkage_pending_feedback_count: 3, linkage_pending_defect_feedback_count: 1,
        linkage_pending_unclassified_feedback_count: 1, linkage_pending_return_record_count: 0,
      }] });
      if (url.startsWith("/products/P1001?")) return jsonResponse({
        product: {
          product_id: "P1001", name: "Trail jacket", category: "Outerwear", classifier_provider: "LOCAL_DEMO",
          taxonomy_version_id: context.taxonomy_version_id, defect_feedback_count: 2, unclassified_feedback_count: 1,
          return_record_count: 0, linkage_pending_feedback_count: 3, linkage_pending_defect_feedback_count: 1,
          linkage_pending_unclassified_feedback_count: 1, linkage_pending_return_record_count: 0,
        },
        associations: [{ supplier_id: "SUP01", supplier_name: "Demo supplier", batch_id: "B101", linked_feedback_count: 2 }],
        defect_breakdown: [{ category_code: "SEAM", category_name: "SEAM", logical_defect_id: "SEAM_FAILURE", display_name: "Seam failure", distinct_feedback_count: 2, linkage_pending_distinct_feedback_count: 1 }],
      });
      throw new Error(`Unexpected request ${url}`);
    });
    const onExploreFeedback = vi.fn();

    render(<LiveAnnouncerProvider><ProductExplorer context={context} onExploreFeedback={onExploreFeedback} /></LiveAnnouncerProvider>);
    expect(screen.getByRole("textbox", { name: "Search products" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Search products" })).toHaveStyle({ minHeight: "40px", whiteSpace: "nowrap" });
    expect(await screen.findByText("Search complete. 1 product found.")).toBeInTheDocument();
    const productButton = await screen.findByRole("button", { name: "Trail jacket" });
    expect(productButton).toHaveStyle({ paddingLeft: "8px", paddingRight: "8px" });
    await user.click(productButton);

    expect(await screen.findByRole("heading", { name: "Trail jacket" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Product list" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Product detail" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Trail jacket" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Linked defect feedback")).toBeVisible();
    expect(screen.getByText("Pending-link defects 1")).toBeVisible();
    expect(screen.getByText("Pending-link defects")).toBeVisible();
    expect(screen.getByText("Linked return records")).toBeVisible();
    expect(screen.getByText("Linked returned units")).toBeVisible();
    expect(screen.getByText("Pending-link return records")).toBeVisible();
    expect(screen.getByText("Pending-link returned units")).toBeVisible();
    const associations = screen.getByRole("region", { name: "Supplier and batch associations" });
    expect(within(associations).getByText("Demo supplier")).toBeVisible();
    expect(within(associations).getByText("Supplier ID: SUP01")).toBeVisible();
    expect(within(associations).getByText("B101")).toBeVisible();
    expect(within(associations).getByText("2 linked feedback records")).toBeVisible();
    expect(within(associations).getByText(/Pending-link records remain separate/)).toBeVisible();
    expect(within(associations).getByRole("button", { name: "View linked feedback" })).toBeVisible();
    await user.click(within(associations).getByRole("button", { name: "View linked feedback" }));
    expect(onExploreFeedback).toHaveBeenCalledWith({ product_id: "P1001", supplier_id: "SUP01", batch_id: "B101", linkage_status: "LINKED" });
    const breakdownCard = screen.getByRole("region", { name: "Defect category and issue breakdown" });
    await user.click(within(breakdownCard).getByRole("button", { name: "Ranked List visualization for Defect category and issue breakdown" }));
    expect(within(breakdownCard).getByText("Seam · Seam Failure")).toBeVisible();
    expect(within(breakdownCard).getByText("Code: SEAM/SEAM_FAILURE")).toBeVisible();
    expect(within(breakdownCard).getByText("Linked: 2 feedback records")).toBeVisible();
    expect(within(breakdownCard).getByText("Linkage pending: 1 feedback records")).toBeVisible();
    await user.click(within(breakdownCard).getByRole("button", { name: "Table view for Defect category and issue breakdown" }));
    const breakdownRow = within(breakdownCard).getByRole("row", { name: /SEAM_FAILURE/ });
    expect(within(breakdownRow).getByRole("cell", { name: "SEAM" })).toBeVisible();
    expect(within(breakdownRow).getByRole("cell", { name: "SEAM_FAILURE" })).toBeVisible();
    expect(within(breakdownRow).getByRole("cell", { name: "2" })).toBeVisible();
    expect(within(breakdownRow).getByRole("cell", { name: "1" })).toBeVisible();
    expect(calls.every((url) => url.includes("classifier_provider=LOCAL_DEMO") && url.includes(context.taxonomy_version_id))).toBe(true);
    await user.click(screen.getByRole("button", { name: "Investigate feedback" }));
    expect(onExploreFeedback).toHaveBeenCalledWith({ product_id: "P1001" });
  });

  it("returns from the narrow product detail to the retained selection and restores keyboard focus", async () => {
    setViewport(390);
    const user = userEvent.setup();
    const narrowContext: DemoContext = { classifier_provider: "LOCAL_HYBRID", taxonomy_version_id: "tax_hybrid_outerwear_v2" };
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("/products?")) return jsonResponse({ items: [{
        product_id: "P2002", name: "Weatherproof coat", category: "Outerwear",
        classifier_provider: "LOCAL_HYBRID", taxonomy_version_id: narrowContext.taxonomy_version_id,
        defect_feedback_count: 4, unclassified_feedback_count: 2, return_record_count: 1,
        linkage_pending_feedback_count: 3, linkage_pending_defect_feedback_count: 2,
        linkage_pending_unclassified_feedback_count: 1, linkage_pending_return_record_count: 1,
        linkage_pending_returned_units: 2,
      }] });
      if (url.startsWith("/products/P2002?")) return jsonResponse({
        product: {
          product_id: "P2002", name: "Weatherproof coat", category: "Outerwear", classifier_provider: "LOCAL_HYBRID",
          taxonomy_version_id: narrowContext.taxonomy_version_id, defect_feedback_count: 4, unclassified_feedback_count: 2,
          return_record_count: 1, linkage_pending_feedback_count: 3, linkage_pending_defect_feedback_count: 2,
          linkage_pending_unclassified_feedback_count: 1, linkage_pending_return_record_count: 1,
          linkage_pending_returned_units: 2,
        },
        associations: [],
        defect_breakdown: [],
      });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<LiveAnnouncerProvider><ProductExplorer context={narrowContext} onExploreFeedback={vi.fn()} /></LiveAnnouncerProvider>);
    const productButton = await screen.findByRole("button", { name: "Weatherproof coat" });
    productButton.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "Weatherproof coat" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Product list" })).toBeNull();
    expect(screen.getByRole("button", { name: "Back to products" })).toBeVisible();
    expect(screen.getByText(/taxonomy tax_hybrid_outerwear_v2/)).toBeVisible();
    expect(screen.getByText("No defect category or issue breakdown is available.")).toBeVisible();
    expect(screen.getByText("No linked supplier and batch associations are available.")).toBeVisible();

    screen.getByRole("button", { name: "Back to products" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("region", { name: "Product list" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Back to products" })).toBeNull();
    const restoredProductButton = screen.getByRole("button", { name: "Weatherproof coat" });
    expect(restoredProductButton).toHaveAttribute("aria-pressed", "true");
    expect(document.activeElement).toBe(restoredProductButton);
    expect(calls).toHaveLength(2);
    expect(calls.every((url) => url.includes("classifier_provider=LOCAL_HYBRID") && url.includes("taxonomy_version_id=tax_hybrid_outerwear_v2"))).toBe(true);
  });

  it("shows product loading and recovers with an error when the list request fails", async () => {
    setViewport(1440);
    let failRequest!: (cause: Error) => void;
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => new Promise((_, reject) => { failRequest = reject; }));
    render(<LiveAnnouncerProvider><ProductExplorer context={context} onExploreFeedback={vi.fn()} /></LiveAnnouncerProvider>);

    expect(screen.getByText("Loading products…")).toBeVisible();
    await act(async () => { failRequest(new Error("Network unavailable")); });
    expect(await screen.findByText("Network unavailable")).toBeVisible();
  });

  it("renders untrusted feedback as text and shows review status, evidence, and source lineage", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("/feedback?")) return jsonResponse({ items: [{
        feedback_id: "fdb_1", source_type: "REVIEW", source_record_id: "r1", product_id: "P1001",
        supplier_id: "SUP01", batch_id: "B101", reported_supplier_id: null, reported_batch_id: null,
        linkage_status: "LINKED", event_time_utc: "2026-12-01T00:00:00Z",
        classification: { status: "NEEDS_REVIEW", has_defect: null, needs_review: true,
          evidence_excerpt: "uncertain claim", taxonomy_version_id: context.taxonomy_version_id,
          classifier_provider: "LOCAL_DEMO", local_ruleset_version: "local-demo-rules-v1",
          labels: [{ category_name: "Fit", display_name: "Sizing concern" }] },
      }], page: { page: 1, page_size: 50, total_items: 1, total_pages: 1 } });
      if (url.startsWith("/feedback/fdb_1?")) return jsonResponse({
        feedback_id: "fdb_1", source_type: "REVIEW", source_record_id: "r1", product_id: "P1001",
        supplier_id: "SUP01", batch_id: "B101", reported_supplier_id: null, reported_batch_id: null,
        linkage_status: "LINKED", event_time_utc: "2026-12-01T00:00:00Z",
        feedback_text: "<img src=x onerror=alert(1)>", rating: 2, source_label: "synthetic",
        return_quantity: null, return_category: null,
        classification: { status: "NEEDS_REVIEW", has_defect: null, needs_review: true,
          evidence_excerpt: "uncertain claim", taxonomy_version_id: context.taxonomy_version_id,
          classifier_provider: "LOCAL_DEMO", local_ruleset_version: "local-demo-rules-v1",
          labels: [{ category_name: "Fit", display_name: "Sizing concern" }] },
        lineage: { record_origin: "CSV_UPLOAD", ingestion_job_id: "ing_1", preview_id: "prv_1",
          row_number: 2, file_sha256: "a".repeat(64), seed_manifest_ref: null, ingested_at: "2026-12-01T00:00:00Z" },
      });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<FeedbackExplorer context={context} onProductOpen={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: "Search source ID or feedback" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Source type" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Apply filters" })).toHaveStyle({ minHeight: "40px", whiteSpace: "nowrap" });
    await user.type(screen.getByRole("textbox", { name: "Search source ID or feedback" }), "private search terms");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByText("Active filters: search: private search terms")).toBeVisible();
    expect(calls.some((url) => new URL(url, "http://localhost").searchParams.get("q") === "private search terms")).toBe(true);
    const sourceRecordButton = await screen.findByRole("button", { name: "r1" });
    expect(sourceRecordButton).toHaveStyle({ paddingLeft: "8px", paddingRight: "8px" });
    await user.click(sourceRecordButton);

    expect(await screen.findByRole("heading", { name: "Feedback r1" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("Needs review");
    expect(screen.getByText(/Provider: Local Classification Engine/)).toBeVisible();
    expect(screen.getByText(/Taxonomy version: tax_local_demo_apparel_v1/)).toBeVisible();
    expect(screen.getByText("Local ruleset: local-demo-rules-v1")).toBeVisible();
    expect(screen.getByText("Labels: Sizing concern")).toBeVisible();
    expect(screen.getByText(/Evidence excerpt: uncertain claim/)).toBeVisible();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeVisible();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText(/Origin: CSV_UPLOAD/)).toBeVisible();
    expect(screen.getByText(/Preview: prv_1 · row 2/)).toBeVisible();
    expect(calls.every((url) => url.includes("classifier_provider=LOCAL_DEMO") && url.includes(`taxonomy_version_id=${context.taxonomy_version_id}`))).toBe(true);
    expect(window.location.search).not.toMatch(/q=|private/);
  });

  it("returns from the narrow detail pane and restores focus to the selected record", async () => {
    setViewport(390);
    const user = userEvent.setup();
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("/feedback?")) return jsonResponse({ items: [{
        feedback_id: "fdb_focus", source_type: "REVIEW", source_record_id: "review-focus", product_id: "P1001",
        supplier_id: null, batch_id: null, reported_supplier_id: null, reported_batch_id: null,
        linkage_status: "LINKAGE_PENDING", event_time_utc: "2026-12-01T00:00:00Z", classification: null,
      }], page: { page: 1, page_size: 50, total_items: 1, total_pages: 1 } });
      if (url.startsWith("/feedback/fdb_focus?")) return jsonResponse({
        feedback_id: "fdb_focus", source_type: "REVIEW", source_record_id: "review-focus", product_id: "P1001",
        supplier_id: null, batch_id: null, reported_supplier_id: null, reported_batch_id: null,
        linkage_status: "LINKAGE_PENDING", event_time_utc: "2026-12-01T00:00:00Z", feedback_text: "unmatched text",
        rating: null, source_label: null, return_quantity: null, return_category: null, classification: null,
        lineage: { record_origin: "LOCAL_DEMO", ingestion_job_id: null, preview_id: null, row_number: null, file_sha256: null, seed_manifest_ref: null, ingested_at: "2026-12-01T00:00:00Z" },
      });
      throw new Error(`Unexpected request ${url}`);
    });

    function ControlledFeedbackExplorer() {
      const [route, setRoute] = useState<FeedbackRouteState>(DEFAULT_FEEDBACK_ROUTE_STATE);
      return <FeedbackExplorer context={context} routeState={route} onFeedbackSelect={(feedbackId) => setRoute({ ...route, feedbackId })} onProductOpen={vi.fn()} />;
    }

    render(<ControlledFeedbackExplorer />);
    const resultsScroller = await screen.findByRole("region", { name: "Scrollable feedback results" });
    expect(resultsScroller).toHaveAttribute("tabindex", "0");
    expect(within(resultsScroller).getByRole("table", { name: "Feedback results" })).toBeVisible();
    resultsScroller.focus();
    expect(resultsScroller).toHaveFocus();
    const recordButton = await screen.findByRole("button", { name: "review-focus" });
    await user.click(recordButton);
    expect(await screen.findByRole("heading", { name: "Feedback review-focus" })).toBeVisible();
    expect(screen.getByText("Unclassified for this provider and taxonomy. No matching classification attempt exists.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Back to records" }));
    expect(await screen.findByRole("region", { name: "Feedback evidence ledger" })).toBeVisible();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "review-focus" })));
    expect(calls.every((url) => url.includes(`classifier_provider=LOCAL_DEMO&taxonomy_version_id=${context.taxonomy_version_id}`))).toBe(true);
  });

  it("drills into only the exact trend contributors and keeps source and classification context", async () => {
    const user = userEvent.setup();
    const feedbackIds = ["fdb_1", "fdb_2", "fdb_3", "fdb_4", "fdb_5", "fdb_6"];
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("/feedback?")) throw new Error("The exact-contributor drill-down must not load every record.");
      const match = url.match(/^\/feedback\/(fdb_[1-6])\?/);
      if (!match) throw new Error(`Unexpected request ${url}`);
      const feedbackId = match[1];
      const number = feedbackId.slice(-1);
      return jsonResponse({
        feedback_id: feedbackId, source_type: "REVIEW", source_record_id: `review-${number}`, product_id: "P1001",
        supplier_id: "SUP01", batch_id: "B101", reported_supplier_id: null, reported_batch_id: null,
        linkage_status: "LINKED", event_time_utc: "2026-12-01T00:00:00Z", ingested_at: "2026-12-07T00:00:00Z",
        feedback_text: "The jacket zipper broke after one day.", rating: 1, source_label: "synthetic",
        return_quantity: null, return_category: null,
        classification: { status: "COMPLETED", has_defect: true, needs_review: false,
          evidence_excerpt: "zipper broke", taxonomy_version_id: context.taxonomy_version_id,
          classifier_provider: "LOCAL_DEMO", local_ruleset_version: "local-apparel-keywords-v1",
          labels: [{ category_name: "Zipper", display_name: "Zipper failure" }] },
        lineage: { record_origin: "CSV_UPLOAD", ingestion_job_id: "ing_1", preview_id: "prv_1",
          row_number: Number(number) + 1, file_sha256: "b".repeat(64), seed_manifest_ref: null,
          ingested_at: "2026-12-07T00:00:00Z" },
      });
    });

    render(<FeedbackExplorer context={context} initialFeedbackIds={feedbackIds} onProductOpen={vi.fn()} />);

    expect(await screen.findByText("Exact contributing records (6) · Local Classification Engine · taxonomy tax_local_demo_apparel_v1")).toBeVisible();
    expect(screen.getAllByRole("button", { name: /^review-/ })).toHaveLength(6);
    expect(calls.filter((url) => url.startsWith("/feedback/")).every((url) => url.includes(`classifier_provider=LOCAL_DEMO&taxonomy_version_id=${context.taxonomy_version_id}`))).toBe(true);
    expect(calls.some((url) => url.startsWith("/feedback?"))).toBe(false);

    await user.click(screen.getByRole("button", { name: "review-3" }));
    expect(await screen.findByRole("heading", { name: "Feedback review-3" })).toBeVisible();
    expect(screen.getByText("The jacket zipper broke after one day.")).toBeVisible();
    expect(screen.getByText(/Provider: Local Classification Engine/)).toBeVisible();
    expect(screen.getByText(/Taxonomy version: tax_local_demo_apparel_v1/)).toBeVisible();
    expect(screen.getByText("Local ruleset: local-apparel-keywords-v1")).toBeVisible();
    expect(screen.getByText("Labels: Zipper failure")).toBeVisible();
    expect(screen.getByText(/Evidence excerpt: zipper broke/)).toBeVisible();
    expect(calls).toContain(`/feedback/fdb_3?classifier_provider=LOCAL_DEMO&taxonomy_version_id=${context.taxonomy_version_id}`);
  });
});
