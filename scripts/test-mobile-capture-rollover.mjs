import assert from "node:assert/strict";
import {build} from "esbuild";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const owner="00000000-0000-0000-0000-000000000001";
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const bundle=await build({stdin:{contents:`import React from "react";import{createRoot}from"react-dom/client";import{MobileCapture}from"./app/panel/mobile/capture/mobile-capture";import * as model from "./lib/mobile-capture";import * as client from "./lib/mobile-capture-client";window.fixture={...model,...client,mount(){window.reactRoot=createRoot(document.getElementById("root"));window.reactRoot.render(<MobileCapture/>);}};`,resolveDir:root,loader:"tsx"},bundle:true,write:false,format:"iife",platform:"browser",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},plugins:[{name:"auth-fixture",setup(builder){builder.onResolve({filter:/(?:^@\/lib\/|^\.\/)supabase$/},()=>({path:"auth",namespace:"fixture"}));builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:`export function createSupabaseBrowserClient(){return{auth:{getSession:async()=>({data:{session:{access_token:"fixture",user:{id:"${owner}"}}}})}}}`,loader:"js"}));}}]});
const browser=await chromium.launch({channel:"chrome",headless:true});
const rows=new Map(),calls=[],errors=[];let holdId,held,release,conflictId;
try{
 const page=await browser.newPage();page.on("pageerror",e=>errors.push(e.message));
 const until=async(check,arg)=>{for(let i=0;i<300;i++){if(await page.evaluate(check,arg))return;await new Promise(resolve=>setTimeout(resolve,100));}throw Error("Timed out waiting for stored capture state");};
 await page.route("https://capture.test/**",async route=>{
  const request=route.request(),url=new URL(request.url()),id=url.searchParams.get("id");
  if(!url.pathname.startsWith("/api/"))return route.fulfill({contentType:"text/html",body:'<div id="root"></div>'});
  assert.ok(url.pathname.startsWith("/api/capture/"));
  assert.ok(["GET","PUT"].includes(request.method()),"Metadata only: no image/audio uploads");
  calls.push({path:url.pathname,id,method:request.method()});
  if(url.pathname.endsWith("/sessions"))return route.fulfill({json:{owner,sessions:[...rows].map(([id,row])=>({id,name:row.payload.name}))}});
  assert.ok(url.pathname.endsWith("/session"));
  if(request.method()==="GET")return route.fulfill({json:{owner,...rows.get(id)}});
  const data=request.postDataJSON();
  if(id===holdId){holdId=undefined;held=true;await new Promise(resolve=>{release=resolve;});}
  const previous=rows.get(id);
  if(id===conflictId||(previous?.revision||0)!==data.revision)return route.fulfill({status:409,json:{message:"Conflict"}});
  assert.equal(JSON.stringify(data).includes("data:image"),false);
  rows.set(id,{payload:data.payload,revision:data.revision+1});
  return route.fulfill({json:{owner,revision:data.revision+1}});
 });
 await page.goto("https://capture.test");await page.addScriptTag({content:bundle.outputFiles[0].text});
 const seed=await page.evaluate(async owner=>{
  const f=window.fixture,db=await f.openCaptureStore(owner);window.db=db;
  const session=f.newCaptureSession(),other=f.newCaptureSession();
  if(session.name===other.name)throw Error("Names must be unique");
  if(!/\d{2}:\d{2}:\d{2} [a-f0-9]{8}$/.test(session.name))throw Error("Datetime and short UUID required");
  session.parts=Array.from({length:100},()=>f.newCapturePart());session.currentPartId=session.parts[99].id;session.parts[99].comment="Last part";
  const image=new Blob(["original image bytes"],{type:"image/jpeg"}),part=session.parts[0],id=crypto.randomUUID();
  part.photos=[{id,name:f.photoName(part.id,id,image.type),mime:image.type,size:image.size,sha256:await f.captureHash(image)}];
  await f.captureWrite(db,"files",f.captureFileKey(session.id,part.id,id),image);
  await f.captureWrite(db,"drafts",session.id,{payload:session,revision:0,dirty:true,updatedAt:1,localVersion:"initial"});
  const next=f.advanceCapture(session);if(!next.name.endsWith(" - czesc 2"))throw Error("Missing suffix 2");
  next.parts=Array.from({length:100},()=>({...f.newCapturePart(),comment:"filled"}));next.currentPartId=next.parts[99].id;
  if(!f.advanceCapture(next).name.endsWith(" - czesc 3"))throw Error("Missing suffix 3");
  const legacy={...session,parts:Array.from({length:200},()=>f.newCapturePart())};legacy.currentPartId=legacy.parts[199].id;f.validateCapture(legacy);
  legacy.parts.push(f.newCapturePart());let rejected=false;try{f.validateCapture(legacy);}catch{rejected=true;}if(!rejected)throw Error("Legacy validator limit lost");
  const empty=f.newCaptureSession();if(f.advanceCapture(empty)!==empty)throw Error("Empty last part advanced");
  Object.defineProperty(navigator,"onLine",{configurable:true,value:false});f.mount();
  return{id:session.id,name:session.name,photoKey:f.captureFileKey(session.id,part.id,id)};
 },owner);
 const next=()=>page.getByRole("button",{name:"Nastepna czesc",exact:true});
 const idle=()=>page.waitForFunction(()=>document.querySelector('button[aria-label="Ustawienia"]')?.disabled===false);
 await page.getByRole("heading",{name:"Czesc 100 / 100",exact:true}).waitFor();
 await page.evaluate(()=>{const original=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(stores,mode,...rest){if(mode==="readwrite"&&stores==="drafts"){IDBDatabase.prototype.transaction=original;throw Error("Simulated disk full");}return original.call(this,stores,mode,...rest);};});
 await next().click();await page.getByRole("alert").filter({hasText:"Nie zapisano lokalnie"}).waitFor();await idle();
 assert.equal(await page.evaluate(async()=> (await window.fixture.captureRead(window.db,"drafts")).length),1,"Failed local save cannot advance or create a continuation");
 await page.getByRole("heading",{name:"Czesc 100 / 100",exact:true}).waitFor();
 await page.getByLabel("Komentarz dla AI").fill("Last part retry");await next().click();
 await page.getByRole("heading",{name:"Czesc 1 / 1",exact:true}).waitFor();await idle();
 assert.equal(await next().isDisabled(),true,"Empty last part cannot advance");
 const rollover=await page.evaluate(async()=>{const f=window.fixture;return{drafts:await f.captureRead(window.db,"drafts"),files:await f.captureRead(window.db,"files")};});
 assert.equal(rollover.drafts.length,2);const old=rollover.drafts.find(x=>x.payload.id===seed.id),continuation=rollover.drafts.find(x=>x.payload.id!==seed.id);
 assert.equal(old.payload.parts.length,100);assert.equal(old.nextSessionId,continuation.payload.id);assert.equal(continuation.payload.name,seed.name+" - czesc 2");assert.equal(rollover.files.length,1);
 await page.getByLabel("Komentarz dla AI").fill("Continuation text");await next().click();await page.getByRole("heading",{name:"Czesc 2 / 2",exact:true}).waitFor();
 await page.getByRole("button",{name:"Ustawienia",exact:true}).click();await page.getByLabel("Sesja telefonu").selectOption(seed.id);
 await page.getByLabel("Wybierz czesc").selectOption({index:0});await page.getByRole("button",{name:"Wroc do aparatu",exact:true}).click();
 await next().click();await page.getByRole("heading",{name:"Czesc 2 / 100",exact:true}).waitFor();await idle();
 assert.equal(await next().isDisabled(),false,"Earlier empty part navigates to existing next part");
 await page.getByRole("button",{name:"Ustawienia",exact:true}).click();await page.getByLabel("Wybierz czesc").selectOption({index:99});await page.getByRole("button",{name:"Wroc do aparatu",exact:true}).click();await next().click();
 await page.getByRole("heading",{name:"Czesc 2 / 2",exact:true}).waitFor();await idle();
 assert.equal(await page.evaluate(async()=> (await window.fixture.captureRead(window.db,"drafts")).length),2,"Revisiting old session reuses continuation");
 assert.equal(calls.filter(x=>x.method==="PUT").length,0,"Offline continuation never waits for server");
 await page.evaluate(()=>{Object.defineProperty(navigator,"onLine",{configurable:true,value:true});dispatchEvent(new Event("online"));});
 await until(async()=> {const drafts=await window.fixture.captureRead(window.db,"drafts");return drafts.length===2&&drafts.every(draft=>!draft.dirty);});
 assert.equal(rows.size,2,"Reconnect syncs all dirty sessions, not only active");
 assert.equal(rows.get(seed.id).payload.parts.length,100);assert.equal(rows.get(continuation.payload.id).payload.parts[0].comment,"Continuation text");
 await page.getByLabel("Komentarz dla AI").fill("Automatic debounce");
 await until(async id=>(await window.fixture.captureRead(window.db,"drafts",id)).dirty===false,continuation.payload.id);
 assert.equal(rows.get(continuation.payload.id).payload.parts[1].comment,"Automatic debounce");
 await page.evaluate(()=>window.reactRoot.unmount());

 // Hold the metadata request while a newer local edit is committed.
 holdId=continuation.payload.id;held=false;
 await page.evaluate(async id=>{const f=window.fixture,draft=await f.captureRead(window.db,"drafts",id);draft.dirty=true;draft.localVersion="request-version";draft.payload.name="Before request";await f.captureWrite(window.db,"drafts",id,draft);window.syncResult=f.syncCapture(window.db,draft,"00000000-0000-0000-0000-000000000001",false);},holdId);
 while(!held)await new Promise(resolve=>setTimeout(resolve,10));
 await page.evaluate(async id=>{const f=window.fixture,draft=await f.captureRead(window.db,"drafts",id);draft.payload.name="Edited during request";draft.localVersion="new-version";draft.dirty=true;await f.captureWrite(window.db,"drafts",id,draft);},continuation.payload.id);
 release();
 const concurrent=await page.evaluate(async()=>{await window.syncResult;return window.fixture.captureRead(window.db,"drafts",await window.syncResult.then(x=>x.payload.id));});
 assert.equal(concurrent.payload.name,"Edited during request");assert.equal(concurrent.dirty,true);assert.equal(concurrent.revision,rows.get(continuation.payload.id).revision);
 await page.evaluate(async id=>{const f=window.fixture,d=await f.captureRead(window.db,"drafts",id);await Promise.all([f.syncCapture(window.db,d,"00000000-0000-0000-0000-000000000001",false),f.syncCapture(window.db,d,"00000000-0000-0000-0000-000000000001",false)]);},continuation.payload.id);
 assert.equal(rows.get(continuation.payload.id).payload.name,"Edited during request","Serialized sync uses latest local payload and CAS revision");

 conflictId=seed.id;const beforeConflict=structuredClone(rows.get(seed.id));
 rows.get(seed.id).payload.name="Colleague changed server";rows.get(seed.id).revision++;
 const conflict=await page.evaluate(async id=>{const f=window.fixture,draft=await f.captureRead(window.db,"drafts",id);draft.payload.name="Local conflict";draft.localVersion="conflict";draft.dirty=true;await f.captureWrite(window.db,"drafts",id,draft);let error="";try{await f.syncCapture(window.db,draft,"00000000-0000-0000-0000-000000000001",false);}catch(e){error=e.message;}return{error,draft:await f.captureRead(window.db,"drafts",id),files:await f.captureRead(window.db,"files")};},seed.id);
 assert.match(conflict.error,/Konflikt/);assert.equal(conflict.draft.payload.name,"Local conflict");assert.equal(conflict.draft.dirty,true);assert.equal(conflict.files.length,1);assert.equal(rows.get(seed.id).payload.name,"Colleague changed server");assert.equal(beforeConflict.payload.parts.length,100);
 assert.deepEqual(errors,[]);
 console.log("PASS: PWA 100-part rollover/reuse, suffix 2/3, unique names, legacy 200 validation, empty/earlier navigation, failed local-write guard, offline local retention, all-session reconnect + debounce autosync, concurrent-edit acknowledgements, serialized CAS, conflicts and original images retained; no photo/audio uploads. All network mocked.");
}finally{release?.();await browser.close();}
