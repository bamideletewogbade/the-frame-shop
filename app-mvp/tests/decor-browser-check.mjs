import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await b.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:3000/shop?aisle=decor');
 await page.getByRole('heading',{name:'Ivory Wave Vase — Rounded',exact:true}).waitFor({timeout:30000});
 assert.equal(await page.locator('.sb-grid article.card').count(),4);
 for(const width of [320,390,768,1440]) { await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Overflow at ${width}`); }
 await page.setViewportSize({width:390,height:844});
 for(const img of await page.locator('.sb-grid article.card img').all()) { await img.scrollIntoViewIfNeeded(); await img.evaluate(i=>i.decode()); }
 await page.evaluate(()=>scrollTo(0,0));
 await page.screenshot({path:'test-results/decor-shop-mobile.png',fullPage:true});
 const images=await page.locator('.sb-grid article.card img').evaluateAll(imgs=>imgs.map(i=>({loaded:i.complete&&i.naturalWidth>0,url:i.src})));assert.ok(images.every(i=>i.loaded));
 await page.goto('http://localhost:3000/shop/black-gold-fluted-vase-set');
 await page.getByRole('heading',{name:'Black & Gold Fluted Vase Set',exact:true}).waitFor();
 assert.ok((await page.locator('main').innerText()).includes('₦75,000'));
 assert.ok((await page.locator('main').innerText()).includes('Set of two vases'));
 assert.equal(await page.locator('.buy').getByRole('link',{name:'See it on your wall',exact:true}).count(),0);
 await page.screenshot({path:'test-results/decor-vase-mobile.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);console.log('Four products visible; images loaded; set price verified; no false space preview; responsive widths 320/390/768/1440 pass.');
} finally {await b.close();}


