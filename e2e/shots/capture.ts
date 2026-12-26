import { test, type Page } from "@playwright/test";

export async function capture(page: Page) {
  const { title, project } = test.info();
  await page.screenshot({
    path: `shots/${title}-${project.name}.png`,
    animations: "disabled",
    caret: "hide",
    fullPage: true,
  });
}
