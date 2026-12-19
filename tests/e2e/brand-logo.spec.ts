import { expect, test } from '@playwright/test';

// Post-trim IHDR dimensions of public/tubigwatch.png (ink bounding box plus 8px margin).
const LOGO_WIDTH = 1777;
const LOGO_HEIGHT = 372;
const LOGO_RATIO = LOGO_WIDTH / LOGO_HEIGHT;

// The top-left brand is the wordmark PNG, not raw text. The <h1> must still carry the accessible
// name "TubigWatch", so every heading assertion in smoke.spec.ts and source-health.spec.ts holds.
test('header renders the TubigWatch logo with one TubigWatch h1', async ({ page }) => {
  await page.goto('/?source=fixtures');

  const heading = page.getByRole('heading', { level: 1, name: 'TubigWatch' });
  await expect(heading).toBeVisible();
  await expect(page.locator('h1')).toHaveCount(1);

  const logo = heading.locator('img');
  await expect(logo).toHaveCount(1);
  await expect(logo).toHaveAttribute('src', /tubigwatch\.png/);
  await expect(logo).toHaveAttribute('alt', 'TubigWatch');
  await expect(logo).toHaveAttribute('width', String(LOGO_WIDTH));
  await expect(logo).toHaveAttribute('height', String(LOGO_HEIGHT));

  // The image must actually load, not just exist in the DOM. naturalWidth is density-adjusted for
  // the srcset candidate, so compare the trimmed ratio with a small tolerance for integer rounding.
  await expect
    .poll(async () => {
      const dims = await logo.evaluate((img) => {
        const el = img as HTMLImageElement;
        return el.complete ? { w: el.naturalWidth, h: el.naturalHeight } : null;
      });
      if (!dims || dims.w === 0 || dims.h === 0) return false;
      return Math.abs(dims.w / dims.h - LOGO_RATIO) < 0.1;
    })
    .toBe(true);
});

test('header logo renders at the compact header size in each project viewport', async ({ page }, testInfo) => {
  await page.goto('/?source=fixtures');

  const logo = page.getByRole('heading', { level: 1, name: 'TubigWatch' }).locator('img');
  await expect(logo).toBeVisible();

  const box = await logo.boundingBox();
  expect(box).not.toBeNull();
  if (!box) throw new Error('no logo box');

  testInfo.annotations.push({
    type: 'logo-box',
    description: `${testInfo.project.name}: ${box.width.toFixed(1)}x${box.height.toFixed(1)}`,
  });

  // Pass 13 compact header: the wordmark is 32-40px tall (about 150-190px wide).
  const minWidth = testInfo.project.name === 'Mobile Safari' ? 140 : 180;
  expect(box.width).toBeGreaterThanOrEqual(minWidth);
  expect(box.height).toBeLessThanOrEqual(44);
  expect(Math.abs(box.width / box.height - LOGO_RATIO)).toBeLessThan(0.05);

  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
});

test('header logo fits a 320px screen without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/?source=fixtures');

  const logo = page.getByRole('heading', { level: 1, name: 'TubigWatch' }).locator('img');
  await expect(logo).toBeVisible();

  const box = await logo.boundingBox();
  expect(box).not.toBeNull();
  if (!box) throw new Error('no logo box');

  // At 320px the compact logo is about 152px wide and must fit without clamping.
  expect(box.width).toBeGreaterThanOrEqual(140);
  expect(box.height).toBeLessThanOrEqual(40);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  // The trimmed intrinsic ratio must be kept, so the logo is not distorted.
  expect(Math.abs(box.width / box.height - LOGO_RATIO)).toBeLessThan(0.05);

  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
});
