import { expect, test, type Page } from '@playwright/test';

const NAV_LABELS = ['Dashboard', 'Map', 'Cities'];

type Geometry = {
  headerTop: number;
  headerHeight: number;
  headerLeft: number;
  headerWidth: number;
  brandHeight: number;
  brandWidth: number;
  brandLinkHeight: number;
  brandCenterOffset: number;
  navCenterOffset: number;
};

async function measure(page: Page): Promise<Geometry> {
  // Next keeps a hidden streamed template in the DOM during the swap; measure only the visible one.
  const header = page.locator('[data-site-header]:visible');
  await expect(header).toBeVisible();
  const brand = header.locator('[data-site-brand-link]');
  await expect(brand).toBeVisible();
  const img = brand.locator('img');
  await expect(img).toBeVisible();

  const nav = header.getByRole('navigation', { name: 'Primary' });
  const headerBox = await header.boundingBox();
  const brandBox = await img.boundingBox();
  const linkBox = await brand.boundingBox();
  const navBox = await nav.boundingBox();
  if (!headerBox || !brandBox || !linkBox || !navBox) {
    throw new Error('missing header geometry');
  }

  const headerCenter = headerBox.y + headerBox.height / 2;
  return {
    headerTop: headerBox.y,
    headerHeight: headerBox.height,
    headerLeft: headerBox.x,
    headerWidth: headerBox.width,
    brandHeight: brandBox.height,
    brandWidth: brandBox.width,
    brandLinkHeight: linkBox.height,
    brandCenterOffset: Math.abs(brandBox.y + brandBox.height / 2 - headerCenter),
    navCenterOffset: Math.abs(navBox.y + navBox.height / 2 - headerCenter),
  };
}

async function assertHeader(page: Page, baseline: Geometry, activeLabel: string | null) {
  const header = page.locator('[data-site-header]:visible');
  // Pass 14: the subtitle under the logo was removed for cleaner vertical spacing.
  await expect(header).not.toContainText('Metro Manila water service advisories');
  await expect(header.locator('[data-site-brand] p')).toHaveCount(0);
  const navLinks = header.getByRole('navigation', { name: 'Primary' }).getByRole('link');
  await expect(navLinks).toHaveCount(NAV_LABELS.length);

  for (let i = 0; i < NAV_LABELS.length; i += 1) {
    await expect(navLinks.nth(i)).toHaveText(NAV_LABELS[i]!);
    const icon = navLinks.nth(i).locator('svg[aria-hidden="true"]');
    await expect(icon).toHaveCount(1);
    await expect(icon).toBeVisible();
    if (NAV_LABELS[i] === activeLabel) {
      await expect(navLinks.nth(i)).toHaveAttribute('aria-current', 'page');
    } else {
      await expect(navLinks.nth(i)).not.toHaveAttribute('aria-current', 'page');
    }
  }

  const current = await measure(page);
  expect(Math.abs(current.headerTop - baseline.headerTop)).toBeLessThanOrEqual(2);
  expect(Math.abs(current.headerHeight - baseline.headerHeight)).toBeLessThanOrEqual(2);
  expect(Math.abs(current.headerLeft - baseline.headerLeft)).toBeLessThanOrEqual(2);
  expect(Math.abs(current.headerWidth - baseline.headerWidth)).toBeLessThanOrEqual(2);
  expect(Math.abs(current.brandHeight - baseline.brandHeight)).toBeLessThanOrEqual(1);
  expect(Math.abs(current.brandWidth - baseline.brandWidth)).toBeLessThanOrEqual(1);
  expect(Math.abs(current.brandLinkHeight - baseline.brandLinkHeight)).toBeLessThanOrEqual(1);
  const viewport = page.viewportSize();
  if (viewport && viewport.width >= 640) {
    // On the single-row layout the logo sits vertically centered with the nav tabs.
    expect(current.brandCenterOffset).toBeLessThanOrEqual(2);
    expect(current.navCenterOffset).toBeLessThanOrEqual(2);
  }

  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
}

const ROUTES: Array<{ path: string; active: string | null; waitFor?: string }> = [
  { path: '/map?source=fixtures', active: 'Map', waitFor: '.leaflet-container' },
  { path: '/cities?source=fixtures', active: 'Cities' },
  { path: '/city/makati?source=fixtures', active: 'Cities' },
  { path: '/barangay/kalusugan-quezon-city?source=fixtures', active: 'Cities' },
  { path: '/privacy', active: null },
];

test('header and container geometry match the dashboard across every tab', async ({ page }) => {
  await page.goto('/?source=fixtures');
  await expect(page.getByRole('heading', { level: 1, name: 'TubigWatch' })).toBeVisible();
  const baseline = await measure(page);
  const viewport = page.viewportSize();
  if (viewport && viewport.width >= 1024) {
    // Compact desktop header: was 197px tall at y=64, 85.5px in Pass 13, now without subtitle.
    expect(baseline.headerHeight).toBeLessThanOrEqual(88);
    expect(baseline.headerTop + baseline.headerHeight).toBeLessThanOrEqual(112);
  }
  await assertHeader(page, baseline, 'Dashboard');

  for (const route of ROUTES) {
    await page.goto(route.path);
    if (route.waitFor) await expect(page.locator(route.waitFor)).toBeVisible();
    await expect(page.locator('[data-site-header]:visible')).toBeVisible();
    await assertHeader(page, baseline, route.active);
  }
});

test('nav tabs with icons fit without horizontal overflow at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/?source=fixtures');
  const header = page.locator('[data-site-header]:visible');
  await expect(header).toBeVisible();
  const navLinks = header.getByRole('navigation', { name: 'Primary' }).getByRole('link');
  await expect(navLinks).toHaveCount(NAV_LABELS.length);

  for (let i = 0; i < NAV_LABELS.length; i += 1) {
    const box = await navLinks.nth(i).boundingBox();
    if (!box) throw new Error(`missing nav box for ${NAV_LABELS[i]}`);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }

  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
});
