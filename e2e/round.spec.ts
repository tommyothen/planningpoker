import { expect, test, type Browser, type Page } from "@playwright/test";

/** Opens a room in a fresh browser context and joins it under `name`. */
async function join(browser: Browser, url: string, name: string): Promise<Page> {
  const page = await (await browser.newContext({ ...test.info().project.use })).newPage();
  await page.goto(url);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join" }).click();
  return page;
}

/** The visible hand: the table and the phone layout each render one. */
const hand = (page: Page) => page.getByRole("group", { name: "Your card" }).locator("visible=true");

test("two players vote, reveal and start a new round", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New room" }).click();
  await expect(page).toHaveURL(/\/[a-z2-9]{6}$/);
  await page.getByLabel("Your name").fill("Alice");
  await page.getByRole("button", { name: "Join" }).click();

  const bob = await join(browser, page.url(), "Bob");
  await expect(page.getByText("Bob").locator("visible=true").first()).toBeVisible();

  await hand(page).getByRole("button", { name: "5", exact: true }).click();
  await hand(bob).getByRole("button", { name: "8", exact: true }).click();
  await expect(bob.getByText("You picked").locator("visible=true")).toBeVisible();
  await expect(page.getByRole("status", { name: "2 of 2 voted" }).locator("visible=true")).toBeVisible();

  await bob.getByRole("button", { name: /Reveal all/ }).locator("visible=true").click();
  for (const p of [page, bob]) {
    await expect(p.getByText("split vote").locator("visible=true")).toBeVisible();
    await expect(p.getByRole("group", { name: "How the votes fell" }).locator("visible=true")).toContainText("6.5");
    await expect(hand(p)).toHaveCount(0);
  }

  await page.getByRole("button", { name: "Next topic" }).locator("visible=true").click();
  await expect(hand(bob).getByRole("button", { name: "8", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(bob.getByRole("status", { name: "0 of 2 voted" }).locator("visible=true")).toBeVisible();
});

test("the topic is shared", async ({ page, browser }) => {
  await page.goto(`/topic-${test.info().project.name}-${Date.now().toString(36)}`);
  await page.getByLabel("Your name").fill("Alice");
  await page.getByRole("button", { name: "Join" }).click();
  const bob = await join(browser, page.url(), "Bob");

  await page.getByLabel("Topic").fill("PROJ-142 Export rounds as CSV");
  await page.getByLabel("Topic").press("Enter");
  await expect(bob.getByLabel("Topic")).toHaveValue("PROJ-142 Export rounds as CSV");
});
