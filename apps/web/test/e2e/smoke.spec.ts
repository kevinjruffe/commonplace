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

test("search results scroll within a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 700 });
  await page.route("**/search?**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      json: {
        quotes: Array.from({ length: 30 }, (_, index) => ({
          id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
          text: `Search result ${index + 1}`,
          author: null,
          source: null,
          tags: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        })),
        authors: [],
        sources: [],
        tags: [],
      },
    });
  });

  await page.goto("/");
  await page.getByLabel("Email").fill("reader@example.com");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Enter" }).click();
  await page.getByLabel("Search library").click();
  await page.getByPlaceholder("Search quotes, authors, tags, sources...").fill("Search result");

  const results = page.locator(".command");
  await expect(page.getByText("Search result 30")).toBeAttached();
  const dimensions = await results.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight);

  await results.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(page.getByText("Search result 30")).toBeVisible();
});
