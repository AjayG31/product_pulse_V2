import { useId, type MouseEvent, type MouseEventHandler, type ReactNode } from "react";
import { Button, CircularProgress, Tooltip, type ButtonProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";

import { tokens } from "../../theme/tokens";
import { visuallyHiddenStyle } from "./AccessibilityFoundation";

export type ActionIntent = "primary" | "secondary" | "tertiary" | "destructive" | "disabled";

type ActionButtonProps = Omit<ButtonProps, "color" | "variant" | "component" | "href" | "onClick"> & {
  intent?: ActionIntent;
  component?: "button" | "a";
  href?: string;
  download?: boolean | string;
  onClick?: MouseEventHandler<HTMLButtonElement | HTMLAnchorElement>;
  loading?: boolean;
  disabledReason?: string;
  errorState?: boolean;
  children: ReactNode;
};

const intentStyles: Record<ActionIntent, { variant: "contained" | "outlined" | "text"; color: "primary" | "secondary" | "error" | "inherit" }> = {
  primary: { variant: "contained", color: "primary" },
  secondary: { variant: "outlined", color: "secondary" },
  tertiary: { variant: "text", color: "inherit" },
  destructive: { variant: "outlined", color: "error" },
  disabled: { variant: "text", color: "inherit" },
};

export function ActionButton({
  intent = "secondary",
  component = "button",
  href,
  download,
  loading = false,
  disabled = false,
  disabledReason,
  errorState = false,
  onClick,
  sx,
  startIcon,
  "aria-describedby": describedBy,
  title,
  children,
  ...props
}: ActionButtonProps) {
  const reasonId = useId();
  const blocked = disabled || loading || intent === "disabled";
  const reason = blocked
    ? disabledReason ?? (loading ? "This action is in progress." : "This action is currently unavailable.")
    : undefined;
  const accessibleDescription = [describedBy, reason ? reasonId : ""].filter(Boolean).join(" ") || undefined;
  const styles = intentStyles[intent];
  const baseSx: SxProps<Theme> = {
    minWidth: 40,
    minHeight: 40,
    whiteSpace: "nowrap",
    transition: "background-color 120ms ease, border-color 120ms ease, color 120ms ease, transform 80ms ease",
    "&:focus": { outline: `2px solid ${tokens.focus.onLight}`, outlineOffset: 1 },
    "&:focus-visible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 3 },
    "&:focus:not(:focus-visible)": { outline: `2px solid ${tokens.focus.onLight}`, outlineOffset: 1 },
    "&:active:not([aria-disabled='true'])": { transform: "translateY(1px)" },
    "&:hover": intent === "tertiary" ? { bgcolor: tokens.surface.subtle } : undefined,
    "&.Mui-disabled, &[aria-disabled='true']": { opacity: 0.58, cursor: "not-allowed", transform: "none" },
    ...(intent === "destructive" ? { "&:focus-visible": { outline: `3px solid ${tokens.status.error.border}`, outlineOffset: 3 } } : {}),
    ...(errorState ? { borderColor: tokens.status.error.foreground, color: tokens.status.error.foreground } : {}),
  };
  const combinedSx: SxProps<Theme> = [baseSx, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])];

  const isLink = component === "a" || href !== undefined;

  function guardBlockedAction(event: MouseEvent<HTMLButtonElement | HTMLAnchorElement>) {
    if (blocked) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  }

  const button = (
      <Button
        {...props}
        component={component}
        href={blocked && isLink ? undefined : href}
        download={download}
        variant={styles.variant}
        color={styles.color}
        disabled={blocked && !isLink}
        aria-disabled={blocked && isLink ? true : undefined}
        aria-busy={loading ? true : undefined}
        aria-describedby={accessibleDescription}
        title={reason ?? title}
        data-intent={intent}
        data-variant={styles.variant}
        data-color={styles.color}
        data-error-state={errorState ? "true" : undefined}
        startIcon={loading ? <CircularProgress aria-hidden="true" size={16} color="inherit" /> : startIcon}
        tabIndex={blocked && isLink ? -1 : props.tabIndex}
        onClick={guardBlockedAction}
        sx={combinedSx}
      >
        {children}
      </Button>
  );

  const actionName = typeof children === "string" ? children : "Action";
  return (
    <Tooltip describeChild title={reason ?? ""}>
      <span
        role={reason ? "group" : undefined}
        tabIndex={reason ? 0 : -1}
        aria-label={reason ? `${actionName} unavailable. ${reason}` : undefined}
        style={{ display: "inline-flex", borderRadius: 8 }}
        onFocus={(event) => { if (reason) { event.currentTarget.style.outline = `3px solid ${tokens.focus.onLight}`; event.currentTarget.style.outlineOffset = "3px"; } }}
        onBlur={(event) => { event.currentTarget.style.outline = ""; event.currentTarget.style.outlineOffset = ""; }}
      >
        {button}
        {reason && <span id={reasonId} style={visuallyHiddenStyle}>{reason}</span>}
      </span>
    </Tooltip>
  );
}
