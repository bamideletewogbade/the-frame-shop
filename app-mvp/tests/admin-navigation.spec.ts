import { expect, test } from '@playwright/test';
import nextEnv from '@next/env';
import { issue } from '../lib/session';

nextEnv.loadEnvConfig(process.cwd(), true);
test.beforeEach(async ({ context, page }) => {
  test.skip(!process.env.ADMIN_PASSCODE, 'Local admin credentials are required.');
  await context.addCookies([{ name: 'tfs_admin', value: await issue(), domain: 'localhost', path: '/' }]);
  // The navigation checks do not need production business data.
  await page.route('**/api/admin/**', route => route.fulfill({ json: { error: 'Navigation preview' } }));
});

test('desktop sidebar is a rail that opens over the page on hover and focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin');
  const side = page.locator('.ad-side');
  const main = page.locator('.ad-main');
  await page.mouse.move(900, 400);
  await expect.poll(async () => (await side.boundingBox())!.width).toBe(76);
  const mainLeft = (await main.boundingBox())!.x;
  await side.hover();
  await expect.poll(async () => (await side.boundingBox())!.width).toBe(264);
  // Opens over the workspace; the workspace does not move.
  expect((await main.boundingBox())!.x).toBe(mainLeft);
  await page.mouse.move(900, 400);
  await expect.poll(async () => (await side.boundingBox())!.width).toBe(76);
  // Keyboard users get the labels too.
  await page.getByRole('link', { name: 'Orders' }).first().focus();
  await expect.poll(async () => (await side.boundingBox())!.width).toBe(264);
  await page.screenshot({ path: 'test-results/admin-desktop.png' });
});

test('mobile drawer preserves position, contains focus and resets across breakpoints', async ({ page }) => {
  await page.goto('/admin');
  // Provide a long workspace even when the overview API is unavailable.
  await page.locator('main').evaluate(el => el.style.minHeight = '1800px');
  await page.evaluate(() => window.scrollTo(0, 500));
  const more = page.getByRole('button', { name: 'More', exact: true });
  await more.click();
  const drawer = page.getByRole('dialog', { name: 'Primary navigation' });
  await expect(drawer).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close menu' })).toBeFocused();
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    expect(await drawer.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(500);
  expect(await page.evaluate(() => document.body.style.position)).toBe('');
  for (const width of [320, 390, 768, 900]) {
    await page.setViewportSize({ width, height: 740 });
    await more.click();
    await expect(drawer).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390) await page.screenshot({ path: 'test-results/admin-mobile-menu.png' });
    await page.locator('.ad-backdrop').click({ position: { x: width - 10, y: 100 } });
    await expect(more).toBeFocused();
  }
  await more.click();
  await page.setViewportSize({ width: 1200, height: 900 });
  await expect(page.locator('.ad')).toHaveAttribute('data-open', 'false');
  await expect(page.locator('.ad-top h1')).toBeFocused();
  expect(await page.evaluate(() => document.body.style.position)).toBe('');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.ad-side')).toBeHidden();
  await more.click();
  await page.getByRole('button', { name: 'Close menu' }).click();
  await expect(more).toBeFocused();
});

