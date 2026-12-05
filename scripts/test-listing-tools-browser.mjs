import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL, fileURLToPath } from 'node:url';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const owner = '00000000-0000-0000-0000-000000000001';
const root = new URL('../public/wystawiacz-beta/', import.meta.url);
const requests = [], published = [];
const edits=[],editValues={Allegro:{title:'Modul aktualny',description:'<p>Aktualny opis</p>',descriptionFormat:'html',price:'100',currency:'PLN'},Ovoko:{number:'1234567',description:'Opis Ovoko',price:'125',currency:'PLN'}};
let uncertainOvoko=true;
const phone = { format:'wystawiacz-mobile-capture-v1', id:crypto.randomUUID(), name:'Sesja klienta', parts:[{id:crypto.randomUUID(),comment:'Uzywany sterownik 1234567 cena 100 zl',photos:[]}] };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://fixture').pathname;
  if (path.startsWith('/api/')) {
    requests.push({ path, method:req.method });
    res.setHeader('Content-Type','application/json');
    if (path === '/api/listing-tools/status' || path === '/api/beta/status') return res.end(JSON.stringify({allowed:true,owner,aiEnabled:false,publishing:path.includes('listing-tools')}));
    if (path === '/api/capture/sessions') return res.end(JSON.stringify({owner,sessions:[{id:phone.id,name:phone.name}]}));
    if (path === '/api/capture/session') return res.end(JSON.stringify({owner,payload:phone,revision:1}));
    if (path === '/api/allegro/health') return res.end(JSON.stringify({connected:false}));
    if(path==='/api/allegro/edit-offer'||path==='/api/ovoko/editor'){
      let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw),portal=path.includes('/allegro/')?'Allegro':'Ovoko';
      if(body.operation==='read')return res.end(JSON.stringify({id:body.id,revision:'a'.repeat(64),values:editValues[portal]}));
      edits.push({portal,...body});const done=portal==='Allegro'||!uncertainOvoko;if(done)Object.assign(editValues[portal],body.changes);
      return res.end(JSON.stringify({state:done?'done':'uncertain',revision:'b'.repeat(64),values:editValues[portal],message:done?'Zapisano '+portal:'Nie potwierdzono Ovoko'}));
    }
    if (path === '/api/allegro/category-parameters/123') return res.end(JSON.stringify({parameters:[{id:'condition',name:'Stan',type:'dictionary',required:true,dictionary:[{id:'used',value:'Uzywany'}]}]}));
    if (path === '/api/allegro/upload-image') return res.end(JSON.stringify({location:'https://example.com/fixture.jpg'}));
    if(path==='/api/ovoko/workspace-native'){let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);return res.end(JSON.stringify(body.operation==='prepare'?{ticket:'fixture-ticket'}:{partId:'888',partIds:['888']}));}
    if(path==='/api/ovoko/bulk')return res.end(JSON.stringify({binding:'fixture-binding'}));
    if(path==='/api/ovoko/workspace-listing'){let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);return res.end(JSON.stringify(body.operation==='prepare'?{prepared:{fixture:true},expectedSource:{fixture:true}}:{partId:'889',partIds:['889']}));}
    if (path === '/api/allegro/product-offers') {
      let raw=''; for await (const chunk of req) raw+=chunk;
      published.push(JSON.parse(raw));
      return res.end(JSON.stringify({id:'123456789'}));
    }
    res.statusCode=409; return res.end(JSON.stringify({message:'Fixture: nie polaczono'}));
  }
  try {
    const name=path==='/'?'index.html':path.slice(1);
    const shared=/^wystawiacz\/(?:listing-ovoko|ovoko-editor|published-offer-editor)\.(?:js|css)$/.test(name);
    if (!shared&&!/^(?:vendor\/)?[a-z0-9.-]+$/i.test(name)) throw Error('path');
    let body=await readFile(shared?new URL('../public/'+name,import.meta.url):new URL(name,root));
    if(name==='index.html')body=body.toString().replace('<script src="web-auth.js"></script>','<script>window.getWystawiaczToken=async()=>"fixture";</script>');
    res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(body);
  }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
  const context=await browser.newContext({viewport:{width:1500,height:1050}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const base=`http://127.0.0.1:${server.address().port}/`;
  await context.addInitScript(owner=>{
    localStorage.setItem('stable-fixture','DO NOT CHANGE');
    localStorage.setItem(`wystawiacz-beta-v1:${owner}:fixture`,'KEEP BETA');
  },owner);
  await page.goto(`${base}#owner=${owner}&release=1&mode=ai`);
  await page.waitForFunction(()=>window.BetaWorkflow?.canEdit()).catch(async error=>{
    console.error({errors, diagnostic:await page.evaluate(()=>({workflow:!!window.BetaWorkflow,status:document.getElementById('betaStorageStatus')?.textContent,notice:document.getElementById('betaStatus')?.textContent}))});throw error;
  });
  assert.equal(await page.title(),'Wystawiacz - separatory i aplikacja');
  assert.equal(await page.evaluate(()=>BetaMode),'ai');
  assert.equal(await page.locator('#accountNavigation .beta-mode-switch').count(),1);
  assert.equal(await page.locator('.beta-toolbar .beta-mode-switch').count(),0,'Mode choice has one location');
  assert.equal(await page.locator('#publishOvokoCurrentButton').count(),1);assert.equal(await page.locator('#listingOvokoPrice').count(),1);
  await page.waitForFunction(()=>!document.getElementById('publishCurrentButton').disabled);
  await page.locator('#betaOpenAI').click();
  assert.ok(await page.locator('.beta-qr-tools').isVisible());
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    BetaStorage.setItem('fixture','RELEASE');
    const file=new File(['fixture image'],'fixture.jpg',{type:'image/jpeg'});
    state.localPhotosByName.set(file.name,{name:file.name,file,url:URL.createObjectURL(file)});
    state.allegroConnected=true;
    savePublishLocation({city:'Warszawa',postCode:'00-001',province:'MAZOWIECKIE'});
    state.products.push({id:'product-fixture',title:'Sterownik testowy 1234567',price:'100',stock:1,stockUnit:'UNIT',categoryId:'123',parameterValues:{condition:'used'},photoNames:[file.name],shippingRateId:'shipping',returnPolicyId:'return',impliedWarrantyId:'warranty',descriptionText:'Sterownik uzywany',marketedBeforeGPSRObligation:true,betaComment:'Komentarz klienta'});
    renderProducts();
  });
  await page.locator('[data-publish-product-id="product-fixture"]').click();
  await page.waitForFunction(()=>state.products[0].allegroOfferId);
  if(!published.length)console.error(JSON.stringify({requests,diagnostic:await page.evaluate(()=>({products:state.products,status:document.getElementById('betaStatus')?.textContent}))},null,2));
  assert.equal(published.length,1,'A deliberate publish uses the existing real Allegro flow');
  const offer=JSON.parse(Buffer.from(published[0].offerBase64,'base64').toString('utf8'));
  assert.equal(offer.name,'Sterownik testowy 1234567');
  assert.equal(offer.sellingMode.price.amount,'100.00');
  assert.equal(offer.publication.status,'ACTIVE');
  await page.evaluate(()=>publishProduct('product-fixture'));
  assert.equal(published.length,1,'An already-published item is not sent again');
  assert.equal(await page.evaluate(()=>localStorage.getItem('stable-fixture')),'DO NOT CHANGE');
  assert.equal(await page.evaluate(owner=>localStorage.getItem(`wystawiacz-beta-v1:${owner}:fixture`),owner),'KEEP BETA');
  assert.equal(requests.filter(r=>r.path.startsWith('/api/workspace/')&&r.method!=='GET').length,0,'No writes to standard sessions');
  await page.evaluate(()=>fetch('/api/workspace/session',{method:'PUT',body:'{}'}).then(r=>{if(r.status!==403)throw Error('Standard sessions must remain blocked');}));
  await page.reload();
  await page.waitForFunction(()=>document.getElementById('betaRestore')?.hidden===false);
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#betaRestore').evaluate(el=>el.click());
  await page.waitForFunction(()=>BetaWorkflow.canEdit()&&state.products.length===1);
  assert.equal(await page.evaluate(()=>state.products[0].allegroOfferId),'123456789','The published offer identifier survives recovery');
  assert.equal(await page.evaluate(()=>state.products[0].betaComment),'Komentarz klienta');
  assert.equal(await page.evaluate(()=>state.localPhotosByName.size),1,'Photos survive recovery');
  const nativeId=await page.evaluate(()=>{state.allegroConnected=true;const item={...structuredClone(state.products[0]),id:crypto.randomUUID(),allegroOfferId:undefined,publishStatus:undefined,ovokoListing:{enabled:false,target:'allegro',price:'120',stockMode:'shared',categoryId:'',vehicleId:'',vehicleName:''}};state.products.push(item);renderProducts();return item.id;});
  await page.locator(`[data-ovoko-product-id="${nativeId}"][data-ovoko-target="ovoko"]`).click();
  await page.waitForFunction(id=>state.products.find(p=>p.id===id)?.ovokoResult?.done,nativeId);
  assert.equal(published.length,1,'Ovoko-only never creates an Allegro offer');
  const nativeWrites=requests.filter(r=>r.path==='/api/ovoko/workspace-native').length;
  await page.evaluate(id=>publishProduct(id,'ovoko'),nativeId);assert.equal(requests.filter(r=>r.path==='/api/ovoko/workspace-native').length,nativeWrites,'A completed native publication is not repeated');
  const bothId=await page.evaluate(()=>{const item={...structuredClone(state.products[0]),id:crypto.randomUUID(),allegroOfferId:undefined,publishStatus:undefined,ovokoListing:{enabled:false,target:'allegro',price:'125',stockMode:'shared',categoryId:'',vehicleId:'',vehicleName:''}};state.products.push(item);renderProducts();return item.id;});
  await page.locator(`[data-ovoko-product-id="${bothId}"][data-ovoko-target="both"]`).click();
  await page.waitForFunction(id=>state.products.find(p=>p.id===id)?.ovokoResult?.done,bothId);
  assert.equal(published.length,2,'Both uses one additional Allegro publication and the owned-offer Ovoko flow');
  await page.locator(`.product-card[data-product-id="${bothId}"] h3`).click();
  await page.waitForFunction(()=>document.getElementById('addButton').textContent==='Zapisz zmiany na portalach'&&!document.getElementById('addButton').disabled);
  assert.equal(await page.locator('#publishedOfferDialog').count(),0,'Published cards open in the normal form, not a modal');
  assert.equal(await page.locator('#titleInput').inputValue(),'Modul aktualny');
  assert.equal(await page.locator('#priceInput').inputValue(),'100');assert.equal(await page.locator('#listingOvokoPrice').inputValue(),'125');
  assert.equal(await page.locator('#stockInput').isDisabled(),true);
  await page.locator('#titleInput').fill('Poprawiony modul');await page.locator('#priceInput').fill('110');await page.locator('#listingOvokoPrice').fill('130');
  await page.evaluate(()=>{state.descriptionText='**Opis poprawiony**\n- Punkt';descriptionTextInput.value=state.descriptionText;renderDescriptionPreview();});
  await page.evaluate(()=>{addButton.click();addButton.click();});
  await page.waitForFunction(()=>document.getElementById('publishedFormStatus').textContent.includes('Nie ponawiamy automatycznie'));
  assert.equal(edits.length,2,'Double click updates each portal only once');assert.equal(published.length,2,'Editing never creates another offer');
  assert.equal(edits[0].changes.descriptionFormat,'markdown');assert.match(edits[0].changes.description,/\*\*Opis poprawiony\*\*/);assert.ok(!edits[1].changes.description.includes('**'),'Ovoko receives plain notes, Allegro retains formatting');
  assert.equal(await page.evaluate(id=>state.products.find(p=>p.id===id).price,bothId),'110');
  assert.equal(await page.evaluate(id=>state.products.find(p=>p.id===id).ovokoListing.price,bothId),'125','An uncertain Ovoko result is not marked saved locally');
  page.once('dialog',dialog=>dialog.accept());await page.locator(`.product-card[data-product-id="${bothId}"] h3`).click();
  await page.waitForFunction(()=>!document.getElementById('addButton').disabled);
  assert.equal(await page.locator('#listingOvokoPrice').inputValue(),'125','Reopening re-reads the portal after an uncertain result');
  assert.equal(edits.length,2);
  uncertainOvoko=false;await page.locator('#listingOvokoPrice').fill('135');await page.locator('#addButton').click();
  await page.waitForFunction(()=>!document.getElementById('addButton').disabled);
  await page.locator('#listingOvokoPrice').fill('136');await page.locator('#addButton').click();
  await page.waitForFunction(()=>!document.getElementById('addButton').disabled);
  assert.equal(edits.at(-1).expected,'b'.repeat(64),'Another normal-form save uses the confirmed new portal revision');
  assert.equal(published.length,2);
  const appPage=await context.newPage();
  appPage.on('pageerror',error=>errors.push(error.message));
  await appPage.goto(`${base}#owner=${owner}&release=1&mode=phone`);
  await appPage.waitForFunction(()=>window.BetaWorkflow);
  assert.ok(await appPage.locator('#betaSessionsDialog').isVisible());
  await appPage.waitForFunction(()=>document.getElementById('betaMobileSession').options.length===1);
  assert.equal(await appPage.locator('#betaMobileSession').inputValue(),phone.id);
  const navigation=appPage.waitForNavigation();await appPage.locator('#betaMobileNewWorkspace').click();await navigation;
  await appPage.waitForFunction(()=>BetaWorkflow.canEdit()&&window.BetaPhoneWorkspace);
  await appPage.keyboard.press('Escape');
  const chronological=await appPage.evaluate(async sessionId=>{
    const groups=[],names=[];for(let p=0;p<3;p++){const id=crypto.randomUUID(),photoNames=[];for(let n=0;n<20;n++){const name=`WYST_${id}_${crypto.randomUUID()}.png`;names.push(name);photoNames.push(name);}groups.push({id,comment:'Aukcja '+p,photoNames,expectedPhotos:[...photoNames]});}
    for(const name of [...names].reverse()){const file=new File(['image'],name,{type:'image/png'});state.localPhotosByName.set(name,{name,file,url:URL.createObjectURL(file)});}
    await BetaWorkflow.importCapture(sessionId,groups);return{names,ids:groups.map(g=>g.id)};
  },phone.id);
  assert.deepEqual(await appPage.evaluate(()=>[...state.localPhotosByName.keys()]),chronological.names,'Random UUID filenames are ordered by the capture manifest, not lexical order');
  await appPage.evaluate(id=>editProduct(id),chronological.ids[2]);
  assert.ok(await appPage.locator('#photoGrid').evaluate(node=>node.scrollTop)>0,'Selecting a later auction scrolls the thumbnail list to its photo');
  await appPage.evaluate(()=>BetaWorkflow.save());await appPage.reload();await appPage.waitForFunction(()=>BetaWorkflow.canEdit()&&state.localPhotosByName.size===60);
  assert.deepEqual(await appPage.evaluate(()=>[...state.localPhotosByName.keys()]),chronological.names,'Photo order survives IndexedDB key sorting on reload');
  assert.ok(requests.some(r=>r.path==='/api/listing-tools/status'),'Released clients use the customer endpoint');
  await mkdir(new URL('../outputs/listing-tools/',import.meta.url),{recursive:true});
  await appPage.screenshot({path:fileURLToPath(new URL('../outputs/listing-tools/app-sessions.png',import.meta.url))});
  assert.deepEqual(errors,[]);
  console.log('Listing tools: one mode choice, UI-triggered Allegro/Ovoko/both, no repeat or accidental Allegro offer in Ovoko-only, chronological phone photos, thumbnail reveal, order recovery and stable/Beta isolation passed. External APIs mocked.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
