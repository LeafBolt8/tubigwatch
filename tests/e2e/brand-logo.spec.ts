import { expect, test } from '@playwright/test';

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
  await expect(logo).toHaveAttribute('width', '2048');
  await expect(logo).toHaveAttribute('height', '512');

  // The image must actually load, not just exist in the DOM. naturalWidth is density-adjusted for
  // the srcset candidate, so compare the 4:1 ratio with a small tolerance for integer rounding.
  await expect
    .poll(() =>
      logo.evaluate((img) => {
        const el = img as HTMLImageElement;
        return (
          el.complete &&
          el.naturalWidth > 0 &&
          el.naturalHeight > 0 &&
          Math.abs(el.naturalWidth / el.naturalHeight - 4) < 0.1
        );
      }),
    )
    .toBe(true);
});

test('header logo fits a 320px screen without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/?source=fixtures');

  const logo = page.getByRole('heading', { level: 1, name: 'TubigWatch' }).locator('img');
  await expect(logo).toBeVisible();

  const box = await logo.boundingBox();
  expect(box).not.toBeNull();
  if (!box) throw new Error('no logo box');

  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  // Intrinsic ratio is 4:1 (2048x512); the rendered box must keep it, so there is no distortion.
  expect(Math.abs(box.width / box.height - 4)).toBeLessThan(0.05);

  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
});
