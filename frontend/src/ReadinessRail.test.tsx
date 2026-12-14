import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { ThemeProvider } from "@mui/material";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReadinessRail, type ReadinessResponse } from "./ReadinessRail";
import { theme } from "./theme/theme";

const context = { classifier_provider: "LOCAL_HYBRID", taxonomy_version_id: "tax_apparel_v4" };
const summary = {
  generated_at: "2026-12-11T10:15:30.000Z",
  kpis: {
    active_warnings: { value: null, unit: "incidents", definition_status: "PENDING_DEFINITION" },
    critical_warnings: { value: null, unit: "incidents", definition_status: "PENDING_DEFINITION" },
    products_at_risk: { value: null, unit: "products", definition_status: "PENDING_DEFINITION" },
  },
  freshness: {
    last_successful_import_at: "2026-12-11T09:00:00.000Z",
    last_successful_classification_at: "2026-12-11T09:30:00.000Z",
    last_detection_recomputation_at: null,
    queued_jobs: 1,
    running_jobs: 2,
    failed_jobs: 0,
    stale: true,
    coverage_status: "UNKNOWN",
    windows_awaiting_coverage: 3,
  },
};
const windowData = {
  bucket: "day",
  timezone: "UTC",
  applied_filters: { from_utc: "2026-12-01T00:00:00.000Z", to_utc: "2026-12-11T00:00:00.000Z" },
};
const readiness: ReadinessResponse = {
  generated_at: "2026-12-11T10:15:31.000Z",
  detection: { activation_state: "INACTIVE", coverage_state: "UNKNOWN" },
  processing_state: "UNKNOWN",
  notifications: { automatic_activation_state: "INACTIVE", manual_confirmation_state: "UNKNOWN", email_provider_state: "UNKNOWN" },
};

function renderRail(overrides: Partial<React.ComponentProps<typeof ReadinessRail>> = {}) {
  const onRetry = vi.fn();
  render(<ThemeProvider theme={theme}><ReadinessRail context={context} summary={summary} windowData={windowData} readiness={readiness} readinessLoading={false} readinessError="" onRetry={onRetry} {...overrides} /></ThemeProvider>);
  return { onRetry };
}

function withState(path: string, value: string): ReadinessResponse {
  const next: ReadinessResponse = { ...readiness, detection: { ...readiness.detection }, notifications: { ...readiness.notifications } };
  if (path === "detection.activation_state") next.detection.activation_state = value as ReadinessResponse["detection"]["activation_state"];
  if (path === "detection.coverage_state") next.detection.coverage_state = value as ReadinessResponse["detection"]["coverage_state"];
  if (path === "processing_state") next.processing_state = value as ReadinessResponse["processing_state"];
  if (path === "notifications.automatic_activation_state") next.notifications.automatic_activation_state = value as ReadinessResponse["notifications"]["automatic_activation_state"];
  if (path === "notifications.manual_confirmation_state") next.notifications.manual_confirmation_state = value as ReadinessResponse["notifications"]["manual_confirmation_state"];
  if (path === "notifications.email_provider_state") next.notifications.email_provider_state = value as ReadinessResponse["notifications"]["email_provider_state"];
  return next;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Overview readiness and data-window popovers", () => {
  it("keeps the utility strip quiet and shows role-appropriate, read-only details on demand", async () => {
    const user = userEvent.setup();
    renderRail();

    expect(screen.getByRole("group", { name: "Selected analysis engine: Local Hybrid Classification; taxonomy version: tax_apparel_v4" })).toBeVisible();
    const readinessTrigger = screen.getByRole("button", { name: "Readiness details" });
    const windowTrigger = screen.getByRole("button", { name: "Data Window details" });
    expect(readinessTrigger).toHaveTextContent("Readiness");
    expect(windowTrigger).toHaveTextContent("Data Window");
    expect(screen.queryByText("INACTIVE")).not.toBeInTheDocument();

    await user.click(readinessTrigger);
    const readinessDialog = await screen.findByRole("dialog", { name: "Readiness details" });
    expect(within(readinessDialog).getByText("Detection activation")).toBeVisible();
    expect(within(readinessDialog).getAllByText("INACTIVE")).toHaveLength(2);
    expect(within(readinessDialog).getByText("Automatic notifications")).toBeVisible();
    expect(within(readinessDialog).getAllByText("Definition pending")).toHaveLength(3);
    expect(within(readinessDialog).getByText("Readiness is informational. These states do not enable actions.")).toBeVisible();

    await user.click(within(readinessDialog).getByRole("button", { name: "Close details" }));
    await user.click(windowTrigger);
    const windowDialog = await screen.findByRole("dialog", { name: "Data Window details" });
    expect(within(windowDialog).getByText("day · UTC")).toBeVisible();
    expect(within(windowDialog).getByLabelText("Window start: 2026-12-01T00:00:00.000Z")).toBeVisible();
    expect(within(windowDialog).getByLabelText("Window end (exclusive): 2026-12-11T00:00:00.000Z")).toBeVisible();
    expect(within(windowDialog).getByText("Local Hybrid Classification · tax_apparel_v4")).toBeVisible();
  });

  it.each([
    ["detection.activation_state", "Detection activation", "ACTIVE"],
    ["detection.coverage_state", "Detection coverage", "INSUFFICIENT"],
    ["processing_state", "Processing", "DEGRADED"],
    ["notifications.automatic_activation_state", "Automatic notifications", "INACTIVE"],
    ["notifications.manual_confirmation_state", "Manual confirmation", "DISABLED"],
    ["notifications.email_provider_state", "Email provider", "UNAVAILABLE"],
  ])("preserves returned readiness state from %s", async (path, label, value) => {
    const user = userEvent.setup();
    renderRail({ readiness: withState(path, value) });
    expect(screen.queryByText(value)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Readiness details" }));
    const dialog = await screen.findByRole("dialog", { name: "Readiness details" });
    expect(within(dialog).getByText(label)).toBeVisible();
    expect(within(dialog).getAllByText(value).length).toBeGreaterThan(0);
  });

  it("opens with keyboard activation and closes with Escape, returning focus", async () => {
    const user = userEvent.setup();
    renderRail();
    const trigger = screen.getByRole("button", { name: "Readiness details" });
    const refresh = screen.getByRole("button", { name: "Refresh dashboard" });
    await user.tab();
    expect(refresh).toHaveFocus();
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard(" ");
    expect(await screen.findByRole("dialog", { name: "Readiness details" })).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("announces loading and offers a retry action when the readiness request fails", async () => {
    const user = userEvent.setup();
    renderRail({ summary: null, readiness: null, readinessLoading: true });
    expect(screen.getByRole("status")).toHaveTextContent("Loading readiness");
    cleanup();
    const { onRetry } = renderRail({ summary: null, readiness: null, readinessLoading: false, readinessError: "Readiness information could not be loaded." });
    expect(screen.getByRole("alert")).toHaveTextContent("Readiness information could not be loaded.");
    await user.click(screen.getByRole("button", { name: "Retry readiness" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("exposes exact UTC timestamps on keyboard focus and respects reduced motion", async () => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("prefers-reduced-motion"), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(() => true) } as MediaQueryList)));
    const user = userEvent.setup();
    renderRail();
    await user.click(screen.getByRole("button", { name: "Readiness details" }));
    const timestamp = screen.getByLabelText("Last successful import: 2026-12-11T09:00:00.000Z");
    timestamp.focus();
    expect(timestamp).toHaveFocus();
    expect(getComputedStyle(timestamp).outlineWidth).toBe("3px");
    const tooltipText = await screen.findByText("2026-12-11T09:00:00.000Z");
    expect(tooltipText.parentElement?.firstElementChild).toHaveAttribute("style", expect.stringContaining("0ms"));
  });
});
