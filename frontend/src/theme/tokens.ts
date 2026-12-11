export const tokens = {
  surface: {
    primary: "#FFFFFF",
    canvas: "#F4F6F8",
    subtle: "#F8FAFC",
    hairline: "#E2E8F0",
  },
  text: {
    primary: "#0F172A",
    secondary: "#475569",
    inverse: "#FFFFFF",
  },
  control: { boundary: "#64748B" },
  brand: {
    primary: "#0F766E",
    dark: "#115E59",
    light: "#CCFBF1",
    onPrimary: "#FFFFFF",
  },
  focus: {
    onLight: "#0F766E",
    onDark: "#5EEAD4",
  },
  navigation: {
    rail: "#1E293B",
    railText: "#F8FAFC",
    railMuted: "#CBD5E1",
    railDivider: "rgba(248, 250, 252, 0.14)",
    railHover: "rgba(248, 250, 252, 0.08)",
    railSelected: "#115E59",
    railSelectedHover: "#134E4A",
  },
  status: {
    success: { foreground: "#166534", background: "#F0FDF4", border: "#86EFAC" },
    warning: { foreground: "#92400E", background: "#FFFBEB", border: "#FCD34D" },
    error: { foreground: "#991B1B", background: "#FEF2F2", border: "#FCA5A5" },
    neutral: { foreground: "#475569", background: "#F8FAFC", border: "#CBD5E1" },
  },
  chart: {
    primary: "#0F766E",
    secondary: "#475569",
    grid: "#CBD5E1",
  },
  typography: { numerals: "tabular-nums" },
  elevation: { card: "0 2px 10px rgba(15, 23, 42, 0.035)" },
} as const;
