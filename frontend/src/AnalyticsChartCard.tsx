import { useState, type ReactNode } from "react";
import { ActionButton } from "./components/ui/ActionButton";
import {
  Box,
  Card,
  CardContent,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { tokens } from "./theme/tokens";
import type { FeedbackRouteState } from "./routeState";

export type ChartVisualizationMode = "line" | "bar" | "horizontal-bar" | "ranked-list";

export type ChartModeOption = {
  value: ChartVisualizationMode;
  label: string;
};

export type AnalyticsChartPoint = {
  key: string;
  label: string;
  code: string;
  value: number;
  unit: string;
  productId?: string;
  details?: string[];
  feedbackFilters?: Partial<FeedbackRouteState>;
};

export type ChartPointInteractions = {
  canActivateProduct: boolean;
  canActivateFeedback: boolean;
  onFocusPoint: (point: AnalyticsChartPoint) => void;
  onBlurPoint: () => void;
  onActivatePoint: (point: AnalyticsChartPoint) => void;
};

type AnalyticsChartCardProps = {
  title: string;
  description: string;
  points: AnalyticsChartPoint[];
  chartModes: ChartModeOption[];
  tableHeaders: string[];
  tableRows: string[][];
  tableProductActions?: Array<{ label: string; productId: string }>;
  tableFeedbackActions?: Array<{ label: string; filters: Partial<FeedbackRouteState> }>;
  emptyMessage: string;
  onProductOpen?: (productId: string) => void;
  onFeedbackOpen?: (filters: Partial<FeedbackRouteState>) => void;
  renderChart: (mode: ChartVisualizationMode, interactions: ChartPointInteractions) => ReactNode;
  sx?: SxProps<Theme>;
};

const regionHeight = 380;
const cardHeight = 540;

function RankedList({ points, onProductOpen, onFeedbackOpen }: { points: AnalyticsChartPoint[]; onProductOpen?: (productId: string) => void; onFeedbackOpen?: (filters: Partial<FeedbackRouteState>) => void }) {
  return (
    <Box component="ol" aria-label="Ranked chart values" sx={{ m: 0, pl: 3, height: "100%", overflowY: "auto", display: "grid", alignContent: "start", gap: 1 }}>
      {points.map((point, index) => (
        <Box component="li" key={point.key} sx={{ pl: 0.5 }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={0.5} sx={{ justifyContent: "space-between", alignItems: { sm: "center" }, minWidth: 0 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>{point.label}</Typography>
              <Typography variant="caption" color="text.secondary">Code: {point.code}</Typography>
              {point.details?.map((detail) => <Typography key={`${point.key}-${detail}`} variant="caption" color="text.secondary" sx={{ display: "block" }}>{detail}</Typography>)}
            </Box>
            {point.feedbackFilters && onFeedbackOpen ? <ActionButton intent="secondary" size="small" onClick={() => onFeedbackOpen(point.feedbackFilters!)}>View feedback</ActionButton> : point.productId && onProductOpen ? (
              <ActionButton
                intent="secondary"
                size="small"
                aria-label={`Open ${point.label} in Product Intelligence: ${point.value} ${point.unit}`}
                onClick={() => onProductOpen(point.productId!)}
              >
                {point.value} {point.unit}
              </ActionButton>
            ) : (
              <Typography variant="body2" sx={{ fontWeight: 650, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{index + 1}. {point.value} {point.unit}</Typography>
            )}
          </Stack>
        </Box>
      ))}
    </Box>
  );
}

function ChartDataTable({
  title,
  headers,
  rows,
  productActions,
  feedbackActions,
  onProductOpen,
  onFeedbackOpen,
}: {
  title: string;
  headers: string[];
  rows: string[][];
  productActions?: Array<{ label: string; productId: string }>;
  feedbackActions?: Array<{ label: string; filters: Partial<FeedbackRouteState> }>;
  onProductOpen?: (productId: string) => void;
  onFeedbackOpen?: (filters: Partial<FeedbackRouteState>) => void;
}) {
  return (
    <TableContainer sx={{ height: "100%", overflowY: "auto" }}>
      <Table size="small" stickyHeader aria-label={`${title} data table`}>
        <TableHead><TableRow>{headers.map((header) => <TableCell key={header}>{header}</TableCell>)}{productActions && <TableCell>Product detail</TableCell>}{feedbackActions && <TableCell>Feedback</TableCell>}</TableRow></TableHead>
        <TableBody>
          {rows.map((row, index) => {
            const productAction = productActions?.[index];
            const feedbackAction = feedbackActions?.[index];
            return <TableRow key={`${title}-${index}`}>
              {row.map((cell, cellIndex) => <TableCell key={`${index}-${cellIndex}`}>{cell}</TableCell>)}
              {productActions && <TableCell>{productAction && onProductOpen && <ActionButton intent="secondary" size="small" aria-label={`Open ${productAction.label} in Product Intelligence`} onClick={() => onProductOpen(productAction.productId)}>Open product</ActionButton>}</TableCell>}
              {feedbackActions && <TableCell>{feedbackAction && onFeedbackOpen && <ActionButton intent="secondary" size="small" aria-label={`View feedback for ${feedbackAction.label}`} onClick={() => onFeedbackOpen(feedbackAction.filters)}>View feedback</ActionButton>}</TableCell>}
            </TableRow>;
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function AnalyticsChartCard({
  title,
  description,
  points,
  chartModes,
  tableHeaders,
  tableRows,
  tableProductActions,
  tableFeedbackActions,
  emptyMessage,
  onProductOpen,
  onFeedbackOpen,
  renderChart,
  sx,
}: AnalyticsChartCardProps) {
  const [dataView, setDataView] = useState<"chart" | "table">("chart");
  const [visualizationMode, setVisualizationMode] = useState<ChartVisualizationMode>(chartModes[0]?.value ?? "bar");
  const [focusedPoint, setFocusedPoint] = useState<AnalyticsChartPoint | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const interactions: ChartPointInteractions = {
    canActivateProduct: Boolean(onProductOpen),
    canActivateFeedback: Boolean(onFeedbackOpen),
    onFocusPoint: (point) => setFocusedPoint(point),
    onBlurPoint: () => setFocusedPoint(null),
    onActivatePoint: (point) => {
      if (point.productId) onProductOpen?.(point.productId);
      else if (point.feedbackFilters) onFeedbackOpen?.(point.feedbackFilters);
    },
  };

  return (
    <Card component="section" aria-label={title} variant="outlined" sx={{ height: cardHeight, minHeight: cardHeight, maxHeight: cardHeight, minWidth: 0, ...sx }}>
      <CardContent sx={{ p: 2, pb: "16px !important", height: "100%", display: "flex", flexDirection: "column", gap: 1, minWidth: 0, overflow: "hidden" }}>
        <Box sx={{ flexShrink: 0 }}>
          <Typography component="h2" variant="h6">{title}</Typography>
          <Typography variant="body2" color="text.secondary">{description}</Typography>
        </Box>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", flexShrink: 0, flexWrap: "wrap" }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={dataView}
            aria-label={`${title} data view`}
            onChange={(_, next: "chart" | "table" | null) => {
              if (!next) return;
              setDataView(next);
              setFocusedPoint(null);
              setAnnouncement(`${title}: ${next === "chart" ? "Chart" : "Table"} view selected.`);
            }}
          >
            <ToggleButton value="chart" aria-label={`Chart view for ${title}`} aria-pressed={dataView === "chart"}>Chart</ToggleButton>
            <ToggleButton value="table" aria-label={`Table view for ${title}`} aria-pressed={dataView === "table"}>Table</ToggleButton>
          </ToggleButtonGroup>

          {dataView === "chart" && chartModes.length > 1 && (
            <ToggleButtonGroup
              size="small"
              exclusive
              value={visualizationMode}
              aria-label={`${title} chart style`}
              onChange={(_, next: ChartVisualizationMode | null) => {
                if (!next) return;
                setVisualizationMode(next);
                setFocusedPoint(null);
                setAnnouncement(`${title}: ${chartModes.find((mode) => mode.value === next)?.label ?? next} visualization selected.`);
              }}
            >
              {chartModes.map((mode) => <ToggleButton key={mode.value} value={mode.value} aria-label={`${mode.label} visualization for ${title}`} aria-pressed={visualizationMode === mode.value}>{mode.label}</ToggleButton>)}
            </ToggleButtonGroup>
          )}
        </Stack>

        <Box data-testid="analytics-chart-region" role="group" aria-label={`${title} ${dataView === "table" ? "table" : visualizationMode === "ranked-list" ? "ranked list" : "chart"}`} sx={{ position: "relative", flex: "1 1 auto", height: regionHeight, minHeight: regionHeight, maxHeight: regionHeight, minWidth: 0, overflow: "hidden", "& .analytics-chart-point:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 2 } }}>
          {dataView === "table" && points.length === 0 ? (
            <Box sx={{ height: "100%", display: "grid", placeItems: "center" }}><Typography role="status" variant="body2" color="text.secondary">{emptyMessage}</Typography></Box>
          ) : dataView === "table" ? (
            <ChartDataTable title={title} headers={tableHeaders} rows={tableRows} productActions={tableProductActions} feedbackActions={tableFeedbackActions} onProductOpen={onProductOpen} onFeedbackOpen={onFeedbackOpen} />
          ) : points.length === 0 ? (
            <Box sx={{ height: "100%", display: "grid", placeItems: "center" }}><Typography role="status" variant="body2" color="text.secondary">{emptyMessage}</Typography></Box>
          ) : visualizationMode === "ranked-list" ? (
            <RankedList points={points} onProductOpen={onProductOpen} onFeedbackOpen={onFeedbackOpen} />
          ) : renderChart(visualizationMode, interactions)}

          {dataView === "chart" && focusedPoint && visualizationMode !== "ranked-list" && (
            <Paper role="status" aria-live="polite" variant="outlined" sx={{ position: "absolute", top: 1, right: 1, zIndex: 2, maxWidth: "min(320px, calc(100% - 16px))", p: 1, pointerEvents: "none", boxShadow: "0 3px 12px rgba(15, 23, 42, 0.14)" }}>
              <Typography variant="body2" sx={{ fontWeight: 650 }}>{focusedPoint.label} · {focusedPoint.value} {focusedPoint.unit}</Typography>
              <Typography variant="caption" color="text.secondary">Code: {focusedPoint.code}</Typography>
              {focusedPoint.details?.map((detail) => <Typography key={`${focusedPoint.key}-${detail}`} component="span" variant="caption" color="text.secondary" sx={{ display: "block" }}>{detail}</Typography>)}
            </Paper>
          )}
          <Box role="status" aria-live="polite" sx={{ position: "absolute", top: 0, left: 0, width: "1px", height: "1px", p: 0, m: "-1px", overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", border: 0 }}>{announcement}</Box>
        </Box>
      </CardContent>
    </Card>
  );
}
