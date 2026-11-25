import { test, expect } from '@playwright/test';
import nextEnv from '@next/env';
import { issue } from '../lib/session';
nextEnv.loadEnvConfig(process.cwd(), true);
const overview = {
 month: { label: 'November 2026' }, sales: { current: { orders: 4, totalMinor: 27660000 }, previous: { totalMinor: 0 } },
 received: { current: { totalMinor: 10000 } }, kept: { current: 9900 },
 owed: { totalMinor: 0, orders: 0, oldestDays: 0 }, ageing: { totalMinor: 0, notYetDueMinor: 0, upToAWeekMinor: 0, upToAMonthMinor: 0, overAMonthMinor: 0 },
 weeks: [], late: [{ id: 'a' }], newOrders: [{ id: 'a' }, { id: 'b' }], dueSoon: [{ id: 'c' }], waiting: [],
 handover: { ready: 2, out: 1 }, reviewsWaiting: 3, productsNeedingAttention: 2, topProducts: [], channels: [],
};
test.beforeEach(async ({ context }) => {
 test.skip(!process.env.ADMIN_PASSCODE, 'Local admin credentials required.');
 await context.addCookies([{ name: 'tfs_admin', value: await issue(), domain: 'localhost', path: '/' }]);
});
test('four work areas preserve urgency without counting orders twice', async ({ page }) => {
 await page.route('**/api/admin/overview**', r => r.fulfill({ json: overview }));
 await page.goto('/admin');
 const tiles = page.locator('.tw-tiles > a');
 await expect(tiles).toHaveCount(4);
 await expect(tiles.nth(0).locator('.tw-tile-value')).toHaveText('3');
 await expect(tiles.nth(0)).toContainText('1 late · 2 new · 1 due in 3 days');
 await expect(tiles.nth(2)).toHaveAttribute('href', '/admin/products?filter=attention');
 await expect(tiles.nth(3)).toContainText('Waiting for your approval');
 for (const width of [320, 390, 768, 1024, 1440]) {
  await page.setViewportSize({ width, height: 950 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if ([390,1440].includes(width)) await page.screenshot({ path: `test-results/needs-you-${width}.png` });
 }
});
test('all-clear cards stay visible and missing product data is not shown as zero', async ({ page }) => {
 let products: number | null = 0;
 await page.route('**/api/admin/overview**', r => r.fulfill({ json: { ...overview, late: [], newOrders: [], dueSoon: [], handover: { ready: 0, out: 0 }, reviewsWaiting: 0, productsNeedingAttention: products } }));
 await page.goto('/admin');
 await expect(page.locator('.tw-tile.is-quiet')).toHaveCount(4);
 await expect(page.locator('.tw-tile-value')).toHaveText(['0','0','0','0']);
 products = null;
 await page.getByRole('button', { name: 'Refresh figures' }).click();
 await expect(page.locator('.tw-tiles > a').nth(2)).toContainText('Count unavailable');
 await expect(page.locator('.tw-tiles > a').nth(2).locator('.tw-tile-value')).toHaveText('—');
});
