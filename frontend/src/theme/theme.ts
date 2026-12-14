import { createTheme } from "@mui/material/styles";

import { tokens } from "./tokens";

export const theme = createTheme({
  palette: {
    primary: { main: tokens.brand.primary, dark: tokens.brand.dark, light: tokens.brand.light, contrastText: tokens.brand.onPrimary },
    secondary: { main: tokens.brand.dark, dark: tokens.text.primary, light: tokens.brand.light, contrastText: tokens.brand.onPrimary },
    success: { main: tokens.status.success.foreground, dark: tokens.status.success.foreground, light: tokens.status.success.background, contrastText: tokens.text.inverse },
    warning: { main: tokens.status.warning.foreground, dark: tokens.status.warning.foreground, light: tokens.status.warning.background, contrastText: tokens.text.inverse },
    error: { main: tokens.status.error.foreground, dark: tokens.status.error.foreground, light: tokens.status.error.background, contrastText: tokens.text.inverse },
    info: { main: tokens.status.neutral.foreground, dark: tokens.text.primary, light: tokens.status.neutral.background, contrastText: tokens.text.inverse },
    background: { default: tokens.surface.canvas, paper: tokens.surface.primary },
    text: { primary: tokens.text.primary, secondary: tokens.text.secondary },
    divider: tokens.surface.hairline,
    common: { black: tokens.text.primary, white: tokens.text.inverse },
    action: { focus: tokens.focus.onLight },
  },
  typography: {
    fontFamily: '"Segoe UI", Inter, Roboto, Arial, sans-serif',
    h1: { fontSize: "1.65rem", fontWeight: 650, letterSpacing: "-0.025em" },
    h2: { fontSize: "1.3rem", fontWeight: 650, letterSpacing: "-0.015em" },
    h3: { fontSize: "1.05rem", fontWeight: 650 },
    h4: { fontSize: "1.5rem", fontWeight: 650 },
    h5: { fontSize: "1.2rem", fontWeight: 650 },
    h6: { fontSize: "1rem", fontWeight: 650 },
    button: { fontWeight: 600, textTransform: "none" },
  },
  shape: { borderRadius: 10 },
  components: {
    MuiCssBaseline: { styleOverrides: { body: { fontVariantNumeric: tokens.typography.numerals } } },
    MuiTypography: { styleOverrides: { root: { fontVariantNumeric: tokens.typography.numerals } } },
    MuiCard: { styleOverrides: { root: { borderColor: tokens.surface.hairline, boxShadow: tokens.elevation.card } } },
    MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: tokens.surface.primary, color: tokens.text.primary, border: `1px solid ${tokens.surface.hairline}`, boxShadow: tokens.elevation.card, fontSize: "0.75rem", maxWidth: 340, padding: "8px 10px" }, arrow: { color: tokens.surface.primary, "&::before": { border: `1px solid ${tokens.surface.hairline}` } } } },
    MuiCardContent: { styleOverrides: { root: { padding: 22, "&:last-child": { paddingBottom: 22 } } } },
    MuiButton: { styleOverrides: { root: { borderRadius: 8, minHeight: 40 } } },
    MuiIconButton: { styleOverrides: { root: { minWidth: 40, minHeight: 40 } } },
    MuiButtonBase: {
      styleOverrides: {
        root: { "&.Mui-focusVisible": { outline: `3px solid ${tokens.focus.onLight}`, outlineOffset: 2 } },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { fontVariantNumeric: tokens.typography.numerals },
        head: { color: tokens.text.secondary, fontWeight: 650, background: tokens.surface.subtle },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: 8 },
        notchedOutline: { borderColor: tokens.control.boundary },
      },
    },
  },
});
