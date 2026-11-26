import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
function settingsHarness(initialCustom) {
 const stored={custom:initialCustom};
 const cache=new Map();
 const db=()=>async (parts,...values)=>{
  if(parts.join('').includes('insert into shop_settings')) {stored[values[0]]=JSON.parse(values[1]);return [];}
  return Object.entries(stored).map(([key,value])=>({key,value}));
 };
 function load(file) {
  if(file==='lib/db.ts') return {db};
  if(cache.has(file)) return cache.get(file);
  const source=readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};cache.set(file,exports);
  new Function('require','exports',js)(name=>{if(name.startsWith('@/')) return load(name.slice(2)+'.ts');throw Error(name);},exports);
  return exports;
 }
 return {settings:load('lib/settings.ts'),stored};
}
test('legacy methods gain Car and saved removals and edits survive a fresh settings read',async()=>{
 const {settings,stored}=settingsHarness({mode:'table',sizes:[{id:'small',width:12,height:16,framedMinor:{black:100000},canvasMinor:0,carrier:'bike'}]});
 const before=await settings.getSettings();
 assert.deepEqual(before.custom.deliveryMethods.map(method=>method.name),['Bike','Van','Car']);
 assert.equal(before.custom.deliveryMethods.find(method=>method.id==='van').useVanRates,true);
 const changed={...before.custom,deliveryMethods:before.custom.deliveryMethods.filter(method=>method.id!=='car').map(method=>method.id==='bike'?{...method,name:'Motorbike',extraMinor:100000}:method)};
 await settings.saveSetting('custom',changed);
 const after=await settingsHarness(stored.custom).settings.getSettings();
 assert.equal(after.custom.deliveryMethods.some(method=>method.id==='car'),false);
 assert.equal(after.custom.deliveryMethods.find(method=>method.id==='bike').name,'Motorbike');
 assert.equal(after.custom.deliveryMethods.find(method=>method.id==='bike').extraMinor,100000);
 assert.equal(after.custom.sizes[0].carrier,'bike');
});
