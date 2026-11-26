import { expect, test } from '@playwright/test';
import nextEnv from '@next/env';
import { issue } from '../lib/session';
import { DEFAULT_SETTINGS, type Settings } from '../data/settings';
import type { CustomPricing } from '../data/custom-frame';

nextEnv.loadEnvConfig(process.cwd(), true);

// Every admin request is answered here, so nothing reaches the shop's database.
const zones = [
  { id: 'test-a', name: 'Test area A', places: 'Test A', feeMinor: 200_000, vanExtraMinor: 500_000, days: '2 days' },
  { id: 'test-b', name: 'Test area B', places: 'Test B', feeMinor: 400_000, vanExtraMinor: 600_000, days: '3 days' },
];
let settings: Settings;
let saved: CustomPricing | null;

test.beforeEach(async ({ context, page }) => {
  test.skip(!process.env.ADMIN_PASSCODE, 'Local admin credentials are required.');
  await context.addCookies([{ name: 'tfs_admin', value: await issue(), domain: 'localhost', path: '/' }]);
  settings = structuredClone({ ...DEFAULT_SETTINGS, zones });
  saved = null;
  await page.route('**/api/admin/**', async (route) => {
    const request = route.request();
    if (!request.url().includes('/api/admin/settings')) return route.fulfill({ json: { error: 'Not needed here' } });
    if (request.method() === 'PUT') {
      saved = (request.postDataJSON() as { value: CustomPricing }).value;
      settings = { ...settings, custom: saved };
    }
    return route.fulfill({ json: { settings, usage: null } });
  });
});

test('delivery methods: fees by area, a new method, assigning a size and saving', async ({ page }) => {
  await page.goto('/admin/framing-studio');
  await expect(page.getByRole('heading', { name: 'Delivery methods', exact: true })).toBeVisible();
  const card = (name: string) => page.getByRole('article', { name: `${name} delivery`, exact: true });
  await expect(card('Bike').locator('.sz-method-fee')).toHaveText('₦2,000');
  await expect(card('Van').locator('.sz-method-fee')).toHaveText('₦7,000');
  await expect(card('Car').locator('.sz-method-fee')).toHaveText('₦2,000');
  await page.getByLabel('Show fees for').selectOption('test-b');
  await expect(card('Van').locator('.sz-method-fee')).toHaveText('₦10,000');
  await page.getByLabel('Show fees for').selectOption('test-a');

  await page.getByRole('button', { name: 'Add delivery method', exact: true }).click();
  await page.getByLabel('Method name').fill('Test car');
  await page.getByLabel('Extra charge ₦').fill('3000');
  await expect(card('Test car').locator('.sz-method-fee')).toHaveText('₦5,000');

  await page.locator('.sz-piece').first().click();
  await page.locator('.sz-edit .sz-carrier-pick select').selectOption({ label: 'Test car' });
  await expect(card('Test car')).toContainText('1 size');
  await expect(page.getByRole('button', { name: 'Remove delivery method Test car', exact: true })).toBeDisabled();

  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${width}px`).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.sz-methods').screenshot({ path: 'test-results/framing-delivery-methods.png' });

  await page.getByRole('button', { name: 'Save studio settings', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  const created = saved!.deliveryMethods!.find((method) => method.name === 'Test car');
  expect(saved!.deliveryMethodsManaged).toBe(true);
  expect(created?.extraMinor).toBe(300_000);
  expect(saved!.sizes.filter((size) => size.carrier === created!.id)).toHaveLength(1);
});

test('a method with sizes cannot be removed; an unused one can', async ({ page }) => {
  await page.goto('/admin/framing-studio');
  const bike = page.getByRole('article', { name: 'Bike delivery', exact: true });
  await bike.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove delivery method Bike', exact: true })).toBeDisabled();
  const car = page.getByRole('article', { name: 'Car delivery', exact: true });
  await car.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Remove delivery method Car', exact: true }).click();
  await expect(car).toHaveCount(0);
});
