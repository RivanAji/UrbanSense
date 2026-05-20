import { expect, test } from "@playwright/test";

test("loads the urban explorer and updates radius metrics", async ({ page }) => {
  await page.goto("/");
  const panel = page.getByLabel("Urban analysis panel");
  await expect(panel.getByText("UrbanSense")).toBeVisible();
  await expect(page.getByText("Pedestrian Shed")).toBeVisible();
  await expect(page.getByLabel("Interactive urban analysis map")).toBeVisible();
  await expect(panel.getByText("0.30 km").first()).toBeVisible();

  await page.getByLabel("Radius: Distance from the center in kilometers").fill("1.2");
  await expect(panel.getByText("1.20 km").first()).toBeVisible();
});
