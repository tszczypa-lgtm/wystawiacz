import assert from "node:assert/strict";
import {readFile,mkdir} from "node:fs/promises";
import {createServer} from "node:http";
import {pathToFileURL,fileURLToPath} from "node:url";
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const root=new URL("../public/wystawiacz/",import.meta.url),library=new Map();
let carCreates=0,allegroWrites=0,partWrites=0,nativeWrites=0,failPart=true,connected=false,requests=[],editWrites=0;
let activationWaits=2,activationForever=false,activationReads=0,accessDenied=false,directDraft=false;
const oldCar={id:"old-session-car",manufacturer:"BMW",short:"BMW F40",full:"BMW F40 2020",buttonLabel:"Stare BMW"};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,"http://fixture.test"),path=url.pathname;
 if(path.startsWith("/api/")){
  res.setHeader("Content-Type","application/json");let raw="";for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};
  requests.push({path,body});
  let data={connected:false,categories:[],parameters:[],build:"2026-06-02.35"};
  if(path==="/api/allegro/health")data={...data,connected};
  if(path==="/api/allegro/own-offers/555")data={id:"555",name:"Imported Allegro 1234567",category:{id:"123"},stock:{available:1,unit:"UNIT"},sellingMode:{price:{amount:"88.00"}},productSet:[{product:{parameters:[]}}],description:{sections:[{items:[{type:"TEXT",content:"<p>Imported opis</p>"}]}]}};
  if(path==="/api/ovoko/editor"){
   if(body.operation==='read')data={id:body.id,revision:'b'.repeat(64),values:{description:'Opis Ovoko',price:'120.00',currency:'PLN',number:'ABC-123'}};
   else if(body.operation==='save'){editWrites++;data={state:'uncertain',message:'Ovoko: sprawdz wynik bez ponawiania.'};}
   else data={partId:body.partId,accountKey:"a".repeat(64)};
  }
  if(path==='/api/allegro/edit-offer'){
   if(body.operation==='read')data={id:body.id,revision:'c'.repeat(64),values:{title:'Pompa Golf VII 1234567',description:'<p>Opis <b>Allegro</b></p>',descriptionFormat:'html',price:'100',currency:'PLN'}};
   else{editWrites++;data={state:'done',message:'Zapisano Allegro.'};}
  }
  if(path==="/api/workspace/vehicles"){
   if(req.method==="PUT"){
    const row={id:body.id,revision:body.revision+1,payload:body.payload};library.set(row.id,row);data={vehicle:row};
   }else data=url.searchParams.has("id")?{vehicle:library.get(url.searchParams.get("id"))}:{vehicles:[...library.values()].slice(Number(url.searchParams.get("offset")||0),Number(url.searchParams.get("offset")||0)+100)};
  }
  if(path==="/api/workspace/vehicle-history")data={sessions:Array.from({length:101},(_,i)=>({id:String(i),vehicles:i===100?[oldCar]:[]})).slice(Number(url.searchParams.get("offset")||0),Number(url.searchParams.get("offset")||0)+100)};
  if(path==="/api/ovoko/workspace-category"){
   if(body.query==="sterownik")await new Promise(resolve=>setTimeout(resolve,650));
   const rows=[{id:"3",name:"Pompy ABS",path:"Hamulce / ABS / Pompy ABS"},{id:"4",name:"Sterownik silnika",path:"Elektronika / Sterowniki / Sterownik silnika"}];
   data={category:rows[0],suggestions:body.query?rows.filter(row=>row.name.toLowerCase().includes(body.query.toLowerCase())):rows};
  }
  if(path==="/api/ovoko/read")data={rows:body.operation==="brands"?[{id:"1",name:"Volkswagen"}]:body.operation==="models"?[{id:"164",name:"Golf VII",years:"2012 - 2020"}]:[{id:"3",name:"Pompy",level:"3"}]};
  if(path==="/api/ovoko/test")data={brands:[{id:"1",name:"Volkswagen"}]};
  if(path==="/api/ovoko/workspace-vehicle"){if(body.create)carCreates++;data={ok:true,carId:"101"};}
  if(path==="/api/ovoko/bulk")data={ok:true,binding:{sellerId:"55",fingerprint:"fixture"}};
  if(path==="/api/ovoko/workspace-listing"){
   if(accessDenied){res.statusCode=403;res.end(JSON.stringify({message:"Allegro odmowilo dostepu do tej oferty",code:"allegro_offer_access_denied"}));return;}
   assert.ok(library.has(body.vehicleId));assert.equal(body.price,"120.00");
   if(body.operation==="prepare"){activationReads++;data=!directDraft&&(activationForever||activationWaits-->0)?{activationPending:true,allegroStatus:'ACTIVATING',retryAfter:1}:{ok:true,allegroStatus:directDraft?'INACTIVE':'ACTIVE',prepared:{donorId:"101"},expectedSource:{price:"100.00",stock:1}};}
   else{partWrites++;if(failPart){res.statusCode=502;data={message:"Testowy blad Ovoko"};}else data={ok:true,partId:"222"};}
  }
  if(path==="/api/ovoko/workspace-native"){
   assert.equal(body.vehicleId,"");assert.equal(body.source.price,"120.00");
   if(body.operation==="prepare")data={ok:true,ticket:"native-ticket"};
   else{nativeWrites++;data={ok:true,partId:String(333+nativeWrites),partIds:Array.from({length:nativeWrites},(_,i)=>String(334+i)),moreUnits:nativeWrites<body.source.stock};}
  }
  res.end(JSON.stringify(data));return;
 }
 try{
  const name=path==="/"?"index.html":path.slice(1);if(!/^[a-z0-9.-]+$/i.test(name))throw Error();
  let body=await readFile(new URL(name,root));if(name==="index.html")body=body.toString().replace('<script src="web-auth.js"></script>','<script>window.getWystawiaczToken=async()=>"fixture";</script>');
  res.setHeader("Content-Type",name.endsWith(".js")?"text/javascript":name.endsWith(".css")?"text/css":"text/html; charset=utf-8");res.end(body);
 }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));let browser;
try{
 browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||"chrome"});
 const page=await browser.newPage({viewport:{width:1500,height:1050}}),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 assert.equal(await page.locator("#listingOvokoEnabled").count(),0);
 assert.equal(await page.locator("#publishOvokoCurrentButton").textContent(),"Wystaw Ovoko");
 assert.equal(await page.locator("#publishBothCurrentButton").textContent(),"Wystaw Allegro i Ovoko");
 assert.equal(await page.locator("#categoryInput + .ovoko-category #listingOvokoCategory").count(),1);
 await page.evaluate(()=>document.querySelector("#vehiclesDialog").showModal());
 await page.locator("#vehicleManufacturerInput").fill("Volkswagen");await page.locator("#vehicleShortInput").fill("VW Golf VII");await page.locator("#vehicleFullInput").fill("Golf VII 2015 2.0 TDI");
 await page.locator("#workspaceCarOvokoDetails summary").click();await page.locator("#workspaceCarOvokoEnabled").check();
 await page.selectOption("#workspaceCarBrandId","1");await page.selectOption("#workspaceCarModelId","164");await page.locator("#workspaceCarYear").fill("2015");await page.locator("#workspaceCarVin").fill("WVWZZZ1KZAW000001");
 await page.locator("#addVehicleButton").click();await page.waitForFunction(()=>state.vehicles.length===1);
 assert.equal(library.size,1);assert.equal(carCreates,1);
 const id=[...library.keys()][0];
 await page.locator("#closeVehiclesButton").click();
 await page.evaluate(()=>{state.vehicles=[];state.selectedVehicleId="";state.quickVehicle=null;renderVehicles();});
 await page.locator("#openVehicleHistoryButton").click();
 await page.waitForFunction(()=>document.querySelector("#workspaceCarsStatus").textContent.includes("Historia: 2"));
 await page.locator("#workspaceCarsSearch").fill("BMW F40");
 await page.locator("[data-library-car]").click();
 assert.equal(await page.evaluate(()=>state.vehicles.length),0,"History selection must not add a session-list car");
 assert.equal(await page.evaluate(()=>getSelectedVehicle().id),oldCar.id);
 assert.match(await page.locator("#titleInput").inputValue(),/BMW F40/);
 assert.ok(requests.some(row=>row.path==="/api/workspace/vehicle-history"),"Reads older session history, not only the new library");
 await page.locator("#openVehicleHistoryButton").click();await page.locator("#workspaceCarsSearch").fill("Golf");
 await page.locator("[data-library-car]").click();
 assert.equal(await page.evaluate(()=>state.vehicles.length),0);
 assert.equal(await page.evaluate(()=>getSelectedVehicle().libraryId),id);
 await page.waitForFunction(()=>document.querySelector("#listingOvokoCategory").options[0].textContent.includes("Auto:"));
 await page.evaluate(()=>document.querySelector("#summaryCard").classList.remove("hidden"));
 const categorySearch=page.locator('#listingOvokoCategorySearch');
 const dialogsBefore=await page.locator('dialog').count();
 await categorySearch.fill('sterownik');
 for(let i=0;i<30&&!requests.some(row=>row.path==='/api/ovoko/workspace-category'&&row.body.query==='sterownik');i++)await new Promise(resolve=>setTimeout(resolve,30));
 await categorySearch.fill('pompy');
 await page.getByRole('option',{name:/Pompy ABS/}).waitFor();await new Promise(resolve=>setTimeout(resolve,750));
 assert.equal(await page.getByRole('option',{name:/Sterownik silnika/}).count(),0,'An old search response cannot replace the latest query');
 await categorySearch.press('ArrowDown');await categorySearch.press('Enter');
 assert.equal(await page.locator('#listingOvokoCategory').inputValue(),'3');
 assert.equal(await page.locator('#listingOvokoCategoryResults').isHidden(),true);
 assert.equal((await page.evaluate(()=>ListingOvoko.capture(getSelectedVehicle()))).categoryName,'Pompy ABS');
 await page.locator('#titleInput').fill('STEROWNIK SILNIKA ECU VW');await new Promise(resolve=>setTimeout(resolve,1300));
 assert.equal(await page.locator('#listingOvokoCategory').inputValue(),'3','Changing title cannot overwrite a manual category');
 await categorySearch.fill('brak-takiej-kategorii');await page.locator('#listingOvokoCategoryResults').filter({hasText:'Brak wynikow'}).waitFor();await categorySearch.press('Escape');
 assert.equal(await categorySearch.inputValue(),'Pompy ABS','Typing alone does not silently change a selected category');
 assert.equal(await page.locator('dialog').count(),dialogsBefore,'Category search never opens a large dialog');
 await page.setViewportSize({width:390,height:850});await categorySearch.fill('pompy');await page.getByRole('option',{name:/Pompy ABS/}).waitFor();
 assert.ok((await page.locator('#listingOvokoCategoryResults').boundingBox()).height<=232,'Dropdown stays small and scrolls inside the field');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Compact category search fits a phone');
 await mkdir(new URL('../outputs/checks/',import.meta.url),{recursive:true});await categorySearch.scrollIntoViewIfNeeded();await page.screenshot({path:fileURLToPath(new URL('../outputs/checks/ovoko-category-search-mobile.png',import.meta.url))});
 await page.locator('#listingOvokoCategoryAuto').click();assert.equal(await page.locator('#listingOvokoCategory').inputValue(),'');
 await page.setViewportSize({width:1500,height:1050});
 await page.evaluate(()=>document.querySelector("#summaryCard").classList.remove("hidden"));
 const info=page.locator('.summary-actions .info-help > button');
 await info.hover();assert.equal(await page.locator('.summary-actions [role=tooltip]').isVisible(),true);
 await info.focus();await info.press('Escape');assert.equal(await page.locator('.summary-actions [role=tooltip]').isVisible(),false);
 await page.locator("#listingOvokoPrice").fill("120.00");
 const captured=await page.evaluate(()=>ListingOvoko.capture(getSelectedVehicle()));assert.equal(captured.vehicleId,id);
 await page.evaluate(()=>{
  const config=ListingOvoko.capture(getSelectedVehicle());
  state.products=[{id:"part1",title:"Pompa Golf VII 1234567",stock:1,price:"100",photoNames:[],parameterValues:{},descriptionText:"Opis",ovokoListing:config}];
  activeProductId="";
  validateProductBeforePublish=()=>"";validateListingParameters=()=>"";getPublishLocation=()=>({city:"Test"});loadCategoryParameterDefinitions=async()=>[];uploadProductImages=async()=>["https://a.allegroimg.com/photo.jpg"];
  buildAllegroOfferPayload=()=>({description:{sections:[{items:[{type:"TEXT",content:"<p>Opis <b>Golf VII</b><br>2015</p>"}]}]}});
  window.allegroWrites=0;const original=apiRequest;
  apiRequest=async(path,options)=>{if(path==="/api/product-offers"){window.allegroWrites++;return {id:"555"};}return original(path,options);};
  renderProducts();
 });
 assert.equal(await page.locator('[data-publish-product-id="part1"]').textContent(),'Wystaw Allegro');
 assert.equal(await page.locator('[data-ovoko-product-id="part1"][data-ovoko-target="ovoko"]').textContent(),'Wystaw Ovoko');
 assert.equal(await page.locator('[data-ovoko-product-id="part1"][data-ovoko-target="both"]').textContent(),'Na obu');
 await page.evaluate(()=>publishProduct("part1","both"));
 assert.equal(await page.evaluate(()=>window.allegroWrites),1);assert.equal(partWrites,1);
 assert.equal(activationReads,3,'Ovoko waits for activation using reads only');
 assert.equal(await page.evaluate(()=>state.products[0].publishStatus),"WYSTAWIONO");
 assert.match(await page.locator("#productList").textContent(),/Testowy blad Ovoko/);
 assert.equal(await page.locator("[data-ovoko-target=ovoko]").textContent().then(s=>s.trim()),"Wystaw Ovoko");
 await page.locator("[data-edit-ovoko-product-id]").click();
 await page.waitForFunction(()=>document.querySelector("[data-save]")?.disabled===false);
 assert.equal(await page.locator("[data-price]").inputValue(),"120.00");
 assert.equal(await page.locator("[data-car]").inputValue(),id);
 await page.locator("[data-save]").click();
 failPart=false;await page.evaluate(()=>publishProduct("part1"));
 assert.equal(await page.evaluate(()=>window.allegroWrites),1,"Retry must never recreate Allegro");assert.equal(partWrites,2);
 assert.equal(await page.evaluate(()=>state.products[0].ovokoResult.partId),"222");
 const sent=requests.find(row=>row.path==="/api/ovoko/workspace-listing").body;
 assert.equal(sent.notes,"Opis Golf VII\n2015");assert.equal(sent.vehicleId,id);assert.equal(sent.stockMode,"shared");
 await page.evaluate(()=>publishProduct("part1"));assert.equal(partWrites,2,"Completed Ovoko cannot be recreated by repeated click");
 await page.evaluate(()=>{
  const config={enabled:true,target:"ovoko",price:"120.00",stockMode:"shared",categoryId:"",vehicleId:"",vehicleName:""};
  state.localPhotosByName.set("native.jpg",{});
  state.products.push({id:"50000000-0000-4000-8000-000000000001",title:"Pompa BMW F40 1234567",stock:2,price:"",photoNames:["native.jpg"],parameterValues:{},description:{sections:[{items:[{type:"TEXT",content:"<p>Opis native</p>"}]}]},ovokoListing:config});
  uploadProductImages=async()=>["https://a.allegroimg.com/native.jpg"];
 });
 await page.evaluate(()=>publishProduct("50000000-0000-4000-8000-000000000001","ovoko"));
 assert.equal(nativeWrites,2);assert.equal(await page.evaluate(()=>window.allegroWrites),1,"Native Ovoko must not create a hidden Allegro offer");
 assert.equal(await page.evaluate(()=>state.products[1].ovokoResult.native),true);
 await page.evaluate(()=>publishProduct("50000000-0000-4000-8000-000000000001","both"));assert.equal(await page.evaluate(()=>window.allegroWrites),1);
 assert.equal(await page.locator('[data-product-id="part1"] .edit-button').count(),0);
 assert.equal(await page.locator('[data-product-id="part1"] [data-publish-product-id]').count(),0);
 assert.equal(await page.locator('[data-product-id="part1"] [data-ovoko-target]').count(),0);
 assert.equal(await page.locator('[data-edit-allegro-id="part1"]').textContent(),"Edytuj Allegro");
 assert.equal(await page.evaluate(()=>state.products[0].allegroOfferId),"555");
 assert.equal(await page.evaluate(()=>state.products[0].ovokoResult.partId),"222");
 assert.equal(await page.evaluate(()=>window.allegroWrites),1);assert.equal(nativeWrites,2);assert.equal(partWrites,2);
 await page.locator('.product-card[data-product-id="part1"] h3').click();
 const edit=page.getByRole('dialog',{name:'Edycja w Wystawiaczu'});
 await edit.getByRole('button',{name:'Zapisz zmiany na portalach'}).waitFor();
 await page.waitForFunction(()=>!document.querySelector('#publishedOfferDialog [data-save]').disabled);
 assert.equal(await edit.getByLabel('Opis Allegro 555',{exact:true}).inputValue(),'Opis Allegro');
 await edit.getByLabel('Tytul Allegro 555',{exact:true}).fill('Radio poprawione');
 await edit.getByLabel('Cena Ovoko (PLN) 222',{exact:true}).fill('125,50');
 await edit.getByRole('button',{name:'Zapisz zmiany na portalach'}).dblclick();
 await edit.getByText('Zakonczono zapis. Wyniki kazdego portalu widoczne powyzej.',{exact:true}).waitFor();
 assert.equal(editWrites,2,'One update per changed portal, no double-click replay');
 assert.equal(await page.evaluate(()=>state.products[0].title),'Radio poprawione');
 assert.equal(await page.evaluate(()=>state.products[0].ovokoListing.price),'120.00','Uncertain Ovoko is not marked saved');
 assert.equal(await page.evaluate(()=>window.allegroWrites),1);assert.equal(partWrites,2);assert.equal(nativeWrites,2);
 await mkdir(new URL('../outputs/published-edit/',import.meta.url),{recursive:true});
 await edit.screenshot({path:fileURLToPath(new URL('../outputs/published-edit/dialog.png',import.meta.url))});
 await edit.getByRole('button',{name:'Zamknij',exact:true}).click();
 await page.evaluate(()=>{
  window.editorTabs=[];window.open=url=>{const tab={location:{href:url},opener:null,closed:false,close(){this.closed=true;}};editorTabs.push(tab);return tab;};
  window.prompt=()=>{throw Error("Browser prompts must not be used");};
 });
 await page.locator('[data-edit-ovoko-id="part1"]').click();
 await page.locator('#ovokoPortalDialog [data-open]').waitFor();
 await page.waitForFunction(()=>!document.querySelector('#ovokoPortalDialog [data-open]').disabled);
 await page.locator('#ovokoPortalDialog [data-panel]').fill('https://fixture.rrr.lt/v2/parts/view/1');
 await page.locator('#ovokoPortalDialog [data-open]').click();
 await page.waitForFunction(()=>window.editorTabs.at(-1).location.href.includes("/222"));
 assert.equal(await page.evaluate(()=>editorTabs.at(-1).location.href),"https://fixture.rrr.lt/v2/parts/view/222");
 await page.locator('[data-edit-ovoko-id="part1"]').click();
 await page.waitForFunction(()=>!document.querySelector('#ovokoPortalDialog [data-open]').disabled);
 assert.equal(await page.locator('#ovokoPortalDialog [data-panel]').inputValue(),'https://fixture.rrr.lt');
 await page.locator('#ovokoPortalDialog [data-panel]').fill('https://evil.test');
 await page.locator('#ovokoPortalDialog [data-open]').click();
 assert.equal(await page.evaluate(()=>editorTabs.length),1,"Untrusted host must never open");
 assert.match(await page.locator('#ovokoPortalDialog [data-status]').textContent(),/Wklej adres/);
 await page.locator('#ovokoPortalDialog [data-close]').click();
 await page.evaluate(()=>OvokoEditor.open({partIds:['901','902'],request:async(path,body)=>({partId:body.partId,accountKey:'a'.repeat(64)}),notify:message=>{throw Error(message);}}));
 await page.locator('#ovokoPortalDialog [data-part]').selectOption('902');
 await page.waitForFunction(()=>!document.querySelector('#ovokoPortalDialog [data-open]').disabled);
 await page.locator('#ovokoPortalDialog [data-open]').click();
 assert.equal(await page.evaluate(()=>editorTabs.at(-1).location.href),'https://fixture.rrr.lt/v2/parts/view/902','Group chooses a real unit ID, never the group ID');
 const roundtrip=await page.evaluate(()=>{const saved=sessionSnapshot();resetForm();state.vehicles=[];renderVehicles();ListingOvoko.restore(saved.products[0]);return {saved,value:ListingOvoko.capture(null)};});
 assert.equal(roundtrip.saved.products[0].ovokoListing.vehicleId,id);assert.equal(roundtrip.value.enabled,true);assert.equal(roundtrip.value.price,"120.00");
 assert.equal(library.size,1,"New session does not delete the persistent library");
 assert.deepEqual(errors,[]);
 await mkdir(new URL("../outputs/listing-ovoko-check/",import.meta.url),{recursive:true});
 await page.locator('#productList').screenshot({path:fileURLToPath(new URL('../outputs/listing-ovoko-check/list-actions.png',import.meta.url))});
 await page.locator('[data-list-layout="left"]').click();
 await page.locator('#productList').screenshot({path:fileURLToPath(new URL('../outputs/listing-ovoko-check/list-left.png',import.meta.url))});
 const overlaps=await page.locator('.product-card').first().evaluate(card=>{const a=card.querySelector('.product-row-actions').getBoundingClientRect(),p=card.querySelector('.product-price').getBoundingClientRect();return a.top<p.bottom&&a.right>p.left;});
 assert.equal(overlaps,false,'Actions must not overlap the price in the narrow list');
 await page.locator('[data-list-layout="bottom"]').click();
 await page.evaluate(()=>document.querySelector("#summaryCard").classList.remove("hidden"));
 await page.locator(".pricing-final-row").screenshot({path:fileURLToPath(new URL("../outputs/listing-ovoko-check/form.png",import.meta.url))});
 await page.locator("#categoryInput").locator("..").screenshot({path:fileURLToPath(new URL("../outputs/listing-ovoko-check/category.png",import.meta.url))});
 await page.locator(".summary-actions").screenshot({path:fileURLToPath(new URL("../outputs/listing-ovoko-check/buttons.png",import.meta.url))});
 await page.evaluate(()=>document.querySelector("#vehiclesDialog").showModal());
 await page.locator("#workspaceCarOvokoDetails").evaluate(el=>el.open=true);
 await page.locator("#vehiclesDialog").screenshot({path:fileURLToPath(new URL("../outputs/listing-ovoko-check/cars.png",import.meta.url))});
 await page.locator("#closeVehiclesButton").click();
 await page.locator("#openVehicleHistoryButton").click();await page.locator("#workspaceCarsSearch").fill("");
 await page.waitForFunction(()=>document.querySelector("#workspaceCarsStatus").textContent.includes("Historia: 2"));
 await page.locator("#workspaceCarsDialog").screenshot({path:fileURLToPath(new URL("../outputs/listing-ovoko-check/history.png",import.meta.url))});
 await page.locator("#workspaceCarsClose").click();
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"No horizontal overflow on mobile");
 await page.setViewportSize({width:1500,height:1050});connected=true;
 await page.goto(`http://127.0.0.1:${server.address().port}/?editAllegro=555&ovokoPartId=222`);
 await page.waitForFunction(()=>typeof state!=="undefined");
 assert.notEqual(await page.locator("#addButton").textContent(),"Zapisz w Wystawiaczu");
 assert.deepEqual(errors,[]);
 connected=false;
 await page.goto(`http://127.0.0.1:${server.address().port}/?editOvoko=222`);
 await page.waitForFunction(()=>typeof state!=="undefined");
 assert.notEqual(await page.locator("#addButton").textContent(),"Zapisz w Wystawiaczu");
 assert.deepEqual(errors,[]);
 activationForever=true;const writesBeforePending=partWrites,allegroBeforePending=requests.filter(row=>row.path.endsWith('/product-offers')).length;
 await page.evaluate(id=>{state.products.push({id:'waiting',title:'Sterownik',allegroOfferId:'556',stock:1,ovokoListing:{enabled:true,target:'both',price:'120.00',stockMode:'shared',categoryId:'',vehicleId:id,vehicleName:''}});},id);
 await page.evaluate(()=>publishProduct('waiting','ovoko'));
 assert.equal(partWrites,writesBeforePending,'No Ovoko mutation while Allegro remains pending');
 assert.equal(requests.filter(row=>row.path.endsWith('/product-offers')).length,allegroBeforePending,'Pending retry must not create another Allegro offer after navigation');
 assert.match(await page.evaluate(()=>state.products.find(p=>p.id==='waiting').ovokoError),/kliknij tylko Ovoko/);
 activationForever=false;activationWaits=0;
 await page.evaluate(()=>publishProduct('waiting','ovoko'));
 assert.equal(partWrites,writesBeforePending+1,'Once active, a retry continues only the existing Ovoko step');
 assert.equal(requests.filter(row=>row.path.endsWith('/product-offers')).length,allegroBeforePending);
 accessDenied=true;
 await page.evaluate(id=>{state.products.push({id:'denied',title:'Sterownik',allegroOfferId:'557',stock:1,ovokoPendingActivation:true,ovokoListing:{enabled:true,target:'both',price:'120.00',stockMode:'shared',categoryId:'',vehicleId:id,vehicleName:''}});},id);
 const beforeDenied=partWrites;await page.evaluate(()=>publishProduct('denied','ovoko'));
 assert.equal(partWrites,beforeDenied);assert.equal(await page.evaluate(()=>state.products.find(p=>p.id==='denied').ovokoPendingActivation),false,'Real access denial clears stale activation state');
 assert.equal(await page.evaluate(()=>state.products.find(p=>p.id==='denied').ovokoErrorCode),'allegro_offer_access_denied');
 assert.equal(await page.evaluate(()=>state.products.find(p=>p.id==='denied').allegroOfferId),'557','An access error must never erase the existing Allegro ID');
 accessDenied=false;directDraft=true;
 await page.evaluate(id=>{state.products.push({id:'draft-now',title:'Sterownik',allegroOfferId:'558',stock:1,ovokoPendingActivation:true,ovokoListing:{enabled:true,target:'both',price:'120.00',stockMode:'shared',categoryId:'',vehicleId:id,vehicleName:''}});},id);
 const beforeDraft=partWrites,readsBeforeDraft=activationReads;await page.evaluate(()=>publishProduct('draft-now','ovoko'));
 assert.equal(partWrites,beforeDraft+1);assert.equal(activationReads,readsBeforeDraft+1,'A readable draft proceeds on the first preparation, no activation poll');
 assert.equal(await page.evaluate(()=>state.products.find(p=>p.id==='draft-now').allegroPublicationStatus),'INACTIVE');
 assert.equal(await page.evaluate(()=>state.products.find(p=>p.id==='draft-now').ovokoResult.done),true,'Inactive Allegro and published Ovoko are independent statuses');
 assert.equal(await page.evaluate(()=>state.products.find(p=>p.id==='draft-now').ovokoPendingActivation),false);
 console.log("Listing Ovoko browser: compact fields, dual-channel activation wait, bounded pending reads, no duplicate Allegro creation, native stock progress and portal retry passed. No live publications.");
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
