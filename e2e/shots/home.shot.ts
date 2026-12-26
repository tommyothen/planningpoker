import { test } from "@playwright/test";
import { capture } from "./capture.ts";

test("home", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New room" }).waitFor();
  await capture(page);
});
