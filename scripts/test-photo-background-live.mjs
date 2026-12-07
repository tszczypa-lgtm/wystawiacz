import assert from "node:assert/strict";
import {readFile,mkdir,mkdtemp} from "node:fs/promises";
import {createServer} from "node:http";
import {pathToFileURL,fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const source=await readFile(new URL("../public/wystawiacz/photo-background-worker.js",import.meta.url),"utf8");
const files=JSON.parse(await readFile(new URL("../public/wystawiacz/photo-background-assets/manifest.json",import.meta.url),"utf8")).files;
for(const file of files){const bytes=await readFile(new URL(`../public/wystawiacz/photo-background-assets/${file.file}`,import.meta.url));assert.equal(bytes.length,file.bytes);assert.equal(createHash("sha256").update(bytes).digest("hex"),file.sha256);}
const requests=[],external=[];let denied="";
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,"http://fixture").pathname;requests.push({path,method:req.method});res.setHeader("Cache-Control","no-store");
  if(denied&&path.includes(denied)){res.statusCode=503;return res.end("Unavailable");}
  if(path==="/worker.js"){res.setHeader("Content-Type","text/javascript");return res.end(source);}
  if(path.startsWith("/photo-background-assets/")&&!path.includes("..")){
    try{const bytes=await readFile(new URL("../public/wystawiacz"+path,import.meta.url));res.setHeader("Content-Type",path.endsWith(".mjs")?"text/javascript":path.endsWith(".wasm")?"application/wasm":"application/octet-stream");return res.end(bytes);}catch{res.statusCode=404;return res.end("Not found");}
  }
  res.setHeader("Content-Type","text/html");res.end("<!doctype html><title>Local background model test</title>");
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));let browser;
try{
  console.log("Starting CPU-only background test...");
  await mkdir(new URL("../outputs/photo-editor/",import.meta.url),{recursive:true});
  const profile=await mkdtemp(fileURLToPath(new URL("../outputs/photo-editor/live-profile-",import.meta.url)));
  browser=await chromium.launchPersistentContext(profile,{headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||"chrome",args:["--disable-gpu"],timeout:20000});
  await browser.route("**/*",route=>{const url=new URL(route.request().url());if(url.protocol.startsWith("http")&&url.hostname!=="127.0.0.1"){external.push(url.href);return route.abort();}return route.continue();});
  const page=await browser.newPage();page.on("console",message=>{if(message.text().startsWith("model:"))console.log(message.text());});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  console.log("Browser ready; starting local worker...");
  const run=()=>page.evaluate(async()=>{
    const canvas=document.createElement("canvas");canvas.width=320;canvas.height=240;
    const ctx=canvas.getContext("2d");ctx.fillStyle="#ddd7cc";ctx.fillRect(0,0,320,240);
    ctx.shadowColor="#444";ctx.shadowBlur=10;ctx.fillStyle="#282c32";ctx.beginPath();ctx.roundRect(70,50,180,140,12);ctx.fill();ctx.shadowBlur=0;
    ctx.fillStyle="#aaa";ctx.fillRect(95,65,130,100);ctx.fillStyle="#ed7020";ctx.fillRect(100,175,120,20);
    for(const [x,y] of [[85,65],[235,65],[85,175],[235,175]]){ctx.fillStyle="#ccc";ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();ctx.fillStyle="#333";ctx.fillRect(x-3,y-1,6,2);}
    const file=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    const started=Date.now();
    return new Promise((resolve,reject)=>{
      const worker=new Worker("/worker.js",{type:"module"}),timeout=setTimeout(()=>{worker.terminate();reject(Error("Live model exceeded 180 seconds"));},180000);let step=-1;
      const done=()=>{clearTimeout(timeout);worker.terminate();};
      worker.onerror=event=>{done();reject(Error(event.message));};
      worker.onmessage=async({data})=>{
        if(data.type==="progress"){const next=Math.floor((data.percent||0)/25);if(next!==step){step=next;console.log("model:",data.message||`${data.percent}%`);}return;}
        if(data.type==="error"){done();resolve({error:data.message,code:data.code,detail:data.detail});return;}
        try{const image=await createImageBitmap(data.blob);canvas.width=image.width;canvas.height=image.height;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0);image.close();const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;let min=255,max=0;for(let i=3;i<pixels.length;i+=4){min=Math.min(min,pixels[i]);max=Math.max(max,pixels[i]);}done();resolve({width:canvas.width,height:canvas.height,minAlpha:min,maxAlpha:max,bytes:data.blob.size,elapsedMs:Date.now()-started});}catch(error){done();reject(error);}
      };
      worker.postMessage({file});
    });
  });
  const result=await run();
  assert.equal(result.error,undefined,JSON.stringify({result,requests,external}));
  assert.equal(result.width,320);assert.equal(result.height,240);assert.ok(result.bytes>0);assert.ok(result.minAlpha<result.maxAlpha,"Live model returns a nontrivial foreground mask");
  console.log("Live U2-Net background removal on synthetic component:",result,"No customer images or paid API calls; no GPU required.");
  for(const [file,code] of [["u2netp-","background_model"],["ort.wasm.bundle.min.mjs","background_runtime"],["ort-wasm-simd-threaded.wasm","background_engine"]]){
    denied=file;await page.evaluate(()=>caches.delete("wystawiacz-background-model-v1"));
    const result=await run();assert.equal(result.code,code,JSON.stringify(result));assert.ok(result.error&&!result.error.startsWith("Failed to fetch"));
  }
  assert.deepEqual(external,[],"All runtime, WASM and model requests stay on Wystawiacz even when external hosts are blocked");
  assert.ok(requests.every(request=>request.method==="GET"),"Source photos are never uploaded");
  console.log("Self-hosted background assets: hashes, external-host blocking, real inference and readable runtime/model/WASM download errors passed.");
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
