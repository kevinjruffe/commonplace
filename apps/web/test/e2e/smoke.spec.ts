import { test, expect } from "@playwright/test";

test("private quote workflow", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Enter" }).click();

  await page.getByLabel("Add quote").click();
  await page.locator("textarea").fill("A saved sentence earns its second life.");
  await page.getByPlaceholder("Author").fill("Mira");
  await page.getByPlaceholder("Source").fill("Journal");
  await page.getByPlaceholder("Tags, separated by commas").fill("saving, reading");
  await page.getByRole("button", { name: "Add" }).click();

  await expect(page.getByText("A saved sentence earns its second life.")).toBeVisible();
  await page.getByRole("button", { name: "Another" }).click();
  await page.getByRole("button", { name: "Sequential" }).click();
  await expect(page.getByText(/1 \/ \d+/)).toBeVisible();

  await page.getByLabel("Open command search").click();
  await page.getByPlaceholder("Search quotes, authors, tags, sources...").fill("Mira");
  await page.getByText("Author: Mira").click();
  await expect(page.getByText("A saved sentence earns its second life.")).toBeVisible();
});
