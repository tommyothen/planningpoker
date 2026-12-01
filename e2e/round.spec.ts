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

  // Only the host (Alice opened the room) runs the round.
  await expect(bob.getByText("Waiting for Alice to reveal").locator("visible=true")).toBeVisible();
  await expect(bob.getByRole("button", { name: /Reveal/ }).locator("visible=true")).toHaveCount(0);
  await page.getByRole("button", { name: /Reveal all/ }).locator("visible=true").click();
  for (const p of [page, bob]) {
    await expect(p.getByText("split vote").locator("visible=true")).toBeVisible();
    await expect(p.getByRole("group", { name: "How the votes fell" }).locator("visible=true")).toContainText("6.5");
    await expect(hand(p)).toHaveCount(0);
  }

  await page.getByRole("button", { name: "Next topic" }).locator("visible=true").click();
  await expect(hand(bob).getByRole("button", { name: "8", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(bob.getByRole("status", { name: "0 of 2 voted" }).locator("visible=true")).toBeVisible();
});

test("the host sets the topic and everyone else reads it", async ({ page, browser }) => {
  await page.goto(`/topic-${test.info().project.name}-${Date.now().toString(36)}`);
  await page.getByLabel("Your name").fill("Alice");
  await page.getByRole("button", { name: "Join" }).click();
  const bob = await join(browser, page.url(), "Bob");

  await page.getByLabel("Topic").fill("PROJ-142 Export rounds as CSV");
  await page.getByLabel("Topic").press("Enter");
  await expect(bob.getByRole("heading", { name: "PROJ-142 Export rounds as CSV" })).toBeVisible();
  await expect(bob.getByLabel("Topic")).toHaveCount(0);
});

test("stories are dealt in turn, and the record keeps their estimates", async ({ page, browser }) => {
  await page.goto(`/stories-${test.info().project.name}-${Date.now().toString(36)}`);
  await page.getByLabel("Your name").fill("Alice");
  await page.getByRole("button", { name: "Join" }).click();
  const bob = await join(browser, page.url(), "Bob");

  await page.getByRole("button", { name: "Stories", exact: true }).click();
  for (const title of ["PROJ-1 Sign in", "PROJ-2 Sign out"]) {
    await page.getByLabel("Add a story").fill(title);
    await page.getByLabel("Add a story").press("Enter");
  }
  await expect(bob.getByRole("heading", { name: "PROJ-1 Sign in" })).toBeVisible();
  await page.getByRole("button", { name: "Close stories" }).click();

  await hand(page).getByRole("button", { name: "5", exact: true }).click();
  await hand(bob).getByRole("button", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: /Reveal all/ }).locator("visible=true").click();
  await expect(bob.getByText("Waiting for Alice to move on").locator("visible=true")).toBeVisible();
  await expect(bob.getByRole("button", { name: /Next story|Re-vote/ }).locator("visible=true")).toHaveCount(0);

  await page.getByRole("button", { name: "Next story" }).locator("visible=true").click();
  await expect(bob.getByRole("heading", { name: "PROJ-2 Sign out" })).toBeVisible();
  await bob.getByRole("button", { name: "Stories", exact: true }).click();
  await expect(bob.getByRole("img", { name: "Estimated at 5" })).toBeVisible();

  await bob.goto(`${page.url()}/record`);
  await expect(bob.getByRole("listitem").filter({ hasText: "Sign in" })).toContainText("All 2 agreed");
});
