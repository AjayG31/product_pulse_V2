import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const demoApiPaths = [
  "/auth",
  "/admin",
  "/dashboard",
  "/products",
  "/feedback",
  "/readiness",
  "/health",
];

const demoProxy = Object.fromEntries(demoApiPaths.map((path) => [
  path,
  { target: "http://127.0.0.1:8000", changeOrigin: false },
]));

export default defineConfig({
  plugins: [react()],
  server: { proxy: demoProxy },
  test: {
    environment: "jsdom",
    setupFiles: ["./frontend/src/test/setup.ts"],
    clearMocks: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});

