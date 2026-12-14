import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
const context = {window:{}, crypto, TextEncoder};
vm.runInNewContext(await readFile(new URL("../public/wystawiacz-beta/shared-sessions.js",import.meta.url),"utf8"),context);
const {create,phoneId,placeholder} = context.window.SharedListingSessions;
assert.equal(placeholder({title:"Czesc 1",price:"100"}),false,"Manual price is not an untouched import");
assert.equal(placeholder({title:"Czesc 1",descriptionText:"Recznie napisany opis"}),false,"Manual descriptions cannot be replaced");
assert.equal(placeholder({title:"Czesc 1",betaAIResult:"AI: uzupelniono"}),false,"Even numberless AI recognition is protected");
const db = new Map(), writes = [], notices = [];
const clone = value => JSON.parse(JSON.stringify(value));
async function request(path, method="GET", body) {
  if(method==="GET") return clone(db.get(path.split("id=")[1]) || null);
  const previous = db.get(body.id);
  if ((previous?.revision || 0) !== body.revision) throw Error("Conflict on second computer");
  const row = {revision:body.revision+1,payload:clone(body.payload)};
  db.set(body.id,row); writes.push(clone(body)); return {revision:row.revision};
}
const phone = crypto.randomUUID(), product = {id:crypto.randomUUID(),mobileCaptureSessionId:phone,title:"Modul BSI",stock:1,photoNames:["photo.jpg"],enteredPartNumber:"9819855580",betaAIProposal:{partNumber:"9819855580"},betaAIApplied:{description:"Sprawny"},descriptionText:"**{{CZESC}}**",betaPhotoCodes:{"label.jpg":{excluded:true}},allegroOfferId:"12345"};
const payload = {format:"wystawiacz-beta-session",products:[product],vehicles:[],name:"Rozpoznane"};
const first=create({request,apply(){throw Error("Unexpected apply");},notify:(...args)=>notices.push(args)});
await first.save(payload,crypto.randomUUID());
const id=await phoneId(phone);
assert.match(id,/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/);
assert.equal(await phoneId(phone),id);
const second=create({request,apply(){},notify:(...args)=>notices.push(args)});
assert.deepEqual(clone(await second.phone(phone)).products,[product],"Another computer loads OEM, description, AI proposal, exclusions and portal IDs without AI");
const changed=clone(payload); changed.products[0].price="250";
await first.save(changed,crypto.randomUUID());
const stale=clone(payload);stale.products[0].price="999";
const before=writes.length;
await second.save(stale,crypto.randomUUID());
assert.equal(writes.length,before,"Stale revision cannot overwrite server");
assert.equal(db.get(id).payload.products[0].price,"250");
assert.ok(notices.some(([text,error])=>error&&text.includes("Sprzeczne")));
await second.save(stale,crypto.randomUUID());assert.equal(writes.length,before,"Conflict remains paused");
let applied;
const fresh=create({request,apply:value=>{applied=clone(value);},notify(){}});
const placeholders=clone(payload);placeholders.products=[{id:product.id,mobileCaptureSessionId:phone,title:"Czesc 1",photoNames:[],stock:1}];
await fresh.save(placeholders,crypto.randomUUID());
assert.equal(applied.products[0].enteredPartNumber,"9819855580");assert.equal(writes.length,before,"Placeholders never erase recognized results");
const divergent=create({request,apply(){throw Error("Must not replace manual edits");},notify(){}});
await divergent.save(stale,crypto.randomUUID());assert.equal(writes.length,before,"Existing local edits do not silently overwrite an unknown remote baseline");
const offline=create({request:async()=>{throw Error("Offline");},apply(){},notify(){}});
await offline.save(payload,crypto.randomUUID());assert.equal(writes.length,before);
const manualId=crypto.randomUUID(),manual=clone(payload);delete manual.products[0].mobileCaptureSessionId;
await first.save(manual,manualId);assert.ok(db.has(manualId),"Manual/separator lists share via account too");
assert.equal(payload.products[0].price,undefined,"Input and local backup not mutated");
console.log("PASS: cross-computer AI data, deterministic phone identity, manual lists, no placeholder overwrite, CAS conflicts, offline retention; no AI calls.");

const {merge}=context.window.SharedListingSessions;
const plain={format:"wystawiacz-beta-session",products:[{id:crypto.randomUUID(),title:"Part",price:"100"}],vehicles:[]};
const receipt=clone(plain);
Object.assign(receipt.products[0],{allegroOfferId:"456",allegroPublicationStatus:"ACTIVATING",publishStatus:"ALLEGRO: AKTYWACJA",ovokoResult:{done:true,partId:789,partIds:[789,790]},ovokoStatus:"Wystawiona"});
for (const [local,remote] of [[plain,receipt],[receipt,plain]]) {
  const key=crypto.randomUUID();db.set(key,{revision:1,payload:clone(remote)});
  let applied=clone(local);const messages=[];
  const engine=create({request,apply:async value=>{await Promise.resolve();applied=clone(value);},notify:(...args)=>messages.push(args)});
  await engine.save(local,key);
  assert.equal(db.get(key).payload.products[0].allegroOfferId,"456","New engine merges receipt-only differences in either direction");
  assert.equal(db.get(key).payload.products[0].allegroPublicationStatus,"ACTIVATING","An ID never implies ACTIVE");
  assert.equal(db.get(key).payload.products[0].ovokoResult.partId,789);
  if (!local.products[0].allegroOfferId) assert.equal(applied.products[0].allegroOfferId,"456");
  assert.ok(!messages.some(([,error])=>error));
}
const key=crypto.randomUUID();db.set(key,{revision:1,payload:clone(plain)});
let casRetries=0;
const concurrent=create({request:async(path,method,body)=>{
  if(method==="PUT"&&!casRetries++){
    const row=db.get(key);row.revision++;row.payload.products[0].descriptionText="Colleague description";
    throw Object.assign(Error("CAS race"),{status:409});
  }
  return request(path,method,body);
},apply:async value=>{await Promise.resolve();applied=clone(value);},notify(){}});
await concurrent.read(key);
const edited=clone(plain);edited.products[0].price="250";
await concurrent.save(edited,key);
assert.equal(db.get(key).payload.products[0].price,"250");
assert.equal(db.get(key).payload.products[0].descriptionText,"Colleague description");
assert.equal(applied.products[0].descriptionText,"Colleague description");
assert.equal(db.get(key).revision,3,"CAS retry uses the newly fetched revision");
const downgraded=merge(receipt,plain,plain);
assert.equal(downgraded.products[0].allegroOfferId,"456");
assert.equal(downgraded.products[0].ovokoResult.partId,789);
for(const field of ["allegroOfferId","ovokoResult"]){
  const other=clone(receipt);other.products[0][field]=field==="allegroOfferId"?"999":{done:true,partId:999};
  assert.throws(()=>merge(plain,receipt,other),/Sprzeczne/);
}
const otherIds=clone(receipt);otherIds.products[0].ovokoResult.partIds=[789,999];
assert.throws(()=>merge(plain,receipt,otherIds),/Sprzeczne/);
const active=clone(receipt);active.products[0].allegroPublicationStatus="ACTIVE";
const ended=clone(active);ended.products[0].allegroPublicationStatus="ENDED";
assert.equal(merge(active,active,ended).products[0].allegroPublicationStatus,"ENDED","Real later status changes remain possible");
let releaseApply,finished=false;
const waitKey=crypto.randomUUID();db.set(waitKey,{revision:1,payload:clone(receipt)});
const waiting=create({request,apply:()=>new Promise(resolve=>{releaseApply=resolve;}),notify(){}});
const pending=waiting.save({...plain,products:[{id:plain.products[0].id,title:"Czesc 1"}]},waitKey).then(()=>{finished=true;});
while(!releaseApply)await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(finished,false,"Placeholder hydration awaits apply");releaseApply();await pending;
let failureNotices=[];
const failedApply=create({request,apply:async()=>{throw Error("Changed during read");},notify:(...args)=>failureNotices.push(args)});
const writeCount=writes.length;
await failedApply.save(plain,waitKey);
assert.equal(writes.length,writeCount,"Apply failure never writes stale state");
assert.ok(failureNotices.some(([message,error])=>error&&message.includes("Changed during read")));
console.log("PASS: new-engine receipt merge both directions, monotonic IDs, explicit activity, distinct edits + CAS race, conflicting IDs, awaited placeholder apply and failed-apply retention.");

const divergentRemote=clone(receipt);divergentRemote.products[0].title="Colleague title";
const divergentLocal=clone(plain);divergentLocal.products[0].price="350";
const divergentKey=crypto.randomUUID();db.set(divergentKey,{revision:5,payload:clone(divergentRemote)});
let divergentApplied;const divergentNotices=[];
const divergentFresh=create({request,apply:async value=>{divergentApplied=clone(value);},notify:(...args)=>divergentNotices.push(args)});
const beforeDivergent=writes.length;
await divergentFresh.save(divergentLocal,divergentKey);
assert.equal(divergentApplied.products[0].allegroOfferId,"456","Fresh divergent workspace still sees colleague publication");
assert.equal(divergentApplied.products[0].allegroPublicationStatus,"ACTIVATING");
assert.equal(divergentApplied.products[0].title,"Part");assert.equal(divergentApplied.products[0].price,"350");
assert.equal(writes.length,beforeDivergent,"Receipt-only conflict adoption must not upload stale ordinary fields");
assert.equal(db.get(divergentKey).payload.products[0].title,"Colleague title");
assert.ok(divergentNotices.some(([message,error])=>error&&message.includes("Sprzeczne")),"Real ordinary conflict remains visible");
console.log("PASS: fresh divergent ordinary edits adopt receipts without upload or suppressed conflict warning.");
const newest=clone(receipt);Object.assign(newest.products[0],{allegroPublicationStatus:"ACTIVE",allegroStatusCheckedAt:200,publishStatus:"WYSTAWIONO",allegroActivationErrors:[]});
const older=clone(newest);Object.assign(older.products[0],{allegroPublicationStatus:"INACTIVE",allegroStatusCheckedAt:100,publishStatus:"ALLEGRO: AKTYWACJA",allegroActivationErrors:["Old error"]});
for(const [local,remote] of [[newest,older],[older,newest]]){
  const merged=merge(local,local,remote).products[0];
  assert.equal(merged.allegroPublicationStatus,"ACTIVE");assert.equal(merged.allegroStatusCheckedAt,200);assert.equal(merged.publishStatus,"WYSTAWIONO");assert.equal(merged.allegroActivationErrors.length,0);
}
const laterEnded=clone(newest);Object.assign(laterEnded.products[0],{allegroPublicationStatus:"ENDED",allegroStatusCheckedAt:300});
assert.equal(merge(newest,newest,laterEnded).products[0].allegroPublicationStatus,"ENDED");
Object.assign(db.get(divergentKey).payload.products[0],{allegroPublicationStatus:"ACTIVE",allegroStatusCheckedAt:400});
await divergentFresh.save(divergentApplied,divergentKey);
assert.equal(divergentApplied.products[0].allegroPublicationStatus,"ACTIVE","Further status reads continue while ordinary edits are blocked");
assert.equal(divergentApplied.products[0].price,"350");assert.equal(writes.length,beforeDivergent,"Blocked refresh remains read-only");
assert.ok(divergentNotices.at(-1)[1],"Conflict warning remains visible during receipt refresh");
console.log("PASS: freshest checked Allegro status wins, real later end status, and blocked sessions continue read-only receipt refresh.");

const persisted = new Map(), reloadNotices = [];
const sharedSource = await readFile(new URL("../public/wystawiacz-beta/shared-sessions.js", import.meta.url), "utf8");
let reloadedApplied;
function reloadedEngine() {
  const freshContext = { window: {}, crypto, TextEncoder };
  vm.runInNewContext(sharedSource, freshContext);
  return freshContext.window.SharedListingSessions.create({
    request,
    apply: async value => { reloadedApplied = clone(value); },
    notify: (...args) => reloadNotices.push(args),
    loadBaseline: async id => clone(persisted.get(id) || null),
    saveBaseline: async (id, value) => { persisted.set(id, clone(value)); },
  });
}
const canonicalId = crypto.randomUUID(), ignoredManualId = crypto.randomUUID();
const canonical = clone(payload);
canonical.unifiedSession = { id: phone, workspaceId: canonicalId, captureId: phone };
canonical.products.push({ id: crypto.randomUUID(), title: "Manual part", price: "50" });
const beforeCanonical = writes.length;
await reloadedEngine().save(canonical, ignoredManualId);
assert.equal(writes.length, beforeCanonical + 1, "Canonical session is saved once, without phone/manual splitting");
assert.equal(writes.at(-1).id, canonicalId);
assert.equal(db.get(canonicalId).payload.products.length, 2);
assert.equal(db.get(canonicalId).payload.phoneSessionId, phone);
assert.equal(db.has(ignoredManualId), false);
assert.equal(persisted.get(canonicalId).revision, 1);
assert.deepEqual(persisted.get(canonicalId).payload, db.get(canonicalId).payload);

const pendingPrice = clone(canonical);
pendingPrice.products[0].price = "425";
db.get(canonicalId).payload.products[0].title = "Remote title after browser closed";
db.get(canonicalId).revision++;
const beforeReload = writes.length;
await reloadedEngine().save(pendingPrice, ignoredManualId);
assert.equal(writes.length, beforeReload + 1, "Fresh engine uses the persisted baseline to merge pending edits");
assert.equal(db.get(canonicalId).payload.products[0].price, "425");
assert.equal(db.get(canonicalId).payload.products[0].title, "Remote title after browser closed");
assert.equal(reloadedApplied.products[0].price, "425");
assert.equal(reloadedApplied.products[0].title, "Remote title after browser closed");
assert.equal(reloadedApplied.unifiedSession.workspaceId, canonicalId);
assert.equal(persisted.get(canonicalId).revision, 3);
assert.equal(pendingPrice.products[0].title, canonical.products[0].title, "Pending local snapshot is not mutated");
assert.ok(!reloadNotices.some(([, error]) => error));

const readId = crypto.randomUUID();
db.set(readId, { revision: 7, payload: clone(plain) });
await reloadedEngine().read(readId);
assert.equal(persisted.get(readId)?.revision, 7, "Opening a session persists the baseline before any save");
const pendingAfterRead = clone(plain); pendingAfterRead.products[0].price = "575";
db.get(readId).payload.products[0].title = "Remote edit after open";
db.get(readId).revision++;
await reloadedEngine().save(pendingAfterRead, readId);
assert.equal(db.get(readId).payload.products[0].price, "575");
assert.equal(db.get(readId).payload.products[0].title, "Remote edit after open");
assert.equal(persisted.get(readId).revision, 9);

const empty = { format: "wystawiacz-beta-session", name: "Empty", products: [], vehicles: [] };
const startupId = crypto.randomUUID();
db.set(startupId, { revision: 4, payload: clone(plain) });
const beforeEmpty = writes.length;
await reloadedEngine().save(empty, startupId);
await reloadedEngine().save({ ...empty, unifiedSession: { workspaceId: startupId } }, ignoredManualId);
assert.equal(writes.length, beforeEmpty, "Startup emptiness cannot overwrite a manual or canonical session");
assert.equal(db.get(startupId).revision, 4);
assert.deepEqual(db.get(startupId).payload, plain);
const explicitNewId = crypto.randomUUID();
await reloadedEngine().save({ ...empty, unifiedSession: { id: explicitNewId, workspaceId: explicitNewId, new: true } }, ignoredManualId);
assert.equal(writes.length, beforeEmpty + 1, "Explicitly created empty sessions are allowed");
assert.equal(writes.at(-1).id, explicitNewId);
assert.deepEqual(db.get(explicitNewId).payload.products, []);
assert.equal(persisted.get(explicitNewId).revision, 1);

const legacyId = crypto.randomUUID(), aliasId = crypto.randomUUID();
const legacyPayload = { ...clone(plain), unifiedSession: { id: legacyId, workspaceId: aliasId, legacyWorkspaceId: legacyId } };
db.set(legacyId, { revision: 6, payload: { ...clone(plain), format: "wystawiacz-allegro-session" } });
const legacyBefore = clone(db.get(legacyId));
await reloadedEngine().save(legacyPayload, legacyId);
assert.equal(writes.at(-1).id, aliasId);
assert.equal(db.get(aliasId).payload.legacySessionId, legacyId);
assert.deepEqual(db.get(legacyId), legacyBefore, "Canonical legacy alias never overwrites the original stable session");
console.log("PASS: fresh-engine persisted baseline reload merges local price with remote title, read persists baseline, canonical single target/legacy alias, explicit new empty and startup-empty protection.");
const compatibilityId=crypto.randomUUID(),compatibilityNotices=[];
const oldSettings={...clone(plain),unifiedSession:{id:compatibilityId,workspaceId:compatibilityId}};
oldSettings.products[0].ovokoListing={enabled:false,target:'allegro'};
delete oldSettings.products[0].invoice;
db.set(compatibilityId,{revision:4,payload:clone(oldSettings)});
const normalized=clone(oldSettings);
normalized.products[0].invoice='VAT';
normalized.products[0].taxSettings=null;
Object.assign(normalized.products[0].ovokoListing,{price:'',vehicleId:'',vehicleName:'',categoryId:'',stockMode:'shared'});
const compatibilityWrites=writes.length;
await create({request,apply(){throw Error('Compatibility defaults must not replace local fields');},notify:(...args)=>compatibilityNotices.push(args)}).save(normalized,compatibilityId);
assert.equal(writes.length,compatibilityWrites,'Equivalent legacy defaults never rewrite server records');
assert.ok(!compatibilityNotices.some(([,error])=>error),'Equivalent legacy defaults are not a conflict');
assert.equal(db.get(compatibilityId).revision,4);
console.log('PASS legacy invoice/Ovoko defaults are semantically compatible without writes or false conflicts.');
