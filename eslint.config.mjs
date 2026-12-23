import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Signing in, out and leaving the demo reload on purpose, so no workspace data stays in memory.
  { rules: { "@next/next/no-location-assign-relative-destination": "off" } },
  globalIgnores([".next/**", ".next-e2e/**", "out/**", "next-env.d.ts", "public/sw.js", "test-results/**", "playwright-report/**"]),
]);
