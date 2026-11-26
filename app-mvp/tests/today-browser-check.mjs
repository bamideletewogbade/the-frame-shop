import { chromium, expect } from '@playwright/test';
import nextEnv from '@next/env';
import { mkdir } from 'node:fs/promises';
nextEnv.loadEnvConfig(process.cwd(), true);
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
try {
 const context = await browser.newContext();
 const login = await context.request.post('http://localhost:3000/api/admin/session', { data: { passcode: process.env.ADMIN_PASSCODE } });
 if (!login.ok()) throw Error('Local sign-in failed');
 const page = await context.newPage();
 const errors = []; page.on('pageerror', error => errors.push(error.message));
 const order = (reference, daysLate) => ({ reference, customerName: 'Sample customer', dueDate: '2026-11-27', daysLate, totalMinor: 2500000 });
 let reviewFailure = false;
 const data = {
 month: { label: 'November 2026' }, sales: { current: { orders: 12, totalMinor: 72000000, averageMinor: 6000000 }, previous: { orders: 10, totalMinor: 60000000, averageMinor: 6000000 } },
 received: { current: { totalMinor: 60000000 }, previous: { totalMinor: 50000000 } }, spent: { current: { totalMinor: 20000000 } }, kept: { current: 40000000, previous: 30000000 },
 owed: { totalMinor: 12000000, orders: 3, oldestDays: 16 }, ageing: { totalMinor: 12000000, notYetDueMinor: 5000000, upToAWeekMinor: 3000000, upToAMonthMinor: 4000000, overAMonthMinor: 0 },
 weeks: Array.from({length:12}, (_,i)=>({start: new Date(Date.UTC(2026,8,7+i*7)).toISOString().slice(0,10), soldMinor: (i+1)*1000000, receivedMinor: (i+1)*800000, spentMinor: 200000, orders: i+1})),
 late: [order('TFS-LATE', 2)], dueSoon: [order('TFS-DUE-1',0),order('TFS-DUE-2',0)],
 waiting: [{id:'enquiry-1', name:'Sample enquiry', channel:'whatsapp', message:'Can you frame my graduation photo?', hours:5}],
 topProducts: [{slug:'oak',name:'Oak frame',qty:4,revenueMinor:15000000}], channels: [], conversion:{enquiries:4,ordered:2}
 };
 await page.route('**/api/admin/overview?*', route => route.fulfill({json:data}));
 await page.route('**/api/admin/reviews', route => route.fulfill({status: reviewFailure ? 503 : 200,json:reviewFailure ? {error:'Unavailable'} : {reviews:[{status:'pending'},{status:'pending'},{status:'approved'}]}}));
 await page.goto('http://localhost:3000/admin');
 await expect(page.getByRole('heading',{name:'Your next moves'})).toBeVisible();
 await expect(page.locator('.is-reviews strong')).toHaveText('2');
 await expect(page.getByRole('link',{name:/Orders due.*Open orders/})).toHaveAttribute('href','/admin/orders');
 await expect(page.getByRole('link',{name:/Customer enquiries.*Open enquiries/})).toHaveAttribute('href','/admin/enquiries');
 await expect(page.locator('#attention')).toHaveCount(0);
 await expect(page.getByText("Where this month's orders came from")).toHaveCount(0);
 await page.locator('.ov-breakdowns > summary').click();
 await expect(page.getByRole('heading',{name:'What sold this month'})).toBeVisible();
 await page.locator('.ov-breakdowns > summary').click();
 await mkdir('test-results',{recursive:true});
 for (const width of [320,390,768,1280]) {
  await page.setViewportSize({width,height:900});
  await page.evaluate(()=>scrollTo(0,0));
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error(`Overflow at ${width}`);
  await page.screenshot({path:`test-results/today-${width}.png`,fullPage:true});
 }
 reviewFailure=true;
 await page.getByRole('button',{name:'Refresh',exact:true}).click();
 await expect(page.getByText('Count unavailable · open Reviews to check')).toBeVisible();
 await expect(page.locator('.is-reviews strong')).toHaveText('—');
 reviewFailure=false; data.late=[]; data.dueSoon=[]; data.waiting=[];
 await page.getByRole('button',{name:'Refresh',exact:true}).click();
 await expect(page.locator('.ov-workday-item').first().locator('strong')).toHaveText('0');
 await expect(page.locator('.is-reviews strong')).toHaveText('2');
 if(errors.length) throw Error(errors.join('\n'));
 console.log('PASS: card destinations, hidden work list, review failures and recovery, empty counts, and 320/390/768/1280px layouts.');
} finally { await browser.close(); }
