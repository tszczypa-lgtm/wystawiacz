import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
const native=createRequire(import.meta.url),cache=new Map();
function load(file){if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);const source=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;new Function('require','module','exports',source)(name=>name.startsWith('.')?load(path.resolve(path.dirname(file),name+'.ts')):native(name),module,module.exports);return module.exports;}
const root=fileURLToPath(new URL('../lib/',import.meta.url)),{handleAllegroApi,sealConnection}=load(path.join(root,'allegro-api.ts')),{handleOvokoApi}=load(path.join(root,'ovoko-api.ts'));
const bytes=new Uint8Array(32).fill(5),key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
const env={ALLEGRO_ENCRYPTION_KEY:Buffer.from(bytes).toString('base64'),SUPABASE_SERVICE_ROLE_KEY:'fixture',BILLING_ENFORCED:'true'};
let owner='00000000-0000-4000-8000-000000000001',suspended=false,writes=[],a={name:'Radio',description:{sections:[]},sellingMode:{price:{amount:'100',currency:'PLN'}}},o={id:'20',notes:'Notes',price:'100',original_currency:'PLN',manufacturer_code:'ABC-123'};
const original=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
 const u=new URL(url),method=options.method||'GET';
 if(u.pathname==='/auth/v1/user')return Response.json({id:owner,email_confirmed_at:'2026-01-01'});
 if(u.pathname==='/rest/v1/customer_accounts')return Response.json([{owner_id:owner,suspended,company:{},access_mode:'free',free_until:null}]);
 if(u.pathname==='/rest/v1/account_admins')return Response.json([]);
 if(u.pathname==='/rest/v1/allegro_connections')return Response.json([{sealed:await sealConnection({accessToken:'fixture',expiresAt:Date.now()+3600000},key,owner)}]);
 if(u.pathname==='/rest/v1/ovoko_connections')return Response.json([{sealed:await sealConnection({username:'fixture',password:'private-password',user_token:'private-token'},key,`ovoko:v1:${owner}`)}]);
 if(u.pathname==='/me')return Response.json({id:'555'});
 if(u.pathname==='/sale/offers')return Response.json({offers:[{id:'1'}]});
 if(u.pathname==='/sale/product-offers/1'){if(method==='PATCH'){const patch=JSON.parse(options.body);writes.push({portal:'a',patch});Object.assign(a,patch);}return Response.json(a);}
 if(u.pathname==='/get/part/20')return Response.json({status_code:'R200',list:[[o]]});
 if(u.pathname==='/crm/updatePart'){const patch=Object.fromEntries(new URLSearchParams(options.body));writes.push({portal:'o',patch});o.notes=patch.notes||o.notes;return Response.json({status_code:'R200'});}
 throw Error('Unexpected fixture route '+u.pathname);
};
const request=(portal,body,headers={})=>new Request(`https://edit.test/api/${portal==='a'?'allegro/edit-offer':'ovoko/editor'}`,{method:'POST',headers:{Authorization:'Bearer fixture',Origin:'https://edit.test','Content-Type':'application/json',...headers},body:JSON.stringify(body)});
const call=(portal,body,headers)=> (portal==='a'?handleAllegroApi:handleOvokoApi)(request(portal,body,headers),env);
try{
 for(const portal of ['a','o']){
  const id=portal==='a'?'1':'20',read=await call(portal,{operation:'read',id});assert.equal(read.status,200,await read.clone().text());const view=await read.json();
  const bad=await call(portal,{operation:'save',id,expected:view.revision,changes:{status:'ACTIVE'}});assert.equal(bad.status,400);assert.equal(writes.length,portal==='a'?0:1);
  assert.equal((await call(portal,{operation:'read',id},{Origin:'https://evil.test'})).status,403);
  assert.equal((await call(portal,{operation:'read',id},{Authorization:''})).status,401);
  suspended=true;assert.equal((await call(portal,{operation:'read',id})).status,403);suspended=false;
  const saved=await call(portal,{operation:'save',id,expected:view.revision,changes:portal==='a'?{title:'New radio'}:{description:'New notes'}});assert.equal(saved.status,200,await saved.clone().text());assert.equal((await saved.json()).state,'done');
 }
 assert.equal(writes.length,2);assert.ok(!JSON.stringify(writes.find(row=>row.portal==='a')).includes('publication'));
 console.log('Published edit API: authenticated ordinary accounts, active-access checks, origin checks, field allowlists and isolated Allegro PATCH / Ovoko updatePart passed. No live services.');
}finally{globalThis.fetch=original;}
