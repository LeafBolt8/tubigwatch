import { expect, test, type Page } from '@playwright/test';

// The Pinned pill carries aria-pressed, so it is an auto-waiting hydration barrier: the flip can
// only happen once onClick is wired.
async function waitForHydration(page: Page) {
  const pinned = page.getByRole('button', { name: /^pinned$/i });

  // WebKit drops a click that lands before hydration, so retry until the state actually flips.
  await expect(async () => {
    await pinned.click();
    await expect(pinned).toHaveAttribute('aria-pressed', 'true', { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  await pinned.click();
  await expect(pinned).toHaveAttribute('aria-pressed', 'false');
}

async function pinQuezonCity(page: Page) {
  const pin = page.getByRole('button', { name: 'Pin Quezon City' });
  await expect(pin).toBeVisible();

  // A click that lands before hydration is lost, so retry until the strip appears.
  await expect(async () => {
    await pin.click();
    await expect(page.getByText(/in your pinned area/i)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

test('dashboard search folds diacritics in barangay names', async ({ page }) => {
  await page.goto('/?source=fixtures');
  await waitForHydration(page);

  const search = page.getByLabel('Search advisories');
  await expect(search).toBeVisible();

  await search.fill('nino');
  // Sto. Niño, Cainta is the only fixture row with an accented barangay name.
  await expect(page.getByRole('link', { name: /sto\. niño/i }).first()).toBeVisible();
  await expect(page.getByText(/no outages found/i)).toHaveCount(0);

  await search.fill('zzzzz');
  await expect(page.getByText(/no outages found/i)).toBeVisible();
});

test('pinned areas strip summarises the pins and toggles the Pinned filter', async ({ page }) => {
  await page.goto('/?source=fixtures');
  await pinQuezonCity(page);

  await expect(
    page.getByText('1 active or scheduled outage in your pinned areas'),
  ).toBeVisible();

  // The button label flips with the filter, so the pressed assertion uses the flipped label.
  await page.getByRole('button', { name: 'Show pinned only' }).click();
  await expect(page.getByRole('button', { name: 'Show all areas' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('link', { name: /quezon city/i }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /makati/i })).toHaveCount(0);
});

test('pinned strip stays inside a 320px viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/?source=fixtures');
  await pinQuezonCity(page);

  const strip = page.getByText('1 active or scheduled outage in your pinned areas');
  const box = await strip.boundingBox();
  expect(box).not.toBeNull();
  if (!box) throw new Error('no pinned strip');

  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
});
