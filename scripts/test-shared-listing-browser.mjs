import assert from "node:assert/strict";
import {readFile,mkdir,mkdtemp} from "node:fs/promises";
import {createServer} from "node:http";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=new URL("../public/",import.meta.url),db=new Map(),errors=[];
let ai=0,conflicts=0;
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://fixture"),path=url.pathname;
  res.setHeader("Cache-Control","no-store");
  if(path.startsWith("/api/")){
    res.setHeader("Content-Type","application/json");
    if(path==="/api/workspace/tool-session"){
      if(req.method==="GET"){const row=db.get(url.searchParams.get("id"));res.statusCode=row?200:404;res.end(JSON.stringify(row||{message:"Missing"}));return;}
      let raw="";for await(const chunk of req)raw+=chunk;const data=JSON.parse(raw),previous=db.get(data.id);
      if((previous?.revision||0)!==data.revision){conflicts++;res.statusCode=409;res.end('{}');return;}
      const row={revision:data.revision+1,payload:data.payload};db.set(data.id,row);res.end(JSON.stringify({revision:row.revision}));return;
    }
    if(path==="/api/workspace/sessions"){res.end(JSON.stringify({sessions:[...db].map(([id,row])=>({id,name:row.payload.name,updated_at:new Date().toISOString()}))}));return;}
    if(path.startsWith("/api/publication-status/")){res.end(JSON.stringify({id:path.split('/').at(-1),status:"ACTIVE",errors:[]}));return;}
    if(path.endsWith("/status")){res.end(JSON.stringify({aiEnabled:false,publishing:false}));return;}
    if(path.includes("suggest")||path.includes("label"))ai++;
    if(path.endsWith("/health")){res.end(JSON.stringify({connected:false}));return;}
    if(path==="/api/workspace/vehicles"){res.end('{"vehicles":[]}');return;}
    res.statusCode=503;res.end('{"message":"Fixture unavailable"}');return;
  }
  try{
    if(path==='/wystawiacz-beta/web-auth.js'){res.setHeader('Content-Type','text/javascript');res.end('window.getWystawiaczToken=async()=>"fixture-token";');return;}
    if(!/^\/(?:wystawiacz-beta|wystawiacz)\/[a-z0-9./-]+$/i.test(path)||path.includes(".."))throw Error();
    const body=await readFile(new URL(path.slice(1),root));
    res.setHeader("Content-Type",path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');res.end(body);
  }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base=`http://127.0.0.1:${server.address().port}`,owner="00000000-0000-0000-0000-000000000001",phone=crypto.randomUUID(),part=crypto.randomUUID();
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const contexts=[];
try{
  await mkdir(new URL('../outputs/checks/',import.meta.url),{recursive:true});
  async function computer(){
    const profile=await mkdtemp(fileURLToPath(new URL('../outputs/checks/shared-',import.meta.url)));
    const browser=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,viewport:{width:1440,height:1000}});contexts.push(browser);
    await browser.addInitScript(()=>{window.getWystawiaczToken=async()=>"fixture-token";});
    const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
    await page.goto(`${base}/wystawiacz-beta/index.html#owner=${owner}&release=1&mode=phone`);
    await page.waitForFunction(()=>window.BetaWorkflow?.cloudReady());return page;
  }
  const first=await computer();
  await first.evaluate(async({phone,part})=>{
    state.products=[{id:part,mobileCaptureSessionId:phone,title:"MODUL BSI",stock:1,photoNames:["part.jpg"],enteredPartNumber:"9819855580",categoryId:"123",parameterValues:{oem:{values:["9819855580"]}},descriptionText:"**{{CZESC}}**\nSprawny",betaComment:"Modul",mobileImportedComment:"Modul",betaAIProposal:{partNumber:"9819855580",warnings:[]},betaPhotoCodes:{"label.jpg":{excluded:true}},allegroOfferId:"123456"}];renderProducts();await BetaWorkflow.save();
  },{phone,part});
  await first.waitForFunction(()=>document.querySelector('#sharedListingStatus')?.textContent.startsWith('Zapisano na koncie'));
  const second=await computer();
  await second.evaluate(async({phone,part})=>{await BetaWorkflow.importCapture(phone,[{id:part,comment:"Modul",photoNames:[],expectedPhotos:["part.jpg"]}]);},{phone,part});
  const loaded=await second.evaluate(()=>state.products[0]);
  assert.equal(loaded.enteredPartNumber,"9819855580");assert.equal(loaded.title,"MODUL BSI");assert.equal(loaded.allegroOfferId,"123456");assert.equal(loaded.betaPhotoCodes["label.jpg"].excluded,true);assert.equal(loaded.parameterValues.oem.values[0],"9819855580");assert.ok(loaded.descriptionText.startsWith("**{{CZESC}}**"));
  await second.evaluate(async()=>{
    Object.assign(state.products[0],{allegroPublicationStatus:"ACTIVE",allegroStatusCheckedAt:Date.now(),ovokoResult:{done:true,partId:"234567",partIds:["234567"]},ovokoStatus:"Ovoko: wystawiono / ID 234567"});
    renderProducts();await BetaWorkflow.save();await BetaShared.save();
  });
  await second.waitForFunction(()=>document.querySelector('#sharedListingStatus')?.textContent.startsWith('Zapisano na koncie'));
  await first.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await first.waitForFunction(()=>state.products[0]?.ovokoResult?.partId==="234567");
  assert.equal(await first.locator('[data-portal="Ovoko"]').first().textContent(),"Wystawiona","Owner sees colleague's publication without re-analysis");
  await first.evaluate(()=>BetaWorkflow.save());
  await first.reload();await first.waitForFunction(()=>window.BetaWorkflow&&document.querySelector('#betaStorageStatus')?.textContent);
  if(!await first.evaluate(()=>BetaWorkflow.cloudReady()))await first.evaluate(()=>document.querySelector('#betaRestore').onclick());
  await first.waitForFunction(()=>BetaWorkflow.cloudReady()&&state.products[0]?.ovokoResult?.done);
  assert.equal(await first.evaluate(()=>state.products[0].ovokoResult.partId),"234567","Shared publication survives owner reload");
  if(!await second.locator('#betaSessionsDialog').evaluate(node=>node.open)) await second.locator('#betaOpenSessions').click();
  await second.getByRole('button',{name:'Otworz z konta',exact:true}).click();await second.getByRole('dialog').getByRole('button',{name:/telefon/}).click();
  await second.locator('dialog').filter({has:second.getByRole('heading',{name:'Wspolne sesje na koncie',exact:true})}).waitFor({state:'detached'});
  await new Promise(resolve=>setTimeout(resolve,1500));
  // Simulate another computer committing a new revision after this reader opened it.
  const row=[...db.values()][0];row.revision++;row.payload.products[0].price="100";
  await second.evaluate(async()=>{state.products[0].price="999";await BetaWorkflow.save();});
  await second.getByText(/Nie zsynchronizowano:.*drugim komputerze/).waitFor({state:'attached'});
  assert.equal([...db.values()][0].payload.products[0].price,"100");
  const conflicted=[...db.values()][0];conflicted.revision++;Object.assign(conflicted.payload.products[0],{allegroPublicationStatus:"ENDED",allegroStatusCheckedAt:Date.now()+1000});
  await second.evaluate(()=>BetaShared.refresh());
  await second.waitForFunction(()=>state.products[0].allegroPublicationStatus==="ENDED");
  assert.equal(await second.evaluate(()=>state.products[0].price),"999","Receipt-only refresh preserves conflicting local price");
  assert.equal([...db.values()][0].payload.products[0].price,"100");
  assert.match(await second.locator('#sharedListingStatus').textContent(),/Konflikt pol/);
  assert.equal(ai,0,"No AI re-analysis or billing");assert.deepEqual(errors,[]);
  console.log("PASS: two isolated browsers, phone hydration, colleague publication on focus + owner reload, shared session chooser, conflict-safe read-only receipts, zero AI requests.");
}catch(error){for(const context of contexts){for(const page of context.pages())console.error(await page.evaluate(()=>({status:document.querySelector('#betaStorageStatus')?.textContent,cloud:document.querySelector('#sharedListingStatus')?.textContent,ready:window.BetaWorkflow?.cloudReady(),shared:Boolean(window.BetaShared)})).catch(()=>null));}console.error(errors);throw error;}
finally{for(const context of contexts)await context.close();await new Promise(resolve=>server.close(resolve));}
