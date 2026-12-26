import { test } from "@playwright/test";
import { capture } from "./capture.ts";

test("table", async ({ page }) => {
  await page.goto(`/shot-${crypto.randomUUID().slice(0, 12)}`);
  await page.getByLabel("Your name").fill("Alice");
  await page.getByRole("button", { name: "Join" }).click();
  await page.getByRole("group", { name: "Your card" }).locator("visible=true").waitFor();
  await capture(page);
});
