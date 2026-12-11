import { tokens } from "./tokens";

export function initializeBrowserThemeColor(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = tokens.navigation.rail;
}
