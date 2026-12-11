import { useId, type ReactNode } from "react";
import { Box, Tooltip } from "@mui/material";

import { tokens } from "../../theme/tokens";
import { visuallyHiddenStyle } from "./AccessibilityFoundation";

export function DisabledControlReason({
  disabled,
  label,
  reason,
  fullWidth = false,
  children,
}: {
  disabled: boolean;
  label: string;
  reason: string;
  fullWidth?: boolean;
  children: ReactNode;
}) {
  const reasonId = useId();
  return (
    <Tooltip describeChild title={disabled ? reason : ""}>
      <Box
        component="div"
        role={disabled ? "group" : undefined}
        tabIndex={disabled ? 0 : -1}
        aria-label={disabled ? `${label} unavailable. ${reason}` : undefined}
        aria-describedby={disabled ? reasonId : undefined}
        sx={{
          display: fullWidth ? "block" : "inline-flex",
          width: fullWidth ? "100%" : undefined,
          minWidth: 0,
          borderRadius: 1,
          "&:focus-visible": disabled ? { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 3 } : undefined,
        }}
      >
        {children}
        {disabled && <span id={reasonId} style={visuallyHiddenStyle}>{reason}</span>}
      </Box>
    </Tooltip>
  );
}
