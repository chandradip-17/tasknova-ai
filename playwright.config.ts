import { defineConfig } from "@playwright/test";

/** Set to a deployed address to test that instead of a local build: E2E_BASE_URL=https://… npx playwright test demo quality */
const LIVE = process.env.E2E_BASE_URL;
const APP = 3100;
const SUPABASE = 54399;
/** A zone where it is mid-morning right now, so the flows behave the same at any hour the suite runs. */
const offset = 10 - new Date().getUTCHours();
const timezoneId = offset === 0 ? "UTC" : `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}`;

const env = {
  NEXT_DIST_DIR: ".next-e2e",
  NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${SUPABASE}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-for-tests",
  NEXT_PUBLIC_SITE_URL: `http://localhost:${APP}`,
  // No model: these tests prove the product works without one.
  ANTHROPIC_API_KEY: "",
};

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 3, // more browsers than this starve each other on a laptop
  timeout: LIVE ? 100_000 : 40_000, // a deployed site is checked over the internet
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  // Uses an installed browser instead of downloading one. PW_CHANNEL=msedge also works when Edge isn't open.
  use: { baseURL: LIVE ?? `http://localhost:${APP}`, channel: process.env.PW_CHANNEL ?? "chrome", timezoneId, viewport: { width: 1280, height: 800 }, trace: "retain-on-failure" },
  // E2E_PREBUILT=1 skips the build when only the tests changed.
  webServer: LIVE ? undefined : [
    { command: `node tests/helpers/supabase-server.mts ${SUPABASE}`, url: `http://localhost:${SUPABASE}/health`, reuseExistingServer: false, timeout: 60_000 },
    { command: `${process.env.E2E_PREBUILT ? "" : "npx next build && "}npx next start -p ${APP}`, url: `http://localhost:${APP}/login`, env, reuseExistingServer: false, timeout: 240_000 },
  ],
});
