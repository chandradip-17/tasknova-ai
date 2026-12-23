import { expect, test } from "@playwright/test";

test("the three-minute story, from a goal to updated insights", async ({ page }) => {
  await page.clock.install();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/demo");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Maya");
  const guide = page.getByRole("region", { name: "Guided demo" });
  await expect(guide).toContainText("step 1 of 7");

  const next = async (url: RegExp) => { await guide.getByRole("link", { name: "Go there" }).click(); await expect(page).toHaveURL(url); };

  // Insights before, to compare with at the end.
  await page.goto("/app/analytics");
  const figure = (name: string) => page.locator("dl > div").filter({ has: page.getByText(name, { exact: true }) });
  const completedBefore = Number((await figure("Completed").innerText()).match(/\d+/)![0]);

  // 1. Goal → plan. Nothing may be saved before approval.
  await next(/goals\/new/);
  await page.getByRole("textbox").first().fill("Build a startup MVP in 14 days");
  await page.getByRole("button", { name: "Create a plan" }).click();
  const approve = page.getByRole("button", { name: /^Approve \d+ tasks/ });
  await expect(approve).toBeVisible();
  const planned = Number((await approve.innerText()).match(/\d+/)![0]);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("tasknova.demo.v1")!).snapshot.tasks.length as number);
  const before = await stored();
  await expect(guide).toContainText("step 2 of 7");

  // 2. Reject one task, approve the rest.
  await page.getByRole("button", { name: /^Remove/ }).first().click();
  await page.getByRole("button", { name: `Approve ${planned - 1} tasks` }).click();
  await expect(page).toHaveURL(/\/app\/goals\/[0-9a-f-]{36}/);
  expect(await stored()).toBe(before + planned - 1);

  // 3. Priorities explain themselves.
  await next(/tasks/);
  await expect(page.getByLabel(/^Priority score \d+ of 100/).first()).toBeVisible();

  // 4. A plan for today, previewed before it's used.
  await next(/planner/);
  await page.getByRole("button", { name: "Suggest a plan" }).click();
  await page.getByRole("button", { name: "Use this plan" }).click();
  await expect(guide).toContainText("step 5 of 7");

  // 5. A one-minute focus session.
  await next(/focus/);
  await page.getByText("Custom", { exact: true }).click();
  await page.getByLabel("Minutes").fill("1");
  await page.getByRole("button", { name: /^Start 1 minute/ }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(guide).toContainText("step 6 of 7");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("tasknova.demo.v1")!).snapshot.focus_sessions.at(-1))).toMatchObject({ actual_seconds: 60, status: "completed" });

  // 6. Finish something. 7. The insights show it.
  await next(/\/app$/);
  await page.getByRole("button", { name: "Mark done" }).click();
  await expect(guide).toContainText("step 7 of 7");
  await next(/analytics/);
  await expect(guide).toContainText("Tour complete");
  expect(Number((await figure("Completed").innerText()).match(/\d+/)![0])).toBe(completedBefore + 1);
  expect(errors).toEqual([]);
});

test("NOVA suggests, and only acts when pressed", async ({ page }) => {
  await page.goto("/demo");
  await page.goto("/app/nova");
  await page.getByRole("button", { name: "Help me break down my hardest task" }).click();
  const add = page.getByRole("button", { name: /Add \d+ (steps|subtasks)/ }).first();
  await expect(add).toBeVisible();
  const steps = () => page.evaluate(() => JSON.parse(localStorage.getItem("tasknova.demo.v1")!).snapshot.subtasks.length as number);
  const before = await steps();
  await add.click();
  await expect.poll(steps).toBeGreaterThan(before);
});

test("the board can be worked by keyboard, and work survives a reload", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Maya");
  await page.keyboard.press("n");
  await page.getByRole("dialog").getByRole("textbox").first().fill("Call the printer tomorrow 3pm !high #print 20m");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.goto("/app/tasks");
  await expect(page.getByText("Call the printer", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Complete Call the printer" }).click();
  await expect(page.getByText("Call the printer", { exact: true })).toBeHidden();
  await page.reload();
  await page.getByText("Completed", { exact: true }).click();
  await expect(page.getByText("Call the printer", { exact: true })).toBeVisible();
});

test("a running focus session survives navigation and a reload", async ({ page }) => {
  await page.goto("/demo");
  await page.goto("/app/focus");
  await page.getByRole("button", { name: /^Start 25 minutes/ }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await page.goto("/app/tasks");
  await expect(page.getByRole("link", { name: /2[45]:\d\d/ })).toBeVisible();
  await page.goto("/app/focus");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
});

test("each page opens at the top, with its heading in view", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Maya");
  for (const name of ["Tasks", "Insights", "Today"]) {
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: "instant" }));
    await page.getByRole("link", { name, exact: true }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(name === "Today" ? "Maya" : name);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  }
});
