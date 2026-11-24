import { expect, test, type Page } from '@playwright/test';

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}
async function open(page: Page, route: string) {
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Your orders', exact: true }).first()).toBeVisible();
}
async function trapped(page: Page, dialog: ReturnType<Page['getByRole']>) {
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  // Exercise wrapping in both directions, including long filter lists.
  for (const key of ['Shift+Tab', ...Array(35).fill('Tab')]) {
    await page.keyboard.press(key);
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
}

for (const route of ['/', '/shop', '/shop?aisle=decor', '/custom', '/collection', '/inspiration', '/projects', '/try', '/quote', '/checkout', '/account', '/account/reset', '/pay/mobile-audit-invalid', '/review/mobile-audit-invalid']) {
  test(`responsive customer route: ${route}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await open(page, route);
    for (const width of [320, 360, 390, 430, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await fits(page);
    }
    expect(errors).toEqual([]);
  });
}

test('shop filters contain focus, update results, and restore the opener', async ({ page }) => {
  await open(page, '/shop');
  const opener = page.getByRole('button', { name: /^Filters/ });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Filters', exact: true });
  await trapped(page, dialog);
  await dialog.getByLabel('Statement pieces', { exact: false }).check();
  await expect(page).toHaveURL(/cats=statement/);
  await dialog.getByRole('button', { name: /Show \d+ pieces?/ }).click();
  await expect(opener).toBeFocused();
  await expect(page.getByRole('button', { name: 'Remove Statement pieces' })).toBeVisible();
  await fits(page);
});

test('search remains readable at 320px and returns focus on dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await open(page, '/');
  const opener = page.getByRole('button', { name: 'Search the shop', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Search the shop', exact: true });
  await trapped(page, dialog);
  await page.getByRole('searchbox').fill('frame');
  await expect(dialog.locator('.sp-results li').first()).toBeVisible();
  expect(await dialog.evaluate(e => e.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('searchbox').fill('x'.repeat(100));
  await fits(page);
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('product, cart quantity and checkout work on a narrow phone without creating an order', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await open(page, '/shop');
  await page.locator('.card a[href^="/shop/"]').first().click();
  await expect(page.locator('.product')).toBeVisible();
  await fits(page);
  await page.locator('.product .buy button').first().click();
  const dialog = page.getByRole('dialog', { name: 'Your cart' });
  await trapped(page, dialog);
  const more = dialog.getByRole('button', { name: /^More / });
  await more.click();
  await expect(dialog.locator('.qty > span')).toHaveText('2');
  const target = await more.boundingBox();
  expect(target!.width).toBeGreaterThanOrEqual(44);
  expect(target!.height).toBeGreaterThanOrEqual(44);
  expect(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await dialog.getByRole('link', { name: 'Continue to checkout' }).click();
  await expect(page.locator('.ck-form')).toBeVisible();
  await page.getByRole('radio', { name: /Pick up at studio/ }).click();
  await fits(page);
  await page.getByRole('radio', { name: /Deliver to me/ }).click();
  await fits(page);
  const fields = await page.locator('.ck-form input:not([type=hidden]):not(.co-trap), .ck-form select').evaluateAll(elements => elements.filter(e => e.getClientRects().length).map(e => parseFloat(getComputedStyle(e).fontSize)));
  expect(fields.every(size => size >= 16)).toBe(true);
});

test('custom framing picture, size, finish, quantity and delivery fit a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await open(page, '/custom');
  await page.getByRole('button', { name: /Choose a picture/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose a picture' });
  await expect(dialog).toBeVisible();
  await dialog.locator('.pp-grid button').first().click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('.pp-picked')).toBeVisible();
  await page.getByRole('button', { name: 'Landscape', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Landscape', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.cf-colours button:not([data-off])').last().click();
  await fits(page);
  await expect(page.locator('.wa-float')).toBeHidden();
  await page.getByRole('button', { name: 'One more', exact: true }).click();
  await expect(page.locator('.cf-qty output')).toHaveText('2');
  await page.getByRole('button', { name: 'Checkout', exact: true }).click();
  await expect(page.locator('.cf-checkout')).toBeVisible();
  await page.getByRole('radio', { name: /Pick up at studio/ }).click();
  await fits(page);
});

test('account sheet fits a short viewport and restores focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 430 });
  await open(page, '/account');
  const opener = page.getByRole('button', { name: 'Sign in or create account' });
  await opener.click();
  await trapped(page, page.getByRole('dialog', { name: 'Sign in', exact: true }));
  await page.getByRole('button', { name: 'Create one' }).click();
  await expect(page.getByRole('dialog', { name: 'Create an account' })).toBeVisible();
  await fits(page);
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
});

test('landscape navigation scrolls to the last link within the screen', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await open(page, '/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const link = page.locator('#site-nav').getByRole('link', { name: 'See it on your wall' });
  await link.scrollIntoViewIfNeeded();
  const box = await link.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(375);
  await expect(page.locator('.wa-float')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#site-nav')).toBeHidden();
});

test('reduced motion and data saver avoid hero video downloads', async ({ page }) => {
  const videos: string[] = [];
  page.on('request', request => { if (/hero-.*\.mp4/.test(request.url())) videos.push(request.url()); });
  await open(page, '/');
  await expect(page.locator('.hc')).toHaveAttribute('data-running', 'false');
  expect(videos).toEqual([]);
  await page.goto('about:blank');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
  videos.length = 0;
  await open(page, '/');
  expect(videos).toEqual([]);
});

test('signed-in account and address form handle long customer details', async ({ page }) => {
  await page.route('**/api/account', route => route.fulfill({ json: { customer: { id: 'mobile-fixture', name: 'Amaka Mobile Audit', email: 'long-customer-address-for-layout@example.test', phone: '08031234567', area: 'Lagos' } } }));
  await page.route('**/api/cart', route => route.fulfill({ json: { lines: [] } }));
  await page.route('**/api/account/orders', route => route.fulfill({ json: { orders: [{ id: 'fixture', reference: 'TFS-MOBILE-EXAMPLE', status: 'in_production', payment: 'paid', area: 'Lagos', createdAt: '23 Nov 2026', dueDate: '', totalMinor: 12000000, paidMinor: 12000000, items: [{ slug: '', name: 'A large family portrait with a brushed gold frame', sizeLabel: '36 × 48 inches', finish: 'Brushed gold', qty: 2, unitMinor: 6000000 }] }] } }));
  await page.route('**/api/account/addresses', route => route.fulfill({ json: { addresses: [] } }));
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/account', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible();
  await fits(page);
  await page.getByRole('button', { name: /Add.*address/ }).click();
  await fits(page);
});

test('a populated customer quote fits narrow phones', async ({ page }) => {
  await page.route('**/api/quote', route => route.fulfill({ json: { quote: {
    revision: 1, design: null, shop: { name: 'The Frame Shop', whatsapp: '2348168572880' },
    reference: 'MOBILE-EXAMPLE', customerName: 'Amaka', area: 'Lagos', title: 'Frames for the guest rooms', rooms: 12,
    items: [{ productSlug: '', name: 'Large framed landscape artwork in brushed gold', sizeLabel: '36 × 48 inches', finish: 'Brushed gold', qty: 3, unitMinor: 8500000 }],
    deliveryMinor: 500000, depositPct: 100, leadDays: 7, validUntil: '2026-12-31', note: '', status: 'sent', orderReference: '',
  } } }));
  await page.goto('/quote#t=mobile-layout-fixture', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Frames for the guest rooms' })).toBeVisible();
  for (const width of [320, 390, 768]) { await page.setViewportSize({ width, height: 740 }); await fits(page); }
});

