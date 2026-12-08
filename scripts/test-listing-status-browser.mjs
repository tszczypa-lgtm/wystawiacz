import assert from "node:assert/strict";
import {readFile,mkdir,mkdtemp} from "node:fs/promises";
import {createServer} from "node:http";
import {pathToFileURL,fileURLToPath} from "node:url";
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const calls=[];let remote={id:"555",status:"ACTIVE",errors:[]},failure=false;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,"http://fixture").pathname;res.setHeader("Cache-Control","no-store");
  if(path.startsWith("/api/")){
    calls.push({path,method:req.method});res.setHeader("Content-Type","application/json");
    if(path==="/api/ovoko/status")return res.end(JSON.stringify({connected:true}));
    if(path==="/api/allegro/publication-status/555"){if(failure)res.statusCode=502;return res.end(JSON.stringify(failure?{message:"Testowy blad odczytu"}:remote));}
    return res.end(JSON.stringify({connected:false,build:"2026-06-02.35",allowed:false,categories:[]}));
  }
  try{
    const match=path.match(/^\/(standard|beta|wystawiacz)\/([a-zA-Z0-9./-]+)$/);if(!match||match[2].includes(".."))throw Error();
    const folder=match[1]==="beta"?"wystawiacz-beta":"wystawiacz",name=match[2];
    let body=await readFile(new URL(`../public/${folder}/${name}`,import.meta.url));
    if(name==="index.html")body=body.toString().replace('<script src="web-auth.js"></script>','<script>window.getWystawiaczToken=async()=>"fixture";window.BetaOwner="fixture";window.BetaStorage=localStorage;</script>');
    res.setHeader("Content-Type",name.endsWith(".js")?"text/javascript":name.endsWith(".css")?"text/css":"text/html; charset=utf-8");res.end(body);
  }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));let browser;
try{
  await mkdir(new URL("../outputs/listing-status/",import.meta.url),{recursive:true});
  const profile=await mkdtemp(fileURLToPath(new URL("../outputs/listing-status/profile-",import.meta.url)));
  browser=await chromium.launchPersistentContext(profile,{headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||"chrome",viewport:{width:1500,height:1000},timeout:20000});
  for(const mode of ["standard","beta"]){
    failure=false;remote={id:"555",status:"ACTIVE",errors:[]};
    const page=await browser.newPage(),errors=[];page.on("pageerror",error=>errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/${mode}/index.html`);
    await page.evaluate(()=>{
      state.allegroConnected=true;
      state.products=[{id:"waiting",title:"Sterownik silnika 1234567",stock:1,photoNames:[],allegroOfferId:"555",publishStatus:"ALLEGRO: AKTYWACJA",ovokoPendingActivation:true,ovokoError:"Allegro jeszcze nie potwierdzilo aktywacji",ovokoListing:{enabled:true,target:"both",price:"100",stockMode:"shared"}}];renderProducts();
    });
    let card=page.locator('[data-product-id="waiting"].product-card');
    assert.match(await card.locator(".portal-status").nth(0).innerText(),/Uruchamianie/);
    assert.match(await card.locator(".portal-status").nth(1).innerText(),/Czeka na Alle/);
    assert.equal(await card.locator(".publish-error").count(),0,"Waiting is not shown as a red publish failure");
    if(mode==="standard")await page.waitForFunction(()=>state.products[0].allegroPublicationStatus==="ACTIVE",{},{timeout:15000});
    await card.locator("[data-check-listing-status]").click();
    await page.waitForFunction(()=>state.products[0].allegroPublicationStatus==="ACTIVE");
    assert.equal(await page.evaluate(()=>activeProductId),"","Refresh button must not trigger the card's editing click");
    assert.match(await card.locator(".portal-status").nth(0).innerText(),/Aktywna/);
    assert.match(await card.locator(".portal-status").nth(1).innerText(),/Do wyslania/);
    assert.equal(await page.evaluate(()=>state.products[0].ovokoResult),undefined,"Read-only recovery never creates an Ovoko offer");
    await page.evaluate(()=>{state.products[0].ovokoResult={done:true,partId:"77"};renderProducts();});
    remote={id:"555",status:"INACTIVE",errors:["Brakuje wymaganej kategorii"]};
    await card.locator("[data-check-listing-status]").click();await page.waitForFunction(()=>state.products[0].allegroPublicationStatus==="INACTIVE");
    assert.match(await card.locator(".portal-status").nth(0).innerText(),/Blad aktywacji/);
    assert.match(await card.locator(".portal-status").nth(1).innerText(),/Wystawiona/);
    assert.match(await card.locator(".portal-status").first().getAttribute("title"),/Brakuje wymaganej kategorii/);
    failure=true;await card.locator("[data-check-listing-status]").click();await page.waitForFunction(()=>state.products[0].allegroStatusReadError);
    assert.match(await card.locator(".portal-status").nth(0).innerText(),/Brak odczytu/);
    assert.equal(await page.evaluate(()=>state.products[0].allegroOfferId),"555");
    await page.locator('[data-list-layout="left"]').click();
    const priceBounds=await card.locator(".product-price").evaluate(node=>({width:node.clientWidth,scroll:node.scrollWidth,children:[...node.children].map(child=>({tag:child.tagName,class:child.className,width:child.getBoundingClientRect().width,scroll:child.scrollWidth}))}));
    assert.ok(priceBounds.scroll<=priceBounds.width+1,`${mode}: price column overflow ${JSON.stringify(priceBounds)}`);
    if(mode==="beta"){
      assert.equal(await card.locator('.product-price label .portal-status[data-portal="Allegro"]').count(),1);
      assert.equal(await card.locator('.product-price label .portal-status[data-portal="Ovoko"]').count(),1);
      await page.evaluate(()=>{state.products.push({id:"compact-draft",title:"CZESC 10",stock:1,photoNames:[],ovokoListing:{enabled:false,target:"allegro",price:""}});renderProducts();});
      const draft=page.locator('.product-card[data-product-id="compact-draft"]');
      assert.ok((await draft.boundingBox()).height<=185,"Draft cards must not stretch because of portal status blocks");
      assert.equal(await draft.locator(".product-row-actions button").evaluateAll(nodes=>new Set(nodes.filter(node=>node.getBoundingClientRect().height>0).map(node=>Math.round(node.getBoundingClientRect().top))).size),1,"Visible publish actions stay in one row; unconfigured portals stay hidden");
      await draft.screenshot({path:fileURLToPath(new URL("../outputs/listing-status/beta-compact.png",import.meta.url))});
    }
    await card.screenshot({path:fileURLToPath(new URL(`../outputs/listing-status/${mode}.png`,import.meta.url))});
    assert.deepEqual(errors,[]);await page.close();
  }
  assert.ok(calls.every(call=>call.method==="GET"),"Status checks never create, retry or modify either portal's offers");
  console.log("Portal status browser: compact independent badges, legacy pending recovery, explicit read-only refresh, no edit-dialog clicks, error details and narrow layouts passed in both editors. APIs mocked.");
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
