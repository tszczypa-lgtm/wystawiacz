import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";

const {chromium} = process.env.PLAYWRIGHT_MODULE ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href) : await import("playwright");
const source = await readFile(new URL("../public/wystawiacz/cloud-sessions.js", import.meta.url), "utf8");
const safety = await readFile(new URL("../public/wystawiacz/session-safety.js", import.meta.url), "utf8");
const series = await readFile(new URL("../public/wystawiacz/session-series.js", import.meta.url), "utf8");
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const owner = id(999), other = id(998), format = "wystawiacz-allegro-session";
const product = n => ({id:id(n),title:`Part ${n}`,stock:1,photoNames:[`${n}.jpg`]});
const payload = (name = "Same name", count = 0) => ({format,version:1,name,products:Array.from({length:count}, (_,i) => product(i+1000)),vehicles:[],draft:{id:"draft",title:"",stock:1,photoNames:[]},activeProductId:""});
const copy = value => JSON.parse(JSON.stringify(value));
const browser = await chromium.launch({channel:"chrome",headless:true});
const rows = new Map(), writes = [], requests = [], errors = [];
let offline = false, incomplete = false, mismatchOwner = false, holdPut, holdGet, conflictResponse;
for (let n=1;n<=125;n++) rows.set(`${owner}:${id(n)}`, {revision:1,payload:payload("Same name",n===1?125:0)});
const fixture = `<!doctype html><html><body>
<input id="editor"><div class="session-file-controls"><button id="oldExport">Old export</button><input id="loadSessionInput" type="file"></div><small id="status"></small>
<script>${safety}</script><script>${series}</script><script>${source}</script><script>
window.testOwner = new URL(location.href).searchParams.get('owner') || '${owner}';
window.getWystawiaczToken = async () => 'e30.' + btoa(JSON.stringify({sub:testOwner,exp:9999999999})) + '.fixture';
window.data = ${JSON.stringify(payload("Initial"))}; window.restoreCount=0; window.oldImportCount=0; window.blockSwitch=false; window.failRestore=false; window.slowFailRestore=false;
window.originalFileNode=document.querySelector('.session-file-controls');
window.api=CloudSessions.mount({snapshot:()=>({...structuredClone(data),savedAt:new Date().toISOString()}),restore:async value=>{restoreCount++; if(slowFailRestore){data=structuredClone(value);data.products[0].title='PARTIAL-RESTORE';await new Promise(resolve=>setTimeout(resolve,250));throw Error('async restore failed');}if(failRestore)throw Error('restore failed');data=structuredClone(value);},status:document.querySelector('#status'),canChange:()=>!blockSwitch});
document.querySelector('#loadSessionInput').addEventListener('change',()=>oldImportCount++);
window.edit=value=>{data.products=[{id:'${id(5000)}',title:value,stock:1,photoNames:[]}];document.querySelector('#editor').dispatchEvent(new Event('input',{bubbles:true}));};
window.records=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('wystawiacz-standard-cloud-v1',1);r.onsuccess=()=>{const t=r.result.transaction('records','readonly'),q=t.objectStore('records').getAll();t.oncomplete=()=>{resolve(q.result);r.result.close();};t.onerror=()=>reject(t.error);};});
</script></body></html>`;
const context = await browser.newContext();
await context.addInitScript(() => { localStorage.setItem("sessiondata", "legacy-data-kept"); localStorage.setItem("wystawiacz-cloud-autosave", "false"); });
await context.route("**/*", async route => {
  const req = route.request(), url = new URL(req.url());
  if (url.pathname === "/fixture") return route.fulfill({contentType:"text/html",body:fixture});
  if (!url.pathname.startsWith("/api/workspace/")) return route.fulfill({status:404,body:""});
  const subject = JSON.parse(Buffer.from(req.headers().authorization.split(" ")[1].split(".")[1],"base64url").toString()).sub;
  requests.push({path:url.pathname,method:req.method(),owner:subject});
  if (offline) return route.fulfill({status:503,json:{message:"Offline fixture"}});
  if (url.pathname.endsWith("/unified-sessions")) {
    const all = [...rows].filter(([key])=>key.startsWith(`${subject}:`)).map(([key,row])=>({id:key.slice(subject.length+1),workspaceId:key.slice(subject.length+1),format,name:row.payload.name,workspaces:[{workspaceId:key.slice(subject.length+1),format}]}));
    // Simulate a converted TOOLS row still referencing the original STANDARD session.
    if (subject===owner && all[0]) { all[0].format="wystawiacz-beta-session";all[0].legacyWorkspaceId=id(1);all[0].workspaceId=id(900); }
    const offset=Number(url.searchParams.get("offset"));
    return route.fulfill({json:{owner:mismatchOwner?other:subject,complete:!incomplete,sessions:all.slice(offset,offset+100),nextOffset:offset+100<all.length?offset+100:null}});
  }
  if (url.pathname.endsWith("/versions")) return route.fulfill({json:{versions:[{revision:1}]}});
  if (url.pathname.endsWith("/session") && req.method()==="GET") {
    if (holdGet) { const wait=holdGet;holdGet=null;await wait; }
    const row=rows.get(`${subject}:${url.searchParams.get("id")}`);
    return route.fulfill(row?{json:row}:{status:404,json:{message:"Not found"}});
  }
  if (url.pathname.endsWith("/session") && req.method()==="PUT") {
    const input=req.postDataJSON();writes.push({owner:subject,...copy(input)});
    if (conflictResponse==='html') return route.fulfill({status:409,contentType:'text/html',body:'Conflict'});
    if (conflictResponse==='soft') return route.fulfill({json:{latestVersion:77}});
    if (holdPut) { const wait=holdPut;holdPut=null;await wait; }
    const key=`${subject}:${input.id}`, current=rows.get(key);
    if ((current?.revision||0)!==input.revision) return route.fulfill({status:409,json:{latestVersion:current?.revision}});
    const row={revision:input.revision+1,payload:input.payload};rows.set(key,copy(row));
    return route.fulfill({json:{revision:row.revision}});
  }
  throw Error(`Unexpected request ${req.method()} ${req.url()}`);
});
const page = await context.newPage();
page.on("pageerror",error=>errors.push(error.message));
const go = async (account=owner) => { await page.goto(`https://standard.test/fixture?owner=${account}`);await page.evaluate(()=>api.ready); };
const call = (method,...args) => page.evaluate(({method,args})=>api[method](...args),{method,args});
const wait = async predicate => { const end=Date.now()+7000;while(!predicate()){if(Date.now()>end)throw Error("Timed out waiting for fixture");await new Promise(r=>setTimeout(r,25));} };
try {
  await go();
  assert.equal(writes.length,0,"No startup blank PUT");
  assert.equal(await page.evaluate(()=>localStorage.getItem('sessiondata')), "legacy-data-kept");
  assert.equal(await page.evaluate(()=>originalFileNode===document.querySelector('#standardSessionsRecovery .session-file-controls')),true);
  assert.equal(await page.locator('#standardSessionsRecovery').getAttribute('open'),null);
  assert.equal(await call('refresh'),true);
  assert.equal(await page.locator('[data-session-id]').count(),125,"All pages, including converted legacy identity");
  incomplete=true;assert.equal(await call('refresh'),false);incomplete=false;
  assert.equal(await page.locator('[data-session-id]').count(),125,"Failed list refresh keeps old rows visible");
  mismatchOwner=true;assert.equal(await call('refresh'),false);mismatchOwner=false;
  await page.evaluate(()=>document.querySelector('#standardSessionsDialog').showModal());
  const history=page.locator('#standardSessionsList > div').first().locator('details');
  await history.locator('summary').click();
  const download=page.waitForEvent('download');
  await history.getByRole('button',{name:'Eksport wersji 1'}).click();
  assert.match((await download).suggestedFilename(),/-v1\.wystawiacz\.json$/);
  assert.equal(writes.length,0,"History export is read-only");
  await page.evaluate(()=>document.querySelector('#standardSessionsDialog').close());
  console.log("PASS UI, complete paginated legacy list, preserved file controls/sessiondata, blank startup");

  // Reproduce the live failure: asynchronously loaded defaults, no manual edits.
  const blankOpenOwner=id(993),blankOpenId=id(150);
  rows.set(`${blankOpenOwner}:${blankOpenId}`,{revision:1,payload:payload('Previously saved',125)});
  await go(blankOpenOwner);
  await page.evaluate(()=>{data.draft.shippingRateId='loaded-after-startup';});
  assert.equal(await call('save'),false,'Never PUT an implicit blank startup form');
  assert.equal(writes.length,0);
  await page.locator('#standardSessionsOpen').click();
  await page.locator(`[data-session-id="${blankOpenId}"]`).click();
  await page.waitForFunction(()=>!document.querySelector('#standardSessionsDialog').open);
  assert.equal(await page.evaluate(()=>data.products.length),125,'A saved session opens from an implicit blank form');
  assert.equal(writes.length,0,'Opening is read-only and never overwrites the selected session');
  assert.equal(rows.get(`${blankOpenOwner}:${blankOpenId}`).payload.products.length,125);
  const blankNewOwner=id(994);
  await go(blankNewOwner);
  await page.evaluate(()=>{data.draft.shippingRateId='loaded-after-startup';});
  await page.locator('#standardSessionsOpen').click();
  await page.locator('#standardSessionsNew').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Zapisano automatycznie'));
  assert.equal(await page.evaluate(()=>data.products.length),0);
  assert.equal(writes.length,1,'Explicit New saves only the newly created session');
  assert.equal(writes[0].owner,blankNewOwner);
  assert.equal(rows.get(`${owner}:${id(1)}`).payload.products.length,125);
  await page.waitForFunction(()=>!document.querySelector('#standardSessionsDialog').open);
  await go();
  console.log('PASS real Open/New button clicks after late startup defaults, no implicit blank PUT, original sessions preserved');

  await page.evaluate(()=>edit('First automatic edit'));
  await wait(()=>writes.some(row=>row.payload.products[0]?.title==='First automatic edit'));
  await call('save');
  const active=writes.at(-1).id;
  await go();
  assert.equal(await page.evaluate(()=>data.products[0].title),'First automatic edit');
  const beforeReload=writes.length;await call('save');assert.equal(writes.length,beforeReload);
  assert.equal((await page.evaluate(()=>records())).find(r=>r.key===`${owner}:current`).id,active);
  console.log("PASS always-on autosave despite old opt-out, stable account ref across reload");

  offline=true;
  await page.evaluate(()=>{edit('Offline edit');data.draft.descriptionText='x'.repeat(6*1024*1024);});
  assert.equal(await call('save'),false);
  assert.equal(await call('open',id(1)),false);assert.equal(await call('newSession'),false);
  await page.locator('#loadSessionInput').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload('Imported',2)))});
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>oldImportCount),0,"Capture prevents old destructive import handler");
  assert.equal(await page.evaluate(()=>data.products[0].title),'Offline edit');
  await go();
  assert.equal(await page.evaluate(()=>data.products[0].title),'Offline edit');
  assert.equal(await page.evaluate(()=>data.draft.descriptionText.length),6*1024*1024,"IDB recovery exceeds localStorage quota");
  assert.equal(await call('save'),false);
  offline=false;
  await page.evaluate(()=>{delete data.draft.descriptionText;window.dispatchEvent(new Event('online'));});
  await wait(()=>rows.get(`${owner}:${active}`)?.payload.products[0]?.title==='Offline edit');
  await call('save');
  console.log("PASS offline IDB durability, reload recovery >5MB, blocked open/new/import, online retry");

  const server=rows.get(`${owner}:${active}`);server.revision++;server.payload.products[0].title='Other client';
  await page.evaluate(()=>edit('Local conflict'));
  assert.equal(await call('save'),false);
  const conflictWrites=writes.length;
  assert.equal(await call('save'),false);assert.equal(await call('newSession'),false);assert.equal(await call('open',id(1)),false);
  assert.equal(writes.length,conflictWrites,"Never retry with latestVersion as a write revision");
  await go();assert.equal(await page.evaluate(()=>data.products[0].title),'Local conflict');
  assert.equal(await call('save'),false);
  assert.equal(await call('recoverAsNew'),true);
  assert.equal(rows.get(`${owner}:${active}`).payload.products[0].title,'Other client');
  assert.notEqual(writes.at(-1).id,active);
  assert.ok((await page.evaluate(()=>records())).some(r=>r.id===active&&r.conflict&&r.payload.products[0].title==='Local conflict'));
  console.log("PASS latestVersion conflict latch, persisted recovery, explicit non-destructive fork");

  assert.equal(await call('open',id(1)),true);
  assert.equal(await page.evaluate(()=>data.products.length),125,"Legacy >100 is never truncated");
  const old=copy(rows.get(`${owner}:${id(1)}`));
  assert.equal(await call('continueSession'),true);
  assert.match(await page.evaluate(()=>data.name),/ - czesc 2$/);
  assert.equal(await page.evaluate(()=>data.products.length),0);
  assert.deepEqual(rows.get(`${owner}:${id(1)}`),old);
  await page.evaluate(()=>edit('Part 100'));
  assert.equal(await call('continueSession',{id:'draft',title:'Part 101',stock:1,photoNames:['101.jpg']}),true);
  assert.equal(await page.evaluate(()=>data.draft.title),'Part 101');
  assert.match(await page.evaluate(()=>data.name),/ - czesc 3$/);
  console.log("PASS legacy >100 preservation and continuation naming/draft handoff");

  await page.evaluate(()=>{blockSwitch=true;edit('Publishing state');});
  assert.equal(await call('save'),true,"Publishing/canChange never blocks an ordinary save");
  const savedBeforeSwitch=writes.length;
  assert.equal(await call('newSession'),false);assert.equal(writes.length,savedBeforeSwitch);
  await page.evaluate(()=>blockSwitch=false);
  let releasePut;holdPut=new Promise(resolve=>{releasePut=resolve;});
  await page.evaluate(()=>{edit('In-flight A');window.inFlight=api.save();});
  await wait(()=>holdPut===null);
  await page.evaluate(()=>{edit('In-flight B');window.rotation=api.newSession();});
  const inFlightId=writes.at(-1).id;releasePut();
  assert.equal(await page.evaluate(()=>inFlight),true);assert.equal(await page.evaluate(()=>rotation),true);
  assert.equal(rows.get(`${owner}:${inFlightId}`).payload.products[0].title,'In-flight B');
  assert.notEqual(writes.at(-1).id,inFlightId);
  console.log("PASS ordinary save while publishing, blocked switches, in-flight edit drain and rotation serialization");

  await page.evaluate(()=>edit('Before startup race'));await call('save');
  let releaseGet;holdGet=new Promise(resolve=>{releaseGet=resolve;});
  await page.reload();await wait(()=>holdGet===null);
  await page.evaluate(()=>edit('Typed during startup'));const beforeRace=writes.length;releaseGet();
  assert.equal(await page.evaluate(()=>api.ready),false);
  assert.equal(await page.evaluate(()=>data.products[0].title),'Typed during startup');
  assert.equal(await call('save'),false);assert.equal(writes.length,beforeRace);
  assert.equal(await call('recoverAsNew'),true);
  console.log("PASS startup restore refuses to replace concurrent manual input");

  await page.evaluate(account=>testOwner=account,other);
  await page.evaluate(()=>edit('Must not cross account'));
  const beforeOwner=writes.length;assert.equal(await call('save'),false);assert.equal(writes.length,beforeOwner);
  await go(other);assert.equal(await page.evaluate(()=>data.products.length),0);
  await call('save');assert.equal(writes.length,beforeOwner);
  assert.ok(!(await page.evaluate(()=>records())).filter(r=>r.owner===other&&r.payload).some(r=>r.payload.products.length));
  console.log("PASS account namespace isolation and changed-token write protection");

  await page.evaluate(()=>edit('Rollback source'));await call('save');
  await page.evaluate(()=>failRestore=true);
  assert.equal(await call('newSession'),false);
  const beforeRollback=writes.length;
  await page.evaluate(()=>{failRestore=false;edit('Wrong UI after failed rollback');});
  assert.equal(await call('save'),false);assert.equal(writes.length,beforeRollback);
  await page.waitForTimeout(200);
  const localAfterRollback=(await page.evaluate(()=>records())).filter(r=>r.owner===other&&r.payload);
  assert.ok(localAfterRollback.some(r=>r.payload.products[0]?.title==='Rollback source'));
  assert.ok(!localAfterRollback.some(r=>r.payload.products[0]?.title==='Wrong UI after failed rollback'));
  console.log("PASS failed activation + failed rollback disables autosave and checkpoint timers");

  // The pending 150ms backup must not capture the half-restored UI under the old identity.
  const timerAccount=id(995);
  await go(timerAccount);await page.evaluate(()=>edit('Remote original'));await call('save');
  const timerSource=writes.at(-1).id, beforeTimerWrites=writes.length;
  const timerResult=await page.evaluate(async()=>{
    edit('LOCAL-ONLY-UNSAVED');slowFailRestore=true;
    return api.recoverAsNew();
  });
  assert.equal(timerResult,false);
  assert.equal(writes.length,beforeTimerWrites,"Failed restore must not PUT partial state");
  const timerCopies=(await page.evaluate(()=>records())).filter(r=>r.owner===timerAccount&&r.payload);
  assert.ok(timerCopies.some(r=>r.payload.products[0]?.title==='LOCAL-ONLY-UNSAVED'),"Last good local-only edit survives pending timer + async restore and rollback failures");
  assert.ok(!timerCopies.some(r=>r.payload.products[0]?.title==='PARTIAL-RESTORE'),"Timer must never checkpoint partially restored state");
  assert.equal(rows.get(`${timerAccount}:${timerSource}`).payload.products[0].title,'Remote original');
  await page.waitForTimeout(200);
  assert.equal(await call('save'),false,"Failed rollback remains fail-closed");
  await go(timerAccount);
  assert.equal(await page.evaluate(()=>data.products[0].title),'LOCAL-ONLY-UNSAVED',"Reload recovers the good local-only source, not partial restore data");
  console.log("PASS pending backup timer cannot destroy local-only work during async activation/rollback failure; reload recovers it");

  // Corrupt local recovery must never reach restore() or automatically replace a server row.
  await go(other);
  await page.evaluate(async () => {
    const r=await records(),ref=r.find(row=>row.key===`${testOwner}:current`);
    await new Promise((resolve,reject)=>{const q=indexedDB.open('wystawiacz-standard-cloud-v1',1);q.onsuccess=()=>{const t=q.result.transaction('records','readwrite'),s=t.objectStore('records'),entry=r.find(row=>row.key===ref.backupKey);entry.payload.products=[{id:'bad',title:42}];s.put(entry);t.oncomplete=()=>{q.result.close();resolve();};t.onerror=()=>reject(t.error);};});
  });
  const beforeCorrupt=writes.length;
  await page.reload();assert.equal(await page.evaluate(()=>api.ready),false);
  assert.equal(await page.evaluate(()=>restoreCount),0);assert.equal(await call('save'),false);
  assert.equal(writes.length,beforeCorrupt);
  assert.ok((await page.evaluate(()=>records())).some(r=>r.payload?.products[0]?.title===42),"Invalid backup is preserved for export, not deleted");
  console.log("PASS validated startup refuses corrupt recovery without deleting it");

  for (const kind of ['html','soft']) {
    const account=kind==='html'?id(997):id(996);
    await go(account);await page.evaluate(()=>edit('Conflict protocol'));
    conflictResponse=kind;
    assert.equal(await call('save'),false);
    const attempted=writes.length;
    assert.equal(await call('save'),false);assert.equal(await call('newSession'),false);
    assert.equal(writes.length,attempted);conflictResponse=undefined;
  }
  console.log("PASS conflict latch for non-JSON 409 and HTTP-200 latestVersion response");

  const reconcileOwner=id(992);
  await go(reconcileOwner);await page.evaluate(()=>edit('Baseline'));assert.equal(await call('save'),true);
  const reconcileId=writes.at(-1).id,reconcileRow=rows.get(`${reconcileOwner}:${reconcileId}`);
  reconcileRow.revision++;reconcileRow.payload.savedAt='2030-01-01T00:00:00Z';
  await page.evaluate(()=>edit('Local change after identical remote save'));
  assert.equal(await call('save'),true,'A newer revision with unchanged base is reconciled without discarding local work');
  assert.equal(rows.get(`${reconcileOwner}:${reconcileId}`).payload.products[0].title,'Local change after identical remote save');
  await page.evaluate(()=>edit('Accepted but acknowledgement lost'));
  const acceptedPayload=await page.evaluate(()=>({...structuredClone(data),savedAt:new Date().toISOString()}));
  const acceptedRow=rows.get(`${reconcileOwner}:${reconcileId}`);acceptedRow.revision++;acceptedRow.payload=copy(acceptedPayload);
  const acceptedRevision=acceptedRow.revision;
  assert.equal(await call('save'),true,'Server readback confirms an already accepted payload');
  assert.equal(rows.get(`${reconcileOwner}:${reconcileId}`).revision,acceptedRevision,'No second write after confirming the accepted save');
  await page.evaluate(()=>edit('LOCAL VERSION MUST SURVIVE'));
  const divergent=rows.get(`${reconcileOwner}:${reconcileId}`);divergent.revision++;divergent.payload.products[0].title='REMOTE VERSION MUST SURVIVE';
  assert.equal(await call('save'),false,'Real conflicting fields are never automatically overwritten');
  const serverBeforeRecovery=copy(rows.get(`${reconcileOwner}:${reconcileId}`));
  page.once('dialog',dialog=>dialog.accept());
  assert.equal(await call('open',reconcileId),true,'Confirmed opening is possible despite a real conflict');
  assert.equal(await page.evaluate(()=>data.products[0].title),'REMOTE VERSION MUST SURVIVE');
  const archive=(await page.evaluate(()=>records())).find(r=>r.owner===reconcileOwner&&r.key.includes(':recovery:'));
  assert.equal(archive.payload.products[0].title,'LOCAL VERSION MUST SURVIVE');
  assert.deepEqual(rows.get(`${reconcileOwner}:${reconcileId}`),serverBeforeRecovery,'Recovery/open is read-only for the server');
  assert.equal(await call('open',reconcileId),true);
  assert.equal((await page.evaluate(()=>records())).find(r=>r.key===archive.key).payload.products[0].title,'LOCAL VERSION MUST SURVIVE','Reopening cannot overwrite the immutable local recovery copy');
  await page.reload();assert.equal(await page.evaluate(()=>api.ready),true);
  assert.equal(await page.evaluate(()=>data.products[0].title),'REMOTE VERSION MUST SURVIVE');
  assert.equal((await page.evaluate(()=>records())).find(r=>r.key===archive.key).payload.products[0].title,'LOCAL VERSION MUST SURVIVE');
  console.log('PASS stale equal-base revisions, lost acknowledgements, explicit conflict navigation, immutable local archive, unchanged server and reload recovery');

  assert.deepEqual(errors,[]);
  assert.ok(requests.every(r=>['GET','PUT'].includes(r.method)),"No deletes or migration writes");
  console.log(`STANDARD cloud sessions passed (${writes.length} mock PUTs, no external services).`);
} finally { await context.close();await browser.close(); }
