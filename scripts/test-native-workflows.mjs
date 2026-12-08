import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { crc32 as nativeCrc32 } from 'node:zlib';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url)),native=createRequire(import.meta.url),cache=new Map();
function load(file){
  if(cache.has(file))return cache.get(file).exports;
  const module={exports:{}};cache.set(file,module);
  const source=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  new Function('require','module','exports',source)(name=>name.startsWith('.')?load(path.resolve(path.dirname(file),name+'.ts')):native(name),module,module.exports);return module.exports;
}
const mod=name=>load(path.join(root,'mobile/src/'+name+'.ts'));
const {newCapture,manifest,preparePhoto}=mod('capture'),{createRepository,pairStore,syncDraft,claimDraft}=mod('store'),{remoteCapture}=mod('remote-capture');
const {createAuth,createApi,fetchJson,ApiError,APP_ORIGIN}=mod('api');
const {combineInventory,emptyCombinedSnapshot}=mod('combined-inventory');
const {withdrawalPlan,executeWithdrawal,checkWithdrawal,withdrawalConfirmed}=mod('withdrawal');
const {createInventoryLoader}=mod('inventory-loader'),{writeZip,crc32}=mod('zip');
const {validateCapture}=load(path.join(root,'lib/mobile-capture.ts'));
const owner=randomUUID(),other=randomUUID(),capture=()=>newCapture(randomUUID(),randomUUID());
function memory(){const files=new Map();let failing=false;return{files,setFail:value=>{failing=value;},read:key=>files.get(key)??null,write:(key,text)=>{if(failing)throw Error('Disk full');files.set(key,text);},keys:()=>[...files.keys()]};}

// The original complete slot survives malformed or partially written alternates.
const disk=memory(),repo=createRepository(owner,disk),first=capture();repo.put(first);
disk.files.set(`session-${first.id}-0.json`,JSON.stringify({revision:999,value:{bad:true}}));
assert.equal(repo.get(first.id).capture.id,first.id);
disk.setFail(true);assert.throws(()=>repo.put({...first,name:'Unwritten'}),/Disk full/);assert.equal(repo.get(first.id).capture.name,first.name);disk.setFail(false);
repo.put({...first,name:'Changed'});assert.equal(repo.get(first.id).capture.name,'Changed');
assert.throws(()=>createRepository(other,disk).get(first.id),/Nie odczytano/,'One owner cannot open another owner files');
const corrupt=memory();corrupt.files.set('settings-0.json','bad');corrupt.files.set('settings-1.json','bad');assert.throws(()=>pairStore(corrupt).write('settings',{a:1},v=>v),/Nie odczytano/);assert.equal(corrupt.files.get('settings-0.json'),'bad');

// A failed migration claim remains recoverable only by the chosen account.
const unbound=createRepository('local',memory()),old=capture();unbound.put(old);const targetDisk=memory(),target=createRepository(owner,targetDisk);
targetDisk.setFail(true);assert.throws(()=>claimDraft(unbound,target,old.id),/Disk full/);assert.equal(unbound.list().length,0);assert.equal(unbound.list(owner).length,1);assert.equal(unbound.list(other).length,0);
assert.throws(()=>claimDraft(unbound,createRepository(other,memory()),old.id),/innego konta/);
targetDisk.setFail(false);assert.equal(claimDraft(unbound,target,old.id).owner,owner);assert.equal(target.list().length,1);assert.equal(unbound.list().length,0);

// Save/readback, optimistic conflict handling and edits made while a save is in flight.
const syncRepo=createRepository(owner,memory()),local=capture();syncRepo.put(local);let remote,revision=0,puts=0,editDuringSave=true;
const request=async(_path,options={})=>{
  if(options.method==='PUT'){
    puts++;const body=JSON.parse(options.body);assert.equal(body.revision,revision);remote=validateCapture(body.payload);revision++;
    if(editDuringSave){const changed=syncRepo.get(local.id).capture;syncRepo.put({...changed,parts:changed.parts.map(part=>({...part,comment:'Typed while saving'}))});editDuringSave=false;}
    return{owner,revision};
  }
  return{owner,revision,payload:remote};
};
let saved=await syncDraft(syncRepo,local.id,request);assert.equal(saved.dirty,true);assert.equal(saved.capture.parts[0].comment,'Typed while saving');assert.equal(saved.serverRevision,1);
saved=await syncDraft(syncRepo,local.id,request);assert.equal(saved.dirty,false);assert.equal(puts,2);assert.equal(saved.serverRevision,2);
let conflictCalls=[];
saved=await syncDraft(syncRepo,local.id,async(_path,options={})=>{conflictCalls.push(options.method||'GET');if(options.method==='PUT')throw new ApiError('conflict',409);return{owner,revision:2,payload:manifest(saved.capture)};});
assert.deepEqual(conflictCalls,['PUT','GET','GET']);assert.equal(saved.dirty,false);
await assert.rejects(syncDraft(syncRepo,local.id,async(_path,options={})=>{if(options.method==='PUT')throw new ApiError('conflict',409);return{owner,revision:3,payload:manifest({...saved.capture,name:'Changed remotely'})};}),/Konflikt/);
const current=syncRepo.get(local.id).capture;syncRepo.put({...current,name:'Pending'});
let reads=0;
await assert.rejects(syncDraft(syncRepo,local.id,async(_path,options={})=>{if(options.method==='PUT')return{owner,revision:3};reads++;throw Error('Offline readback');}),/Offline/);
assert.equal(syncRepo.get(local.id).serverRevision,3);assert.equal(syncRepo.get(local.id).dirty,true);assert.equal(reads,1);
await assert.rejects(syncDraft(syncRepo,local.id,async()=>({owner:other,revision:4})),/konta/);
await assert.rejects(syncDraft(unbound,old.id,async()=>{throw Error('Must not call network');}),/Zaloguj/);

// Remote metadata can be used without pretending the original image is on this phone.
const photoCapture=capture(),part=photoCapture.parts[0],bytes=Buffer.from('original photo');
part.photos.push(await preparePhoto(async()=>{}, {size:bytes.length,uri:'file:///original.jpg',digest:async()=>createHash('sha256').update(bytes).digest('hex')},part.id,randomUUID()));
part.audio={id:randomUUID(),mime:'audio/webm',size:5,sha256:createHash('sha256').update('audio').digest('hex')};
const wire=manifest(photoCapture),restored=remoteCapture(wire);
assert.equal(restored.parts[0].photos[0].uri,'');assert.deepEqual(manifest(restored),validateCapture(wire));assert.ok(manifest(restored).parts[0].audio,'An old voice recording association is never silently removed');
assert.equal(JSON.stringify(wire).includes('file:///'),false);assert.equal(JSON.stringify(wire).includes('inGallery'),false);

// Secure credentials: no password/access token persisted, refresh coalesced, identity pinned.
let vaultValue=null,authCalls=0,refreshCalls=0;
const vault={read:async()=>vaultValue,write:async value=>{vaultValue=value;}};
const authFetcher=async(url,options)=>{
  authCalls++;const body=JSON.parse(options.body);
  if(url.includes('refresh_token')){refreshCalls++;assert.equal(body.refresh_token,'refresh-fixture');await new Promise(resolve=>setTimeout(resolve,2));}
  return Response.json({user:{id:owner,email:'fixture@example.test'},access_token:'access-fixture',refresh_token:'refresh-fixture',expires_in:url.includes('password')?1:3600});
};
const auth=createAuth(vault,authFetcher);await auth.login('fixture@example.test','private-password-fixture');assert.deepEqual(Object.keys(vaultValue).sort(),['identity','refresh']);assert.equal(JSON.stringify(vaultValue).includes('password'),false);assert.equal(JSON.stringify(vaultValue).includes('access-fixture'),false);
await Promise.all([auth.getToken(owner),auth.getToken(owner)]);assert.equal(refreshCalls,1);
await assert.rejects(auth.getToken(other),/Zmieniono konto/);
let transmitted;
const api=createApi(auth,owner,async(url,options)=>{transmitted={url,options};return Response.json({owner});});
await api('/api/capture/session?id='+local.id,{method:'PUT',body:'{}'});assert.equal(transmitted.url.startsWith(APP_ORIGIN+'/api/capture/'),true);assert.equal(transmitted.options.headers.Origin,APP_ORIGIN);assert.equal(transmitted.options.headers.Authorization,'Bearer access-fixture');
await assert.rejects(api('https://evil.test'),/Niedozwolony/);
await assert.rejects(createApi(auth,owner,async()=>Response.json({owner:other}))('/api/capture/sessions'),/Konto zmienilo/);
const offlineAuth=createAuth(vault,async()=>{throw Error('Must not refresh during boot');});assert.equal((await offlineAuth.restore()).id,owner);
let release;const delayed=createAuth({read:async()=>null,write:async value=>{vaultValue=value;}},async()=>new Promise(resolve=>{release=()=>resolve(Response.json({user:{id:owner},access_token:'old',refresh_token:'old-refresh',expires_in:3600}));}));
const logging=delayed.login('fixture@example.test','secret');while(!release)await Promise.resolve();await delayed.logout();release();await assert.rejects(logging,/Konto zmienilo/);assert.equal(vaultValue,null);
await auth.logout();await assert.rejects(api('/api/capture/sessions'),/Zmieniono konto/);

// Rejected refresh credentials affect capture and inventory before either API is reached.
let recoveryVault={refresh:'expired-fixture',identity:{id:owner,email:'fixture@example.test'}},recoveryPayload=null,recoveryRevision=0,recoveryWrites=0,appRequests=0,offlineRefresh=false;
const recoveryAuth=createAuth({read:async()=>recoveryVault,write:async value=>{recoveryVault=value;}},async(url,options)=>{
  if(url.includes('grant_type=refresh_token')){
    if(offlineRefresh)throw Error('Network offline');
    return Response.json({error:'invalid_grant',error_description:'Refresh token invalid fixture'},{status:400});
  }
  return Response.json({user:{id:owner,email:'fixture@example.test'},access_token:'recovered-fixture',refresh_token:'new-refresh-fixture',expires_in:3600});
});
await recoveryAuth.restore();
const recoveryApi=createApi(recoveryAuth,owner,async(_url,options)=>{
  appRequests++;
  if(options.method==='PUT'){recoveryWrites++;const input=JSON.parse(options.body);assert.equal(input.revision,recoveryRevision);recoveryPayload=validateCapture(input.payload);recoveryRevision++;return Response.json({owner,revision:recoveryRevision});}
  return Response.json({owner,revision:recoveryRevision,payload:recoveryPayload});
});
const recoveryRepo=createRepository(owner,memory());recoveryRepo.put(photoCapture);
const intact=JSON.stringify(recoveryRepo.get(photoCapture.id));
for(const operation of [()=>syncDraft(recoveryRepo,photoCapture.id,recoveryApi),()=>recoveryApi('/api/allegro/inventory')]){
  await assert.rejects(operation,error=>error.code==='reauth_required'&&error.status===400&&/TO SAMO konto/.test(error.message));
}
assert.equal(appRequests,0);assert.equal(recoveryWrites,0);assert.equal(recoveryAuth.identity().id,owner);
assert.equal(JSON.stringify(recoveryRepo.get(photoCapture.id)),intact,'Refresh rejection cannot clear, reassign or mark the local session saved');
offlineRefresh=true;await assert.rejects(recoveryAuth.getToken(owner),/Network offline/);offlineRefresh=false;
await recoveryAuth.login('fixture@example.test','fixture-password');
const recovered=await syncDraft(recoveryRepo,photoCapture.id,recoveryApi);
assert.equal(recovered.dirty,false);assert.equal(recoveryWrites,1);assert.equal(recovered.capture.parts[0].photos[0].uri,photoCapture.parts[0].photos[0].uri);
assert.deepEqual(manifest(recovered.capture),validateCapture(recoveryPayload),'Explicit same-owner sign-in uploads the preserved original split and comments');
for(const [body,expected] of [
  [{error:'invalid_grant',error_description:'Invalid login credentials'},/Nieprawidlowy e-mail lub haslo/],
  [{code:400,error_code:'invalid_credentials',msg:'Invalid login credentials'},/Nieprawidlowy e-mail lub haslo/],
  [{error_code:'email_not_confirmed'},/Potwierdz adres e-mail/],
  [{error_code:'over_request_rate_limit'},/Za duzo prob/],
  [{error_code:'captcha_failed'},/CAPTCHA/],
  [{error_code:'unknown_case',error_description:'private token value'},/kod unknown_case/],
]){
  await assert.rejects(fetchJson('https://wgshalvkjfefavnbccil.supabase.co/auth/v1/token?grant_type=password',{},async()=>Response.json(body,{status:400})),error=>expected.test(error.message)&&!error.message.includes('private token value'));
}

// Withdrawal expands groups exactly like desktop and never replays an uncertain execute.
const snapshot=emptyCombinedSnapshot();snapshot.sellerId='9';snapshot.statuses={'1':'Na stanie'};snapshot.allegroComplete=snapshot.ovokoComplete=true;
snapshot.allegro=[{id:'100',name:'Modul 5Q0 test',image:'',externalId:'5Q0',status:'ACTIVE',stock:1,shippingRateId:null,price:{amount:'100',currency:'PLN'}}];
snapshot.ovoko=[{id:'1',name:'Modul',externalId:'tymo:9:100',status:'1'}];
const rows=combineInventory(snapshot),plan=withdrawalPlan(rows,'both',randomUUID,[]);assert.deepEqual(plan[0].targets,['allegro','ovoko']);
let latest=plan[0],calls=[];
const operationApi=async(_path,options)=>{const body=JSON.parse(options.body);calls.push(body.operation);assert.equal(latest.phase,body.operation==='prepare'?'preparing':'executing');if(body.operation==='execute')throw Error('Lost execute response');return{id:latest.id,kind:'withdraw',state:'prepared',closed:true,allegro:'pending',ovoko:'pending'};};
await executeWithdrawal(latest,operationApi,item=>{latest=item;},()=>true);assert.deepEqual(calls,['prepare','execute']);assert.equal(latest.phase,'executing');assert.match(latest.error,/Lost/);
await assert.rejects(executeWithdrawal(latest,operationApi,()=>{},()=>true),/nie ponawiamy/);assert.deepEqual(calls,['prepare','execute']);assert.throws(()=>withdrawalPlan(rows,'both',randomUUID,[latest]),/operacje do sprawdzenia/,'closed=true is NOT confirmation of withdrawal');
const checked=await checkWithdrawal(latest,async(_path,options)=>{assert.equal(JSON.parse(options.body).operation,'status');return{id:latest.id,kind:'withdraw',state:'settled',closed:true,allegro:'done',ovoko:'done'};});assert.equal(withdrawalConfirmed(checked),true);assert.equal(withdrawalConfirmed({...checked,job:{...checked.job,ovoko:'uncertain'}}),false);
assert.equal(withdrawalPlan(rows,'both',randomUUID,[checked]).length,1);
let stopped=plan[0],stopCalls=0;await executeWithdrawal(stopped,async()=>{stopCalls++;throw Error('Must not write');},item=>{stopped=item;},()=>false);assert.equal(stopCalls,0);
const group={...rows[0],ovokoUnits:[snapshot.ovoko[0],{...snapshot.ovoko[0],id:'2'}],transfer:{state:'transferred',stockMode:'separate',partIds:['1','2'],completedUnits:2,totalUnits:2}};
const expanded=withdrawalPlan([group],'both',randomUUID,[]);assert.equal(expanded.length,2);assert.deepEqual(expanded.map(item=>item.targets),[['allegro','ovoko'],['ovoko']]);assert.throws(()=>withdrawalPlan([{...group,conflict:true}],'both',randomUUID,[]),/Niejednoznaczne/);
const ledger=createRepository(owner,memory());ledger.saveJobs([latest]);assert.equal(ledger.jobs()[0].phase,'executing');assert.equal(ledger.jobs()[0].id,latest.id);

// Native inventory is the existing validated portal reader, with only auth/cache transport adapters.
const loaderCalls=[];
const loader=createInventoryLoader(async(path,options={})=>{
  loaderCalls.push(path);
  if(path==='/api/account/me')return{isAdmin:false,account:{email:'fixture@example.test'},access:{allowed:true}};
  if(path==='/api/allegro/seller-identity')return{sellerId:'9'};
  if(path.startsWith('/api/allegro/inventory'))return{offers:snapshot.allegro,totalCount:1};
  if(path==='/api/ovoko/status')return{connected:true,verifiedAt:'fixture-binding'};
  if(path==='/api/ovoko/transfer-inventory')return{ok:true,statuses:{}};
  if(path==='/api/ovoko/read'){const body=JSON.parse(options.body);return body.operation==='statuses'?{ok:true,readOnly:true,rows:[{id:'1',name:'Na stanie'}]}:{ok:true,readOnly:true,rows:snapshot.ovoko,pagination:{page:1,limit:100,total:1}};}
  throw Error('Unexpected '+path);
},owner);
const inventory=await loader(undefined,new AbortController().signal,()=>{});assert.equal(combineInventory(inventory).length,1);assert.equal(inventory.admin,true);assert.equal(inventory.allegroComplete,true);assert.equal(inventory.ovokoComplete,true);
const before=loaderCalls.filter(path=>path.includes('/inventory?')).length;await loader(undefined,new AbortController().signal,()=>{});assert.equal(loaderCalls.filter(path=>path.includes('/inventory?')).length,before,'Repeated tab visits use a verified short-lived cache');

// Streaming ZIP stores original bytes and can be decoded independently from its local headers.
const chunks=[],entries=[{name:'original.jpg',size:bytes.length,read:async()=>bytes},{name:'sesja-telefon.json',size:2,read:async()=>Buffer.from('{}')}];
await writeZip(entries,chunk=>chunks.push(Buffer.from(chunk)));const zip=Buffer.concat(chunks);let at=0;
for(const entry of entries){assert.equal(zip.readUInt32LE(at),0x04034b50);const size=zip.readUInt32LE(at+18),len=zip.readUInt16LE(at+26);assert.equal(zip.subarray(at+30,at+30+len).toString(),entry.name);const stored=zip.subarray(at+30+len,at+30+len+size);assert.deepEqual(stored,await entry.read());assert.equal(zip.readUInt32LE(at+14),nativeCrc32(stored));at+=30+len+size;}
assert.equal(crc32(bytes),nativeCrc32(bytes));assert.equal(zip.readUInt32LE(zip.length-22),0x06054b50);await assert.rejects(writeZip([{name:'../bad',size:1,read:async()=>bytes}],()=>{}),/Niedozwolona/);
const canonical=readFileSync(path.join(root,'lib/combined-inventory.ts'),'utf8').replace('import type { OvokoReadRow } from "./ovoko-read";','import type { OvokoReadRow } from "./portal-types";').replace('import type { OvokoTransfer } from "./ovoko-transfer-client";','import type { OvokoTransfer } from "./portal-types";');
assert.equal(readFileSync(path.join(root,'mobile/src/combined-inventory.ts'),'utf8'),canonical);
assert.equal(readFileSync(path.join(root,'mobile/src/capture-wire.ts'),'utf8'),readFileSync(path.join(root,'lib/mobile-capture.ts'),'utf8'));
console.log('Native workflows passed: disk recovery, account-safe legacy migration, optimistic sync/readback/conflicts, edits during sync, offline auth, refresh/identity races, canonical inventory/group withdrawal, no unsafe execute replay, durable receipts and original-byte streaming ZIP. All network calls mocked; no live portal writes.');
