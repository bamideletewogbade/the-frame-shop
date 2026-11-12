import { chromium } from '@playwright/test';
import nextEnv from '@next/env';
const { loadEnvConfig } = nextEnv;
// Read real settings and authentication; intercept all campaign writes so QA cannot publish a promotion.
loadEnvConfig(process.cwd(),true);
const browser=await chromium.launch({headless:true,channel:'chrome'});
const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1});
const page=await context.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.stack));
await page.goto('http://localhost:3000/inspiration',{waitUntil:'domcontentloaded',timeout:60000});
await page.getByRole('heading',{name:'A home that feels like you.'}).waitFor({timeout:30000});
await page.screenshot({path:'test-results/inspiration-mobile.png',fullPage:true});
if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('Inspiration overflows');
const unauth=await context.request.put('http://localhost:3000/api/admin/settings',{data:{key:'campaign',value:{}}});
if(unauth.status()!==401) throw Error(`Admin guard returned ${unauth.status()}`);
const login=await context.request.post('http://localhost:3000/api/admin/session',{data:{passcode:process.env.ADMIN_PASSCODE}});
if(!login.ok()) throw Error('Local admin sign-in failed');
const settingsResponse=await context.request.get('http://localhost:3000/api/admin/settings?usage=0');
if(!settingsResponse.ok()) throw Error('Settings read failed');
const settings=await settingsResponse.json();
let saved=settings.settings.campaign;
await page.route('**/api/admin/settings?usage=0',route=>route.fulfill({json:{settings:{...settings.settings,campaign:saved}}}));
await page.route('**/api/admin/settings',async route=>{
 if(route.request().method()!=='PUT') return route.continue();
 const data=route.request().postDataJSON(); saved=data.value;
 await route.fulfill({json:{settings:{...settings.settings,campaign:saved}}});
});
await page.goto('http://localhost:3000/admin/campaigns',{waitUntil:'domcontentloaded',timeout:60000});
await page.getByLabel('Collection title',{exact:true}).waitFor({timeout:30000});
await page.getByLabel('Collection title',{exact:true}).fill('The November edit');
await page.locator('.campaign-product-row input[type=checkbox]').first().check();
await page.getByRole('button',{name:'Save campaign',exact:true}).click();
await page.getByText('Campaign saved.',{exact:false}).waitFor();
if(saved.title!=='The November edit' || !saved.productIds.length) throw Error('Campaign save payload missing title');
await page.screenshot({path:'test-results/campaign-admin-mobile.png',fullPage:true});
if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('Admin overflows');
await page.getByRole('button',{name:'At launch',exact:true}).click();
await page.getByRole('button',{name:'+ Add a new product',exact:true}).click();
await page.getByRole('button',{name:'Add a picture',exact:false}).waitFor();
await page.waitForTimeout(500);
await page.screenshot({path:'test-results/campaign-product-mobile.png'});
await page.getByRole('button',{name:'Close',exact:true}).click();
for (const width of [320,768,1440]) {
 await page.setViewportSize({width,height:900});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('Admin overflows at '+width);
}
await page.locator('.campaign-preview').screenshot({path:'test-results/campaign-preview-desktop.png'});
await page.goto('http://localhost:3000/inspiration',{waitUntil:'domcontentloaded'});
for (const width of [320,768,1440]) {
 await page.setViewportSize({width,height:900});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('Inspiration overflows at '+width);
}
console.log(JSON.stringify({settingsRead:settingsResponse.status(),unauthorizedWrite:unauth.status(),mobileOverflow:false,savePayloadVerified:true,errors}));
await browser.close();
if(errors.length) throw Error(JSON.stringify(errors));





