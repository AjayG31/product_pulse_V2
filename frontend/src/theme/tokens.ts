export const tokens = {
  // MUI spacing multipliers (8px per unit) for the shared 2–28px spacing rhythm.
  space: { micro: 0.25, xs: 0.5, compact: 0.75, sm: 1, comfortable: 1.25, md: 1.5, wide: 1.75, lg: 2, xl18: 2.25, xl20: 2.5, xl: 3, xxl: 3.5 },
  surface: {
    primary: "#FFFFFF",
    canvas: "#F4F6F8",
    subtle: "#F8FAFC",
    hairline: "#E2E8F0",
  },
  text: {
    primary: "#0F172A",
    secondary: "#475569",
    muted: "#64748B",
    inverse: "#FFFFFF",
  },
  control: { boundary: "#64748B" },
  brand: {
    primary: "#0F766E",
    accent: "#0D9488",
    dark: "#115E59",
    light: "#CCFBF1",
    onPrimary: "#FFFFFF",
  },
  focus: {
    onLight: "#0F766E",
    onDark: "#5EEAD4",
  },
  navigation: {
    rail: "#0B132B",
    railText: "#F8FAFC",
    railMuted: "#CBD5E1",
    railDivider: "rgba(248, 250, 252, 0.14)",
    railHover: "rgba(248, 250, 252, 0.08)",
    railSelected: "#115E59",
    railSelectedHover: "#134E4A",
  },
  status: {
    success: { foreground: "#166534", signal: "#10B981", background: "#F0FDF4", border: "#86EFAC" },
    warning: { foreground: "#B45309", signal: "#F59E0B", background: "#FEF3C7", border: "#FCD34D" },
    error: { foreground: "#991B1B", background: "#FEF2F2", border: "#FCA5A5" },
    neutral: { foreground: "#475569", background: "#F8FAFC", border: "#CBD5E1" },
  },
  chart: {
    primary: "#0F766E",
    secondary: "#475569",
    concern: ["#0F766E", "#B45309", "#C2410C", "#64748B", "#0D9488"],
    grid: "#CBD5E1",
    heatmap: ["#F1F5F9", "#99F6E4", "#2DD4BF", "#0D9488", "#0F766E"],
  },
  typography: { numerals: "tabular-nums" },
  elevation: { card: "0 2px 10px rgba(15, 23, 42, 0.035)" },
} as const;
