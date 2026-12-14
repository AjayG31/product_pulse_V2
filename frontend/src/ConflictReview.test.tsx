import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";

const adminUser = {
  user_id: "usr_admin_01",
  email: "admin@example.test",
  role: "ADMIN" as const,
  status: "ACTIVE" as const,
  must_change_password: false,
  created_at: "2026-11-24T10:00:00.000Z",
  updated_at: "2026-11-24T10:00:00.000Z",
};
const businessUser = { ...adminUser, user_id: "usr_business_01", email: "business@example.test", role: "BUSINESS_USER" as const };
const originalMatchMedia = window.matchMedia;

function setViewport(width: number) {
  Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: vi.fn((query: string) => {
    const maxWidth = Number(query.match(/max-width:\s*([\d.]+)px/)?.[1]);
    return {
      matches: Number.isFinite(maxWidth) && width <= maxWidth,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    } as MediaQueryList;
  }) });
}

type Conflict = {
  conflict_id: string;
  preview_id: string;
  row_number: number;
  conflict_kind: "SOURCE_PAYLOAD" | "REFERENCE_MAPPING";
  existing_feedback_id: string | null;
  source_type: string | null;
  source_record_id: string | null;
  existing_value_hash: string | null;
  incoming_value_hash: string | null;
  mapping_key: string | null;
  state: "PENDING" | "RESOLVED" | "DISMISSED";
  resolution_note: string | null;
  created_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
};

const sourceConflict: Conflict = {
  conflict_id: "cnf_source_01",
  preview_id: "prv_01",
  row_number: 7,
  conflict_kind: "SOURCE_PAYLOAD",
  existing_feedback_id: "fbk_01",
  source_type: "REVIEW",
  source_record_id: "review-007",
  existing_value_hash: "a".repeat(64),
  incoming_value_hash: "b".repeat(64),
  mapping_key: null,
  state: "PENDING",
  resolution_note: null,
  created_at: "2026-11-24T09:30:00.000Z",
  resolved_by: null,
  resolved_at: null,
};
const referenceConflict: Conflict = {
  ...sourceConflict,
  conflict_id: "cnf_reference_01",
  conflict_kind: "REFERENCE_MAPPING",
  source_type: null,
  source_record_id: null,
  existing_feedback_id: null,
  mapping_key: "product_id:p-01",
};

function response(status: number, payload: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
}

function emptyJobs() {
  return response(200, { items: [], page: { page: 1, page_size: 50, total_items: 0, total_pages: 0 } });
}

function conflictPage(items: Conflict[], page = 1, totalItems = items.length, totalPages = totalItems ? 1 : 0) {
  return response(200, { items, page: { page, page_size: 50, total_items: totalItems, total_pages: totalPages } });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalMatchMedia) Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: originalMatchMedia });
  else Reflect.deleteProperty(window, "matchMedia");
});

describe("Admin conflict review", () => {
  it("renders narrow conflict summaries with keyboard-operable review actions", async () => {
    setViewport(390);
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-csrf" });
      if (url.startsWith("/admin/ingestion/jobs?")) return emptyJobs();
      if (url.startsWith("/admin/reconciliation/conflicts?")) return conflictPage([sourceConflict, referenceConflict]);
      if (url === `/admin/reconciliation/conflicts/${sourceConflict.conflict_id}`) return response(200, sourceConflict);
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    await user.click(await screen.findByRole("button", { name: "Conflict Review" }));
    const queueCards = await screen.findByRole("list", { name: "Conflict queue" });
    expect(screen.queryByRole("table", { name: "Conflict queue" })).not.toBeInTheDocument();
    const cards = within(queueCards).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText(/Source or mapping key:/)).toBeVisible();
    expect(within(cards[0]).getByText("review-007")).toBeVisible();
    expect(within(cards[0]).getByText(/Import row:/)).toBeVisible();
    expect(within(cards[0]).getByText("7", { exact: true })).toBeVisible();
    expect(within(cards[0]).getByText("Pending review")).toBeVisible();
    expect(within(cards[0]).getByText(/Created \(UTC\):/)).toBeVisible();
    expect(within(cards[0]).getByText("2026-11-24 09:30 UTC")).toBeVisible();
    const reviewButton = within(cards[0]).getByRole("button", { name: "Review conflict 1: Changed source data, row 7" });
    reviewButton.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "Conflict details" })).toBeVisible();
    expect(screen.getByText(sourceConflict.created_at)).not.toBeVisible();
  });

  it("keeps the queue Admin-only and does not call the conflict API for a Business User", async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "/auth/session") return response(200, { user: businessUser, csrf_token: "business-csrf" });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Conflict Review" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Conflict review" })).not.toBeInTheDocument();
    expect(calls.some((url) => url.startsWith("/admin/reconciliation/conflicts"))).toBe(false);
  });

  it("filters and opens safe source-conflict details without showing raw feedback or offering an invalid action", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("crypto", { randomUUID: () => "source-decision-key" });
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let current = sourceConflict;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-csrf" });
      if (url.startsWith("/admin/ingestion/jobs?")) return emptyJobs();
      if (url.startsWith("/admin/reconciliation/conflicts?")) {
        if (url.includes("conflict_kind=REFERENCE_MAPPING")) return conflictPage([]);
        return conflictPage(current.state === "PENDING" ? [current, referenceConflict] : []);
      }
      if (url === `/admin/reconciliation/conflicts/${current.conflict_id}`) {
        return response(200, { ...current, raw_feedback: "UNSAFE_RAW_FEEDBACK_SENTINEL" });
      }
      if (url.endsWith("/resolve")) {
        current = { ...current, state: "RESOLVED", resolution_note: "Kept source record" };
        return response(200, current);
      }
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Conflict Review" }));
    expect(await screen.findByRole("table", { name: "Conflict queue" })).toBeVisible();
    const sourceKindBadge = await screen.findByText("Changed source data");
    expect(sourceKindBadge).toBeVisible();
    expect(sourceKindBadge.closest('[data-status-tone="warning"]')).toBeInTheDocument();
    const referenceKindBadge = screen.getByText("Conflicting reference mapping");
    expect(referenceKindBadge.closest('[data-status-tone="neutral"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review conflict 2: Conflicting reference mapping, row 7" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Conflict kind" })).toHaveTextContent("All conflict kinds");
    expect(screen.getByText("Conflict kind", { exact: true, selector: "label" })).toHaveClass("MuiInputLabel-shrink");
    const firstFilterCall = calls.find((call) => call.url.startsWith("/admin/reconciliation/conflicts?"));
    expect(firstFilterCall?.url).toBe("/admin/reconciliation/conflicts?state=PENDING&page=1&page_size=50");
    expect(firstFilterCall?.url).not.toContain("conflict_kind=");

    await user.click(screen.getByRole("combobox", { name: "Conflict kind" }));
    await user.click(screen.getByRole("option", { name: "Conflicting reference mapping" }));
    await waitFor(() => expect(calls.some((call) => call.url === "/admin/reconciliation/conflicts?state=PENDING&page=1&page_size=50&conflict_kind=REFERENCE_MAPPING")).toBe(true));
    expect(await screen.findByText("This Admin queue contains conflicting source or reference values that need review.")).toBeVisible();
    expect(screen.getByText("No records match the current filters. Other conflicts may be available under different filters.")).toBeVisible();
    expect(screen.queryByText(/no conflicts exist/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset filters" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(await screen.findByRole("button", { name: "Review conflict 1: Changed source data, row 7" })).toBeVisible();
    await waitFor(() => expect(calls.some((call) => call.url === "/admin/reconciliation/conflicts?state=PENDING&page=1&page_size=50")).toBe(true));
    const queueTable = screen.getByRole("table", { name: "Conflict queue" });
    const sourceQueueRow = within(queueTable).getAllByRole("row").find((row) => within(row).queryByText("review-007"));
    expect(sourceQueueRow).toBeTruthy();
    expect(within(sourceQueueRow!).getByText("2026-11-24 09:30 UTC")).toBeVisible();

    await user.click(await screen.findByRole("button", { name: "Review conflict 1: Changed source data, row 7" }));
    expect(await screen.findByText("Kind:")).toBeVisible();
    expect(await screen.findAllByText("Pending review")).toHaveLength(3);
    expect(screen.getByText("SOURCE_PAYLOAD")).not.toBeVisible();
    expect(screen.getByText("cnf_source_01")).not.toBeVisible();
    expect(screen.getByText("prv_01")).not.toBeVisible();
    expect(screen.getByText(/Existing value SHA-256:/)).not.toBeVisible();
    expect(screen.getByText(sourceConflict.created_at)).not.toBeVisible();
    expect(screen.getByText(/does not link feedback to a product, supplier, or batch/i)).toBeVisible();
    expect(screen.queryByText("UNSAFE_RAW_FEEDBACK_SENTINEL")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply incoming reference" })).not.toBeInTheDocument();
    expect(calls.filter((call) => call.url.endsWith("/resolve"))).toHaveLength(0);

    await user.click(screen.getByText("Technical details"));
    expect(screen.getByText("SOURCE_PAYLOAD")).toBeVisible();
    expect(screen.getByText("cnf_source_01")).toBeVisible();
    expect(screen.getByText("prv_01")).toBeVisible();
    expect(screen.getByText("a".repeat(64))).toBeVisible();
    expect(screen.getByText(sourceConflict.created_at)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Keep existing" }));
    expect(await screen.findByRole("dialog", { name: "Confirm Keep existing" })).toBeVisible();
    await user.type(screen.getByRole("textbox", { name: "Resolution note" }), "Keep the original feedback");
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));

    expect(await screen.findByText("Conflict decision recorded.")).toBeVisible();
    const resolveCall = calls.find((call) => call.url.endsWith("/resolve"));
    expect(resolveCall?.init?.method).toBe("POST");
    expect(resolveCall?.init?.credentials).toBe("include");
    expect(new Headers(resolveCall?.init?.headers).get("X-CSRF-Token")).toBe("admin-csrf");
    expect(new Headers(resolveCall?.init?.headers).get("Idempotency-Key")).toBeTruthy();
    expect(JSON.parse(String(resolveCall?.init?.body))).toEqual({
      decision: "KEEP_EXISTING",
      resolution_note: "Keep the original feedback",
    });
  });

  it("offers Apply only after an explicit reference decision and reloads on a stale 409 without retrying", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("crypto", { randomUUID: () => "reference-decision-key" });
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let detail = referenceConflict;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-csrf" });
      if (url.startsWith("/admin/ingestion/jobs?")) return emptyJobs();
      if (url.startsWith("/admin/reconciliation/conflicts?")) return conflictPage([detail]);
      if (url === `/admin/reconciliation/conflicts/${detail.conflict_id}`) return response(200, detail);
      if (url.endsWith("/resolve")) {
        detail = { ...detail, existing_value_hash: "c".repeat(64) };
        return response(409, { code: "STALE_REFERENCE_MAPPING", detail: "The reference mapping changed. Reload the conflict before applying it." });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Conflict Review" }));
    await user.click(await screen.findByRole("button", { name: "Review conflict 1: Conflicting reference mapping, row 7" }));
    expect(await screen.findByText("Reference mapping: product_id:p-01")).toBeVisible();
    expect(await screen.findAllByText("Conflicting reference mapping")).toHaveLength(2);
    expect(screen.getByText(/Existing value SHA-256:/)).not.toBeVisible();
    await user.click(screen.getByText("Technical details"));
    expect(screen.getByText("a".repeat(64))).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Apply incoming reference" }));
    await user.type(screen.getByRole("textbox", { name: "Resolution note" }), "Apply the reviewed reference row");
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));

    expect(await screen.findByText(/This conflict changed after it was opened/)).toBeVisible();
    const resolveCalls = calls.filter((call) => call.url.endsWith("/resolve"));
    expect(resolveCalls).toHaveLength(1);
    expect(JSON.parse(String(resolveCalls[0].init?.body))).toEqual({
      decision: "APPLY_INCOMING_REFERENCE",
      resolution_note: "Apply the reviewed reference row",
      expected_existing_value_hash: "a".repeat(64),
    });
    await waitFor(() => expect(calls.filter((call) => call.url === "/admin/reconciliation/conflicts/cnf_reference_01").length).toBeGreaterThanOrEqual(2));
    expect(screen.getByText("c".repeat(64))).not.toBeVisible();
    await user.click(screen.getByText("Technical details"));
    expect(screen.getByText("c".repeat(64))).toBeVisible();
  });

  it("disables decisions when refreshed details fail and only stale details remain", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("crypto", { randomUUID: () => "stale-decision-key" });
    let detailRequests = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-csrf" });
      if (url.startsWith("/admin/ingestion/jobs?")) return emptyJobs();
      if (url.startsWith("/admin/reconciliation/conflicts?")) return conflictPage([referenceConflict]);
      if (url === `/admin/reconciliation/conflicts/${referenceConflict.conflict_id}`) {
        detailRequests += 1;
        return detailRequests === 1 ? response(200, referenceConflict) : response(503, { detail: "Unavailable" });
      }
      if (url.endsWith("/resolve")) return response(409, { code: "STALE_REFERENCE_MAPPING", detail: "Reload required." });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Conflict Review" }));
    await user.click(await screen.findByRole("button", { name: "Review conflict 1: Conflicting reference mapping, row 7" }));
    expect(await screen.findByRole("button", { name: "Apply incoming reference" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Apply incoming reference" }));
    await user.type(screen.getByRole("textbox", { name: "Resolution note" }), "Reviewed before stale refresh");
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));

    expect(await screen.findByText(/This conflict changed after it was opened/)).toBeVisible();
    expect(await screen.findByText("Showing previously loaded details; refresh before deciding.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Keep existing" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply incoming reference" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dismiss conflict" })).not.toBeInTheDocument();
  });

  it("shows API loading, empty, and safe permission-error states", async () => {
    const user = userEvent.setup();
    let finishList: ((value: Response) => void) | undefined;
    let denied = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-csrf" });
      if (url.startsWith("/admin/ingestion/jobs?")) return emptyJobs();
      if (url.startsWith("/admin/reconciliation/conflicts?")) {
        if (denied) return response(403, { detail: "Forbidden" });
        return await new Promise<Response>((resolve) => { finishList = resolve; });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Conflict Review" }));
    expect(await screen.findByText(/Loading conflict queue/)).toBeVisible();
    finishList?.(conflictPage([]));
    await waitFor(() => expect(screen.getByText("No records match the current filters. Other conflicts may be available under different filters.")).toBeVisible());

    denied = true;
    await user.click(screen.getByRole("button", { name: "Refresh queue" }));
    expect(await screen.findByText("You do not have permission to review conflicts.")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Review conflict/ })).not.toBeInTheDocument();
  });

  it("gives same-kind conflicts on the same row distinct plain-language review names", async () => {
    const user = userEvent.setup();
    const anotherPreviewConflict = {
      ...sourceConflict,
      conflict_id: "cnf_source_other_preview",
      preview_id: "prv_other_preview",
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-csrf" });
      if (url.startsWith("/admin/ingestion/jobs?")) return emptyJobs();
      if (url.startsWith("/admin/reconciliation/conflicts?")) return conflictPage([sourceConflict, anotherPreviewConflict]);
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Conflict Review" }));
    expect(await screen.findByRole("button", { name: "Review conflict 1: Changed source data, row 7" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Review conflict 2: Changed source data, row 7" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /cnf_source_/i })).not.toBeInTheDocument();
  });

  it("maps conflict kinds and states to human status badges while retaining API enum filters", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    let currentConflict = sourceConflict;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-csrf" });
      if (url.startsWith("/admin/ingestion/jobs?")) return emptyJobs();
      if (url.startsWith("/admin/reconciliation/conflicts?")) {
        if (url.includes("state=RESOLVED")) currentConflict = { ...sourceConflict, state: "RESOLVED" };
        else if (url.includes("state=DISMISSED")) currentConflict = { ...referenceConflict, state: "DISMISSED" };
        else currentConflict = sourceConflict;
        return conflictPage([currentConflict]);
      }
      if (url === `/admin/reconciliation/conflicts/${currentConflict.conflict_id}`) return response(200, currentConflict);
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Conflict Review" }));
    const pendingSourceKind = await screen.findByText("Changed source data");
    expect(pendingSourceKind.closest('[data-status-tone="warning"]')).toBeInTheDocument();
    expect(screen.getByText("Pending review")).toBeVisible();

    await user.click(screen.getByRole("combobox", { name: "State" }));
    await user.click(screen.getByRole("option", { name: "Resolved" }));
    expect(await screen.findByRole("combobox", { name: "State" })).toHaveTextContent("Resolved");
    expect(await screen.findAllByText("Resolved")).toHaveLength(2);
    expect(calls).toContain("/admin/reconciliation/conflicts?state=RESOLVED&page=1&page_size=50");
    await user.click(await screen.findByRole("button", { name: "Review conflict 1: Changed source data, row 7" }));
    expect(await screen.findByText("This conflict has already been reviewed; no further decision is available.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Keep existing" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply incoming reference" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dismiss conflict" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "State" }));
    await user.click(screen.getByRole("option", { name: "Dismissed" }));
    expect(await screen.findByText("Conflicting reference mapping")).toBeVisible();
    expect(await screen.findByRole("combobox", { name: "State" })).toHaveTextContent("Dismissed");
    expect(await screen.findAllByText("Dismissed")).toHaveLength(2);
    expect(calls).toContain("/admin/reconciliation/conflicts?state=DISMISSED&page=1&page_size=50");
  });

  it("offers Reset filters for an empty narrowed page and state, restoring page one and Pending", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-csrf" });
      if (url.startsWith("/admin/ingestion/jobs?")) return emptyJobs();
      if (url.startsWith("/admin/reconciliation/conflicts?")) {
        if (url.includes("page=2") || url.includes("state=RESOLVED")) return conflictPage([], 2, 51, 2);
        return conflictPage([sourceConflict], 1, 51, 2);
      }
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Conflict Review" }));
    await user.click(await screen.findByRole("button", { name: "Next page" }));
    expect(await screen.findByText("No records match the current filters. Other conflicts may be available under different filters.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Reset filters" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(await screen.findByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(await screen.findByRole("button", { name: "Review conflict 1: Changed source data, row 7" })).toBeVisible();
    expect(calls).toContain("/admin/reconciliation/conflicts?state=PENDING&page=2&page_size=50");
    expect(calls).toContain("/admin/reconciliation/conflicts?state=PENDING&page=1&page_size=50");

    await user.click(screen.getByRole("combobox", { name: "State" }));
    await user.click(screen.getByRole("option", { name: "Resolved" }));
    expect(await screen.findByRole("button", { name: "Reset filters" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(await screen.findByRole("button", { name: "Review conflict 1: Changed source data, row 7" })).toBeVisible();
    expect(calls).toContain("/admin/reconciliation/conflicts?state=RESOLVED&page=1&page_size=50");
    expect(calls.filter((url) => url === "/admin/reconciliation/conflicts?state=PENDING&page=1&page_size=50").length).toBeGreaterThanOrEqual(2);
  });
});
