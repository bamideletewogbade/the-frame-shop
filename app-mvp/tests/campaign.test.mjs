import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
const load = (file, deps = {}) => {
 const exports = {};
 const source = ts.transpileModule(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
 new Function('require','exports',source)(name => { if (!(name in deps)) throw Error(name); return deps[name]; },exports);
 return exports;
};
const c = load('data/campaign.ts');
const campaign = { ...c.DEFAULT_CAMPAIGN, enabled:true, endsAt:'2026-11-30T23:59' };
test('disabled campaigns stay off regardless of dates', () => assert.equal(c.campaignPhase({...campaign,enabled:false}, Infinity),'off'));
test('Lagos announcement, launch and end boundaries are exact', () => {
 const announce=c.campaignTime(campaign.announceAt), start=c.campaignTime(campaign.startsAt), end=c.campaignTime(campaign.endsAt);
 assert.equal(new Date(start).toISOString(),'2026-11-16T08:00:00.000Z');
 for (const [now,phase] of [[announce-1,'scheduled'],[announce,'teaser'],[start-1,'teaser'],[start,'live'],[end-1,'live'],[end,'ended']]) assert.equal(c.campaignPhase(campaign,now),phase);
 assert.equal(c.campaignPhase({...campaign,endsAt:''},end+1),'live');
});
test('bad dates and reversed schedules are rejected', () => {
 for (const patch of [{ startsAt:'2026-02-30T12:00' },{ startsAt:'2026-11-12T24:00' },{ announceAt:'2026-11-17T12:00' },{ endsAt:campaign.startsAt }]) assert.ok(c.campaignError({...campaign,...patch}));
 assert.equal(c.campaignError(campaign),null);
});
test('unsafe poster URLs are rejected and IDs deduplicated', () => {
 assert.ok(c.campaignError({...campaign,image:'javascript:alert(1)'}));
 assert.ok(c.campaignError({...campaign,image:'poster.jpg',imageAlt:''}));
 assert.equal(c.cleanCampaign({...campaign,image:'https://example.com/a.jpg'}).image,'');
 assert.deepEqual(c.cleanCampaign({...campaign,productIds:['p-1','p-1',null,'<script>','p-2']}).productIds,['p-1','p-2']);
});
test('admin settings rejects invalid campaign before writing and saves valid group', async () => {
 const writes=[];
 const api=load('app/api/admin/settings/route.ts', {
 '@/lib/db':{dbError:()=>({status:500,message:'Failed'})}, '@/data/campaign':c, '@/data/custom-frame':{deliveryMethodsProblem:()=>''},
 '@/lib/settings':{saveSetting:async(key,value)=>{writes.push({key,value});return {campaign:value};},getSettings:async()=>({campaign})},
 '@/lib/ai-log':{aiUsage:async()=>null}, '@/lib/openrouter':{PRIMARY_MODEL:'test'}, '@/lib/bachs':{bachsConfigured:()=>false,bachsMode:()=>'test'}
 });
 const put=value=>api.PUT(new Request('http://localhost/api/admin/settings',{method:'PUT',body:JSON.stringify({key:'campaign',value})}));
 assert.equal((await put({...campaign,endsAt:'2026-01-01T00:00'})).status,400);
 assert.equal(writes.length,0);
 const response=await put(campaign);assert.equal(response.status,200);assert.equal(writes[0].key,'campaign');
 assert.deepEqual((await response.json()).settings.campaign,campaign);
});
test('calendar is hidden for disabled campaigns and uses UTC launch time', async () => {
 let current={...campaign,announceAt:'2000-01-01T00:00',startsAt:'2099-11-16T09:00',endsAt:''};
 const api=load('app/api/campaign/calendar/route.ts',{'@/lib/settings':{getSettings:async()=>({campaign:current})},'@/data/campaign':c});
 let response=await api.GET();assert.equal(response.status,200);assert.match(await response.text(),/DTSTART:20991116T080000Z/);
 current={...current,enabled:false};assert.equal((await api.GET()).status,404);
});

