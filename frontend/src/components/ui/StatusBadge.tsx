import type { ReactNode } from "react";
import { Box, Typography } from "@mui/material";

import { tokens } from "../../theme/tokens";

export type StatusTone = "success" | "warning" | "error" | "neutral";

const toneTokens = {
  success: tokens.status.success,
  warning: tokens.status.warning,
  error: tokens.status.error,
  neutral: tokens.status.neutral,
} satisfies Record<StatusTone, { foreground: string; background: string; border: string }>;

function StatusMark({ tone }: { tone: StatusTone }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" {...common}>
      {tone === "success" && <><circle cx="8" cy="8" r="6" /><path d="m4.7 8.1 2.1 2.1 4.5-4.5" /></>}
      {tone === "warning" && <><path d="M8 1.8 15 14H1L8 1.8Z" /><path d="M8 6v3.5M8 11.8h.01" /></>}
      {tone === "error" && <><circle cx="8" cy="8" r="6" /><path d="M8 4.8v4M8 11.3h.01" /></>}
      {tone === "neutral" && <><circle cx="8" cy="8" r="6" /><path d="M8 7.2v3.2M8 4.9h.01" /></>}
    </svg>
  );
}

export function StatusBadge({ tone, children, label }: { tone: StatusTone; children?: ReactNode; label?: string }) {
  const status = toneTokens[tone];
  const content = label ?? children;
  return (
    <Box
      component="span"
      data-status-tone={tone}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.65,
        minHeight: 24,
        px: 1,
        border: `1px solid ${status.border}`,
        borderRadius: 1,
        color: status.foreground,
        bgcolor: status.background,
        verticalAlign: "middle",
      }}
    >
      <StatusMark tone={tone} />
      <Typography component="span" sx={{ color: "inherit", fontSize: 12, lineHeight: 1.25, fontWeight: 600 }}>{content}</Typography>
    </Box>
  );
}
