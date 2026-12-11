import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FeedbackExplorer, ProductExplorer, type DemoContext } from "./demo";
import { LiveAnnouncerProvider } from "./components/ui/AccessibilityFoundation";

const context: DemoContext = { classifier_provider: "LOCAL_DEMO", taxonomy_version_id: "tax_local_demo_apparel_v1" };

function jsonResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("demo product and feedback explorers", () => {
  it("loads provider-scoped product detail and separates linked from pending records", async () => {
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
        defect_breakdown: [{ category_name: "SEAM", display_name: "Seam failure", distinct_feedback_count: 2, linkage_pending_distinct_feedback_count: 1 }],
      });
      throw new Error(`Unexpected request ${url}`);
    });
    const onExploreFeedback = vi.fn();

    render(<LiveAnnouncerProvider><ProductExplorer context={context} onExploreFeedback={onExploreFeedback} /></LiveAnnouncerProvider>);
    expect(screen.getByRole("textbox", { name: "Search products" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Search products" })).toHaveStyle({ minHeight: "40px", whiteSpace: "nowrap" });
    expect(await screen.findByText("Search complete. 1 product found.")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Trail jacket" }));

    expect(await screen.findByRole("heading", { name: "Trail jacket" })).toBeVisible();
    expect(screen.getByText("Linked defect feedback")).toBeVisible();
    expect(screen.getAllByText("Pending-link defects")).toHaveLength(2);
    expect(screen.getByText("Demo supplier")).toBeVisible();
    expect(screen.getByText("Batch B101")).toBeVisible();
    expect(calls.every((url) => url.includes("classifier_provider=LOCAL_DEMO") && url.includes(context.taxonomy_version_id))).toBe(true);
    await user.click(screen.getByRole("button", { name: "Investigate feedback" }));
    expect(onExploreFeedback).toHaveBeenCalledWith("P1001");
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
      }] });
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
    expect(screen.getByRole("button", { name: "Search feedback" })).toHaveStyle({ minHeight: "40px", whiteSpace: "nowrap" });
    await user.click(await screen.findByRole("button", { name: "r1" }));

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
    expect(calls.every((url) => url.includes("classifier_provider=LOCAL_DEMO"))).toBe(true);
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

    render(<FeedbackExplorer context={context} initialProductId="P1001" initialFeedbackIds={feedbackIds} onProductOpen={vi.fn()} />);

    expect(await screen.findByText("Exact contributing records (6) · Local Classification Engine · taxonomy tax_local_demo_apparel_v1")).toBeVisible();
    expect(screen.getAllByRole("button", { name: /^review-/ })).toHaveLength(6);
    expect(calls.filter((url) => url.startsWith("/feedback/")).map((url) => url.split("?")[0])).toEqual(
      feedbackIds.map((feedbackId) => `/feedback/${feedbackId}`),
    );
    expect(calls.some((url) => url.startsWith("/feedback?"))).toBe(false);

    await user.click(screen.getByRole("button", { name: "review-3" }));
    expect(await screen.findByRole("heading", { name: "Feedback review-3" })).toBeVisible();
    expect(screen.getByText("The jacket zipper broke after one day.")).toBeVisible();
    expect(screen.getByText(/Provider: Local Classification Engine/)).toBeVisible();
    expect(screen.getByText(/Taxonomy version: tax_local_demo_apparel_v1/)).toBeVisible();
    expect(screen.getByText("Local ruleset: local-apparel-keywords-v1")).toBeVisible();
    expect(screen.getByText("Labels: Zipper failure")).toBeVisible();
    expect(screen.getByText(/Evidence excerpt: zipper broke/)).toBeVisible();
    expect(calls).toContain(`/feedback/fdb_3?classifier_provider=LOCAL_DEMO`);
  });
});
