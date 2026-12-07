import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OverviewDashboard, type DemoContext } from "./demo";

const context: DemoContext = { classifier_provider: "LOCAL_DEMO", taxonomy_version_id: "tax_local_demo_apparel_v1" };

const kpis = {
  feedback_records_analyzed: { value: 18, unit: "feedback_records", definition_status: "DEFINED_BY_PRD" },
  classification_coverage: { value: 0.9, unit: "fraction", definition_status: "DEFINED_BY_PRD" },
  unique_defect_feedback_records: { value: 6, unit: "feedback_records", definition_status: "DEFINED_BY_PRD" },
  unclassified_feedback_records: { value: 2, unit: "feedback_records", definition_status: "DEFINED_BY_PRD" },
  return_records: { value: 1, unit: "return_records", definition_status: "DEFINED_BY_PRD" },
  returned_units: { value: 1, unit: "returned_units", definition_status: "DEFINED_BY_PRD" },
  active_warnings: { value: null, unit: "incidents", definition_status: "PENDING_DEFINITION" },
  critical_warnings: { value: null, unit: "incidents", definition_status: "PENDING_DEFINITION" },
  products_at_risk: { value: null, unit: "products", definition_status: "PENDING_DEFINITION" },
};

const summary = {
  generated_at: "2026-12-07T00:00:00Z",
  applied_filters: { classifier_provider: "LOCAL_DEMO", taxonomy_version_id: context.taxonomy_version_id },
  kpis,
  freshness: {
    queued_jobs: 0,
    running_jobs: 0,
    failed_jobs: 0,
    stale: false,
    coverage_status: "COMPLETE",
    windows_awaiting_coverage: 0,
    last_successful_import_at: "2026-12-07T00:00:00Z",
    last_successful_classification_at: "2026-12-07T00:00:00Z",
  },
};

const trend = {
  label: "Synthetic apparel defect trend",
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

function jsonResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("demo overview dashboard", () => {
  it("loads stored metrics, keeps pending metrics pending, labels provisional trends, and refreshes manually", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("/dashboard/summary?")) return jsonResponse(summary);
      if (url.startsWith("/dashboard/provisional-demo-trends?")) return jsonResponse(trend);
      throw new Error(`Unexpected request ${url}`);
    });
    const interval = vi.spyOn(window, "setInterval");
    const onExploreFeedback = vi.fn();

    render(<OverviewDashboard context={context} onExploreFeedback={onExploreFeedback} />);

    expect(await screen.findByText("18", { selector: "p" })).toBeVisible();
    expect(screen.getByText(/Ratio: 3\.00/)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Provisional demo trend" })).toBeVisible();
    expect(screen.getByText("Provisional increase")).toBeVisible();
    expect(screen.getAllByText("Definition pending")).toHaveLength(3);
    expect(screen.getByText(/Source coverage: COMPLETE/)).toBeVisible();
    expect(interval).toHaveBeenCalledWith(expect.any(Function), 30_000);

    await user.click(screen.getByRole("button", { name: "View contributing feedback (1)" }));
    expect(onExploreFeedback).toHaveBeenCalledWith("P1001", trend.feedback_ids);

    await user.click(screen.getByRole("button", { name: "Refresh dashboard" }));
    await waitFor(() => expect(calls.filter((url) => url.startsWith("/dashboard/summary?")).length).toBe(2));
    expect(calls.every((url) => url.includes("classifier_provider=LOCAL_DEMO") && url.includes(context.taxonomy_version_id))).toBe(true);
  });

  it("shows coverage limitations and safe error states without inventing a ratio", async () => {
    const incompleteTrend = { ...trend, ratio: null, trend_state: "INSUFFICIENT_COVERAGE", source_coverage_state: "UNKNOWN" };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).startsWith("/dashboard/summary?")) return jsonResponse(summary);
      if (String(input).startsWith("/dashboard/provisional-demo-trends?")) return jsonResponse(incompleteTrend);
      throw new Error("unexpected request");
    });

    render(<OverviewDashboard context={context} onExploreFeedback={vi.fn()} />);
    expect(await screen.findByText("Insufficient source coverage; comparison unavailable")).toBeVisible();
    expect(screen.getByText("Ratio: Unavailable")).toBeVisible();
    expect(screen.getByText(/Source coverage: UNKNOWN/)).toBeVisible();
  });
});
