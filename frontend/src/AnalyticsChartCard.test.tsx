import { cleanup, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AnalyticsChartCard, type AnalyticsChartPoint, type ChartModeOption } from "./AnalyticsChartCard";
import { theme } from "./theme/theme";

const point: AnalyticsChartPoint = {
  key: "2026-12-11",
  label: "Dec 11",
  code: "2026-12-11T00:00:00.000Z",
  value: 5,
  unit: "feedback records",
  details: ["UTC bucket start: 2026-12-11T00:00:00.000Z", "UTC bucket end: 2026-12-12T00:00:00.000Z", "Coverage: UNKNOWN", "Linkage: LINKED"],
};

const timeModes: ChartModeOption[] = [
  { value: "line", label: "Line" },
  { value: "bar", label: "Bar" },
];

function renderCard(overrides: Partial<React.ComponentProps<typeof AnalyticsChartCard>> = {}) {
  const onProductOpen = vi.fn();
  const defaultProps: React.ComponentProps<typeof AnalyticsChartCard> = {
    title: "Complaint trends",
    description: "Daily defect feedback in UTC.",
    points: [point],
    chartModes: timeModes,
    tableHeaders: ["UTC bucket start", "Feedback records", "Coverage"],
    tableRows: [[point.code, String(point.value), "UNKNOWN"]],
    emptyMessage: "No chart data is available.",
    onProductOpen,
    renderChart: (mode) => <div data-testid={`chart-${mode}`}>{mode} chart</div>,
  };

  render(<ThemeProvider theme={theme}><AnalyticsChartCard {...defaultProps} {...overrides} /></ThemeProvider>);
  return { onProductOpen };
}

afterEach(() => cleanup());

describe("AnalyticsChartCard", () => {
  it("keeps Chart and Table views in the same bounded card and region", async () => {
    const user = userEvent.setup();
    renderCard();

    const card = screen.getByRole("region", { name: "Complaint trends" });
    const region = screen.getByTestId("analytics-chart-region");
    expect(getComputedStyle(card).height).toBe("540px");
    expect(getComputedStyle(region).height).toBe("380px");
    expect(getComputedStyle(region).maxHeight).toBe("380px");
    expect(screen.getByTestId("chart-line")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Table view for Complaint trends" }));
    expect(screen.getByRole("table", { name: "Complaint trends data table" })).toBeVisible();
    expect(screen.getByRole("cell", { name: point.code })).toBeVisible();
    expect(getComputedStyle(card).height).toBe("540px");
    expect(getComputedStyle(region).height).toBe("380px");
    expect(screen.getByRole("button", { name: "Table view for Complaint trends" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the live announcement region at one pixel so it cannot expand the page", () => {
    renderCard();
    const announcement = screen.getByRole("status");
    expect(getComputedStyle(announcement).width).toBe("1px");
    expect(getComputedStyle(announcement).height).toBe("1px");
  });

  it("switches chart styles with keyboard-operable controls and announces the selection", async () => {
    const user = userEvent.setup();
    renderCard();

    const lineButton = screen.getByRole("button", { name: "Line visualization for Complaint trends" });
    const barButton = screen.getByRole("button", { name: "Bar visualization for Complaint trends" });
    await user.tab();
    await user.tab();
    expect(lineButton).toHaveFocus();
    expect(lineButton).toHaveClass("Mui-focusVisible");
    await user.keyboard("{ArrowRight}");
    expect(barButton).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("chart-bar")).toBeVisible();
    expect(barButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Complaint trends: Bar visualization selected.");
  });

  it("exposes exact point values and codes when chart points receive keyboard focus", async () => {
    const user = userEvent.setup();
    renderCard({
      renderChart: (_mode, interactions) => (
        <button
          type="button"
          aria-label="Dec 11 chart point"
          onFocus={() => interactions.onFocusPoint(point)}
          onBlur={interactions.onBlurPoint}
        >
          Point
        </button>
      ),
    });

    for (let index = 0; index < 3; index += 1) await user.tab();
    expect(screen.getByRole("button", { name: "Dec 11 chart point" })).toHaveFocus();
    expect(screen.getByText("Dec 11 · 5 feedback records")).toBeVisible();
    expect(screen.getByText(`Code: ${point.code}`)).toBeVisible();
    expect(screen.getByText("Coverage: UNKNOWN")).toBeVisible();
    expect(screen.getByText("UTC bucket start: 2026-12-11T00:00:00.000Z")).toBeVisible();
    expect(screen.getByText("UTC bucket end: 2026-12-12T00:00:00.000Z")).toBeVisible();
  });

  it("shows the same full UTC detail on pointer hover and clears it on pointer leave", async () => {
    const user = userEvent.setup();
    renderCard({
      renderChart: (_mode, interactions) => (
        <button
          type="button"
          aria-label="Dec 11 chart point"
          onMouseEnter={() => interactions.onFocusPoint(point)}
          onMouseLeave={interactions.onBlurPoint}
        >
          Point
        </button>
      ),
    });

    const chartPoint = screen.getByRole("button", { name: "Dec 11 chart point" });
    await user.hover(chartPoint);
    expect(screen.getByText("UTC bucket start: 2026-12-11T00:00:00.000Z")).toBeVisible();
    expect(screen.getByText("UTC bucket end: 2026-12-12T00:00:00.000Z")).toBeVisible();
    await user.unhover(chartPoint);
    expect(screen.queryByText("UTC bucket start: 2026-12-11T00:00:00.000Z")).not.toBeInTheDocument();
  });

  it("activates only returned product ids from a ranked list and leaves missing ids informational", async () => {
    const user = userEvent.setup();
    const productPoint: AnalyticsChartPoint = {
      key: "P1001",
      label: "Wool cardigan",
      code: "P1001",
      value: 7,
      unit: "feedback records",
      productId: "P1001",
    };
    const { onProductOpen } = renderCard({
      points: [productPoint, { ...point, key: "no-id", label: "Unlinked product", productId: undefined }],
      chartModes: [
        { value: "horizontal-bar", label: "Horizontal Bar" },
        { value: "ranked-list", label: "Ranked List" },
      ],
    });

    await user.click(screen.getByRole("button", { name: "Ranked List visualization for Complaint trends" }));
    const productAction = screen.getByRole("button", { name: "Open Wool cardigan in Product Intelligence: 7 feedback records" });
    expect(productAction).toBeVisible();
    expect(screen.getByText("Code: P1001")).toBeVisible();
    expect(screen.getByText("Unlinked product")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Open Unlinked product in Product Intelligence/ })).not.toBeInTheDocument();

    await user.tab();
    expect(productAction).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onProductOpen).toHaveBeenCalledExactlyOnceWith("P1001");
  });

  it("opens only the returned product id from an actionable table row by keyboard", async () => {
    const user = userEvent.setup();
    const { onProductOpen } = renderCard({
      points: [{ ...point, key: "P1001", label: "Wool cardigan", code: "P1001", productId: "P1001" }],
      tableHeaders: ["Product", "Product ID", "Feedback count"],
      tableRows: [["Wool cardigan", "P1001", "5"]],
      tableProductActions: [{ label: "Wool cardigan", productId: "P1001" }],
    });

    await user.click(screen.getByRole("button", { name: "Table view for Complaint trends" }));
    const productAction = screen.getByRole("button", { name: "Open Wool cardigan in Product Intelligence" });
    await user.tab();
    expect(productAction).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onProductOpen).toHaveBeenCalledExactlyOnceWith("P1001");
  });
});
