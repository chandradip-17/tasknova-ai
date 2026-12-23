import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const APP_PAGES = ["/app", "/app/tasks", "/app/focus", "/app/nova", "/app/goals", "/app/goals/new", "/app/planner", "/app/calendar", "/app/analytics", "/app/review", "/app/progress", "/app/settings", "/app/profile"];
const PAGES = { "public pages and planning": ["/", "/login", "/signup", "/forgot-password", "/onboarding", ...APP_PAGES.slice(0, 4)], "the rest of the workspace": APP_PAGES.slice(4) };

for (const [name, width, height, colorScheme] of [["phone, light", 375, 812, "light"], ["tablet, dark", 768, 1024, "dark"], ["desktop, dark", 1440, 900, "dark"], ["desktop, light", 1280, 800, "light"]] as const) for (const [group, paths] of Object.entries(PAGES)) {
  test(`${group} fit, are accessible and log no errors: ${name}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width, height }, colorScheme, hasTouch: width < 800, reducedMotion: "reduce" });
    await context.addCookies([{ name: "tasknova_demo", value: "1", url: baseURL! }]);
    const page = await context.newPage();
    const problems: string[] = [];
    let path = "";
    page.on("pageerror", (e) => problems.push(`${path}: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") problems.push(`${path}: ${m.text()}`); });
    for (path of paths) {
      await page.goto(path);
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      await page.waitForLoadState("networkidle");
      const spill = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth);
      if (spill > 0) problems.push(`${path}: content is ${spill}px wider than the screen`);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of violations) problems.push(`${path}: ${v.id} (${v.nodes.length}) ${v.nodes[0]!.target} ${v.nodes[0]!.any[0]?.message ?? ""}`);
    }
    await context.close();
    expect(problems).toEqual([]);
  });
}

test("the landing page keeps its promises above the fold", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your goals deserve more than a checklist.");
  for (const name of ["Start Your Journey", "Explore Features"]) await expect(page.getByRole("link", { name }).first()).toBeInViewport();
  for (const src of ["/preview-dark.png", "/preview-light.png"]) expect((await page.request.get(src)).status()).toBe(200);
});

test("a shared link has a preview image, icons and crawler files that load", async ({ page, baseURL }) => {
  await page.goto("/");
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(new URL(image!).origin).toBe(baseURL);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  const { icons } = await (await page.request.get("/manifest.webmanifest")).json();
  for (const url of [image!, "/favicon.ico", "/icon.svg", "/robots.txt", "/sitemap.xml", ...icons.map((i: { src: string }) => i.src), await page.locator('link[rel="apple-touch-icon"]').getAttribute("href")]) expect((await page.request.get(url)).status(), url).toBe(200);
  expect(await (await page.request.get("/robots.txt")).text()).toContain(`Sitemap: ${baseURL}/sitemap.xml`);
});

test("one long unbroken word doesn't push a page off the screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/demo");
  await page.getByRole("heading", { level: 1 }).waitFor();
  await page.keyboard.press("n");
  await page.getByRole("dialog").getByRole("textbox").first().fill(`${"Unbroken".repeat(25)} today !critical`);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  for (const path of ["/app", "/app/tasks", "/app/planner", "/app/calendar", "/app/review"]) {
    await page.goto(path);
    await page.getByRole("heading", { level: 1 }).first().waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBe(0);
  }
});

test("a wrong address gets a helpful page", async ({ page }) => {
  expect((await page.goto("/no-such-page"))!.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page doesn't exist");
});
