import assert from "node:assert/strict";
import {readFile,mkdir,mkdtemp} from "node:fs/promises";
import {createServer} from "node:http";
import {pathToFileURL,fileURLToPath} from "node:url";
import vm from "node:vm";

const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const requests=[];let workerMode="success";
const workerSource=await readFile(new URL("../public/wystawiacz/photo-background-worker.js",import.meta.url),"utf8");
const unsupported={URL,navigator:{},self:{location:{href:"https://fixture.test/wystawiacz/photo-background-worker.js"},postMessage:message=>requests.push(message)}};
vm.runInNewContext(workerSource,unsupported);await unsupported.self.onmessage({data:{}});
assert.equal(requests.pop().type,"error","Invalid input reports a clear error without downloading a model or uploading photos");
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,"http://fixture").pathname;requests.push({path:pathname,method:req.method});
  res.setHeader("Cache-Control","no-store");
  if(pathname.startsWith("/api/")){res.setHeader("Content-Type","application/json");return res.end(JSON.stringify({connected:false,build:"2026-06-02.35",categories:[],allowed:false}));}
  try{
    const match=pathname.match(/^\/(standard|beta|wystawiacz)\/([a-zA-Z0-9./-]+)$/);if(!match||match[2].includes(".."))throw Error("path");
    const folder=match[1]==="beta"?"wystawiacz-beta":"wystawiacz",name=match[2];
    if(name==="photo-background-worker.js"){
      res.setHeader("Content-Type","text/javascript");
      return res.end(`self.onmessage=async({data})=>{self.postMessage({type:'progress',percent:50});await new Promise(r=>setTimeout(r,${workerMode==="slow"?2000:30}));${workerMode==="error"?"self.postMessage({type:'error',message:'Testowy blad modelu'});":"const image=await createImageBitmap(data.file),canvas=new OffscreenCanvas(image.width,image.height),ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);ctx.clearRect(0,0,Math.floor(image.width/3),image.height);image.close();self.postMessage({type:'done',blob:await canvas.convertToBlob({type:'image/png'})});"}};`);
    }
    let body=await readFile(new URL(`../public/${folder}/${name}`,import.meta.url));
    if(name==="index.html")body=body.toString().replace('<script src="web-auth.js"></script>','<script>window.getWystawiaczToken=async()=>"fixture";window.BetaOwner="fixture";window.BetaStorage=localStorage;</script>');
    res.setHeader("Content-Type",name.endsWith(".js")?"text/javascript":name.endsWith(".css")?"text/css":"text/html; charset=utf-8");res.end(body);
  }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
  await mkdir(new URL("../outputs/photo-editor/",import.meta.url),{recursive:true});
  const profile=await mkdtemp(fileURLToPath(new URL("../outputs/photo-editor/ui-profile-",import.meta.url)));
  browser=await chromium.launchPersistentContext(profile,{headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||"chrome",viewport:{width:1440,height:1000},timeout:20000});
  for(const mode of ["standard","beta"]){
    const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    const setup=async()=>{
      await page.goto(`http://127.0.0.1:${server.address().port}/${mode}/index.html`);
      await page.waitForFunction(()=>window.WorkspacePhotoEditor);
      await page.evaluate(async mode=>{
        if(mode==="beta")window.BetaWorkflow={canEdit:()=>true};
        state.products=[];state.selectedPhotoNames=[];
        const canvas=document.createElement("canvas");canvas.width=800;canvas.height=600;const ctx=canvas.getContext("2d");
        ctx.fillStyle="#fff";ctx.fillRect(0,0,800,600);
        for(let x=0;x<800;x+=10){ctx.fillStyle=x%20?"#004488":"#ff6600";ctx.fillRect(x,0,10,600);}
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
        window.initialEditorFile=new File([blob],`${mode}-photo.png`,{type:"image/png",lastModified:1700000000000});
        const name=initialEditorFile.name;state.localPhotosByName.clear();state.localPhotosByName.set(name,{name,file:initialEditorFile,url:URL.createObjectURL(initialEditorFile)});
        state.selectedPhotoNames=[name];previewPhotoName="";renderPhotos();await WorkspacePhotoEditor.restoreAll();
      },mode);
    };
    await setup();
    assert.equal(await page.locator(".photo-edit-actions button").count(),2);
    assert.ok((await page.locator("#editPreviewPhoto").boundingBox()).height<=32);
    assert.equal(await page.locator("#photoEditorDialog").isVisible(),false);
    await page.locator("#editPreviewPhoto").click();
    await page.waitForFunction(()=>document.getElementById("photoEditorCanvas").width===800);
    const canvas=page.locator("#photoEditorCanvas"),undo=page.locator('[data-pe="undo"]');
    const image=()=>canvas.evaluate(canvas=>canvas.toDataURL());
    const original=await image();
    async function stroke(x1,y1,x2,y2){const box=await canvas.boundingBox();await page.mouse.move(box.x+box.width*x1,box.y+box.height*y1);await page.mouse.down();await page.mouse.move(box.x+box.width*x2,box.y+box.height*y2,{steps:10});await page.mouse.up();}
    await page.locator('[data-tool="blur"]').click();
    await stroke(.4,.4,.6,.6);assert.notEqual(await image(),original,"Blur changes the selected region");
    await undo.click();assert.equal(await image(),original,"Undo restores exact pixels");
    await page.locator('[data-tool="erase"]').click();await stroke(.5,.5,.5,.5);
    assert.equal(await canvas.evaluate(canvas=>canvas.getContext("2d").getImageData(400,300,1,1).data[3]),0);
    await page.locator('[data-pe="cancel"]').last().click();
    assert.equal(await page.evaluate(()=>state.localPhotosByName.get(previewPhotoName).file===initialEditorFile),true,"Cancel never changes the source");
    await page.locator("#editPreviewPhoto").click();await page.waitForFunction(()=>document.getElementById("photoEditorCanvas").width===800);
    await page.locator('[data-tool="crop"]').click();await stroke(.2,.2,.8,.8);await page.locator('[data-pe="crop"]').click();
    const cropped=await canvas.evaluate(canvas=>[canvas.width,canvas.height]);
    assert.ok(Math.abs(cropped[0]-480)<=2&&Math.abs(cropped[1]-360)<=2);
    await page.locator('[data-pe="save"]').click();await page.waitForFunction(()=>!document.getElementById("photoEditorDialog").open);
    const saved=await page.evaluate(async()=>{const photo=state.localPhotosByName.get(previewPhotoName),image=await createImageBitmap(photo.file),result={size:[image.width,image.height],type:photo.file.type,name:photo.file.name,original:photo.originalDiskFile===initialEditorFile,rotation:state.photoRotations.get(photo.name)};image.close();return result;});
    assert.deepEqual(saved.size,cropped);assert.equal(saved.type,"image/jpeg");assert.equal(saved.original,true);assert.equal(saved.rotation,0);
    await page.evaluate(()=>rotatePreviewPhoto(1));
    assert.deepEqual(await page.evaluate(async()=>{const image=await createImageBitmap(state.localPhotosByName.get(previewPhotoName).file),size=[image.width,image.height];image.close();return size;}),[cropped[1],cropped[0]],"Rotation uses the edited image, not the old full frame");
    await setup();
    assert.deepEqual(await page.evaluate(async()=>{const image=await createImageBitmap(state.localPhotosByName.get(previewPhotoName).file),size=[image.width,image.height];image.close();return size;}),cropped,"Edits survive reloading and relinking the original folder");
    await page.locator("#editPreviewPhoto").click();await page.waitForFunction(()=>!document.querySelector('[data-pe="download"]').disabled);
    await page.locator('[data-tool="erase"]').click();await stroke(.5,.5,.5,.5);
    await page.evaluate(()=>{window.originalIDBTransaction=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(...args){if(args[1]==="readwrite")throw Error("Testowy brak miejsca");return originalIDBTransaction.apply(this,args);};});
    await page.locator('[data-pe="save"]').click();await page.waitForFunction(()=>document.getElementById("photoEditorStatus").textContent.includes("Testowy brak miejsca"));
    assert.equal(await page.locator('[data-pe="download"]').isDisabled(),false,"Storage failure still permits downloading the edited copy");
    await page.evaluate(()=>{IDBDatabase.prototype.transaction=originalIDBTransaction;});
    await page.locator('[data-pe="save"]').click();await page.waitForFunction(()=>!document.getElementById("photoEditorDialog").open);
    const savedHash=await page.evaluate(async()=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await state.localPhotosByName.get(previewPhotoName).file.arrayBuffer()))).join(","));
    await setup();
    assert.equal(await page.evaluate(async()=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await state.localPhotosByName.get(previewPhotoName).file.arrayBuffer()))).join(",")),savedHash,"A second edit replaces the saved version for the original source, not a transient copy");
    await page.evaluate(()=>{state.products=[{id:"published",allegroOfferId:"123",photoNames:[previewPhotoName]}];renderPhotos();});
    assert.equal(await page.locator("#editPreviewPhoto").isDisabled(),true);
    await page.evaluate(()=>{state.products=[];renderPhotos();});
    workerMode="success";await page.locator("#removePhotoBackground").click();await page.waitForFunction(()=>document.getElementById("photoEditorStatus").textContent.startsWith("Tlo usuniete"));
    assert.equal(await canvas.evaluate(canvas=>canvas.getContext("2d").getImageData(0,0,1,1).data[3]),0);
    await page.locator('[data-pe="cancel"]').last().click();
    workerMode="error";await page.locator("#removePhotoBackground").click();await page.waitForFunction(()=>document.getElementById("photoEditorStatus").textContent.includes("Testowy blad"));
    assert.equal(await page.locator('[data-pe="save"]').isDisabled(),true,"A failed model never creates a changed image");
    await page.locator('[data-pe="cancel"]').last().click();
    workerMode="slow";await page.locator("#removePhotoBackground").click();await page.waitForTimeout(100);await page.locator('[data-pe="cancel"]').last().click();
    await page.locator("#editPreviewPhoto").click();await page.waitForTimeout(200);assert.equal(await page.locator('[data-pe="save"]').isDisabled(),true,"Cancelling a worker cannot affect a later editor");
    await mkdir(new URL("../outputs/photo-editor/",import.meta.url),{recursive:true});
    await page.locator("#photoEditorDialog").screenshot({path:fileURLToPath(new URL(`../outputs/photo-editor/${mode}.png`,import.meta.url))});
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.locator("#photoEditorDialog").evaluate(node=>node.scrollWidth<=node.clientWidth+1),true,"Small editor fits phone-sized screens without horizontal overflow");
    assert.deepEqual(errors,[]);await page.close();
  }
  assert.ok(requests.every(request=>!request.method||request.method==="GET"),"No photo uploads or paid API calls");
  console.log("Photo editor: compact entry buttons, crop, blur, eraser, exact undo, cancel/save, persistent source-matched edits, rotation, published locks and cancellable background worker passed in Standard and Beta. Model inference mocked; no paid API calls.");
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
