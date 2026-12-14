import appSource from "../App.tsx?raw";
import conflictSource from "../conflicts.tsx?raw";
import demoSource from "../demo.tsx?raw";
import overviewSource from "../OverviewStory.tsx?raw";
import ingestionSource from "../ingestion.tsx?raw";
import usersSource from "../users.tsx?raw";
import indexHtmlSource from "../../../index.html?raw";
import { describe, expect, it } from "vitest";

import { theme } from "./theme";
import { tokens } from "./tokens";
import { initializeBrowserThemeColor } from "./browserThemeColor";

type ContrastPair = {
  name: string;
  foreground: string;
  background: string;
  minimum: number;
};

const contrastPairs: ContrastPair[] = [
  { name: "Primary ink on white cards", foreground: tokens.text.primary, background: tokens.surface.primary, minimum: 4.5 },
  { name: "Primary ink on mineral canvas", foreground: tokens.text.primary, background: tokens.surface.canvas, minimum: 4.5 },
  { name: "Secondary ink on white cards", foreground: tokens.text.secondary, background: tokens.surface.primary, minimum: 4.5 },
  { name: "Secondary ink on subtle surfaces", foreground: tokens.text.secondary, background: tokens.surface.subtle, minimum: 4.5 },
  { name: "Brand action on white cards", foreground: tokens.brand.primary, background: tokens.surface.primary, minimum: 4.5 },
  { name: "Secondary teal indicator on white cards", foreground: tokens.brand.accent, background: tokens.surface.primary, minimum: 3 },
  { name: "Brand action label on teal", foreground: tokens.brand.onPrimary, background: tokens.brand.primary, minimum: 4.5 },
  { name: "Success status on success surface", foreground: tokens.status.success.foreground, background: tokens.status.success.background, minimum: 4.5 },
  { name: "Warning status on warning surface", foreground: tokens.status.warning.foreground, background: tokens.status.warning.background, minimum: 4.5 },
  { name: "Error status on error surface", foreground: tokens.status.error.foreground, background: tokens.status.error.background, minimum: 4.5 },
  { name: "Neutral status on neutral surface", foreground: tokens.status.neutral.foreground, background: tokens.status.neutral.background, minimum: 4.5 },
  { name: "Primary navigation text on dark rail", foreground: tokens.navigation.railText, background: tokens.navigation.rail, minimum: 4.5 },
  { name: "Muted navigation text on dark rail", foreground: tokens.navigation.railMuted, background: tokens.navigation.rail, minimum: 4.5 },
  { name: "Focus ring on white cards", foreground: tokens.focus.onLight, background: tokens.surface.primary, minimum: 3 },
  { name: "Focus ring on mineral canvas", foreground: tokens.focus.onLight, background: tokens.surface.canvas, minimum: 3 },
  { name: "Focus ring on dark rail", foreground: tokens.focus.onDark, background: tokens.navigation.rail, minimum: 3 },
  { name: "Control boundary on white cards", foreground: tokens.control.boundary, background: tokens.surface.primary, minimum: 3 },
  { name: "Control boundary on mineral canvas", foreground: tokens.control.boundary, background: tokens.surface.canvas, minimum: 3 },
];

function relativeLuminance(hexColor: string): number {
  const channels = hexColor.slice(1).match(/.{2}/g)?.map((channel) => parseInt(channel, 16) / 255);
  if (!channels || channels.length !== 3) throw new Error(`Expected a six-digit hex color, received ${hexColor}`);
  const [red, green, blue] = channels.map((channel) => {
    if (channel <= 0.04045) return channel / 12.92;
    return ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground: string, background: string): number {
  const luminances = [relativeLuminance(foreground), relativeLuminance(background)].sort((left, right) => right - left);
  return (luminances[0] + 0.05) / (luminances[1] + 0.05);
}

const measuredContrastPairs = contrastPairs.map((pair) => ({
  ...pair,
  measured: Number(contrastRatio(pair.foreground, pair.background).toFixed(2)),
}));

describe("semantic theme tokens", () => {
  it("provides a shared spacing rhythm for Overview component padding and gaps", () => {
    expect(Object.values(tokens.space).map((multiplier) => multiplier * 8)).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28]);
    expect(overviewSource).not.toMatch(/(?:spacing|gap|p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|rowGap|columnGap):\s*0?\.\d+/);
  });

  it("feeds the single MUI theme from the semantic token source", () => {
    expect(tokens.surface.primary).toBe("#FFFFFF");
    expect(tokens.surface.canvas).toBe("#F4F6F8");
    expect(tokens.surface.hairline).toBe("#E2E8F0");
    expect(tokens.surface.subtle).toBe("#F8FAFC");
    expect(tokens.text.primary).toBe("#0F172A");
    expect(tokens.text.secondary).toBe("#475569");
    expect(tokens.text.muted).toBe("#64748B");
    expect(tokens.brand.accent).toBe("#0D9488");
    expect(tokens.navigation.rail).toBe("#0B132B");
    expect(tokens.chart.heatmap).toEqual(["#F1F5F9", "#99F6E4", "#2DD4BF", "#0D9488", "#0F766E"]);
    expect(tokens.status.success.signal).toBe("#10B981");
    expect(tokens.status.warning).toMatchObject({ signal: "#F59E0B", background: "#FEF3C7", foreground: "#B45309" });
    expect(tokens.chart.concern).toEqual(["#0F766E", "#B45309", "#C2410C", "#64748B", "#0D9488"]);
    expect(theme.palette.background.default).toBe(tokens.surface.canvas);
    expect(theme.palette.background.paper).toBe(tokens.surface.primary);
    expect(theme.palette.text.primary).toBe(tokens.text.primary);
    expect(theme.palette.text.secondary).toBe(tokens.text.secondary);
    expect(theme.palette.primary.main).toBe(tokens.brand.primary);
    expect(theme.palette.warning.main).toBe(tokens.status.warning.foreground);
    expect(theme.palette.error.main).toBe(tokens.status.error.foreground);
    expect(theme.palette.success.main).toBe(tokens.status.success.foreground);
    expect(theme.palette.divider).toBe(tokens.surface.hairline);
    expect(theme.palette.action.focus).toBe(tokens.focus.onLight);
    expect(theme.components?.MuiTooltip?.styleOverrides).toMatchObject({ tooltip: expect.objectContaining({ backgroundColor: tokens.surface.primary, color: tokens.text.primary }) });
  });

  it("initializes browser theme-color from the shared navigation token", () => {
    expect(indexHtmlSource).toMatch(/<meta name="theme-color" content=""/);
    expect(indexHtmlSource).not.toMatch(/<meta name="theme-color" content="#[\da-f]{3,8}"/i);
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.append(meta);
    try {
      initializeBrowserThemeColor();
      expect(meta.content).toBe(tokens.navigation.rail);
    } finally {
      meta.remove();
    }
  });

  it.each(measuredContrastPairs)("$name: $foreground on $background is $measured:1; requires $minimum:1", (pair) => {
    const ratio = contrastRatio(pair.foreground, pair.background);
    expect(ratio, `${pair.name}: ${pair.foreground} on ${pair.background} measured ${ratio}:1; required ${pair.minimum}:1`)
      .toBeGreaterThanOrEqual(pair.minimum);
  });

  it("keeps feature source files free of hard-coded color literals", () => {
    const featureSources: Record<string, string> = {
      "App.tsx": appSource,
      "demo.tsx": demoSource,
      "OverviewStory.tsx": overviewSource,
      "ingestion.tsx": ingestionSource,
      "conflicts.tsx": conflictSource,
      "users.tsx": usersSource,
    };
    for (const [fileName, source] of Object.entries(featureSources)) {
      expect(source.match(/#[\da-f]{3,8}\b/gi), `${fileName} should use shared color tokens`).toBeNull();
      expect(source.match(/\brgba?\(/gi), `${fileName} should use shared color tokens`).toBeNull();
    }
  });

  it("keeps the Overview provisional disclosure compact and its status text explicit", () => {
    expect(demoSource).not.toMatch(/accent\s*:/);
    expect(demoSource).not.toMatch(/borderTop\s*:/);
    expect(overviewSource).toContain("Emerging Defect Insights");
    expect(overviewSource).toContain("demoTrend.trend_state.replaceAll(\"_\", \" \"\)");
    expect(overviewSource).toContain("demoTrend.normalized_baseline_7d_count ?? \"Unavailable\"");
  });
});
