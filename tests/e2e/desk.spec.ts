import { expect, test, type Page } from "@playwright/test";

let problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => { if (new URL(r.url()).origin !== "http://localhost:4207") problems.push(`outside request ${r.url()}`); });
  await page.goto("/");
});
test.afterEach(() => expect(problems).toEqual([]));

const refundLimit = (page: Page) => page.getByLabel("Refunds per customer, per night, in dollars");

test("shows the night, labeled as a replay of demo data", async ({ page }) => {
  await expect(page.getByText("Replay of a recorded run").first()).toBeVisible();
  await expect(page.getByText("Demo data").first()).toBeVisible();
  const desk = await page.getByTestId("desk-case").count();
  const handled = await page.getByTestId("handled-case").count();
  expect(desk + handled).toBe(30);
  await expect(page.getByRole("heading", { name: `Needs you (${desk})` })).toBeVisible();
});

test("opens a handled case and shows its reason", async ({ page }) => {
  const first = page.getByTestId("handled-case").first();
  await first.locator("summary").first().click();
  await expect(first.getByRole("heading", { name: /reason|Why it is here/ })).toBeVisible();
});

test("every case on the desk explains itself", async ({ page }) => {
  for (const card of await page.getByTestId("desk-case").all()) {
    await expect(card.getByRole("heading", { name: /reason|Why it is here/ })).toHaveCount(1);
  }
});

test("blocked cases have no approve button", async ({ page }) => {
  const blocked = page.getByTestId("desk-case").filter({ has: page.locator(".stamp", { hasText: "Blocked" }) });
  await expect(blocked.getByRole("button", { name: /Approve/ })).toHaveCount(0);
});

test("approving changes only this screen and resets on reload", async ({ page }) => {
  const card = page.getByTestId("desk-case").filter({ has: page.getByRole("button", { name: "Approve" }) }).first();
  const id = await card.getAttribute("id");
  const same = page.locator(`#${id}`);
  await same.getByRole("button", { name: "Approve" }).focus();
  await page.keyboard.press("Enter");
  await expect(same.getByRole("status")).toContainText("Nothing was sent");
  await expect(same.getByRole("button", { name: "Undo" })).toBeFocused();
  await page.reload();
  await expect(page.getByText("on this screen only")).toHaveCount(0);
});

test("a changed limit moves a case, names the limit, and reset restores the desk", async ({ page }) => {
  const before = await page.getByTestId("desk-case").count();
  await refundLimit(page).fill("1");
  await expect(page.getByTestId("moves")).toContainText("moved onto your desk. Limit responsible: L1.");
  expect(await page.getByTestId("desk-case").count()).toBeGreaterThan(before);
  await page.getByRole("button", { name: "Reset limits" }).click();
  await expect(page.getByTestId("moves")).toHaveText("No case has moved.");
  await expect(page.getByTestId("desk-case")).toHaveCount(before);
  await expect(refundLimit(page)).toHaveValue("50");
});

test("typing a limit keeps focus after a choice on a case", async ({ page }) => {
  await page.getByTestId("desk-case").first().getByRole("button", { name: "Reject" }).click();
  await refundLimit(page).click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("15", { delay: 50 });
  await expect(refundLimit(page)).toBeFocused();
  await expect(refundLimit(page)).toHaveValue("15");
});

test("works with the keyboard only, with visible focus", async ({ page }) => {
  await page.keyboard.press("Tab");
  const focused = page.locator(":focus");
  await expect(focused).toHaveText("Briefing");
  expect(await focused.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  await refundLimit(page).focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("1");
  await expect(page.getByTestId("moves")).toContainText("L1");
  await page.getByRole("button", { name: "Reset limits" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("moves")).toHaveText("No case has moved.");
  const summary = page.getByTestId("handled-case").first().locator("summary").first();
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("handled-case").first()).toHaveAttribute("open", "");
});

for (const width of [375, 1280]) {
  test(`has no sideways scroll at ${width} px, even with cases open`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.locator("details").evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(extra).toBeLessThanOrEqual(0);
  });
}
