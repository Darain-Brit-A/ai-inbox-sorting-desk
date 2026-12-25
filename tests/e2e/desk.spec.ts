import { expect, test, type Page } from "@playwright/test";

async function openInbox(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the sample mailbox" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  const menu = page.getByRole("button", { name: "Open navigation" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("navigation", { name: "Mail" }).getByRole("button", { name: /^Inbox/ }).click();
  await expect(row(page, "Dinner on Saturday?")).toBeVisible();
}

const row = (page: Page, subject: string) => page.getByRole("region", { name: "Inbox" }).getByRole("button", { name: new RegExp(subject.replace("?", "\\?")) });

test("read, summarise, draft and save a reply", async ({ page }) => {
  await openInbox(page);
  await row(page, "Dinner on Saturday?").click();
  await page.getByRole("button", { name: "Summarise conversation" }).click();
  await expect(page.getByText("Picked out by keyword rules.")).toBeVisible();
  await page.getByRole("button", { name: "Draft reply" }).click();
  await expect(page.getByLabel("Reply text")).toHaveValue(/Hi Sam/);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/saved\. Nothing was sent\./)).toBeVisible();
});

test("change a category and restore the original", async ({ page }) => {
  await openInbox(page);
  await row(page, "Dinner on Saturday?").click();
  const work = page.getByRole("complementary", { name: "Insights" }).getByRole("button", { name: "Work" });
  await work.click();
  await expect(work).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Restore the original/ }).click();
  await expect(work).toHaveAttribute("aria-pressed", "false");
});

test("archive and undo", async ({ page }) => {
  await openInbox(page);
  await page.getByLabel("Select Dinner on Saturday?").check();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(row(page, "Dinner on Saturday?")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row(page, "Dinner on Saturday?")).toBeVisible();
});

test("ticking a conversation does not move the list", async ({ page }) => {
  await openInbox(page);
  // The list's own top edge: unaffected by how far it is scrolled.
  const list = page.getByRole("region", { name: "Inbox" }).getByRole("list");
  const before = await list.boundingBox();
  await page.getByLabel("Select Dinner on Saturday?").check();
  await expect(page.getByRole("toolbar", { name: "Actions for selected conversations" })).toBeInViewport();
  expect((await list.boundingBox())!.y).toBe(before!.y);
});

test("an added label shows on the conversation", async ({ page }) => {
  await openInbox(page);
  await page.getByLabel("Select Dinner on Saturday?").check();
  await page.getByLabel("Add a label to selected").selectOption({ label: "Clients" });
  await expect(row(page, "Dinner on Saturday?")).toContainText("Clients");
});

test("search and keyboard shortcuts", async ({ page, isMobile }) => {
  test.skip(isMobile, "needs a keyboard");
  await openInbox(page);
  await page.keyboard.press("/");
  await page.keyboard.type("invoice");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: /Results for/ }).getByRole("listitem")).toHaveCount(1);
  await page.locator("body").click({ position: { x: 5, y: 500 } });
  await page.keyboard.press("j");
  await expect(page.getByRole("article", { name: /Invoice INV-2291/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Choose a conversation to read it.")).toBeVisible();
});

test("the page runs under a strict script policy", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (m) => m.text().includes("Content Security Policy") && blocked.push(m.text()));
  const response = await page.goto("/");
  expect(response!.headers()["content-security-policy"]).toMatch(/script-src 'self' 'nonce-/);
  expect(response!.headers()["content-security-policy"]).not.toMatch(/script-src[^;]*unsafe-inline/);
  await openInbox(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", /light|dark/);
  expect(blocked).toEqual([]);
});

test("done clears a queue, and attachments are listed", async ({ page }) => {
  await openInbox(page);
  await row(page, "Contract renewal terms").click();
  await expect(page.getByRole("list", { name: "Attachments" })).toContainText("Renewal terms.pdf");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("button", { name: "Done. Bring back" })).toBeVisible();
  const back = page.getByRole("button", { name: "Back to the list" });
  if (await back.isVisible()) await back.click();
  await expect(row(page, "Contract renewal terms")).not.toContainText("Needs reply");
});

test("no sideways scrolling, and the theme choice persists", async ({ page }) => {
  await openInbox(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // The last top-bar button must be wholly on screen, not clipped.
  await expect(page.getByRole("button", { name: "Switch between light and dark mode" })).toBeInViewport({ ratio: 1 });
  const html = page.locator("html");
  const before = await html.getAttribute("data-theme");
  await page.getByRole("button", { name: "Switch between light and dark mode" }).click();
  await page.reload();
  await expect(html).not.toHaveAttribute("data-theme", before!);
});

test("renaming the label you are viewing renames the heading", async ({ page, isMobile }) => {
  test.skip(isMobile, "the sidebar is a drawer on a phone");
  await openInbox(page);
  await page.getByRole("button", { name: "Clients", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible();
  await page.getByRole("button", { name: "Rename Clients" }).click();
  await page.getByLabel("Label name").fill("Customers");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Customers" })).toBeVisible();
});
