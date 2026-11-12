import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import ts from 'typescript';
function load(file,deps={}) { const exports={}; const js=ts.transpileModule(readFileSync(new URL(`../${file}`,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText; new Function('require','exports',js)(name=>{if(!(name in deps)) throw Error(name); return deps[name];},exports);return exports; }
const catalogue=load('data/catalogue.ts');
const products=load('lib/products.ts',{'@/lib/db':{},'@/data/catalogue':catalogue});
const raw={name:'Vase',categoryId:'vases',priceNaira:45000,dims:{width:'',height:''},image:'vase.jpg',previewable:false};
test('unmeasured decor remains editable without invented dimensions',()=>{const result=products.cleanInput(raw);assert.equal(result.ok,true);assert.deepEqual(result.value.dims,{width:0,height:0});assert.equal(result.value.sizeLabel,'Dimensions on request');assert.equal(result.value.previewable,false);});
test('frames and space previews still require real measurements',()=>{assert.equal(products.cleanInput({...raw,previewable:true}).ok,false);assert.equal(products.cleanInput({...raw,categoryId:catalogue.categories.find(c=>c.aisle==='frames').id}).ok,false);});
test('partial and invalid dimensions are rejected for decor',()=>{for(const dims of [{width:12,height:''},{width:-2,height:5},{width:500,height:2}])assert.equal(products.cleanInput({...raw,dims}).ok,false);});
const filters=load('data/shop-filters.ts',{'@/data/catalogue':catalogue});
test('unknown sizes stay out of size-filter results',()=>{const product={...raw,id:'vase',slug:'vase',brandId:'tfs',dims:{width:0,height:0},priceMinor:4500000,finish:'Ivory',sizeLabel:'One vase',blurb:'',status:'live'};assert.equal(filters.applyFilters([product],{...filters.NO_FILTERS,aisle:'decor'}).length,1);assert.equal(filters.applyFilters([product],{...filters.NO_FILTERS,size:['small']}).length,0);});
