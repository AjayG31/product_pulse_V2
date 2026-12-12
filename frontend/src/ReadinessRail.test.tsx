import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
  render(
    <ThemeProvider theme={theme}>
      <ReadinessRail
        context={context}
        summary={summary}
        windowData={windowData}
        readiness={readiness}
        readinessLoading={false}
        readinessError=""
        onRetry={onRetry}
        {...overrides}
      />
    </ThemeProvider>,
  );
  return { onRetry };
}

function withState(path: string, value: string): ReadinessResponse {
  const next: ReadinessResponse = {
    ...readiness,
    detection: { ...readiness.detection },
    notifications: { ...readiness.notifications },
  };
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

describe("Overview readiness rail", () => {
  it("shows the selected context and API-returned summary and readiness states without treating inactive or unknown as success", () => {
    renderRail();

    expect(screen.getByText("Local Hybrid Classification")).toBeVisible();
    expect(screen.getByText("tax_apparel_v4")).toBeVisible();
    const contextGroup = screen.getByRole("group", { name: "Analysis engine: Local Hybrid Classification; Taxonomy version: tax_apparel_v4" });
    expect(contextGroup).toBeVisible();
    const summaryGroup = screen.getByRole("group", { name: "Summary coverage: UNKNOWN; Processing freshness: STALE" });
    expect(summaryGroup).toBeVisible();
    expect(summaryGroup.querySelector("[data-status-tone]")).toHaveAttribute("data-status-tone", "warning");
    expect(summaryGroup).toHaveTextContent("Coverage · UNKNOWN · Freshness · STALE");
    expect(screen.getByText("Detection · INACTIVE")).toBeVisible();
    expect(screen.getByText("Coverage state · UNKNOWN")).toBeVisible();
    expect(screen.getByText("Processing · UNKNOWN")).toBeVisible();
    const notificationGroup = screen.getByRole("group", { name: /Automatic notifications: INACTIVE/ });
    expect(notificationGroup).toHaveAttribute("aria-label", expect.stringContaining("Manual confirmation: UNKNOWN"));
    expect(notificationGroup).toHaveAttribute("aria-label", expect.stringContaining("Email provider: UNKNOWN"));
    expect(notificationGroup.querySelector("[data-status-tone]")).toHaveAttribute("data-status-tone", "warning");
    expect(screen.getByText("Detection · INACTIVE").closest("[data-status-tone]")).toHaveAttribute("data-status-tone", "neutral");
    expect(screen.getByText("Coverage state · UNKNOWN").closest("[data-status-tone]")).toHaveAttribute("data-status-tone", "warning");
  });

  it.each([
    ["detection.activation_state", "Detection", "ACTIVE", "success"],
    ["detection.activation_state", "Detection", "INACTIVE", "neutral"],
    ["detection.activation_state", "Detection", "UNKNOWN", "warning"],
    ["detection.coverage_state", "Coverage state", "SUFFICIENT", "success"],
    ["detection.coverage_state", "Coverage state", "INSUFFICIENT", "warning"],
    ["detection.coverage_state", "Coverage state", "UNKNOWN", "warning"],
    ["processing_state", "Processing", "HEALTHY", "success"],
    ["processing_state", "Processing", "DEGRADED", "warning"],
    ["processing_state", "Processing", "UNKNOWN", "warning"],
    ["notifications.automatic_activation_state", "Automatic notifications", "ACTIVE", "success"],
    ["notifications.automatic_activation_state", "Automatic notifications", "INACTIVE", "neutral"],
    ["notifications.automatic_activation_state", "Automatic notifications", "UNKNOWN", "warning"],
    ["notifications.manual_confirmation_state", "Manual confirmation", "ENABLED", "success"],
    ["notifications.manual_confirmation_state", "Manual confirmation", "DISABLED", "neutral"],
    ["notifications.manual_confirmation_state", "Manual confirmation", "UNKNOWN", "warning"],
    ["notifications.email_provider_state", "Email provider", "AVAILABLE", "success"],
    ["notifications.email_provider_state", "Email provider", "UNAVAILABLE", "warning"],
    ["notifications.email_provider_state", "Email provider", "UNKNOWN", "warning"],
  ])("renders %s state %s with %s tone", (path, label, value, tone) => {
    renderRail({ readiness: withState(path, value) });
    const isNotification = label === "Automatic notifications" || label === "Manual confirmation" || label === "Email provider";
    const state = isNotification ? screen.getByRole("group", { name: /Automatic notifications:/ }) : screen.getByText(`${label} · ${value}`);
    expect(state).toBeVisible();
    if (isNotification) {
      expect(state).toHaveAttribute("aria-label", expect.stringContaining(`${label}: ${value}`));
      expect(state.querySelector("[data-status-tone]")).toHaveAttribute("data-status-tone", "warning");
    } else {
      expect(state.closest("[data-status-tone]")).toHaveAttribute("data-status-tone", tone);
    }
  });

  it("shows the notification group as green only when all three returned states are positive", () => {
    renderRail({ readiness: {
      ...readiness,
      notifications: { automatic_activation_state: "ACTIVE", manual_confirmation_state: "ENABLED", email_provider_state: "AVAILABLE" },
    } });
    expect(screen.getByRole("group", { name: /Automatic notifications: ACTIVE/ }).querySelector("[data-status-tone]")).toHaveAttribute("data-status-tone", "success");
  });

  it.each([
    ["SUFFICIENT", "success"],
    ["INSUFFICIENT", "warning"],
    ["UNKNOWN", "warning"],
  ])("shows summary coverage %s with %s tone", (coverage, tone) => {
    renderRail({ summary: { ...summary, freshness: { ...summary.freshness, coverage_status: coverage, stale: false } } });
    const group = screen.getByRole("group", { name: `Summary coverage: ${coverage}; Processing freshness: NOT STALE` });
    expect(group).toHaveTextContent(`Coverage · ${coverage} · Freshness · NOT STALE`);
    expect(group.querySelector("[data-status-tone]")).toHaveAttribute("data-status-tone", tone);
  });

  it("starts collapsed and opens from keyboard activation with all pending metrics and window details", async () => {
    const user = userEvent.setup();
    renderRail();
    const trigger = screen.getByRole("button", { name: "Data window & readiness details" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Definition pending")).not.toBeInTheDocument();

    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");

    const dialog = await screen.findByRole("dialog", { name: "Data window & readiness details" });
    expect(dialog).toBeVisible();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByText("Definition pending")).toHaveLength(3);
    expect(screen.getByText("Active warnings")).toBeVisible();
    expect(screen.getByText("Critical warnings")).toBeVisible();
    expect(screen.getByText("Products at risk")).toBeVisible();
    expect(screen.getByText("day · UTC")).toBeVisible();
    expect(screen.getByText("Local Hybrid Classification · tax_apparel_v4")).toBeVisible();
    expect(screen.getByLabelText("Last successful import: 2026-12-11T09:00:00.000Z")).toBeVisible();
    expect(screen.getByLabelText("Window start: 2026-12-01T00:00:00.000Z")).toBeVisible();
    expect(screen.getByRole("button", { name: "Close details" })).toHaveFocus();
  });

  it("opens with Space and closes with Escape while restoring focus to its trigger", async () => {
    const user = userEvent.setup();
    renderRail();
    const trigger = screen.getByRole("button", { name: "Data window & readiness details" });

    await user.tab();
    await user.keyboard(" ");
    expect(await screen.findByRole("dialog")).toBeVisible();
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("announces loading and provides a retry action when the readiness request fails", async () => {
    const user = userEvent.setup();
    renderRail({ summary: null, readiness: null, readinessLoading: true });
    expect(screen.getByRole("status")).toHaveTextContent("Loading readiness");
    cleanup();
    const { onRetry } = renderRail({ summary: null, readiness: null, readinessLoading: false, readinessError: "Readiness information could not be loaded." });
    expect(screen.getByRole("alert")).toHaveTextContent("Readiness information could not be loaded.");
    await user.click(screen.getByRole("button", { name: "Retry readiness" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows the full UTC timestamp in a tooltip on keyboard focus", async () => {
    const user = userEvent.setup();
    renderRail();
    await user.click(screen.getByRole("button", { name: "Data window & readiness details" }));
    await user.tab();
    await user.tab();
    await user.tab();
    const timestamp = screen.getByLabelText("Last successful import: 2026-12-11T09:00:00.000Z");
    expect(timestamp).toHaveFocus();
    expect(getComputedStyle(timestamp).outlineStyle).toBe("solid");
    expect(getComputedStyle(timestamp).outlineWidth).toBe("3px");
    expect(await screen.findByText("2026-12-11T09:00:00.000Z")).toBeVisible();
  });

  it("removes timestamp tooltip movement when reduced motion is preferred", async () => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    } as MediaQueryList)));
    const user = userEvent.setup();
    renderRail();

    await user.click(screen.getByRole("button", { name: "Data window & readiness details" }));
    await user.tab();
    await user.tab();
    await user.tab();
    const timestamp = screen.getByLabelText("Last successful import: 2026-12-11T09:00:00.000Z");
    expect(timestamp).toHaveFocus();
    const tooltipText = await screen.findByText("2026-12-11T09:00:00.000Z");
    const tooltipSurface = tooltipText.parentElement?.firstElementChild;
    expect(tooltipSurface).toHaveAttribute("style", expect.stringContaining("transition:"));
    expect(tooltipSurface).toHaveAttribute("style", expect.stringContaining("0ms"));
  });
});
