import { expect, test, type Page } from '@playwright/test';

/**
 * Fixtures mode has no stored snapshot, so the source-health banner used to be invisible to every
 * test and to every browser. `?source=fixtures&health=degraded|unavailable` attaches a fixed health
 * map from the home page, which lets these tests see the real component in a real browser.
 */

const BANNER_TEXT = 'Some advisory feeds need attention';

function banner(page: Page) {
  return page.getByRole('status').filter({ hasText: BANNER_TEXT });
}

/**
 * The Vercel Analytics beacon only exists on Vercel, so a local `next start` answers 404 for
 * `/_vercel/insights/script.js`, and the browser logs a MIME-type error for it. Those two console
 * lines are the only ones skipped, by their own source URL; every other console error and every
 * uncaught page error still fails the test.
 */
const ANALYTICS_BEACON = '/_vercel/insights/';

/**
 * WebKit loses the Next.js RSC prefetch fetch that it starts just before a client-side navigation and
 * logs a handled fallback message. React still navigates, so the page and its assertions are fine.
 * Chromium does not log this line, so the exclusion stays WebKit-only and no other error is skipped.
 */
const WEBKIT_RSC_PREFETCH_FALLBACK =
  /^Failed to fetch RSC payload for .+\. Falling back to browser navigation\./;

function collectErrors(page: Page, browserName: string): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // The MIME refusal is reported against the page, so the resource is named in the text instead.
    if ((message.location().url ?? '').includes(ANALYTICS_BEACON)) return;
    if (message.text().includes(ANALYTICS_BEACON)) return;
    if (browserName === 'webkit' && WEBKIT_RSC_PREFETCH_FALLBACK.test(message.text())) return;
    errors.push(`${message.text()} (${message.location().url})`);
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

test('fixtures mode renders outages and no source-health banner', async ({ page, browserName }) => {
  const errors = collectErrors(page, browserName);

  await page.goto('/?source=fixtures');
  await expect(page.getByRole('heading', { level: 1, name: 'TubigWatch' })).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('degraded Maynilad shows the last confirmed time instead of an empty day', async ({
  page,
  browserName,
}) => {
  const errors = collectErrors(page, browserName);

  await page.goto('/?source=fixtures&health=degraded');

  const status = banner(page);
  await expect(status).toBeVisible();
  await expect(status).toContainText('Maynilad live updates are temporarily unreachable.');
  await expect(status).toContainText('Showing the last confirmed advisories from');
  await expect(status).toContainText('(Manila time)');
  await expect(status).toContainText('browser fetch returned 403');

  // The advisories themselves stay on screen: a degraded feed is not an empty dashboard.
  await expect(page.getByRole('article').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('unavailable Maynilad names the source still being shown', async ({ page }) => {
  await page.goto('/?source=fixtures&health=unavailable');

  const status = banner(page);
  await expect(status).toBeVisible();
  await expect(status).toContainText('Maynilad live advisories are currently unavailable.');
  await expect(status).toContainText('Showing Manila Water advisories only until the feed recovers.');

  // Headings must start at h1: the banner sits above the dashboard title and used to add an h2.
  const firstTags = await page.evaluate(() =>
    [...document.querySelectorAll('h1, h2, h3')].slice(0, 3).map((heading) => heading.tagName),
  );
  expect(firstTags[0]).toBe('H1');
});

test('the banner fits a 320px screen without horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/?source=fixtures&health=unavailable');

  await expect(banner(page)).toBeVisible();

  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
});

test('dashboard, cities, and map navigate cleanly with no console errors', async ({
  page,
  browserName,
}) => {
  const errors = collectErrors(page, browserName);

  await page.goto('/?source=fixtures');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'TubigWatch' })).toBeVisible();

  // The server HTML is interactive only after hydration, and WebKit drops a click that lands
  // before it. Retry the click until the URL reflects the navigation, as cities.spec.ts does.
  const nav = page.getByRole('navigation', { name: 'Primary' });
  const citiesTab = nav.getByRole('link', { name: 'Cities', exact: true });
  await expect(async () => {
    await citiesTab.click();
    await page.waitForURL((url) => url.pathname === '/cities', {
      waitUntil: 'commit',
      timeout: 2_000,
    });
  }).toPass({ timeout: 15_000 });
  // Live /cities waits for the Redis read (an offline override retries), so allow it to settle.
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/cities/i, {
    timeout: 20_000,
  });

  const dashboardTab = nav.getByRole('link', { name: 'Dashboard', exact: true });
  await expect(async () => {
    await dashboardTab.click();
    await page.waitForURL((url) => url.pathname === '/', {
      waitUntil: 'commit',
      timeout: 2_000,
    });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'TubigWatch' })).toBeVisible();
  // Wait for the dashboard body to settle before the next full navigation, or WebKit cancels
  // the pending client transition to `/` with "interrupted by another navigation".
  await expect(page.getByLabel('Search advisories')).toBeVisible({ timeout: 20_000 });

  await page.goto('/map?source=fixtures');
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(page.getByRole('main')).toBeVisible();

  expect(errors).toEqual([]);
});
