import { test, expect } from "@playwright/test";

test("private quote workflow", async ({ page }) => {
  const resetResponse = await page.request.post("http://localhost:18787/test/e2e/reset");
  expect(resetResponse.ok()).toBe(true);

  await page.goto("/");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Enter" }).click();

  await page.getByLabel("Add quote").click();
  const editor = page.getByRole("dialog", { name: "Add quote" });
  await editor.locator("textarea").fill("A saved sentence earns its second life.");
  await editor.getByPlaceholder("Author").fill("Mira");
  await editor.getByPlaceholder("Source").fill("Journal");
  await editor.getByPlaceholder("Tags, separated by commas").fill("saving, reading");
  await editor.getByRole("button", { name: "Add", exact: true }).click();

  await expect(page.getByText("A saved sentence earns its second life.")).toBeVisible();
  await page.getByRole("button", { name: "Another" }).click();
  await page.getByRole("button", { name: "Sequential" }).click();
  await expect(page.getByText(/1 \/ \d+/)).toBeVisible();

  await page.getByLabel("Search library").click();
  await page.getByPlaceholder("Search quotes, authors, tags, sources...").fill("Mira");
  await page.getByText("Author: Mira").click();
  await expect(page.getByText("A saved sentence earns its second life.")).toBeVisible();
});
