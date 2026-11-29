import assert from "node:assert/strict";
import {readFile,mkdir} from "node:fs/promises";
import {fileURLToPath,pathToFileURL} from "node:url";
import {build} from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),root=fileURLToPath(new URL("../",import.meta.url)),owner="00000000-0000-0000-0000-000000000001";
const css=await postcss([tailwind({base:root})]).process(await readFile(new URL("../app/globals.css",import.meta.url),"utf8"),{from:root+"/app/globals.css"});
const bundle=await build({stdin:{contents:'import React from "react";import{createRoot}from"react-dom/client";import{MobileCapture}from"./app/panel/mobile/capture/mobile-capture";import{PhoneInstall}from"./app/telefon/phone-install";createRoot(document.getElementById("root")).render(location.pathname==="/telefon"?<PhoneInstall/>:<MobileCapture/>);',resolveDir:root,loader:"tsx"},bundle:true,write:false,format:"iife",platform:"browser",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},plugins:[{name:"auth-fixture",setup(builder){builder.onResolve({filter:/(?:^@\/lib\/|^\.\/)supabase$/},()=>({path:"session",namespace:"fixture"}));builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:`export function createSupabaseBrowserClient(){return{auth:{getSession:async()=>({data:{session:{access_token:"fixture",user:{id:window.fixtureOwner||"${owner}"}}}})}}}`,loader:"js"}));}}]});
const browser=await chromium.launch({headless:true,channel:"chrome"});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true}),page=await context.newPage(),errors=[],calls=[],sessions=new Map(),audio=new Map();let loseAck=true;page.on("pageerror",error=>errors.push(error.message));
 await page.addInitScript(()=>{
  window.cameraStreams=[];window.cameraStops=0;
  Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async options=>{
   if(options.video){
    if(window.cameraDenied)throw new DOMException("denied","NotAllowedError");
    const canvas=document.createElement("canvas");canvas.width=600;canvas.height=900;const context=canvas.getContext("2d");
    const paint=()=>{context.fillStyle="blue";context.fillRect(0,0,600,225);context.fillStyle="red";context.fillRect(0,225,600,450);context.fillStyle="lime";context.fillRect(0,675,600,225);};paint();
    const stream=canvas.captureStream(15),timer=setInterval(paint,66);
    for(const track of stream.getTracks()){const stop=track.stop.bind(track);track.stop=()=>{clearInterval(timer);window.cameraStops++;stop();};}
    window.cameraStreams.push(stream);return stream;
   }
   return{getTracks:()=>[{stop(){}}]};
  }});
  window.MediaRecorder=class{static isTypeSupported(){return true;}constructor(){this.state="inactive";this.mimeType="audio/webm";}start(){this.state="recording";}stop(){this.state="inactive";this.ondataavailable?.({data:new Blob(["mock voice"],{type:this.mimeType})});setTimeout(()=>this.onstop?.(),0);}};
 });
 await page.route("https://capture.test/**",async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(path.includes("vendor/qrcode"))return route.fulfill({contentType:"text/javascript",body:await readFile(new URL("../public/wystawiacz-beta/vendor/qrcode-1.4.4.js",import.meta.url),"utf8")});
  if(!path.startsWith("/api/"))return route.fulfill({contentType:"text/html",body:'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>'});
  assert.ok(path.startsWith("/api/capture/"),"No publication or AI endpoints");calls.push({path,method:request.method(),body:request.method()==="PUT"?request.postDataJSON():undefined});
  if(path.endsWith("/sessions"))return route.fulfill({json:{owner,sessions:[...sessions.values()].map(value=>({id:value.payload.id,name:value.payload.name}))}});
  const id=url.searchParams.get("id");
  if(path.endsWith("/session")){if(request.method()==="PUT"){const data=request.postDataJSON(),previous=sessions.get(id);if((previous?.revision||0)!==data.revision)return route.fulfill({status:409,json:{owner,conflict:true}});const value={owner,payload:data.payload,revision:data.revision+1};sessions.set(id,value);if(loseAck){loseAck=false;return route.fulfill({status:502,json:{message:"Utracone potwierdzenie testowe"}});}return route.fulfill({json:{owner,revision:value.revision}});}const reorder=value=>Array.isArray(value)?value.map(reorder):value&&typeof value==="object"?Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,reorder(item)])):value;return route.fulfill({json:reorder(sessions.get(id))});}
  const key=url.search;
  if(request.method()==="POST"){audio.set(key,request.postDataBuffer());const part=sessions.get(id).payload.parts.find(value=>value.id===url.searchParams.get("partId"));return route.fulfill({json:{owner,saved:true,sha256:part.audio.sha256}});}
  return audio.has(key)?route.fulfill({contentType:"audio/webm",body:audio.get(key)}):route.fulfill({status:404,json:{message:"missing"}});
 });
 async function open(path){await page.goto("https://capture.test"+path);await page.addStyleTag({content:css.css});await page.addScriptTag({content:bundle.outputFiles[0].text});}
 const shots=()=>page.getByRole("button",{name:"Zdjecie",exact:true}),pictures=()=>page.getByRole("button",{name:"Przeglad zdjec",exact:true});
 const readyCamera=()=>page.waitForFunction(()=>document.querySelector('button[aria-label="Zdjecie"]')?.disabled===false);
 const settings=async()=>{await page.getByRole("button",{name:"Ustawienia",exact:true}).click();await page.getByRole("heading",{name:"Ustawienia",exact:true}).waitFor();};
 const back=async()=>{await page.getByRole("button",{name:"Wroc do aparatu",exact:true}).click();await readyCamera();};
 const snap=async()=>{await readyCamera();const count=Number(await pictures().textContent());await shots().click();await page.waitForFunction(expected=>document.querySelector('button[aria-label="Przeglad zdjec"]')?.textContent.trim()===String(expected),count+1);await readyCamera();};
 const showPictures=async()=>{await pictures().click();};
 const imageSize=()=>page.getByAltText("Zdjecie czesci").evaluate(async image=>{await image.decode();return[image.naturalWidth,image.naturalHeight];});
 await open("/panel/mobile/capture");await readyCamera();
 assert.equal(await page.getByLabel("Komentarz dla AI").count(),0,"Camera screen has no form");
 assert.equal(await page.getByRole("button",{name:"Zapisz sesje i nagrania na serwerze"}).count(),0,"Sync stays in settings");
 await snap();await showPictures();assert.deepEqual(await imageSize(),[600,900],"Automatic mode keeps upright portrait source");
 await page.getByRole("button",{name:"Usun to zdjecie",exact:true}).click();await page.getByText("Brak zdjec tej czesci.",{exact:true}).waitFor();await back();
 await snap();await page.getByRole("button",{name:"Usun ostatnie zdjecie",exact:true}).click();await page.waitForFunction(()=>document.querySelector('button[aria-label="Przeglad zdjec"]').textContent.trim()==="0");
 await settings();assert.ok(await page.evaluate(()=>cameraStreams.every(stream=>stream.getTracks().every(track=>track.readyState==="ended"))),"Camera releases hardware in settings");
 await page.getByLabel("Kadr zdjec").selectOption("landscape");await back();await snap();await showPictures();
 assert.deepEqual(await imageSize(),[600,450],"Landscape output works while viewport and sensor remain portrait");
 const cropPixel=await page.getByAltText("Zdjecie czesci").evaluate(image=>{const canvas=document.createElement("canvas");canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const context=canvas.getContext("2d");context.drawImage(image,0,0);return [...context.getImageData(10,10,1,1).data];});
 assert.ok(cropPixel[0]>240&&cropPixel[1]<15&&cropPixel[2]<15,"Centered crop is upright, not a sideways rotation");
 const deletedId=await page.getByAltText("Zdjecie czesci").getAttribute("data-photo-id");
 await back();await snap();await showPictures();await page.getByRole("button",{name:"Poprzednie zdjecie",exact:true}).click();await page.getByRole("button",{name:"Usun to zdjecie",exact:true}).click();await page.waitForFunction(id=>document.querySelector('[data-photo-id]')?.getAttribute("data-photo-id")!==id,deletedId);assert.notEqual(await page.getByAltText("Zdjecie czesci").getAttribute("data-photo-id"),deletedId,"Gallery deletes selected image, not necessarily the last");
 await back();await page.getByRole("button",{name:"Nagraj komentarz",exact:true}).click();await page.getByRole("button",{name:"Zatrzymaj nagranie",exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:"Nastepna czesc",exact:true}).isDisabled(),true);assert.equal(await page.getByRole("button",{name:"Ustawienia",exact:true}).isDisabled(),true);await page.getByRole("button",{name:"Zatrzymaj nagranie",exact:true}).click();await page.getByRole("button",{name:"Nagraj komentarz",exact:true}).waitFor();
 await settings();await page.getByLabel("Komentarz dla AI").fill("Radio ABC-123, pekniety uchwyt.");
 await page.getByRole("button",{name:"Zapisz sesje i nagrania na serwerze"}).click();await page.getByRole("alert").filter({hasText:"Utracone potwierdzenie"}).waitFor();assert.equal(audio.size,0);await page.getByRole("button",{name:"Zapisz sesje i nagrania na serwerze"}).click();await page.getByRole("status").filter({hasText:"Potwierdzono zapis"}).waitFor();assert.equal(audio.size,1);
 const payload=[...sessions.values()][0].payload;assert.equal(payload.parts[0].comment,"Radio ABC-123, pekniety uchwyt.");assert.equal(payload.parts[0].photos.length,1);assert.notEqual(payload.parts[0].photos[0].id,deletedId);assert.equal(JSON.stringify(payload).includes("data:image"),false);
 const cachedKeys=await page.evaluate(owner=>new Promise((resolve,reject)=>{const request=indexedDB.open(`wystawiacz-mobile-capture-${owner}`,1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,transaction=db.transaction("files"),keys=transaction.objectStore("files").getAllKeys();keys.onsuccess=()=>resolve(keys.result);transaction.oncomplete=()=>db.close();};}),owner);
 assert.equal(cachedKeys.length,2,"Deleted photos release local storage; one photo and one recording remain");assert.equal(cachedKeys.some(key=>key.endsWith(`/${deletedId}`)),false);
 await back();await page.getByRole("button",{name:"Nastepna czesc",exact:true}).click();await page.getByRole("heading",{name:"Czesc 2 / 2",exact:true}).waitFor();await readyCamera();assert.equal(audio.size,1);
 await snap();await settings();assert.equal(await page.getByLabel("Komentarz dla AI").inputValue(),"");await page.getByLabel("Komentarz dla AI").fill("Druga czesc");await back();
 await page.evaluate(()=>{Object.defineProperty(navigator,"onLine",{configurable:true,value:false});dispatchEvent(new Event("offline"));});
 const before=calls.length;await page.getByRole("button",{name:"Nastepna czesc",exact:true}).click();await page.getByRole("heading",{name:"Czesc 3 / 3",exact:true}).waitFor();assert.equal(calls.length,before);
 await settings();await page.getByText("Zdjecia i eksport",{exact:true}).click();await page.getByRole("button",{name:/Przygotuj ZIP 1/}).click();await page.getByRole("link",{name:"Pobierz ZIP / Zapisz w Plikach"}).waitFor();const downloaded=page.waitForEvent("download");await page.getByRole("link",{name:"Pobierz ZIP / Zapisz w Plikach"}).click();await mkdir(new URL("../outputs/mobile-capture/",import.meta.url),{recursive:true});await(await downloaded).saveAs(fileURLToPath(new URL("../outputs/mobile-capture/phone-test.zip",import.meta.url)));
 await page.evaluate(()=>{Object.defineProperty(navigator,"onLine",{configurable:true,value:true});dispatchEvent(new Event("online"));});assert.equal(calls.length,before,"Reconnect does not replay writes");
 await page.getByRole("button",{name:"Zapisz sesje i nagrania na serwerze"}).click();await page.getByRole("status").filter({hasText:"Potwierdzono zapis"}).waitFor();assert.equal([...sessions.values()][0].payload.parts.length,3);assert.equal(calls.filter(value=>value.method==="POST").length,1);
 await open("/panel/mobile/capture");await readyCamera();await page.getByRole("heading",{name:"Czesc 3 / 3",exact:true}).waitFor();
 await settings();assert.equal(await page.getByLabel("Kadr zdjec").inputValue(),"landscape","Framing preference survives reload");await page.getByLabel("Wybierz czesc").selectOption({index:0});await back();assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2),"Portrait camera fits one screen");await page.screenshot({path:fileURLToPath(new URL("../outputs/mobile-capture/capture.png",import.meta.url)),fullPage:true});
 await page.setViewportSize({width:844,height:390});await readyCamera();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight+2),"Rotating phone keeps camera controls on one screen");await page.screenshot({path:fileURLToPath(new URL("../outputs/mobile-capture/capture-landscape.png",import.meta.url)),fullPage:true});await page.setViewportSize({width:390,height:844});
 await settings();await page.evaluate(()=>{window.cameraDenied=true;});await page.getByRole("button",{name:"Wroc do aparatu",exact:true}).click();await page.getByRole("alert").filter({hasText:"Zezwol tej stronie"}).waitFor();await page.evaluate(()=>{window.cameraDenied=false;});await page.getByRole("button",{name:"Wlacz podglad",exact:true}).click();await readyCamera();
 await settings();const writes=calls.filter(value=>value.method!=="GET").length;await page.evaluate(()=>{window.fixtureOwner="00000000-0000-0000-0000-000000000002";});await page.getByRole("button",{name:"Zapisz sesje i nagrania na serwerze"}).click();await page.getByRole("alert").filter({hasText:"Zmieniono konto"}).waitFor();assert.equal(calls.filter(value=>value.method!=="GET").length,writes);
 await open("/telefon");await page.getByRole("button",{name:"Dodaj aplikacje do ekranu"}).click();await page.getByRole("heading",{name:"iPhone / iPad"}).waitFor();await page.waitForFunction(()=>document.querySelector("canvas")?.dataset.ready==="true");await page.addScriptTag({content:await readFile(new URL("../public/wystawiacz-beta/vendor/jsQR-1.4.0.js",import.meta.url),"utf8")});assert.equal(await page.evaluate(()=>{const canvas=document.querySelector("canvas"),image=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height);return jsQR(image.data,image.width,image.height)?.data;}),"https://capture.test/telefon");assert.deepEqual(errors,[]);
 console.log("Mobile capture browser: live preview, portrait/landscape crop, gallery and last-photo deletion, storage cleanup, permissions recovery, responsive controls, voice guard, private sync, offline recovery, ZIP, idempotent audio, account guard and QR passed. Synthetic video; microphone/network mocked.");
}finally{await browser.close();}
