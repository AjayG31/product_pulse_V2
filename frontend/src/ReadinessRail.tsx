import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Box, Button, Paper, Popper, Stack, Tooltip, Typography, useMediaQuery } from "@mui/material";

import { ActionButton } from "./components/ui/ActionButton";
import { StatusBadge, type StatusTone } from "./components/ui/StatusBadge";
import { tokens } from "./theme/tokens";

export type ReadinessResponse = {
  generated_at: string;
  detection: {
    activation_state: "ACTIVE" | "INACTIVE" | "UNKNOWN";
    coverage_state: "SUFFICIENT" | "INSUFFICIENT" | "UNKNOWN";
  };
  processing_state: "HEALTHY" | "DEGRADED" | "UNKNOWN";
  notifications: {
    automatic_activation_state: "ACTIVE" | "INACTIVE" | "UNKNOWN";
    manual_confirmation_state: "ENABLED" | "DISABLED" | "UNKNOWN";
    email_provider_state: "AVAILABLE" | "UNAVAILABLE" | "UNKNOWN";
  };
};

type Metric = { value: number | null; unit: string; definition_status: string };
type DashboardSummary = {
  generated_at: string;
  kpis: Record<string, Metric>;
  freshness: {
    last_successful_import_at?: string | null;
    last_successful_classification_at?: string | null;
    last_detection_recomputation_at?: string | null;
    queued_jobs: number;
    running_jobs: number;
    failed_jobs: number;
    stale: boolean;
    coverage_status: string;
    windows_awaiting_coverage: number;
  };
};
type DataWindow = {
  bucket: string;
  timezone: string;
  applied_filters: { from_utc?: string | null; to_utc?: string | null };
};
type OverviewContext = { classifier_provider: string; taxonomy_version_id: string };

type ReadinessRailProps = {
  context: OverviewContext;
  summary: DashboardSummary | null;
  windowData: DataWindow | null;
  readiness: ReadinessResponse | null;
  readinessLoading: boolean;
  readinessError: string;
  onRetry: () => void;
};

const pendingMetrics: Array<[string, string]> = [
  ["active_warnings", "Active warnings"],
  ["critical_warnings", "Critical warnings"],
  ["products_at_risk", "Products at risk"],
];

function providerLabel(provider: string): string {
  if (provider === "LOCAL_DEMO") return "Local Classification";
  if (provider === "LOCAL_HYBRID") return "Local Hybrid Classification";
  return provider === "OPENAI" ? "OpenAI" : provider;
}

function stateTone(state: string): StatusTone {
  if (["ACTIVE", "SUFFICIENT", "HEALTHY", "ENABLED", "AVAILABLE", "READY"].includes(state)) return "success";
  if (["DEGRADED", "INSUFFICIENT", "SETUP_REQUIRED", "UNAVAILABLE", "STALE"].includes(state)) return "warning";
  if (state === "INVALID") return "error";
  if (state === "UNKNOWN") return "warning";
  return "neutral";
}

function notificationsTone(states: string[]): StatusTone {
  if (states.includes("INVALID")) return "error";
  if (states.some((state) => ["UNKNOWN", "DEGRADED", "INSUFFICIENT", "SETUP_REQUIRED", "UNAVAILABLE"].includes(state))) return "warning";
  if (states.some((state) => ["INACTIVE", "DISABLED"].includes(state))) return "neutral";
  return "success";
}

function formatUtc(value: string | null | undefined): string {
  if (!value) return "Not available";
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return `${new Intl.DateTimeFormat(undefined, { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }).format(time)} UTC`;
}

function TimestampValue({ label, value }: { label: string; value: string | null | undefined }) {
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  if (!value) return <Typography component="span" variant="body2">Not available</Typography>;
  return (
    <Tooltip title={value} placement="top-start" slotProps={{ transition: { timeout: prefersReducedMotion ? 0 : undefined } }}>
      <Typography
        component="time"
        dateTime={value}
        tabIndex={0}
        aria-label={`${label}: ${value}`}
        variant="body2"
        sx={{
          display: "inline-block",
          borderRadius: 0.5,
          "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 2 },
        }}
      >
        {formatUtc(value)}
      </Typography>
    </Tooltip>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(150px, 0.8fr) minmax(0, 1.4fr)" }, gap: 0.5, py: 0.75, borderBottom: 1, borderColor: "divider" }}>
      <Typography component="dt" variant="body2" color="text.secondary">{label}</Typography>
      <Box component="dd" sx={{ m: 0, minWidth: 0 }}>{children}</Box>
    </Box>
  );
}

function displayMetric(metric: Metric | undefined): string {
  if (!metric || metric.value === null) return "Unavailable";
  return new Intl.NumberFormat().format(metric.value);
}

function ReadinessStatus({ label, value }: { label: string; value: string }) {
  return <StatusBadge tone={stateTone(value)} label={`${label} · ${value}`} />;
}

export function ReadinessRail({ context, summary, windowData, readiness, readinessLoading, readinessError, onRetry }: ReadinessRailProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const closeAndRestoreFocus = () => {
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleDetailsKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeAndRestoreFocus();
    }
  };

  const readinessStates = readiness ? [
    ["Detection", readiness.detection.activation_state],
    ["Coverage state", readiness.detection.coverage_state],
    ["Processing", readiness.processing_state],
  ] as const : [];
  const notificationSummary = readiness
    ? `Notifications · ${readiness.notifications.automatic_activation_state} · ${readiness.notifications.manual_confirmation_state} · ${readiness.notifications.email_provider_state}`
    : "";
  const notificationAccessibleLabel = readiness
    ? `Automatic notifications: ${readiness.notifications.automatic_activation_state}; Manual confirmation: ${readiness.notifications.manual_confirmation_state}; Email provider: ${readiness.notifications.email_provider_state}`
    : "";
  const summaryCoverage = summary?.freshness.coverage_status;
  const processingFreshness = summary?.freshness.stale ? "STALE" : "NOT STALE";
  const summaryAccessibleLabel = summary
    ? `Summary coverage: ${summaryCoverage}; Processing freshness: ${processingFreshness}`
    : "";

  return (
    <Box component="section" aria-label="Overview context and readiness" aria-busy={readinessLoading}>
      <Stack
        direction="column"
        spacing={0}
        sx={{
          alignItems: "stretch",
          border: 1,
          borderColor: "divider",
          borderRadius: 1.5,
          bgcolor: "background.paper",
          px: 1.5,
          py: 0,
          minHeight: 64,
          justifyContent: "center",
        }}
      >
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
          <Box role="group" aria-label={`Analysis engine: ${providerLabel(context.classifier_provider)}; Taxonomy version: ${context.taxonomy_version_id}`} sx={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: 1, rowGap: 0, minWidth: 0 }}>
            <Typography component="span" variant="caption" color="text.secondary">Engine</Typography>
            <Typography component="span" variant="body2" sx={{ fontWeight: 650 }}>{providerLabel(context.classifier_provider)}</Typography>
            <Typography component="span" variant="caption" color="text.secondary">Taxonomy</Typography>
            <Typography component="span" variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>{context.taxonomy_version_id}</Typography>
          </Box>
          {summary && <Box role="group" aria-label={summaryAccessibleLabel}>
            <StatusBadge tone={summary?.freshness.stale ? "warning" : stateTone(summaryCoverage ?? "UNKNOWN")} label={`Coverage · ${summaryCoverage} · Freshness · ${processingFreshness}`} />
          </Box>}
          <Button
            ref={triggerRef}
            size="small"
            variant="outlined"
            aria-label="Data window & readiness details"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? "readiness-details-panel" : undefined}
            onClick={() => setOpen((current) => !current)}
            onKeyDown={(event) => {
              if (open && event.key === "Escape") closeAndRestoreFocus();
            }}
            sx={{ whiteSpace: "nowrap" }}
          >
            Data window &amp; readiness
          </Button>
        </Stack>
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
          {readinessStates.map(([label, value]) => <ReadinessStatus key={label} label={label} value={value} />)}
          {readiness && (
            <Box role="group" aria-label={notificationAccessibleLabel}>
              <StatusBadge tone={notificationsTone([
                readiness.notifications.automatic_activation_state,
                readiness.notifications.manual_confirmation_state,
                readiness.notifications.email_provider_state,
              ])} label={notificationSummary} />
            </Box>
          )}
          {!readiness && readinessLoading && <Typography variant="body2" role="status">Loading readiness…</Typography>}
          {readiness && readinessLoading && <Typography variant="caption" role="status">Refreshing readiness…</Typography>}
        </Stack>
      </Stack>

      {readinessError && (
        <Box sx={{ mt: 1 }}>
          <Typography component="span" sx={{ position: "absolute", width: 1, height: 1, p: 0, m: -1, overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", border: 0 }} role="alert">
            {readinessError}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Typography variant="body2" color="warning.dark">{readinessError}</Typography>
            <ActionButton intent="secondary" onClick={onRetry} disabled={readinessLoading} disabledReason="Readiness information is being refreshed.">Retry readiness</ActionButton>
          </Stack>
        </Box>
      )}

      <Popper
        open={open}
        anchorEl={triggerRef.current}
        placement="bottom-start"
        modifiers={[{ name: "preventOverflow", options: { boundary: "viewport", padding: 12 } }]}
        sx={{ zIndex: (theme) => theme.zIndex.modal, maxWidth: "min(440px, calc(100vw - 24px))" }}
      >
        <Paper
          id="readiness-details-panel"
          role="dialog"
          aria-modal="false"
          aria-labelledby="readiness-details-title"
          onKeyDown={handleDetailsKeyDown}
          variant="outlined"
          sx={{ p: { xs: 1.5, sm: 2 }, maxHeight: "min(68vh, max(160px, calc(100vh - 340px)), 640px)", overflowY: "auto", width: "min(440px, calc(100vw - 24px))", boxShadow: "0 8px 24px rgba(15, 23, 42, 0.14)" }}
        >
          <Stack spacing={1.5}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
              <Typography component="h2" id="readiness-details-title" variant="h6">Data window &amp; readiness details</Typography>
              <Button
                ref={(node) => { if (node) node.focus(); }}
                size="small"
                onClick={closeAndRestoreFocus}
              >Close details</Button>
            </Stack>

            <Box component="section" aria-labelledby="pending-metrics-title">
              <Typography component="h3" id="pending-metrics-title" variant="body2" sx={{ fontWeight: 650, mb: 0.25 }}>Pending definition metrics</Typography>
              {summary ? (
                <Box component="dl" sx={{ m: 0 }}>
                  {pendingMetrics.map(([key, label]) => {
                    const metric = summary.kpis[key];
                    const isPending = metric?.definition_status === "PENDING_DEFINITION";
                    return (
                      <DetailRow key={key} label={label}>
                        <Typography component="span" variant="body2" sx={{ fontWeight: 600 }}>{isPending ? "Definition pending" : displayMetric(metric)}</Typography>
                        <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block" }}>{isPending ? "No numeric value is defined." : metric ? `Unit: ${metric.unit.replaceAll("_", " ")}` : "Metric unavailable."}</Typography>
                      </DetailRow>
                    );
                  })}
                </Box>
              ) : <Typography variant="body2" color="text.secondary">Metric definitions are unavailable until dashboard data loads.</Typography>}
            </Box>

            <Box component="section" aria-labelledby="data-window-title">
              <Typography component="h3" id="data-window-title" variant="body2" sx={{ fontWeight: 650, mb: 0.25 }}>Data window</Typography>
              <Box component="dl" sx={{ m: 0 }}>
                <DetailRow label="Window start">{windowData ? <TimestampValue label="Window start" value={windowData.applied_filters.from_utc} /> : <Typography variant="body2">Unavailable</Typography>}</DetailRow>
                <DetailRow label="Window end (exclusive)">{windowData ? <TimestampValue label="Window end (exclusive)" value={windowData.applied_filters.to_utc} /> : <Typography variant="body2">Unavailable</Typography>}</DetailRow>
                <DetailRow label="Bucket and timezone">{windowData ? <Typography variant="body2">{windowData.bucket} · {windowData.timezone}</Typography> : <Typography variant="body2">Unavailable</Typography>}</DetailRow>
                <DetailRow label="Selected engine and taxonomy"><Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>{providerLabel(context.classifier_provider)} · {context.taxonomy_version_id}</Typography></DetailRow>
              </Box>
            </Box>

            <Box component="section" aria-labelledby="freshness-title">
              <Typography component="h3" id="freshness-title" variant="body2" sx={{ fontWeight: 650, mb: 0.25 }}>Coverage and processing freshness</Typography>
              {summary ? (
                <Box component="dl" sx={{ m: 0 }}>
                  <DetailRow label="Coverage status"><Typography variant="body2">{summary.freshness.coverage_status}</Typography></DetailRow>
                  <DetailRow label="Windows awaiting coverage"><Typography variant="body2">{new Intl.NumberFormat().format(summary.freshness.windows_awaiting_coverage)}</Typography></DetailRow>
                  <DetailRow label="Queued · running · failed jobs"><Typography variant="body2">{summary.freshness.queued_jobs} · {summary.freshness.running_jobs} · {summary.freshness.failed_jobs}</Typography></DetailRow>
                  <DetailRow label="Last successful import"><TimestampValue label="Last successful import" value={summary.freshness.last_successful_import_at} /></DetailRow>
                  <DetailRow label="Last successful classification"><TimestampValue label="Last successful classification" value={summary.freshness.last_successful_classification_at} /></DetailRow>
                  <DetailRow label="Last detection recomputation"><TimestampValue label="Last detection recomputation" value={summary.freshness.last_detection_recomputation_at} /></DetailRow>
                  <DetailRow label="Summary generated"><TimestampValue label="Summary generated" value={summary.generated_at} /></DetailRow>
                </Box>
              ) : <Typography variant="body2" color="text.secondary">Coverage and processing details are unavailable until dashboard data loads.</Typography>}
              {readiness && <DetailRow label="Readiness generated"><TimestampValue label="Readiness generated" value={readiness.generated_at} /></DetailRow>}
            </Box>

            {readiness && <Box component="section" aria-labelledby="readiness-states-title">
              <Typography component="h3" id="readiness-states-title" variant="body2" sx={{ fontWeight: 650, mb: 0.25 }}>Readiness states</Typography>
              <Box component="dl" sx={{ m: 0 }}>
                <DetailRow label="Detection activation"><Typography variant="body2">{readiness.detection.activation_state}</Typography></DetailRow>
                <DetailRow label="Detection coverage"><Typography variant="body2">{readiness.detection.coverage_state}</Typography></DetailRow>
                <DetailRow label="Processing"><Typography variant="body2">{readiness.processing_state}</Typography></DetailRow>
                <DetailRow label="Automatic notifications"><Typography variant="body2">{readiness.notifications.automatic_activation_state}</Typography></DetailRow>
                <DetailRow label="Manual confirmation"><Typography variant="body2">{readiness.notifications.manual_confirmation_state}</Typography></DetailRow>
                <DetailRow label="Email provider"><Typography variant="body2">{readiness.notifications.email_provider_state}</Typography></DetailRow>
              </Box>
            </Box>}

            <Typography variant="caption" color="text.secondary">Readiness is informational. These states do not enable actions.</Typography>
          </Stack>
        </Paper>
      </Popper>
    </Box>
  );
}
