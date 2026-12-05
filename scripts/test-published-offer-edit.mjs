import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
const native=createRequire(import.meta.url),cache=new Map();
function load(file){if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);const source=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;new Function('require','module','exports',source)(name=>name.startsWith('.')?load(path.resolve(path.dirname(file),name+'.ts')):native(name),module,module.exports);return module.exports;}
const {editAllegroOffer,editOvokoOffer}=load(fileURLToPath(new URL('../lib/published-offer-edit.ts',import.meta.url)));
let row,writes,owns,seller,mode,deferred,readbacks;
function reset(){row={name:'Radio ABC123',sellingMode:{price:{amount:'100.00',currency:'PLN'}},description:{sections:[{items:[{type:'TEXT',content:'<p>Old description</p>'},{type:'IMAGE',url:'https://a.allegroimg.com/photo.jpg'}]}]},publication:{status:'ENDED'},stock:{available:0}};writes=[];owns=true;seller='555';mode='ok';deferred=null;readbacks=0;}
const remote=async(path,options)=>{
 if(path==='/me')return{id:seller};
 if(path.startsWith('/sale/offers?'))return{offers:owns?[{id:'1'}]:[]};
 assert.equal(path,'/sale/product-offers/1');
 if(options?.method==='PATCH'){const patch=JSON.parse(options.body);writes.push(patch);if(mode==='delayed')deferred=patch;else Object.assign(row,patch);if(mode==='lost')throw Error('lost');return{};}
 if(deferred&&++readbacks>1){Object.assign(row,deferred);deferred=null;}
 return structuredClone(row);
};
reset();let view=await editAllegroOffer(remote,{operation:'read',id:'1'},'owner');assert.equal(writes.length,0);
let result=await editAllegroOffer(remote,{operation:'save',id:'1',expected:view.revision,changes:{title:'Radio changed',description:'New description',price:'121.50'}},'owner');assert.equal(result.state,'done');assert.equal(writes.length,1);assert.equal(row.publication.status,'ENDED');assert.equal(row.stock.available,0);assert.ok(row.description.sections.flatMap(s=>s.items).some(i=>i.type==='IMAGE'));assert.deepEqual(Object.keys(writes[0]).sort(),['description','name','sellingMode']);
await assert.rejects(editAllegroOffer(remote,{operation:'save',id:'1',expected:view.revision,changes:{title:'Stale'}},'owner'),/zmienila/);
view=await editAllegroOffer(remote,{operation:'read',id:'1'},'owner');
await assert.rejects(editAllegroOffer(remote,{operation:'save',id:'1',expected:view.revision,changes:{title:'Other user'}},'different'),/zmienila/);
seller='666';await assert.rejects(editAllegroOffer(remote,{operation:'save',id:'1',expected:view.revision,changes:{title:'Other seller'}},'owner'),/zmienila/);
for(const changes of [{stock:'1'},{publication:'ACTIVE'},{price:'0'},{price:'-1'},{title:''},{images:'https://bad.test'}])await assert.rejects(editAllegroOffer(remote,{operation:'save',id:'1',expected:view.revision,changes},'owner'));
owns=false;await assert.rejects(editAllegroOffer(remote,{operation:'read',id:'1'},'owner'),/nie nalezy/);
reset();view=await editAllegroOffer(remote,{operation:'read',id:'1'},'owner');mode='lost';result=await editAllegroOffer(remote,{operation:'save',id:'1',expected:view.revision,changes:{price:'90'}},'owner');assert.equal(result.state,'uncertain');assert.equal(writes.length,1);
reset();view=await editAllegroOffer(remote,{operation:'read',id:'1'},'owner');mode='delayed';result=await editAllegroOffer(remote,{operation:'save',id:'1',expected:view.revision,changes:{price:'95'}},'owner');assert.equal(result.state,'done');assert.equal(writes.length,1,'Eventual readback never repeats PATCH');
reset();view=await editAllegroOffer(remote,{operation:'read',id:'1'},'owner');
result=await editAllegroOffer(remote,{operation:'save',id:'1',expected:view.revision,changes:{description:'**Pogrubione**\n- Punkt\n<script>alert(1)</script>',descriptionFormat:'markdown'}},'owner');
assert.equal(result.state,'done');assert.equal(writes.length,1);const formatted=row.description.sections[0].items[0].content;
assert.match(formatted,/<b>Pogrubione<\/b>/);assert.match(formatted,/<ul><li>Punkt<\/li><\/ul>/);assert.ok(!formatted.includes('<script>'));assert.ok(row.description.sections.flatMap(section=>section.items).some(item=>item.type==='IMAGE'));
view=await editAllegroOffer(remote,{operation:'read',id:'1'},'owner');
await assert.rejects(editAllegroOffer(remote,{operation:'save',id:'1',expected:view.revision,changes:{description:'x',descriptionFormat:'html'}},'owner'),/format opisu/);
const original=globalThis.fetch,credentials={username:'fixture',password:'private-password',user_token:'private-token'};
let part={id:'20',notes:'Old notes',price:'10.00',original_currency:'PLN',manufacturer_code:'ABC-123',status:'1',external_id:'tymo:555:1'},sent=[];
try{
 globalThis.fetch=async(url,options)=>{const form=Object.fromEntries(new URLSearchParams(options.body));assert.equal(form.username,'fixture');if(String(url).endsWith('/crm/updatePart')){sent.push(form);for(const [field,value]of Object.entries(form))if(['notes','price','manufacturer_code'].includes(field))part[field]=value;if(mode==='lost')throw Error('lost');}else assert.ok(String(url).endsWith('/get/part/20'));return Response.json({status_code:'R200',list:[[structuredClone(part)]]});};
 mode='ok';view=await editOvokoOffer(credentials,{operation:'read',id:'20'},'owner');assert.equal(sent.length,0);
 result=await editOvokoOffer(credentials,{operation:'save',id:'20',expected:view.revision,changes:{price:'12.50',description:'Changed notes',number:'ABC-123-X'}},'owner');assert.equal(result.state,'done');assert.equal(sent.length,1);assert.equal(sent[0].original_currency,'PLN');assert.ok(!('status'in sent[0]));assert.ok(!('external_id'in sent[0]));assert.ok(!('car_id'in sent[0]));assert.equal(part.status,'1');assert.equal(part.external_id,'tymo:555:1');
 view=await editOvokoOffer(credentials,{operation:'read',id:'20'},'owner');await assert.rejects(editOvokoOffer(credentials,{operation:'save',id:'20',expected:view.revision,changes:{price:'14'}},'other'),/zmienila/);
 part.original_currency='';view=await editOvokoOffer(credentials,{operation:'read',id:'20'},'owner');await assert.rejects(editOvokoOffer(credentials,{operation:'save',id:'20',expected:view.revision,changes:{price:'14'}},'owner'),/waluty/);assert.equal(sent.length,1);
 result=await editOvokoOffer(credentials,{operation:'save',id:'20',expected:view.revision,changes:{price:'14',currency:'PLN'}},'owner');assert.equal(result.state,'done');assert.equal(sent.at(-1).original_currency,'PLN');
 view=await editOvokoOffer(credentials,{operation:'read',id:'20'},'owner');
 mode='lost';result=await editOvokoOffer(credentials,{operation:'save',id:'20',expected:view.revision,changes:{description:'New notes'}},'owner');assert.equal(result.state,'uncertain');assert.equal(sent.length,3);
}finally{globalThis.fetch=original;}
console.log('Published editing: owned records, account-bound revisions, whitelist, prices/currencies, retained images, no stock/status/SKU/car writes, stale rejection and uncertain no-retry passed. All services mocked.');
