import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "a long test passphrase";
const address = () => `person-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;

async function signUp(page: Page, name: string) {
  const email = address();
  await page.goto("/signup");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  return email;
}

test("sign up, set up, work, sign out and find it all again", async ({ page }) => {
  const email = await signUp(page, "Priya");
  await expect(page.getByLabel("What should we call you?")).toHaveValue("Priya");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page).toHaveURL(/\/app/);

  // A real account starts empty: no sample data, no invented figures.
  await page.goto("/app/analytics");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Insights");
  await expect(page.getByText("Launch Lumen")).toHaveCount(0);
  await page.goto("/app/tasks");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tasks");
  await expect(page.getByRole("button", { name: "New task" }).first()).toBeEnabled();
  await page.keyboard.press("n");
  await page.getByRole("dialog").getByRole("textbox").first().fill("Write the report");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Write the report", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("button", { name: /(Log|Sign) out/ }).or(page.getByRole("menuitem", { name: /(Log|Sign) out/ })).click();
  await expect(page).not.toHaveURL(/\/app/);
  await page.goto("/app/tasks");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Ftasks/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/app\/tasks/);
  await expect(page.getByText("Write the report", { exact: true })).toBeVisible();
});

test("two people never see each other's work", async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newContext(), browser.newContext()]);
  const [one, two] = [await a.newPage(), await b.newPage()];
  await Promise.all([signUp(one, "One"), signUp(two, "Two")]);
  const created = await one.request.post("/api/rpc", { data: { op: "createTask", input: { title: "Only for One" } } });
  const { id } = (await created.json()).data;
  expect((await two.request.post("/api/rpc", { data: { op: "completeTask", input: { id } } })).status()).toBe(404);
  expect((await (await two.request.get("/api/snapshot")).json()).tasks).toEqual([]);
  expect((await (await one.request.get("/api/snapshot")).json()).tasks).toMatchObject([{ title: "Only for One", status: "todo" }]);
  await Promise.all([a.close(), b.close()]);
});

test("an account can turn a goal into saved work without an AI key", async ({ page }) => {
  await signUp(page, "Sam");
  await page.getByRole("button", { name: "Skip setup" }).click();
  await expect(page).toHaveURL(/\/app/);
  await page.goto("/app/goals/new");
  await page.getByRole("textbox").first().fill("Learn Python in 30 days");
  await page.getByRole("button", { name: "Create a plan" }).click();
  await expect(page.getByText(/built-in template/)).toBeVisible();
  await page.getByRole("button", { name: /^Approve \d+ tasks/ }).click();
  await expect(page).toHaveURL(/\/app\/goals\/[0-9a-f-]{36}/);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Learn Python");
});

test("a new password can be requested, and expired links are explained", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("someone@example.test");
  await page.getByRole("button", { name: /reset|send|email/i }).click();
  await expect(page.getByRole("status").filter({ hasText: "Check your email" })).toBeVisible();
  await page.goto("/auth/callback?code=expired&next=//evil.test");
  await expect(page).toHaveURL(/\/login\?error=link/);
  await expect(page.getByText(/expired or was already used/)).toBeVisible();
});

test("work added on another device shows up on coming back to the tab", async ({ page }) => {
  await signUp(page, "Lee");
  await page.getByRole("button", { name: "Skip setup" }).click();
  await expect(page).toHaveURL(/\/app/);
  await page.goto("/app/tasks");
  await expect(page.getByRole("button", { name: "New task" }).first()).toBeEnabled();
  await page.waitForLoadState("networkidle");
  await page.request.post("/api/rpc", { data: { op: "createTask", input: { title: "Added on my phone" } } });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByText("Added on my phone", { exact: true })).toBeVisible();
});
