import assert from "node:assert/strict";
import {readFile,mkdir,mkdtemp} from "node:fs/promises";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=new URL("../public/",import.meta.url),db=new Map(),errors=[];
let ai=0,conflicts=0,directoryReads=0;
const base="https://shared-listing.test",owner="00000000-0000-0000-0000-000000000001",phone=crypto.randomUUID(),part=crypto.randomUUID();
async function fixture(route){
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(url.origin!==base)return route.abort();
  const json=(data,status=200)=>route.fulfill({status,json:data,headers:{"Cache-Control":"no-store"}});
  if(path.startsWith("/api/")){
    if(path==="/api/workspace/tool-session"){
      if(request.method()==="GET"){const row=db.get(url.searchParams.get("id"));return json(row||{message:"Missing"},row?200:404);}
      const data=request.postDataJSON(),previous=db.get(data.id);
      if((previous?.revision||0)!==data.revision){conflicts++;return json({},409);}
      const row={revision:data.revision+1,payload:data.payload};db.set(data.id,row);return json({revision:row.revision});
    }
    if(path==="/api/workspace/unified-sessions"){
      directoryReads++;assert.equal(request.headers().authorization,"Bearer fixture-token");
      const sessions=[...db].map(([workspaceId,row])=>({id:row.payload.phoneSessionId||workspaceId,name:row.payload.name,updated_at:new Date().toISOString(),workspaceId,format:row.payload.format,...(row.payload.phoneSessionId?{captureId:row.payload.phoneSessionId}:{}),workspaces:[{workspaceId,format:row.payload.format}]}));
      const offset=Number(url.searchParams.get("offset")||0),limit=Number(url.searchParams.get("limit")||100);
      return json({owner,sessions:sessions.slice(offset,offset+limit),nextOffset:offset+limit<sessions.length?offset+limit:null,total:sessions.length,complete:true});
    }
    if(path==="/api/capture/sessions")return json({owner,sessions:[{id:phone,name:"Sesja telefonu"}]});
    if(path==="/api/capture/session")return json({owner,revision:1,payload:{format:"wystawiacz-mobile-capture-v1",id:phone,name:"Sesja telefonu",parts:[{id:part,comment:"Modul",photos:[]}]}});
    if(path==="/api/workspace/sessions")return json({sessions:[...db].map(([id,row])=>({id,name:row.payload.name,updated_at:new Date().toISOString()}))});
    if(path.startsWith("/api/publication-status/"))return json({id:path.split('/').at(-1),status:"ACTIVE",errors:[]});
    if(path.endsWith("/status"))return json({aiEnabled:false,publishing:false});
    if(path.includes("suggest")||path.includes("label"))ai++;
    if(path.endsWith("/health"))return json({connected:false});
    if(path==="/api/workspace/vehicles")return json({vehicles:[]});
    return json({message:"Fixture unavailable"},503);
  }
  try{
    if(path==='/wystawiacz-beta/web-auth.js')return route.fulfill({contentType:'text/javascript',body:'window.getWystawiaczToken=async()=>"fixture-token";'});
    if(!/^\/(?:wystawiacz-beta|wystawiacz)\/[a-z0-9./-]+$/i.test(path)||path.includes(".."))throw Error();
    const body=await readFile(new URL(path.slice(1),root));
    return route.fulfill({contentType:path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.css')?'text/css':'text/javascript',body});
  }catch{return route.fulfill({status:404,body:'Not found'});}
}
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const contexts=[];
try{
  await mkdir(new URL('../outputs/checks/',import.meta.url),{recursive:true});
  async function computer(){
    const profile=await mkdtemp(fileURLToPath(new URL('../outputs/checks/shared-',import.meta.url)));
    const browser=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,viewport:{width:1440,height:1000}});contexts.push(browser);
    await browser.route('**/*',fixture);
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
  const workspaceId=await first.evaluate(phone=>SharedListingSessions.phoneId(phone),phone);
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
  if(await second.locator('#betaSessionsDialog').evaluate(node=>node.open)) await second.locator('#unifiedSessionsRefresh').click();
  else await second.locator('#betaOpenSessions').click();
  await second.locator('#unifiedSessionsList li').waitFor();
  assert.equal(await second.getByRole('button',{name:'Otworz z konta',exact:true}).isVisible(),false,'Legacy chooser stays inside collapsed recovery');
  await Promise.all([
    second.waitForNavigation({waitUntil:'domcontentloaded'}),
    second.locator('#unifiedSessionsList li').getByRole('button',{name:'Otw\u00f3rz',exact:true}).click()
  ]);
  await second.waitForFunction(({workspaceId,part})=>window.BetaActiveSession?.workspaceId===workspaceId&&BetaWorkflow.cloudReady()&&state.products[0]?.id===part&&document.querySelector('#betaMobileCancel')?.disabled,{workspaceId,part});
  await second.evaluate(()=>BetaShared.flush());
  assert.equal(await second.evaluate(()=>state.products[0].ovokoResult.partId),'234567','Unified directory opens the existing paired workspace without losing publication');
  assert.ok(directoryReads>0,'Session chooser reads the unified directory');
  // Simulate another computer committing a new revision after this reader opened it.
  const row=db.get(workspaceId);row.revision++;row.payload.products[0].price="100";
  await second.evaluate(async()=>{state.products[0].price="999";await BetaWorkflow.save();});
  await second.getByText(/Nie zsynchronizowano:.*drugim komputerze/).waitFor({state:'attached'});
  assert.equal(db.get(workspaceId).payload.products[0].price,"100");
  const conflicted=db.get(workspaceId);conflicted.revision++;Object.assign(conflicted.payload.products[0],{allegroPublicationStatus:"ENDED",allegroStatusCheckedAt:Date.now()+1000});
  await second.evaluate(()=>BetaShared.refresh());
  await second.waitForFunction(()=>state.products[0].allegroPublicationStatus==="ENDED");
  assert.equal(await second.evaluate(()=>state.products[0].price),"999","Receipt-only refresh preserves conflicting local price");
  assert.equal(db.get(workspaceId).payload.products[0].price,"100");
  assert.match(await second.locator('#sharedListingStatus').textContent(),/Konflikt pol|konflikt zmian/);
  assert.equal(ai,0,"No AI re-analysis or billing");assert.deepEqual(errors,[]);
  console.log("PASS: two isolated browsers, phone hydration, colleague publication on focus + owner reload, unified session directory + real reload, conflict-safe read-only receipts, zero AI requests.");
}catch(error){for(const context of contexts){for(const page of context.pages())console.error(await page.evaluate(()=>({status:document.querySelector('#betaStorageStatus')?.textContent,cloud:document.querySelector('#sharedListingStatus')?.textContent,ready:window.BetaWorkflow?.cloudReady(),shared:Boolean(window.BetaShared)})).catch(()=>null));}console.error(errors);throw error;}
finally{for(const context of contexts)await context.close();}
