import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";
import rootHtml from "../../index.html?raw";

const regularUser = {
  user_id: "usr_business_01",
  email: "business@example.test",
  role: "BUSINESS_USER" as const,
  status: "ACTIVE" as const,
  must_change_password: false,
  created_at: "2026-11-22T10:00:00.000Z",
  updated_at: "2026-11-22T10:00:00.000Z",
};

const temporaryUser = { ...regularUser, must_change_password: true };
const adminUser = { ...regularUser, user_id: "usr_admin_01", email: "admin@example.test", role: "ADMIN" as const };
const collapsedNavigationStorageKey = "productpulse.navigation.collapsed";
const originalMatchMedia = window.matchMedia;

function setViewport(width: number, prefersReducedMotion = false) {
  Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: vi.fn((query: string) => ({
    matches: query.includes("prefers-reduced-motion")
      ? prefersReducedMotion
      : Number.isFinite(Number(query.match(/max-width:\s*([\d.]+)px/)?.[1]))
        && width <= Number(query.match(/max-width:\s*([\d.]+)px/)?.[1]),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  } as MediaQueryList)) });
}

function response(status: number, payload: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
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
  window.localStorage.removeItem(collapsedNavigationStorageKey);
  window.history.replaceState({}, "", "/");
});

describe("authentication flows", () => {
  it("keeps the sign-in form keyboard-operable at a narrow viewport", async () => {
    setViewport(390);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(401, {});
      if (url === "/auth/csrf") return response(200, { csrf_token: "narrow-sign-in-csrf" });
      throw new Error(`Unexpected request ${url}`);
    });
    const user = userEvent.setup();

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    const email = screen.getByRole("textbox", { name: "Email" });
    const password = screen.getByLabelText(/^Password/);
    const submit = screen.getByRole("button", { name: "Sign in" });
    email.focus();
    await user.tab();
    expect(password).toHaveFocus();
    await user.tab();
    expect(submit).toHaveFocus();
  });

  it("bootstraps CSRF, signs in, and keeps tokens out of browser storage", async () => {
    setViewport(1280);
    const user = userEvent.setup();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === "/auth/session") return response(401, {});
      if (url === "/auth/csrf") return response(200, { csrf_token: "prelogin-csrf" });
      if (url === "/auth/login") return response(200, { user: regularUser, csrf_token: "session-csrf" });
      throw new Error(`Unexpected request ${url}`);
    });
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(rootHtml).toContain('<html lang="en">');
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#main-content");
    expect(screen.queryByText(/Your session expired/)).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Email" }), "business@example.test");
    await user.type(screen.getByLabelText(/^Password/), "Temporary phrase 2026!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    const headingLevels = screen.getAllByRole("heading").map((heading) => Number(heading.tagName.slice(1)));
    expect(headingLevels.filter((level) => level === 1)).toHaveLength(1);
    expect(headingLevels[0]).toBe(1);
    headingLevels.slice(1).forEach((level, index) => expect(level).toBeLessThanOrEqual(headingLevels[index] + 1));
    expect(document.getElementById("main-content")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open profile menu" })).toBeVisible();
    expect(screen.queryByText("business@example.test")).not.toBeInTheDocument();
    expect(screen.getByText("ProductPulse")).toBeVisible();
    expect(screen.getAllByText("Product Quality Intelligence")).toHaveLength(1);
    expect(screen.getByRole("combobox", { name: "Analysis engine" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Taxonomy version" })).toBeVisible();
    screen.getAllByRole("combobox").forEach((control) => expect(control).toHaveAccessibleName());
    expect(screen.queryByText("Local · rule-based")).not.toBeInTheDocument();
    expect(screen.queryByText("LOCAL_DEMO")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Overview Dashboard" })).toBeVisible();
    const collapseButton = screen.getByRole("button", { name: "Collapse navigation" });
    expect(collapseButton).toHaveStyle({ minWidth: "40px", minHeight: "40px" });
    expect(collapseButton).toHaveAttribute("aria-expanded", "true");
    expect(collapseButton).toHaveAttribute("aria-controls", "productpulse-navigation");
    expect(document.querySelector(".MuiDrawer-paper")).toHaveStyle({ width: "240px" });
    screen.getAllByRole("button").forEach((control) => expect(control).toHaveAccessibleName());
    expect(screen.queryByRole("button", { name: "Data Ingestion" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Collapse navigation" }));
    expect(screen.getByRole("button", { name: "Expand navigation" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Product Intelligence" })).toBeVisible();
    expect(screen.queryByText("Product Intelligence")).not.toBeInTheDocument();
    expect(document.querySelector(".MuiDrawer-paper")).toHaveStyle({ width: "64px" });
    expect(window.localStorage.getItem(collapsedNavigationStorageKey)).toBe("true");
    const productButton = screen.getByRole("button", { name: "Product Intelligence" });
    await user.hover(productButton);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Product Intelligence");
    await user.unhover(productButton);
    productButton.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Product Intelligence");
    await user.click(screen.getByRole("button", { name: "Open profile menu" }));
    const profileMenu = screen.getByRole("menu", { name: "Profile menu" });
    expect(within(profileMenu).getByText("business@example.test")).toBeVisible();
    expect(within(profileMenu).getByText("Business User")).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Open profile menu" })).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Expand navigation" }));
    expect(window.localStorage.getItem(collapsedNavigationStorageKey)).toBe("false");
    expect(calls.map((call) => call.url)).toEqual(["/auth/session", "/auth/csrf", "/auth/login"]);
    expect(calls[2].init?.credentials).toBe("include");
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({ email: "business@example.test", password: "Temporary phrase 2026!" });
    expect(new Headers(calls[2].init?.headers).get("X-CSRF-Token")).toBe("prelogin-csrf");
    expect(storageWrite.mock.calls.some(([key]) => String(key).toLowerCase().includes("token"))).toBe(false);
  });

  it("restores the persisted desktop rail and switches to a modal drawer below 1024px", async () => {
    setViewport(1024);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/auth/session") return response(200, { user: regularUser, csrf_token: "synthetic-session-token" });
      return response(404, {});
    });
    const user = userEvent.setup();

    const firstRender = render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Collapse navigation" }));
    expect(window.localStorage.getItem(collapsedNavigationStorageKey)).toBe("true");
    firstRender.unmount();

    render(<App />);
    expect(await screen.findByRole("button", { name: "Expand navigation" })).toBeVisible();
    expect(document.querySelector(".MuiDrawer-paper")).toHaveStyle({ width: "64px" });
  });

  it("traps focus in the narrow drawer, closes with Escape, restores focus, and disables motion when requested", async () => {
    setViewport(1023, true);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/auth/session") return response(200, { user: regularUser, csrf_token: "synthetic-session-token" });
      return response(404, {});
    });
    const user = userEvent.setup();

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    const openButton = screen.getByRole("button", { name: "Open navigation" });
    await user.click(openButton);
    const closeButton = screen.getByRole("button", { name: "Close navigation" });
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    const drawerPaper = navigation.closest(".MuiDrawer-paper");
    expect(openButton).toHaveAttribute("aria-expanded", "true");
    expect(openButton).toHaveAttribute("aria-controls", "productpulse-navigation");
    expect(drawerPaper).toHaveStyle({ width: "240px" });
    expect(getComputedStyle(drawerPaper as Element).transitionDuration).toMatch(/^0(ms|s)$/);

    screen.getByRole("button", { name: "Feedback Explorer" }).focus();
    await user.tab();
    expect(closeButton).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(openButton).toHaveFocus());
    expect(openButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "Close navigation" })).not.toBeInTheDocument();
  });

  it("opens and closes the profile menu with Enter and Space and signs out once", async () => {
    setViewport(1280);
    const logoutCalls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "synthetic-session-token" });
      if (url === "/auth/logout") {
        logoutCalls.push(url);
        return response(200, {});
      }
      return response(404, {});
    });
    const user = userEvent.setup();

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    const profileButton = screen.getByRole("button", { name: "Open profile menu" });
    profileButton.focus();
    await user.keyboard("{Enter}");
    const profileMenu = await screen.findByRole("menu", { name: "Profile menu" });
    expect(within(profileMenu).getByText("admin@example.test")).toBeVisible();
    expect(within(profileMenu).getByText("Administrator")).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(profileButton).toHaveFocus());

    await user.keyboard(" ");
    expect(await screen.findByRole("menu", { name: "Profile menu" })).toBeVisible();
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(logoutCalls).toHaveLength(1);
  });

  it("keeps selected analysis and taxonomy context across Admin navigation", async () => {
    setViewport(1280);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "synthetic-session-token" });
      return response(404, {});
    });
    const user = userEvent.setup();

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    await user.click(screen.getByRole("combobox", { name: "Analysis engine" }));
    await user.click(screen.getByRole("option", { name: "Local Classification" }));
    await user.click(screen.getByRole("combobox", { name: "Taxonomy version" }));
    await user.click(screen.getByRole("option", { name: "Apparel quality taxonomy v1 · v1" }));
    expect(screen.getByRole("combobox", { name: "Analysis engine" })).toHaveTextContent("Local Classification");
    expect(screen.getByRole("combobox", { name: "Taxonomy version" })).toHaveTextContent("Apparel quality taxonomy v1 · v1");
    expect(screen.queryByText("Local · rule-based")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Product Intelligence" }));
    expect(screen.getByRole("combobox", { name: "Analysis engine" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Taxonomy version" })).toBeVisible();
    expect(screen.queryByText("Local · rule-based")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Feedback Explorer" }));
    expect(screen.getByRole("combobox", { name: "Analysis engine" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Taxonomy version" })).toBeVisible();
    expect(screen.queryByText("Local · rule-based")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Data Ingestion" }));
    expect(screen.queryByRole("combobox", { name: "Analysis engine" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Taxonomy version" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Overview Dashboard" }));
    expect(screen.getByRole("combobox", { name: "Analysis engine" })).toHaveTextContent("Local Classification");
    expect(screen.getByRole("combobox", { name: "Taxonomy version" })).toHaveTextContent("Apparel quality taxonomy v1 · v1");
  });

  it("shows invalid credentials instead of a session-expired notice on signed-out login", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(401, {});
      if (url === "/auth/csrf") return response(200, { csrf_token: "synthetic-prelogin-token" });
      if (url === "/auth/login") return response(401, {});
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(screen.queryByText(/Your session expired/)).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Email" }), "business@example.test");
    await user.type(screen.getByLabelText(/^Password/), "synthetic sign-in test value");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    expect(screen.queryByText(/Your session expired/)).not.toBeInTheDocument();
  });

  it("clears the protected workspace on an active read 401 and focuses the expiry notice", async () => {
    const user = userEvent.setup();
    const requestSignals: AbortSignal[] = [];
    const jobsCalls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "synthetic-session-token" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") {
        jobsCalls.push(url);
        requestSignals.push(init?.signal as AbortSignal);
        return response(401, {});
      }
      if (url === "/auth/csrf") return response(200, { csrf_token: "synthetic-prelogin-token" });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Open profile menu" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Data Ingestion" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your session expired. Sign in again to continue.");
    expect(screen.queryByText("admin@example.test")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Conflict Review" })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Sign in" }));
    expect(jobsCalls).toHaveLength(1);
    expect(requestSignals[0].aborted).toBe(true);
  });

  it("clears the expiry notice when a sign-in attempt starts even if CSRF bootstrap failed", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "synthetic-session-token" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") return response(401, {});
      if (url === "/auth/csrf") return response(503, {});
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Data Ingestion" }));
    expect(await screen.findByText("Your session expired. Sign in again to continue.")).toBeVisible();
    await user.type(screen.getByRole("textbox", { name: "Email" }), "business@example.test");
    await user.type(screen.getByLabelText(/^Password/), "synthetic sign-in test value");
    fireEvent.submit(screen.getByRole("button", { name: "Sign in" }).closest("form")!);

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Sign-in is temporarily unavailable. Try again later."));
    expect(screen.queryByText("Your session expired. Sign in again to continue.")).not.toBeInTheDocument();
  });

  it("tears down Overview polling and aborts its requests when a dashboard 401 expires the session", async () => {
    const user = userEvent.setup();
    const intervals: number[] = [];
    const clearedIntervals: number[] = [];
    const dashboardSignals: AbortSignal[] = [];
    const setInterval = vi.spyOn(window, "setInterval").mockImplementation((_handler, timeout) => {
      const id = intervals.length + 1;
      intervals.push(timeout === 30_000 ? id : -id);
      return id as unknown as number;
    });
    vi.spyOn(window, "clearInterval").mockImplementation((id) => {
      clearedIntervals.push(id as unknown as number);
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: regularUser, csrf_token: "synthetic-session-token" });
      if (url.startsWith("/dashboard/") || url.startsWith("/products?")) {
        if (url.startsWith("/dashboard/summary?")) dashboardSignals.push(init?.signal as AbortSignal);
        return response(401, {});
      }
      if (url === "/auth/csrf") return response(200, { csrf_token: "synthetic-prelogin-token" });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    await user.click(screen.getByRole("combobox", { name: "Analysis engine" }));
    await user.click(screen.getByRole("option", { name: "Local Classification" }));
    await user.click(screen.getByRole("combobox", { name: "Taxonomy version" }));
    await user.click(screen.getByRole("option", { name: /v1/ }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your session expired");
    expect(setInterval).toHaveBeenCalledWith(expect.any(Function), 30_000);
    expect(intervals.filter((id) => id > 0)).toHaveLength(1);
    expect(clearedIntervals).toContain(intervals.find((id) => id > 0));
    expect(dashboardSignals.length).toBeGreaterThan(0);
    expect(dashboardSignals.every((signal) => signal.aborted)).toBe(true);
  });

  it("returns from forced password change expiry without replaying the mutation after sign-in", async () => {
    const user = userEvent.setup();
    const passwordChangeCalls: Array<{ url: string; method: string | undefined }> = [];
    let authenticatedAgain = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: temporaryUser, csrf_token: "synthetic-session-token" });
      if (url === "/auth/password-change") {
        passwordChangeCalls.push({ url, method: init?.method });
        return response(401, {});
      }
      if (url === "/auth/csrf") return response(200, { csrf_token: "synthetic-prelogin-token" });
      if (url === "/auth/login") {
        authenticatedAgain = true;
        return response(200, { user: regularUser, csrf_token: "synthetic-new-session-token" });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Change your temporary password" })).toBeVisible();
    await user.type(screen.getByLabelText(/^Temporary password/), "synthetic current test value");
    await user.type(screen.getByLabelText(/^New password/), "synthetic new test value");
    await user.click(screen.getByRole("button", { name: "Update password" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your session expired");
    expect(screen.queryByLabelText(/^Temporary password/)).not.toBeInTheDocument();
    expect(passwordChangeCalls).toHaveLength(1);

    await user.type(screen.getByRole("textbox", { name: "Email" }), "business@example.test");
    await user.type(screen.getByLabelText(/^Password/), "synthetic sign-in test value");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    expect(authenticatedAgain).toBe(true);
    expect(passwordChangeCalls).toHaveLength(1);
  });

  it("shows Admin templates and maps columns before creating a safe preview", async () => {
    setViewport(390);
    const user = userEvent.setup();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let recovered = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-session-csrf" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") {
        return response(200, {
          items: [{
            job_id: "ing_retry",
            preview_id: "prv_retry",
            status: recovered ? "QUEUED" : "FAILED",
            processing_mode: "INCREMENTAL_RESPONSES",
            created_at: "2026-11-24T10:00:00.000Z",
            counts: { total_rows: 1, accepted_rows: 1, rejected_rows: 0, persisted_feedback: 1 },
            retry_eligibility: recovered
              ? { eligible: false, reason_code: "WORK_IN_PROGRESS" }
              : { eligible: true, reason_code: "ELIGIBLE" },
            last_error_code: recovered ? null : "INGESTION_REPLAY_SAFE",
            rejection_report: { available: true, href: "/admin/ingestion/previews/prv_retry/rejection-report" },
          }],
          page: { page: 1, page_size: 50, total_items: 1, total_pages: 1 },
        });
      }
      if (url === "/admin/ingestion/jobs/ing_retry/retry") {
        recovered = true;
        return response(202, { run: { background_job_id: "bgj_recovery_01" } });
      }
      if (url === "/admin/ingestion/previews/prv_retry") {
        return response(200, { upload_kind: "REVIEWS" });
      }
      if (url === "/admin/ingestion/previews") {
        return response(201, {
          preview_id: "prv_01",
          upload_kind: "REVIEWS",
          original_filename: "reviews.csv",
          file_size_bytes: 123,
          verified_sha256: "a".repeat(64),
          parser_contract_version: "reviews-v2",
          state: "READY",
          local_demo_eligible: true,
          counts: { total_rows: 2, accepted_rows: 1, rejected_rows: 1, duplicate_noop_rows: 0, conflict_rows: 0 },
          rejection_report: {
            available: true,
            href: "/admin/ingestion/previews/prv_01/rejection-report",
            content_type: "text/csv",
          },
        });
      }
      if (url === "/admin/ingestion/previews/prv_01/rows?page=1&page_size=50") {
        return response(200, { items: [{
          row_number: 1, row_status: "ACCEPTED", source_record_id: "r1", rejection_codes: [],
          reference_outcomes: [
            { reference_type: "PRODUCT", source_identifier: "p1", outcome: "CREATE_ON_CONFIRM", reason_code: "REFERENCE_NOT_FOUND" },
            { reference_type: "SUPPLIER", source_identifier: null, outcome: "LINKAGE_PENDING", reason_code: "SUPPLIER_IDENTIFIER_MISSING" },
          ],
        }] });
      }
      if (url === "/admin/ingestion/previews/prv_01/confirm") {
        return response(202, {
          job_id: "ing_01",
          status: "QUEUED",
          processing_mode: "LOCAL_DEMO",
          counts: { persisted_feedback: 1 },
        });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    await user.click(await screen.findByRole("button", { name: "Data Ingestion" }));
    expect(await screen.findByRole("heading", { name: "Import data from CSV" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Processing History" })).toBeVisible();
    for (const step of ["Select file", "Map columns", "Validate preview", "Confirm import", "Processing status"]) {
      expect(screen.getByText(step, { exact: true })).toBeVisible();
    }
    expect(screen.getByText("Retry available")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "CSV type" })).toHaveTextContent("Reviews");
    expect(screen.getByRole("link", { name: "Rejection report" })).toHaveAttribute(
      "href",
      "/admin/ingestion/previews/prv_retry/rejection-report",
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
    expect(screen.queryByRole("table", { name: "Processing History" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download Reviews template" })).toHaveAttribute("href", "/admin/ingestion/templates/REVIEWS");
    expect(screen.getByRole("link", { name: "Download synthetic Reviews-v2 sample" })).toHaveAttribute("href", "/samples/local-hybrid-samples-v1/reviews-v2.csv");
    expect(screen.queryByRole("link", { name: "Download synthetic Returns-v2 sample" })).not.toBeInTheDocument();
    const resourceDisclosure = screen.getByRole("button", { name: "All templates & sample manifest" });
    resourceDisclosure.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("link", { name: "Download synthetic Returns-v2 sample" })).toHaveAttribute("href", "/samples/local-hybrid-samples-v1/returns-v2.csv");
    expect(resourceDisclosure).toHaveAttribute("aria-expanded", "true");
    const initialHistoryCards = await screen.findByRole("list", { name: "Processing History" });
    const jobRow = within(initialHistoryCards).getAllByRole("listitem").find((row) => within(row).queryByText("Retry available"));
    expect(jobRow).toBeTruthy();
    expect(within(jobRow!).getByText("1 of 1 feedback rows persisted")).toBeVisible();
    expect(within(jobRow!).getByText(/Created: .*UTC/)).toBeVisible();
    expect(within(jobRow!).queryByText("INGESTION_REPLAY_SAFE")).not.toBeVisible();
    const technicalDisclosure = within(jobRow!).getByRole("button", { name: "Technical details" });
    technicalDisclosure.focus();
    await user.keyboard("{Enter}");
    expect(technicalDisclosure).toHaveAttribute("aria-expanded", "true");
    expect(within(jobRow!).getByText("INGESTION_REPLAY_SAFE")).toBeVisible();
    expect(within(jobRow!).getByText("REVIEWS")).toBeVisible();
    await user.keyboard("{Enter}");
    expect(technicalDisclosure).toHaveAttribute("aria-expanded", "false");
    const csv = new File([
      "review_id,product_id,supplier_id,batch_id,review_timestamp,review_text,product_name,category,supplier_name\r\nr1,p1,,,2026-11-20T09:10:11Z,good product,Shirt,Apparel,\r\n",
    ], "reviews.csv", { type: "text/csv" });
    const validateButton = screen.getByRole("button", { name: "Validate and create preview" });
    expect(validateButton).toBeDisabled();
    expect(screen.getByText("Choose a CSV file before creating a preview.", { selector: "#preview-readiness-help" })).toBeVisible();
    expect(validateButton).toHaveAttribute("aria-describedby", expect.stringContaining("preview-readiness-help"));
    await user.upload(screen.getByLabelText("CSV file"), csv);
    expect(screen.getByText(`Selected file: reviews.csv · ${csv.size} bytes`)).toBeVisible();
    expect(validateButton).toBeDisabled();
    expect(screen.getByText("Map every required source column before creating a preview.", { selector: "#preview-readiness-help" })).toBeVisible();
    expect(calls.filter((call) => call.url === "/admin/ingestion/previews")).toHaveLength(0);

    const targets = ["review_id", "product_id", "supplier_id", "batch_id", "review_timestamp", "review_text"];
    for (const [index, target] of targets.entries()) {
      const selector = screen.getByRole("combobox", { name: `Canonical field for source column ${index + 1}` });
      await user.click(selector);
      await user.click(screen.getByRole("option", { name: `${target} (required)` }));
    }
    for (const [index, target] of ["product_name", "category", "supplier_name"].entries()) {
      const columnIndex = index + targets.length;
      const selector = screen.getByRole("combobox", { name: `Canonical field for source column ${columnIndex + 1}` });
      await user.click(selector);
      await user.click(screen.getByRole("option", { name: `${target} (optional)` }));
    }
    expect(validateButton).toBeEnabled();
    expect(screen.getByText("Your file and required mappings are ready for server validation.", { selector: "#preview-readiness-help" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Validate and create preview" }));

    expect(await screen.findByRole("heading", { name: "Preview prv_01" })).toBeVisible();
    expect(screen.getByText("Ready")).toBeVisible();
    expect(screen.queryByRole("table", { name: "Preview row outcomes" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download rejection report" })).toHaveAttribute(
      "href",
      "/admin/ingestion/previews/prv_01/rejection-report",
    );
    const previewOutcomeCards = await screen.findByRole("list", { name: "Preview row outcomes" });
    const previewOutcomeCard = within(previewOutcomeCards).getByRole("listitem");
    expect(within(previewOutcomeCard).getByText("r1")).toBeVisible();
    expect(within(previewOutcomeCard).getByText(/PRODUCT: Create on confirm/)).toBeVisible();
    expect(within(previewOutcomeCard).getByText(/SUPPLIER: Linkage pending/)).toBeVisible();
    const uploadCall = calls.find((call) => call.url === "/admin/ingestion/previews");
    expect(uploadCall?.init?.credentials).toBe("include");
    expect(new Headers(uploadCall?.init?.headers).get("X-CSRF-Token")).toBe("admin-session-csrf");
    expect(new Headers(uploadCall?.init?.headers).get("Idempotency-Key")).toBeTruthy();
    const body = uploadCall?.init?.body as FormData;
    expect(body.get("upload_kind")).toBe("REVIEWS");
    const mappedTargets = [...targets, "product_name", "category", "supplier_name"];
    expect(JSON.parse(String(body.get("column_mappings")))).toEqual(mappedTargets.map((target_field, source_column_index) => ({
      source_column_index,
      source_header: target_field,
      target_field,
    })));
    expect(body.get("file")).toBeInstanceOf(File);
    expect(screen.getByRole("combobox", { name: "Processing mode" })).toBeVisible();
    const confirmButton = screen.getByRole("button", { name: "Confirm import" });
    expect(confirmButton).toBeDisabled();
    await user.click(screen.getByRole("combobox", { name: "Processing mode" }));
    expect(screen.getByRole("option", { name: /Local Classification/ })).toBeVisible();
    await user.click(screen.getByRole("option", { name: /Local Classification/ }));
    expect(confirmButton).toBeEnabled();
    await user.click(confirmButton);
    expect(await screen.findByRole("alert")).toHaveTextContent("Import confirmed. Job status is available in Processing History.");

    const confirmCall = calls.find((call) => call.url === "/admin/ingestion/previews/prv_01/confirm");
    expect(confirmCall?.init?.method).toBe("POST");
    expect(confirmCall?.init?.credentials).toBe("include");
    expect(new Headers(confirmCall?.init?.headers).get("X-CSRF-Token")).toBe("admin-session-csrf");
    expect(new Headers(confirmCall?.init?.headers).get("Idempotency-Key")).toBeTruthy();
    expect(JSON.parse(String(confirmCall?.init?.body))).toEqual({
      verified_sha256: "a".repeat(64),
      processing_mode: "LOCAL_DEMO",
    });

    await user.click(screen.getByRole("button", { name: "Retry" }));
    const recoveryNotice = (await screen.findByText("Recovery was queued. Processing History has been refreshed.")).closest('[role="status"]');
    expect(recoveryNotice).toHaveTextContent("Recovery was queued. Processing History has been refreshed.");
    expect(recoveryNotice).toHaveClass("MuiAlert-colorSuccess");
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    const recoveredHistoryCards = await screen.findByRole("list", { name: "Processing History" });
    const recoveredRow = within(recoveredHistoryCards).getAllByRole("listitem").find((row) => within(row).queryByText("Still processing"));
    const recoveredTechnical = within(recoveredRow!).getByRole("button", { name: "Technical details" });
    recoveredTechnical.focus();
    await user.keyboard("{Enter}");
    expect(recoveredTechnical).toHaveAttribute("aria-expanded", "true");
    expect(within(recoveredRow!).getByText("bgj_recovery_01")).toBeVisible();
    const retryCall = calls.find((call) => call.url === "/admin/ingestion/jobs/ing_retry/retry");
    expect(retryCall?.init?.method).toBe("POST");
    expect(new Headers(retryCall?.init?.headers).get("X-CSRF-Token")).toBe("admin-session-csrf");
    expect(new Headers(retryCall?.init?.headers).get("Idempotency-Key")).toBeTruthy();
  });

  it("refreshes retry eligibility and shows the server reason after a conflict", async () => {
    const user = userEvent.setup();
    let listCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-session-csrf" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") {
        listCalls += 1;
        return response(200, {
          items: [{
            job_id: "ing_race",
            preview_id: "prv_race",
            status: listCalls === 1 ? "FAILED" : "QUEUED",
            processing_mode: "HISTORICAL_BATCH",
            created_at: "2026-11-24T10:00:00.000Z",
            counts: { total_rows: 2, accepted_rows: 2, rejected_rows: 0, persisted_feedback: 2 },
            retry_eligibility: listCalls === 1
              ? { eligible: true, reason_code: "ELIGIBLE" }
              : { eligible: false, reason_code: "WORK_IN_PROGRESS" },
            last_error_code: listCalls === 1 ? "INGESTION_REPLAY_SAFE" : null,
          }],
          page: { page: 1, page_size: 50, total_items: 1, total_pages: 1 },
        });
      }
      if (url === "/admin/ingestion/previews/prv_race") return response(200, { upload_kind: "RETURNS" });
      if (url === "/admin/ingestion/jobs/ing_race/retry") {
        return response(409, {
          code: "retry_not_eligible",
          detail: "This ingestion work is not eligible for recovery.",
          retry_eligibility: { eligible: false, reason_code: "WORK_IN_PROGRESS" },
        });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Data Ingestion" }));
    expect(await screen.findByRole("button", { name: "Retry" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("The server no longer allows this retry. Refresh Processing History to check the current status.")).toBeVisible();
    expect(await screen.findByText("Still processing")).toBeVisible();
    expect(screen.queryByText("WORK_IN_PROGRESS")).not.toBeVisible();
    const raceRow = screen.getAllByRole("row").find((row) => within(row).queryByText("Still processing"));
    const raceTechnical = within(raceRow!).getByRole("button", { name: "Technical details" });
    raceTechnical.focus();
    await user.keyboard("{Enter}");
    expect(raceTechnical).toHaveAttribute("aria-expanded", "true");
    expect(within(raceRow!).getByText("WORK_IN_PROGRESS")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(listCalls).toBe(2);
  });

  it("shows the selected CSV template and only its applicable synthetic sample, with a keyboard-operated resource disclosure", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-session-csrf" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") return response(200, { items: [], page: { page: 1, total_pages: 1 } });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Data Ingestion" }));
    const kinds = [
      { value: "REVIEWS", label: "Reviews", samples: ["Download synthetic Reviews-v2 sample"] },
      { value: "RETURNS", label: "Returns", samples: ["Download synthetic Returns-v2 sample"] },
      { value: "PRODUCT_REFERENCE", label: "Product reference", samples: [] },
      { value: "SUPPLIER_REFERENCE", label: "Supplier reference", samples: [] },
      { value: "BATCH_REFERENCE", label: "Batch reference", samples: [] },
    ];

    for (const selected of kinds) {
      await user.click(screen.getByRole("combobox", { name: "CSV type" }));
      await user.click(screen.getByRole("option", { name: selected.label }));
      expect(screen.getByRole("heading", { name: `Resources for ${selected.label}` })).toBeVisible();
      expect(screen.getByRole("link", { name: `Download ${selected.label} template` })).toHaveAttribute(
        "href",
        `/admin/ingestion/templates/${selected.value}`,
      );
      const allSampleNames = ["Download synthetic Reviews-v2 sample", "Download synthetic Returns-v2 sample"];
      for (const sampleName of allSampleNames) {
        if (selected.samples.includes(sampleName)) {
          expect(screen.getByRole("link", { name: sampleName })).toBeVisible();
        } else {
          expect(screen.queryByRole("link", { name: sampleName })).not.toBeInTheDocument();
        }
      }

      const disclosure = screen.getByRole("button", { name: "All templates & sample manifest" });
      disclosure.focus();
      await user.keyboard("{Enter}");
      expect(disclosure).toHaveAttribute("aria-expanded", "true");
      const firstOtherKind = kinds.find((item) => item.value !== selected.value)!;
      const firstOtherTemplate = screen.getByRole("link", { name: `Download ${firstOtherKind.label} template` });
      await user.tab();
      expect(firstOtherTemplate).toHaveFocus();
      for (const otherKind of kinds.filter((item) => item.value !== selected.value)) {
        expect(screen.getByRole("link", { name: `Download ${otherKind.label} template` })).toBeVisible();
      }
      for (const sampleName of allSampleNames.filter((name) => !selected.samples.includes(name))) {
        expect(screen.getByRole("link", { name: sampleName })).toBeVisible();
      }
      expect(screen.getByRole("link", { name: "Download sample manifest" })).toBeVisible();
      disclosure.focus();
      await user.keyboard("{Enter}");
      expect(disclosure).toHaveAttribute("aria-expanded", "false");
    }
  });

  it("supports keyboard selection, file replacement, pointer drop, local header validation, and clear without creating a preview", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-session-csrf" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") return response(200, { items: [], page: { page: 1, total_pages: 1 } });
      if (url === "/admin/ingestion/previews") return response(201, {
        preview_id: "prv_clear_reset", upload_kind: "REVIEWS", original_filename: "review-preview.csv", file_size_bytes: 64,
        verified_sha256: "a".repeat(64), parser_contract_version: "reviews-v2", state: "READY", local_demo_eligible: false,
        counts: { total_rows: 1, accepted_rows: 1, rejected_rows: 0, duplicate_noop_rows: 0, conflict_rows: 0 },
      });
      if (url === "/admin/ingestion/previews/prv_clear_reset/rows?page=1&page_size=50") return response(200, { items: [] });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Data Ingestion" }));
    const fileInput = screen.getByLabelText("CSV file") as HTMLInputElement;
    const dropzone = screen.getByRole("group", { name: "Select a CSV file" });
    const chooseButton = screen.getByRole("button", { name: "Choose CSV file" });
    const inputClick = vi.spyOn(fileInput, "click");
    chooseButton.focus();
    await user.keyboard("{Enter}");
    expect(inputClick).toHaveBeenCalled();
    await user.tab();
    expect(fileInput).toHaveFocus();

    // Put an escaped quote across the 4096-byte scan boundary; malformed bytes after the header are left for server validation.
    const longQuotedHeader = `"${"x".repeat(4094)}""tail",product_id\r\nr1,p1\r\n`;
    const first = new File([longQuotedHeader, new Uint8Array([0xff])], "first.csv", { type: "text/csv" });
    await user.upload(fileInput, first);
    expect(await screen.findByText(`Selected file: first.csv · ${new Intl.NumberFormat("en").format(first.size)} bytes`)).toBeVisible();
    expect(screen.getByRole("button", { name: "Replace file" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Clear file" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Canonical field for source column 1" })).toBeVisible();
    expect(screen.getByText(`Source column 1: ${"x".repeat(4094)}"tail`, { exact: true })).toBeVisible();
    expect(screen.getByText("Map every required source column before creating a preview.", { selector: "#preview-readiness-help" })).toBeVisible();
    expect(calls.filter((url) => url === "/admin/ingestion/previews")).toHaveLength(0);
    expect(calls.some((url) => url.endsWith("/confirm"))).toBe(false);

    const replaceButton = screen.getByRole("button", { name: "Replace file" });
    replaceButton.focus();
    await user.keyboard("{Enter}");
    expect(inputClick).toHaveBeenCalledTimes(2);
    const previewHeaders = ["review_id", "product_id", "supplier_id", "batch_id", "review_timestamp", "review_text"];
    const replacement = new File([`${previewHeaders.join(",")}\r\nr2,p2,s1,b1,2026-12-01T00:00:00Z,synthetic review\r\n`], "replacement.csv", { type: "text/csv" });
    await user.upload(fileInput, replacement);
    expect(await screen.findByText(`Selected file: replacement.csv · ${new Intl.NumberFormat("en").format(replacement.size)} bytes`)).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Canonical field for source column 1" })).toBeVisible();

    const dropped = new File([`${previewHeaders.join(",")}\r\nr3,p3,s1,b1,2026-12-01T00:00:00Z,synthetic dropped review\r\n`], "dropped.csv", { type: "text/csv" });
    fireEvent.dragOver(dropzone, { dataTransfer: { files: [dropped] } });
    fireEvent.drop(dropzone, { dataTransfer: { files: [dropped] } });
    expect(await screen.findByText(`Selected file: dropped.csv · ${new Intl.NumberFormat("en").format(dropped.size)} bytes`)).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Canonical field for source column 1" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Replace file" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Clear file" })).toBeVisible();
    expect(calls.filter((url) => url === "/admin/ingestion/previews")).toHaveLength(0);
    expect(calls.some((url) => url.endsWith("/confirm"))).toBe(false);

    await user.click(screen.getByRole("button", { name: "Clear file" }));
    expect(screen.queryByText(/Selected file:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Canonical field for source column/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Validate and create preview" })).toBeDisabled();
    expect(screen.getByText("Choose a CSV file before creating a preview.", { selector: "#preview-readiness-help" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Choose CSV file" })).toBeVisible();
    expect(fileInput).toHaveFocus();

    const afterClear = new File([`${previewHeaders.join(",")}\r\nr4,p4,s1,b1,2026-12-01T00:00:00Z,synthetic review after clearing\r\n`], "after-clear.csv", { type: "text/csv" });
    await user.upload(fileInput, afterClear);
    for (const [index, header] of previewHeaders.entries()) {
      await user.click(screen.getByRole("combobox", { name: `Canonical field for source column ${index + 1}` }));
      await user.click(screen.getByRole("option", { name: `${header} (required)` }));
    }
    await user.click(screen.getByRole("button", { name: "Validate and create preview" }));
    expect(await screen.findByRole("heading", { name: "Preview prv_clear_reset" })).toBeVisible();
    await user.click(screen.getByRole("combobox", { name: "Processing mode" }));
    await user.click(screen.getByRole("option", { name: /Local Hybrid Classification/ }));
    await user.click(screen.getByRole("checkbox", { name: "I acknowledge this file contains synthetic data." }));
    expect(screen.getByRole("button", { name: "Confirm import" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Clear file" }));
    expect(screen.queryByRole("heading", { name: "Preview prv_clear_reset" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Processing mode" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "I acknowledge this file contains synthetic data." })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm import" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Validate and create preview" })).toBeDisabled();
    expect(calls.filter((url) => url === "/admin/ingestion/previews")).toHaveLength(1);
    expect(calls.some((url) => url.endsWith("/confirm"))).toBe(false);
  });

  it("humanizes every upload, mode, status, and retry reason while keeping raw diagnostics and timestamps in Technical details", async () => {
    const user = userEvent.setup();
    const reasonCodes = [
      "ELIGIBLE", "NOT_FAILED", "WORK_IN_PROGRESS", "NO_RETRYABLE_WORK", "BLOCKING_CAUSE_UNRESOLVED",
      "RETRY_POLICY_BLOCKED", "PERMANENT_FAILURE", "OUTCOME_UNKNOWN", "NOT_RETRYABLE",
    ];
    const kinds = ["REVIEWS", "RETURNS", "PRODUCT_REFERENCE", "SUPPLIER_REFERENCE", "BATCH_REFERENCE"] as const;
    const modes = ["HISTORICAL_BATCH", "INCREMENTAL_RESPONSES", "LOCAL_DEMO", "LOCAL_HYBRID", null] as const;
    const statuses = ["FAILED", "QUEUED", "RUNNING", "COMPLETED", "PARTIAL"];
    const labels = [
      ["Retry available", "Select Retry to ask the server to check eligibility again."],
      ["No retry needed", "Review the current status before taking action."],
      ["Still processing", "Refresh Processing History after processing completes."],
      ["No retryable work", "Review the preview outcomes and rejection report, if available."],
      ["A blocking cause remains", "Review the job details and contact support before taking action."],
      ["Retry limit reached", "Review the error details and contact support for next steps."],
      ["Not retryable", "Review the preview outcomes and rejection report, if available, before taking further action."],
      ["Outcome is unknown", "Do not retry. Review the job details before taking action."],
      ["Not retryable", "Review the job details and contact support for next steps."],
    ];
    const jobs = reasonCodes.map((reason_code, index) => ({
      job_id: `ing_ui_${index}`,
      preview_id: `prv_ui_${index}`,
      status: statuses[index % statuses.length],
      processing_mode: modes[index % modes.length],
      upload_kind: kinds[index % kinds.length],
      created_at: "2026-12-01T14:00:00.000Z",
      started_at: index === 0 ? "2026-12-01T14:01:00.000Z" : null,
      completed_at: index === 0 ? "2026-12-01T14:02:00.000Z" : null,
      counts: { total_rows: 4, accepted_rows: 3, rejected_rows: 1, persisted_feedback: 3 },
      retry_eligibility: { eligible: reason_code === "ELIGIBLE", reason_code },
      last_error_code: `ERR_${reason_code}`,
    }));
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-session-csrf" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") return response(200, { items: jobs, page: { page: 1, total_pages: 1 } });
      if (url.startsWith("/admin/ingestion/previews/")) {
        const previewId = url.split("/").at(-1);
        const index = jobs.findIndex((job) => job.preview_id === previewId);
        return response(200, { upload_kind: kinds[index] });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    try {
      render(<App />);
      await user.click(await screen.findByRole("button", { name: "Data Ingestion" }));
      const history = screen.getByRole("table", { name: "Processing History" });
      const rows = within(history).getAllByRole("row").slice(1);
      expect(rows).toHaveLength(reasonCodes.length);
      for (let index = 0; index < jobs.length; index += 1) {
        const row = rows[index];
        const [reasonLabel, nextStep] = labels[index];
        expect(within(row).getByText(reasonLabel)).toBeVisible();
        expect(within(row).getByText(nextStep)).toBeVisible();
        expect(within(row).getByText(`ERR_${reasonCodes[index]}`)).not.toBeVisible();
        expect(within(row).getByText(reasonCodes[index])).not.toBeVisible();
        expect(within(row).getByText(jobs[index].job_id, { exact: true })).not.toBeVisible();
      }
      expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
      for (const label of ["Reviews", "Returns", "Product reference", "Supplier reference", "Batch reference"]) {
        expect(screen.getAllByText(label).length).toBeGreaterThan(0);
      }
      for (const label of ["Historical batch", "Incremental responses", "Local Classification", "Local Hybrid Classification", "Not applicable"]) {
        expect(screen.getAllByText(label).length).toBeGreaterThan(0);
      }
      for (const label of ["Queued", "In progress", "Completed", "Partially completed", "Failed"]) {
        expect(screen.getAllByText(label).length).toBeGreaterThan(0);
      }

      const firstRow = rows[0];
      expect(within(firstRow).getByText(/Created: .*UTC/)).toBeVisible();
      expect(within(firstRow).getByText(/Started: .*UTC/)).toBeVisible();
      expect(within(firstRow).getByText(/Completed: .*UTC/)).toBeVisible();
      const technicalDisclosure = within(firstRow).getByRole("button", { name: "Technical details" });
      technicalDisclosure.focus();
      await user.keyboard("{Enter}");
      expect(technicalDisclosure).toHaveAttribute("aria-expanded", "true");
      expect(within(firstRow).getByRole("link", { name: "ing_ui_0" })).toBeVisible();
      expect(within(firstRow).getByText("ERR_ELIGIBLE")).toBeVisible();
      expect(within(firstRow).getByText("REVIEWS")).toBeVisible();
      expect(within(firstRow).getByText("HISTORICAL_BATCH")).toBeVisible();
      expect(within(firstRow).getByText("2026-12-01T14:00:00.000Z")).toBeVisible();
      expect(within(firstRow).getByText("2026-12-01T14:01:00.000Z")).toBeVisible();
      expect(within(firstRow).getByText("2026-12-01T14:02:00.000Z")).toBeVisible();
      await user.click(within(firstRow).getByRole("button", { name: "Copy Job ID ing_ui_0" }));
      expect(writeText).toHaveBeenCalledWith("ing_ui_0");
      expect(document.querySelector('[aria-live="polite"][aria-atomic="true"]')).toHaveTextContent("Job ID copied to clipboard.");
    } finally {
      if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("forces a temporary-password change, clears submitted values, and rotates session state", async () => {
    const user = userEvent.setup();
    const changes: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: temporaryUser, csrf_token: "temporary-session-csrf" });
      if (url === "/auth/password-change") {
        changes.push(String(init?.body));
        if (changes.length === 1) {
          return response(422, { detail: "Choose a compliant password." });
        }
        return response(200, { user: regularUser, csrf_token: "rotated-session-csrf" });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Change your temporary password" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Product quality monitoring" })).not.toBeInTheDocument();
    const temporaryInput = screen.getByLabelText(/^Temporary password/) as HTMLInputElement;
    const newPasswordInput = screen.getByLabelText(/^New password/) as HTMLInputElement;
    await user.type(temporaryInput, "Temporary phrase 2026!");
    await user.type(newPasswordInput, "A new permanent phrase 2026!");
    await user.click(screen.getByRole("button", { name: "Update password" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a compliant password.");
    expect(temporaryInput.value).toBe("");
    expect(newPasswordInput.value).toBe("");

    await user.type(temporaryInput, "Temporary phrase 2026!");
    await user.type(newPasswordInput, "A new permanent phrase 2026!");
    await user.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toBeVisible();
    expect(JSON.parse(changes[1])).toEqual({
      current_password: "Temporary phrase 2026!",
      new_password: "A new permanent phrase 2026!",
    });
    await waitFor(() => expect(screen.queryByLabelText(/^Temporary password/)).not.toBeInTheDocument());
  });
});

describe("safe workspace URL routing", () => {
  it("restores direct Product routes across refresh and Back/Forward without leaking text", async () => {
    setViewport(1440);
    window.history.replaceState({}, "", "/?view=products&classifier_provider=LOCAL_DEMO&taxonomy_version_id=tax_local_demo_apparel_v1&productId=P1001&page=2&page_size=25&sort_by=name&sort_order=asc&from_utc=2026-12-01T00%3A00%3A00Z&to_utc=2026-12-12T00%3A00%3A00Z&q=synthetic+search&feedbackId=synthetic-feedback&feedback_text=synthetic+customer+words");
    const requestUrls: string[] = [];
    const product = {
      product_id: "P1001", name: "Trail jacket", category: "Outerwear", classifier_provider: "LOCAL_DEMO",
      taxonomy_version_id: "tax_local_demo_apparel_v1", defect_feedback_count: 2, unclassified_feedback_count: 1,
      return_record_count: 0, linkage_pending_feedback_count: 3, linkage_pending_defect_feedback_count: 1,
      linkage_pending_unclassified_feedback_count: 1, linkage_pending_return_record_count: 0,
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      requestUrls.push(url);
      if (url === "/auth/session") return response(200, { user: regularUser, csrf_token: "synthetic-session-token" });
      if (url.startsWith("/products?")) return response(200, {
        items: [product], page: { page: 2, page_size: 25, total_items: 80, total_pages: 4 },
      });
      if (url.startsWith("/products/P1001?")) return response(200, { product, associations: [], defect_breakdown: [] });
      if (url.startsWith("/dashboard/")) return response(500, {});
      return response(404, {});
    });
    const user = userEvent.setup();

    const firstLoad = render(<App />);
    expect(await screen.findByRole("heading", { name: "Product Intelligence" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Trail jacket" })).toBeVisible();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Product Intelligence" })).toHaveFocus());
    await waitFor(() => expect(window.location.search).not.toMatch(/q=|feedbackId|feedback_text|synthetic\+customer/));
    expect(screen.getByText("Page 2 of 4")).toBeVisible();

    const productListRequest = requestUrls.find((url) => url.startsWith("/products?"));
    const productDetailRequest = requestUrls.find((url) => url.startsWith("/products/P1001?"));
    expect(productListRequest).toBeDefined();
    expect([...new URLSearchParams(productListRequest?.split("?")[1]).keys()].sort()).toEqual([
      "classifier_provider", "from_utc", "page", "page_size", "sort_by", "sort_order", "taxonomy_version_id", "to_utc",
    ]);
    expect([...new URLSearchParams(productDetailRequest?.split("?")[1]).keys()].sort()).toEqual([
      "classifier_provider", "from_utc", "taxonomy_version_id", "to_utc",
    ]);
    expect(productListRequest).toContain("page=2");
    expect(productListRequest).toContain("page_size=25");
    expect(productDetailRequest).toContain("classifier_provider=LOCAL_DEMO");
    expect(productDetailRequest).toContain("taxonomy_version_id=tax_local_demo_apparel_v1");

    firstLoad.unmount();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Product Intelligence" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Trail jacket" })).toBeVisible();
    expect(screen.getByText("Page 2 of 4")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Overview Dashboard" }));
    await waitFor(() => expect(window.location.search).not.toContain("view=products"));
    expect(screen.getByRole("heading", { name: "Overview Dashboard" })).toHaveFocus();

    window.history.back();
    await waitFor(() => expect(window.location.search).toContain("view=products"));
    expect(await screen.findByRole("heading", { name: "Product Intelligence" })).toHaveFocus();
    expect(await screen.findByText("Page 2 of 4")).toBeVisible();

    window.history.forward();
    await waitFor(() => expect(window.location.search).not.toContain("view=products"));
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toHaveFocus();
  });

  it("restores a taxonomy-scoped Feedback route through Back and Forward without putting search text in history", async () => {
    setViewport(1440);
    window.history.replaceState({}, "", "/?view=feedback&classifier_provider=LOCAL_DEMO&taxonomy_version_id=tax_local_demo_apparel_v1&page=2&page_size=25&product_id=P1001&feedbackId=fdb_route&q=private+search+text&feedback_text=original+customer+text");
    const requestUrls: string[] = [];
    const source = {
      feedback_id: "fdb_route", source_type: "REVIEW", source_record_id: "review-route", product_id: "P1001",
      supplier_id: null, batch_id: null, reported_supplier_id: null, reported_batch_id: null,
      linkage_status: "LINKAGE_PENDING", event_time_utc: "2026-12-01T00:00:00Z", ingested_at: "2026-12-02T00:00:00Z", classification: null,
    };
    const detail = {
      ...source, feedback_text: "synthetic original", rating: null, source_label: null, return_quantity: null, return_category: null,
      lineage: { record_origin: "LOCAL_DEMO", ingestion_job_id: null, preview_id: null, row_number: null, file_sha256: null, seed_manifest_ref: null, ingested_at: "2026-12-02T00:00:00Z" }, linked_incident_ids: [],
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      requestUrls.push(url);
      if (url === "/auth/session") return response(200, { user: regularUser, csrf_token: "synthetic-session-token" });
      if (url.startsWith("/feedback?")) return response(200, { items: [source], page: { page: 2, page_size: 25, total_items: 52, total_pages: 3 } });
      if (url.startsWith("/feedback/fdb_route?")) return response(200, detail);
      return response(404, {});
    });
    const user = userEvent.setup();

    render(<App />);
    expect(await screen.findByRole("heading", { name: "Feedback review-route" })).toBeVisible();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Feedback Explorer" })).toHaveFocus());
    await waitFor(() => expect(window.location.search).not.toMatch(/q=|private|feedback_text|original\+customer/));
    expect(screen.getByText("52 records · page 2 of 3")).toBeVisible();
    expect(requestUrls.filter((url) => url.startsWith("/feedback?")).every((url) => url.includes("classifier_provider=LOCAL_DEMO") && url.includes("taxonomy_version_id=tax_local_demo_apparel_v1"))).toBe(true);
    expect(requestUrls.filter((url) => url.startsWith("/feedback/fdb_route?")).every((url) => url.includes("classifier_provider=LOCAL_DEMO") && url.includes("taxonomy_version_id=tax_local_demo_apparel_v1"))).toBe(true);

    await user.click(screen.getByRole("button", { name: "Overview Dashboard" }));
    await waitFor(() => expect(window.location.search).not.toContain("view=feedback"));
    window.history.back();
    await waitFor(() => expect(window.location.search).toContain("view=feedback"));
    expect(await screen.findByRole("heading", { name: "Feedback Explorer" })).toHaveFocus();
    expect(await screen.findByRole("heading", { name: "Feedback review-route" })).toBeVisible();
    window.history.forward();
    await waitFor(() => expect(window.location.search).not.toContain("view=feedback"));
    expect(await screen.findByRole("heading", { name: "Overview Dashboard" })).toHaveFocus();
  });
});

const referenceUploadCases = [
  { kind: "PRODUCT_REFERENCE", label: "Product reference", headers: ["product_id"], row: "P1001" },
  { kind: "SUPPLIER_REFERENCE", label: "Supplier reference", headers: ["supplier_id"], row: "SUP01" },
  { kind: "BATCH_REFERENCE", label: "Batch reference", headers: ["batch_id", "product_id", "supplier_id"], row: "B101,P1001,SUP01" },
] as const;

describe("shared CSV confirmation flow", () => {
  it.each(referenceUploadCases)("confirms valid $kind imports without a processing mode and shows the completed job", async ({ kind, label, headers, row }) => {
    const user = userEvent.setup();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const previewId = `prv_${kind.toLowerCase()}`;
    const jobId = `ing_${kind.toLowerCase()}`;
    let confirmed = false;
    let confirmedBody: unknown;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-session-csrf" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") {
        return response(200, {
          items: confirmed ? [{
            job_id: jobId, preview_id: previewId, status: "COMPLETED", processing_mode: null,
            created_at: "2026-12-07T10:00:00.000Z",
            counts: { total_rows: 1, accepted_rows: 1, rejected_rows: 0, persisted_feedback: 0 },
            retry_eligibility: { eligible: false, reason_code: "NOT_FAILED" },
          }] : [],
          page: { page: 1, page_size: 50, total_items: confirmed ? 1 : 0, total_pages: 1 },
        });
      }
      if (url === "/admin/ingestion/previews") {
        const form = init?.body as FormData;
        expect(form.get("upload_kind")).toBe(kind);
        return response(201, {
          preview_id: previewId, upload_kind: kind, original_filename: "reference.csv", file_size_bytes: 64,
          verified_sha256: "c".repeat(64), parser_contract_version: `${kind.toLowerCase()}-v1`,
          state: "READY", local_demo_eligible: false,
          counts: { total_rows: 1, accepted_rows: 1, rejected_rows: 0, duplicate_noop_rows: 0, conflict_rows: 0 },
        });
      }
      if (url === `/admin/ingestion/previews/${previewId}/rows?page=1&page_size=50`) {
        return response(200, { items: [{ row_number: 1, row_status: "ACCEPTED", source_record_id: null, rejection_codes: [] }] });
      }
      if (url === `/admin/ingestion/previews/${previewId}/confirm`) {
        confirmed = true;
        confirmedBody = JSON.parse(String(init?.body));
        return response(202, {
          job_id: jobId, status: "COMPLETED", processing_mode: null,
          counts: { persisted_feedback: 0 },
        });
      }
      if (url === `/admin/ingestion/previews/${previewId}`) return response(200, { upload_kind: kind });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Data Ingestion" }));
    await user.click(screen.getByRole("combobox", { name: "CSV type" }));
    await user.click(screen.getByRole("option", { name: label }));
    const csv = new File([`${headers.join(",")}\r\n${row}\r\n`], "reference.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("CSV file"), csv);
    for (const [index, header] of headers.entries()) {
      const selector = screen.getByRole("combobox", { name: `Canonical field for source column ${index + 1}` });
      await user.click(selector);
      await user.click(screen.getByRole("option", { name: `${header} (required)` }));
    }
    await user.click(screen.getByRole("button", { name: "Validate and create preview" }));

    expect(await screen.findByRole("heading", { name: `Preview ${previewId}` })).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Processing mode" })).not.toBeInTheDocument();
    expect(screen.getByText("Reference imports do not use a classification processing mode.")).toBeVisible();
    const confirmButton = screen.getByRole("button", { name: "Confirm import" });
    expect(confirmButton).toBeEnabled();
    await user.click(confirmButton);

    const confirmationNotice = await screen.findByRole("alert");
    expect(confirmationNotice).toHaveTextContent("Reference import confirmed. Job status is available in Processing History.");
    expect(confirmationNotice).not.toHaveTextContent(jobId);
    expect(confirmedBody).toEqual({ verified_sha256: "c".repeat(64) });
    const confirmCall = calls.find((call) => call.url === `/admin/ingestion/previews/${previewId}/confirm`);
    expect(confirmCall?.init?.credentials).toBe("include");
    expect(new Headers(confirmCall?.init?.headers).get("X-CSRF-Token")).toBe("admin-session-csrf");
    expect(new Headers(confirmCall?.init?.headers).get("Idempotency-Key")).toBeTruthy();
  });

  it("keeps reference previews with no accepted rows non-confirmable", async () => {
    const user = userEvent.setup();
    let uploadKind = "";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-session-csrf" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") return response(200, { items: [], page: { page: 1, total_pages: 1 } });
      if (url === "/admin/ingestion/previews") {
        uploadKind = String((init?.body as FormData).get("upload_kind"));
        return response(201, {
          preview_id: "prv_invalid_reference", upload_kind: uploadKind, original_filename: "invalid-product.csv",
          file_size_bytes: 8, verified_sha256: "d".repeat(64), parser_contract_version: "product-reference-v1",
          state: "INVALID", local_demo_eligible: false,
          counts: { total_rows: 1, accepted_rows: 0, rejected_rows: 1, duplicate_noop_rows: 0, conflict_rows: 0 },
        });
      }
      if (url === "/admin/ingestion/previews/prv_invalid_reference/rows?page=1&page_size=50") return response(200, { items: [] });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Data Ingestion" }));
    await user.click(screen.getByRole("combobox", { name: "CSV type" }));
    await user.click(screen.getByRole("option", { name: "Product reference" }));
    await user.upload(screen.getByLabelText("CSV file"), new File(["product_id\r\nP1001\r\n"], "invalid-product.csv", { type: "text/csv" }));
    const selector = screen.getByRole("combobox", { name: "Canonical field for source column 1" });
    await user.click(selector);
    await user.click(screen.getByRole("option", { name: "product_id (required)" }));
    await user.click(screen.getByRole("button", { name: "Validate and create preview" }));

    expect(await screen.findByRole("heading", { name: "Preview prv_invalid_reference" })).toBeVisible();
    expect(uploadKind).toBe("PRODUCT_REFERENCE");
    expect(screen.getByText("Invalid")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Confirm import" })).not.toBeInTheDocument();
  });

  it("still requires a processing mode for returns and never offers LOCAL_DEMO", async () => {
    const user = userEvent.setup();
    let confirmedBody: unknown;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-session-csrf" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") return response(200, { items: [], page: { page: 1, total_pages: 1 } });
      if (url === "/admin/ingestion/previews") return response(201, {
        preview_id: "prv_returns", upload_kind: "RETURNS", original_filename: "returns.csv", file_size_bytes: 32,
        verified_sha256: "e".repeat(64), parser_contract_version: "returns-v1", state: "READY", local_demo_eligible: true,
        counts: { total_rows: 1, accepted_rows: 1, rejected_rows: 0, duplicate_noop_rows: 0, conflict_rows: 0 },
      });
      if (url === "/admin/ingestion/previews/prv_returns/rows?page=1&page_size=50") return response(200, { items: [] });
      if (url === "/admin/ingestion/previews/prv_returns/confirm") {
        confirmedBody = JSON.parse(String(init?.body));
        return response(202, { job_id: "ing_returns", status: "QUEUED", processing_mode: "INCREMENTAL_RESPONSES", counts: { persisted_feedback: 1 } });
      }
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") return response(200, { items: [], page: { page: 1, total_pages: 1 } });
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Data Ingestion" }));
    await user.click(screen.getByRole("combobox", { name: "CSV type" }));
    await user.click(screen.getByRole("option", { name: "Returns" }));
    const headers = ["return_id", "product_id", "supplier_id", "batch_id", "return_timestamp", "return_reason"];
    const csv = new File([`${headers.join(",")}\r\nr1,P1001,SUP01,B101,2026-12-01T00:00:00Z,zipper broke\r\n`], "returns.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("CSV file"), csv);
    for (const [index, header] of headers.entries()) {
      const selector = screen.getByRole("combobox", { name: `Canonical field for source column ${index + 1}` });
      await user.click(selector);
      await user.click(screen.getByRole("option", { name: `${header} (required)` }));
    }
    await user.click(screen.getByRole("button", { name: "Validate and create preview" }));

    expect(await screen.findByRole("heading", { name: "Preview prv_returns" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Processing mode" })).toBeVisible();
    expect(screen.queryByRole("option", { name: /Local Classification/ })).not.toBeInTheDocument();
    const confirmButton = screen.getByRole("button", { name: "Confirm import" });
    expect(confirmButton).toBeDisabled();
    await user.click(screen.getByRole("combobox", { name: "Processing mode" }));
    expect(screen.getByRole("option", { name: /Local Hybrid Classification/ })).toBeVisible();
    await user.click(screen.getByRole("option", { name: "Incremental responses" }));
    expect(confirmButton).toBeEnabled();
    await user.click(confirmButton);
    const confirmationNotice = await screen.findByRole("alert");
    expect(confirmationNotice).toHaveTextContent("Import confirmed. Job status is available in Processing History.");
    expect(confirmationNotice).not.toHaveTextContent("ing_returns");
    expect(confirmedBody).toEqual({ verified_sha256: "e".repeat(64), processing_mode: "INCREMENTAL_RESPONSES" });
  });

  it("requires and submits explicit synthetic-data acknowledgement for Local Hybrid", async () => {
    const user = userEvent.setup();
    let confirmedBody: unknown;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/auth/session") return response(200, { user: adminUser, csrf_token: "admin-session-csrf" });
      if (url === "/admin/ingestion/jobs?page=1&page_size=50") return response(200, { items: [], page: { page: 1, total_pages: 1 } });
      if (url === "/admin/ingestion/previews") return response(201, {
        preview_id: "prv_hybrid_ui", upload_kind: "REVIEWS", original_filename: "reviews.csv", file_size_bytes: 80,
        verified_sha256: "f".repeat(64), parser_contract_version: "reviews-v2", state: "READY", local_demo_eligible: false,
        counts: { total_rows: 1, accepted_rows: 1, rejected_rows: 0, duplicate_noop_rows: 0, conflict_rows: 0 },
      });
      if (url === "/admin/ingestion/previews/prv_hybrid_ui/rows?page=1&page_size=50") return response(200, { items: [] });
      if (url === "/admin/ingestion/previews/prv_hybrid_ui/confirm") {
        confirmedBody = JSON.parse(String(init?.body));
        return response(202, { job_id: "ing_hybrid_ui", status: "QUEUED", processing_mode: "LOCAL_HYBRID", counts: { persisted_feedback: 1 } });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Data Ingestion" }));
    const headers = ["review_id", "product_id", "supplier_id", "batch_id", "review_timestamp", "review_text"];
    const csv = new File([`${headers.join(",")}\r\nr1,p1,s1,b1,2026-12-01T00:00:00Z,The zipper does not close.\r\n`], "reviews.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("CSV file"), csv);
    for (const [index, header] of headers.entries()) {
      const selector = screen.getByRole("combobox", { name: `Canonical field for source column ${index + 1}` });
      await user.click(selector);
      await user.click(screen.getByRole("option", { name: `${header} (required)` }));
    }
    await user.click(screen.getByRole("button", { name: "Validate and create preview" }));
    expect(await screen.findByRole("heading", { name: "Preview prv_hybrid_ui" })).toBeVisible();
    await user.click(screen.getByRole("combobox", { name: "Processing mode" }));
    await user.click(screen.getByRole("option", { name: /Local Hybrid Classification/ }));
    expect(screen.getByText(/acknowledgement is recorded but does not prove/)).toBeVisible();
    const confirmButton = screen.getByRole("button", { name: "Confirm import" });
    expect(confirmButton).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "I acknowledge this file contains synthetic data." }));
    expect(confirmButton).toBeEnabled();
    await user.click(confirmButton);
    const confirmationNotice = await screen.findByRole("alert");
    expect(confirmationNotice).toHaveTextContent("Import confirmed. Job status is available in Processing History.");
    expect(confirmationNotice).not.toHaveTextContent("ing_hybrid_ui");
    expect(confirmedBody).toEqual({ verified_sha256: "f".repeat(64), processing_mode: "LOCAL_HYBRID", synthetic_data_acknowledged: true });
  });
});
