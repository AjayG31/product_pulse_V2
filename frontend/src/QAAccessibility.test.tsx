import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";

const taxonomyVersionId = "tax_local_demo_apparel_v1";
const syntheticBusinessUser = {
  user_id: "usr_synthetic_business",
  email: "business@example.test",
  role: "BUSINESS_USER" as const,
  status: "ACTIVE" as const,
  must_change_password: false,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-01T10:00:00.000Z",
};
const syntheticAdminUser = {
  ...syntheticBusinessUser,
  user_id: "usr_synthetic_admin",
  email: "admin@example.test",
  role: "ADMIN" as const,
};
const originalMatchMedia = window.matchMedia;

function setDesktopViewport() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion")
        ? false
        : Number.isFinite(Number(query.match(/max-width:\s*([\d.]+)px/)?.[1]))
          && 1280 <= Number(query.match(/max-width:\s*([\d.]+)px/)?.[1]),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    } as MediaQueryList)),
  });
}

function jsonResponse(status: number, payload: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
}

function emptyPage<T>(items: T[] = []) {
  return { items, page: { page: 1, page_size: 50, total_items: items.length, total_pages: 1 } };
}

function mockReadOnlyWorkspace(role: "ADMIN" | "BUSINESS_USER") {
  const syntheticUser = role === "ADMIN" ? syntheticAdminUser : syntheticBusinessUser;
  const historyJob = {
    job_id: "job_synthetic_history_01",
    preview_id: "preview_synthetic_history_01",
    status: "COMPLETED",
    processing_mode: "LOCAL_HYBRID",
    created_at: "2026-12-02T10:00:00.000Z",
    started_at: "2026-12-02T10:00:01.000Z",
    completed_at: "2026-12-02T10:00:02.000Z",
    counts: { total_rows: 1, accepted_rows: 1, rejected_rows: 0, persisted_feedback: 1 },
    retry_eligibility: { eligible: false, reason_code: "NO_RETRYABLE_WORK" },
    last_error_code: null,
    rejection_report: { available: false },
  };

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url === "/auth/session") return jsonResponse(200, { user: syntheticUser, csrf_token: "synthetic-session-token" });
    if (url === "/dashboard/summary" || url.startsWith("/dashboard/summary?")) {
      return jsonResponse(200, {
        generated_at: "2026-12-03T10:00:00.000Z",
        applied_filters: { classifier_provider: "LOCAL_HYBRID", taxonomy_version_id: taxonomyVersionId },
        kpis: {},
        freshness: {
          queued_jobs: 0,
          running_jobs: 0,
          failed_jobs: 0,
          stale: false,
          coverage_status: "UNKNOWN",
          windows_awaiting_coverage: 0,
        },
      });
    }
    if (url === "/readiness") {
      return jsonResponse(200, {
        generated_at: "2026-12-03T10:00:00.000Z",
        detection: { activation_state: "INACTIVE", coverage_state: "UNKNOWN" },
        processing_state: "UNKNOWN",
        notifications: {
          automatic_activation_state: "INACTIVE",
          manual_confirmation_state: "DISABLED",
          email_provider_state: "UNAVAILABLE",
        },
      });
    }
    if (url.startsWith("/dashboard/trends?")) {
      const metric = new URL(url, "http://localhost").searchParams.get("metric") ?? "defect_complaints";
      return jsonResponse(200, {
        metric,
        bucket: "day",
        unit: "feedback records",
        timezone: "UTC",
        applied_filters: { from_utc: null, to_utc: null },
        points: [],
      });
    }
    if (url.startsWith("/products?")) return jsonResponse(200, emptyPage());
    if (url.startsWith("/feedback?")) return jsonResponse(200, { ...emptyPage(), page: { total_items: 0, total_pages: 1 } });
    if (url.startsWith("/admin/ingestion/jobs?")) return jsonResponse(200, { ...emptyPage([historyJob]), page: { page: 1, total_pages: 1 } });
    if (url === "/admin/ingestion/previews/preview_synthetic_history_01") {
      return jsonResponse(200, { upload_kind: "REVIEWS" });
    }
    if (url === "/admin/reconciliation/conflicts?state=PENDING&page=1&page_size=50") {
      return jsonResponse(200, { ...emptyPage(), page: { page: 1, page_size: 50, total_items: 0, total_pages: 0 } });
    }
    if (url.startsWith("/admin/users?")) {
      return jsonResponse(200, { ...emptyPage(), page: { page: 1, page_size: 50, total_items: 0, total_pages: 0 } });
    }
    if (url === "/admin/ingestion/previews" && role === "ADMIN") {
      return jsonResponse(201, {
        preview_id: "preview_synthetic_accessibility_01",
        upload_kind: "REVIEWS",
        original_filename: "synthetic-reviews.csv",
        file_size_bytes: 160,
        verified_sha256: "b".repeat(64),
        parser_contract_version: "reviews-v2",
        state: "READY",
        local_demo_eligible: false,
        counts: { total_rows: 1, accepted_rows: 1, rejected_rows: 0, duplicate_noop_rows: 0, conflict_rows: 0 },
      });
    }
    if (url === "/admin/ingestion/previews/preview_synthetic_accessibility_01/rows?page=1&page_size=50") {
      return jsonResponse(200, {
        items: [{
          row_number: 1,
          row_status: "ACCEPTED",
          source_record_id: "synthetic-row-01",
          rejection_codes: [],
          reference_outcomes: [],
        }],
      });
    }
    throw new Error(`Unexpected mocked request: ${url}`);
  });
}

async function expectNoAxeViolations(screenName: string) {
  const result = await axe.run(document.body, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"],
    },
  });
  const summaries = result.violations.map(({ id, impact }) => `${id}[${impact ?? "unknown"}]`);
  if (summaries.length) throw new Error(`axe violations on ${screenName}: ${summaries.join(", ")}`);
  expect(summaries).toEqual([]);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalMatchMedia) {
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: originalMatchMedia });
  } else {
    Reflect.deleteProperty(window, "matchMedia");
  }
  window.localStorage.removeItem("productpulse.navigation.collapsed");
  window.history.replaceState({}, "", "/");
});

describe("PP-087 automated axe accessibility acceptance", () => {
  it("scans the Sign-In screen without retaining credential values", async () => {
    setDesktopViewport();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/auth/session") return jsonResponse(401, {});
      if (String(input) === "/auth/csrf") return jsonResponse(200, { csrf_token: "synthetic-prelogin-token" });
      throw new Error("Unexpected mocked sign-in request");
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#main-content");
    await expectNoAxeViolations("Sign-In");
  });

  it("scans all six authenticated Admin screens with synthetic read-only fixtures", async () => {
    setDesktopViewport();
    window.history.replaceState({}, "", `/?classifier_provider=LOCAL_HYBRID&taxonomy_version_id=${taxonomyVersionId}`);
    mockReadOnlyWorkspace("ADMIN");
    const user = userEvent.setup();

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    await expectNoAxeViolations("Overview Dashboard (Admin)");

    await user.click(screen.getByRole("button", { name: "Product Intelligence" }));
    expect(await screen.findByText("No products match this provider and taxonomy context.")).toBeVisible();
    await expectNoAxeViolations("Product Intelligence (Admin)");

    await user.click(screen.getByRole("button", { name: "Feedback Explorer" }));
    expect(await screen.findByText("No feedback matches these filters.")).toBeVisible();
    await expectNoAxeViolations("Feedback Explorer (Admin)");

    await user.click(screen.getByRole("button", { name: "Data Ingestion" }));
    expect(await screen.findByRole("heading", { name: "Processing History" })).toBeVisible();
    expect(await screen.findByText("Completed")).toBeVisible();
    const csv = new File([
      "review_id,product_id,supplier_id,batch_id,review_timestamp,review_text\nsynthetic-review-01,product-01,supplier-01,batch-01,2026-12-01T00:00:00Z,synthetic fixture only\n",
    ], "synthetic-reviews.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("CSV file"), csv);
    const requiredTargets = ["review_id", "product_id", "supplier_id", "batch_id", "review_timestamp", "review_text"];
    for (const [index, target] of requiredTargets.entries()) {
      await user.click(screen.getByRole("combobox", { name: `Canonical field for source column ${index + 1}` }));
      await user.click(screen.getByRole("option", { name: `${target} (required)` }));
    }
    await user.click(screen.getByRole("button", { name: "Validate and create preview" }));
    expect(await screen.findByRole("heading", { name: "Preview preview_synthetic_accessibility_01" })).toBeVisible();
    expect(await screen.findByRole("table", { name: "Preview row outcomes" })).toBeVisible();
    await expectNoAxeViolations("Data Ingestion preview and Processing History (Admin)");

    await user.click(screen.getByRole("button", { name: "Conflict Review" }));
    expect(await screen.findByText("No records match the current filters. Other conflicts may be available under different filters.")).toBeVisible();
    await expectNoAxeViolations("Conflict Review (Admin)");

    await user.click(screen.getByRole("button", { name: "User Management" }));
    expect(await screen.findByText("No user accounts match these filters.")).toBeVisible();
    await expectNoAxeViolations("User Management (Admin)");
  });

  it("scans the three Business User screens and keeps Admin navigation unavailable", async () => {
    setDesktopViewport();
    window.history.replaceState({}, "", `/?classifier_provider=LOCAL_HYBRID&taxonomy_version_id=${taxonomyVersionId}`);
    mockReadOnlyWorkspace("BUSINESS_USER");
    const user = userEvent.setup();

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Data Ingestion" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    await expectNoAxeViolations("Overview Dashboard (Business User)");

    await user.click(screen.getByRole("button", { name: "Product Intelligence" }));
    expect(await screen.findByText("No products match this provider and taxonomy context.")).toBeVisible();
    await expectNoAxeViolations("Product Intelligence (Business User)");

    await user.click(screen.getByRole("button", { name: "Feedback Explorer" }));
    expect(await screen.findByText("No feedback matches these filters.")).toBeVisible();
    await expectNoAxeViolations("Feedback Explorer (Business User)");
  });
});
