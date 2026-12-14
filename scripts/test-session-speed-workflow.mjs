import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({channel:'chrome',headless:true});
const origin='https://speed-fixture.test',root=new URL('../public/',import.meta.url),rows=new Map(),reads=[],errors=[];
const owner='00000000-0000-4000-8000-000000000001';
let sessionFailure=false;
async function page(connected=true,app='wystawiacz-beta'){
 const context=await browser.newContext();
 await context.route(origin+'/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(path.includes('/api/')){
   reads.push(path);let data={connected:false,vehicles:[],sessions:[],parameters:[],categories:[]},status=200;
   if(path==='/api/ovoko/status')data={connected};
   else if(path.endsWith('/status'))data={allowed:true,publishing:true,aiEnabled:true};
   else if(path==='/api/workspace/tool-session'||path==='/api/workspace/session'){
    if(sessionFailure&&request.method()==='PUT'){await route.fulfill({status:503,json:{message:'Fixture: serwer sesji odmowil zapisu'}});return;}
    if(request.method()==='PUT'){const body=request.postDataJSON();const row=rows.get(body.id);if((row?.revision||0)!==body.revision){status=409;data={message:'Conflict'};}else{data={revision:(row?.revision||0)+1,payload:body.payload};rows.set(body.id,data);}}
    else {data=rows.get(url.searchParams.get('id'));if(!data){status=404;data={};}}
   }else if(path==='/api/workspace/unified-sessions')data={owner,sessions:[],complete:true,total:0,nextOffset:null};
   else if(path==='/api/ovoko/editor')data={id:request.postDataJSON().id,revision:'a'.repeat(64),values:{price:'12.50',currency:'EUR',number:'OEM',description:'Opis'}};
   await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});return;
  }
  try{const source=path.endsWith('/web-auth.js')?`window.getWystawiaczToken=async()=>"fixture.${Buffer.from(JSON.stringify({sub:owner})).toString('base64url')}.fixture";`:await readFile(new URL(path.slice(1),root));await route.fulfill({contentType:path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript',body:source});}catch{await route.fulfill({status:404,body:''});}
 });
 const p=await context.newPage();p.on('pageerror',error=>errors.push(error.message));
 await p.goto(origin+'/'+app+'/index.html#owner='+owner+'&release=1');
 if(app==='wystawiacz-beta')await p.waitForFunction(()=>window.BetaWorkflow?.cloudReady());
 else assert.equal(await p.evaluate(()=>cloudSessions.ready),true);
 await p.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();document.querySelector('#summaryCard').classList.remove('hidden');for(let n=document.querySelector('#priceInput');n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});
 return p;
}
try{
 const p=await page();await p.waitForFunction(()=>ListingOvoko.connected());
 await p.evaluate(()=>BetaWorkflow.importCapture('00000000-0000-4000-8000-000000000077',[{id:'00000000-0000-4000-8000-000000000078',comment:'Test VAT',photoNames:[],expectedPhotos:[]}],{background:true}));
 assert.deepEqual(await p.evaluate(()=>state.products[0].taxSettings),{subject:'GOODS',rates:[{rate:'23.00',countryCode:'PL'}]},'New telephone parts inherit explicit VAT defaults');
 await p.evaluate(async()=>{
  const canvas=document.createElement('canvas');canvas.width=480;canvas.height=320;canvas.getContext('2d').fillRect(0,0,480,320);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg'));
  const file=new File([blob],'test.jpg',{type:'image/jpeg'});window.originalTestPhoto=file;
  state.localPhotosByName.set('test.jpg',{name:'test.jpg',file,url:URL.createObjectURL(file)});renderPhotos();
 });
 await p.locator('#photoGrid img').scrollIntoViewIfNeeded();
 await p.waitForFunction(()=>document.querySelector('#photoGrid img').naturalWidth===240);
 assert.equal(await p.locator('#photoGrid img').evaluate(image=>image.naturalHeight),160,'Thumbnail keeps the source aspect ratio');
 assert.equal(await p.evaluate(()=>state.localPhotosByName.get('test.jpg').file===originalTestPhoto),true,'Original upload file is never replaced by a thumbnail');
 assert.equal(await p.evaluate(()=>photoPreview.getAttribute('src')===state.localPhotosByName.get('test.jpg').url),true,'Large preview still uses the original image');
 await p.evaluate(()=>{renderPhotos();window.oldPhotoTile=photoGrid.firstElementChild;for(let i=0;i<5;i++)renderPhotos();});
 assert.equal(await p.evaluate(()=>photoGrid.firstElementChild===oldPhotoTile),true,'Unchanged photo tiles keep their DOM and decoded thumbnail');
 await p.locator('#priceInput').fill('100');assert.equal(await p.locator('#listingOvokoPrice').inputValue(),'100');
 await p.locator('#listingOvokoPrice').fill('80');await p.locator('#priceInput').fill('200');assert.equal(await p.locator('#listingOvokoPrice').inputValue(),'80');
 assert.equal(await p.evaluate(()=>ListingOvoko.capture(null).priceSource),'manual');
 await p.locator('#priceInput').focus();await p.locator('#priceInput').hover();await p.mouse.wheel(0,200);
 assert.equal(await p.locator('#priceInput').inputValue(),'200','Wheel never changes the price');
 assert.equal(await p.locator('#priceInput').evaluate(node=>node.dataset.priceControl),'true');
 await p.evaluate(()=>{
  const base=getFormProduct('base');state.products=Array.from({length:100},(_,i)=>({...base,id:'row-'+i,title:'Sterownik '+i,photoNames:[],betaComment:'Test',enteredPartNumber:'',price:'100'}));
  renderProducts();window.beforeCards=[...productList.children];for(let i=0;i<10;i++)renderProducts();
 });
 assert.equal(await p.evaluate(()=>[...productList.children].every((node,i)=>node===beforeCards[i])),true,'Unchanged rows retain DOM, inputs and image decodes');
 await p.evaluate(()=>{state.products[50].price='222';renderProducts();});
 assert.equal(await p.evaluate(()=>[...productList.children].filter((node,i)=>node!==beforeCards[i]).length),1,'A one-row edit replaces only that row');
 await p.evaluate(()=>{sessionNameInput.value='Sesja test';editProduct('row-99');});
 const originalId=await p.evaluate(()=>BetaStorage.getItem('shared-manual-session-id'));
 assert.equal(await p.evaluate(()=>BetaWorkflow.continueSession()),true);
 assert.equal(await p.locator('#sessionNameInput').inputValue(),'Sesja test - czesc 2');
 assert.equal(rows.get(originalId).payload.products.length,100,'Old 100 offers remain on server');
 assert.equal(await p.evaluate(()=>state.products.length),0);
 await p.reload();await p.waitForFunction(()=>BetaWorkflow?.cloudReady());
 assert.equal(await p.locator('#sessionNameInput').inputValue(),'Sesja test - czesc 2','Continuation restores its own record after reload');
 await p.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();const base=getFormProduct('published');state.products=[{...base,id:'published',title:'Sterownik',ovokoResult:{done:true,partId:'123'},ovokoListing:{enabled:true,target:'ovoko',price:'100',currency:'PLN'}}];editProduct('published');});
 await p.waitForFunction(()=>state.products[0].ovokoListing?.currency==='EUR');
 assert.equal(await p.locator('#listingOvokoPrice').inputValue(),'12.50');
 assert.equal(await p.locator('#listingOvokoPrice').locator('..').locator('b').textContent(),'EUR');
 assert.match(await p.locator('.product-ovoko-price').textContent(),/EUR/);
 await p.locator('#priceInput').evaluate(node=>{node.value='999';node.dispatchEvent(new Event('input',{bubbles:true}));});
 assert.equal(await p.locator('#listingOvokoPrice').inputValue(),'12.50','EUR price is never replaced with an Allegro PLN amount');
 const beforeOff=reads.length,off=await page(false);await off.waitForFunction(()=>document.documentElement.classList.contains('ovoko-unavailable'));
 assert.equal(await off.locator('#invoiceVatRateInput').inputValue(),'23.00','New offers visibly default to PL VAT 23%');
 assert.deepEqual(await off.evaluate(()=>getFormProduct('new-vat').taxSettings),{subject:'GOODS',rates:[{rate:'23.00',countryCode:'PL'}]});
 for(const invoice of ['VAT','VAT_MARGIN','WITHOUT_VAT','NO_INVOICE']){
  await off.locator('#invoiceTypeInput').selectOption(invoice);
  assert.equal(await off.evaluate(()=>getFormProduct('invoice-test').invoice),invoice);
  assert.equal(await off.evaluate(()=>buildAllegroOfferPayload({...getFormProduct('invoice-test'),title:'Test',price:'100',stock:1},[],[],{}).payments.invoice),invoice);
 }
 await off.evaluate(()=>{const base=getFormProduct('old-session');delete base.invoice;state.products=[{...base,title:'Stara aukcja',ovokoListing:{enabled:false,target:'allegro'}}];editProduct('old-session');});
 assert.equal(await off.locator('#invoiceTypeInput').inputValue(),'VAT','Older sessions retain the previous VAT default, never silently switch to no invoice');
 assert.equal(await off.locator('#invoiceVatRateInput').inputValue(),'','Do not invent a rate while restoring an older session');
 await off.locator('#invoiceTypeInput').selectOption('VAT');
 await off.locator('#invoiceVatRateInput').selectOption('8.00');
 await off.evaluate(()=>{saveActiveProductDraft();return BetaWorkflow.save();});
 await off.reload();await off.waitForFunction(()=>BetaWorkflow?.cloudReady());
 assert.equal(await off.locator('#invoiceVatRateInput').inputValue(),'8.00','VAT rate survives a full session reload');
 await off.evaluate(()=>invoiceOptions.restore('VAT',{subject:'GOODS',rates:[{rate:'23.00',countryCode:'PL'},{rate:'21.00',countryCode:'CZ'}]}));
 assert.equal(await off.evaluate(()=>getFormProduct('foreign').taxSettings.rates[1].rate),'21.00','Restored foreign VAT rates are not dropped');
 await off.locator('#invoiceVatRateInput').selectOption('5.00');
 assert.deepEqual(await off.evaluate(()=>getFormProduct('foreign').taxSettings.rates),[{rate:'21.00',countryCode:'CZ'},{rate:'5.00',countryCode:'PL'}]);
 assert.equal(await off.evaluate(()=>BetaWorkflow.savePublication('old-session')),true,'Restored legacy offer is durable before publication');
 await off.locator('#invoiceTypeInput').selectOption('VAT_MARGIN');
 await off.evaluate(()=>{saveActiveProductDraft();return BetaWorkflow.save();});
 await off.reload();await off.waitForFunction(()=>BetaWorkflow?.cloudReady());
 assert.equal(await off.locator('#invoiceTypeInput').inputValue(),'VAT_MARGIN','Invoice choice survives session restore');
 await off.locator('#titleInput').fill('Pompa');await off.waitForTimeout(1000);
 assert.equal(await off.locator('#listingOvokoPrice').isVisible(),false);assert.equal(await off.locator('#publishBothCurrentButton').isVisible(),false);
 assert.equal(await off.locator('#listingOvokoCategorySearch').isVisible(),false);
 assert.ok(!reads.slice(beforeOff).some(path=>path==='/api/ovoko/read'||path==='/api/ovoko/test'),'Unconfigured Ovoko does not load external dictionaries');
 await off.evaluate(()=>{
  const base=getFormProduct('base');state.products=[{...base,id:'pub-one',title:'Pierwszy sterownik',price:'100'},{...base,id:'pub-two',title:'Drugi sterownik',price:'200'}];
  state.allegroConnected=true;validateProductBeforePublish=()=>null;validateListingParameters=()=>null;
  getPublishLocation=()=>({countryCode:'PL',city:'Mnich',postCode:'43-520'});
  loadCategoryParameterDefinitions=async()=>[];uploadProductImages=async product=>['image-'+product.id];
  buildAllegroOfferPayload=(product,images)=>({name:product.title,sellingMode:{price:{amount:product.price,currency:'PLN'}},images});
  window.publicationBodies=[];window.publicationReplies=[];const previous=apiRequest;
  apiRequest=async(path,options)=>{if(path==='/api/product-offers'){publicationBodies.push(JSON.parse(options.body));return new Promise(resolve=>publicationReplies.push(resolve));}return previous(path,options);};
  ListingOvoko.preflight=async()=>{};editProduct('pub-one');void publishCurrentTarget('allegro');
 });
 await off.waitForFunction(()=>publicationBodies.length===1);
 assert.equal(await off.evaluate(()=>activeProductId),'pub-two','Clicking publish immediately opens the next offer');
 await off.evaluate(()=>{priceInput.value='250';saveActiveProductDraft();void publishCurrentTarget('allegro');void publishProduct('pub-one','allegro');});
 assert.equal(await off.evaluate(()=>publicationBodies.length),1,'Publication is serialized and duplicate clicks are ignored');
 await off.evaluate(()=>publicationReplies.shift()({id:'10001',publication:{status:'ACTIVE'}}));
 try{await off.waitForFunction(()=>publicationBodies.length===2);}catch(error){console.log(await off.evaluate(()=>({products:state.products.map(p=>({id:p.id,error:p.publishError,status:p.publishStatus})),queued:publicationQueue.length,pumping:publicationPumping,cloudReady:BetaWorkflow.cloudReady()})));throw error;}
 const bodies=await off.evaluate(()=>publicationBodies);
 assert.equal(JSON.parse(Buffer.from(bodies[0].offerBase64,'base64').toString()).sellingMode.price.amount,'100');
 assert.equal(JSON.parse(Buffer.from(bodies[1].offerBase64,'base64').toString()).sellingMode.price.amount,'250');
 await off.evaluate(()=>publicationReplies.shift()({id:'10002',publication:{status:'ACTIVE'}}));
 await off.waitForFunction(()=>!publishingProducts.size);
 assert.equal(await off.evaluate(()=>state.products[0].allegroOfferId),'10001');
 assert.equal(await off.evaluate(()=>state.products[1].allegroOfferId),'10002');
 await off.evaluate(()=>{window.interruptedProduct={id:'lost-request',publicationPhase:'running',publicationQueued:true};recoverInterruptedPublication(interruptedProduct);});
 assert.equal(await off.evaluate(()=>interruptedProduct.publicationInterrupted),true);
 assert.equal(await off.evaluate(()=>interruptedProduct.publicationQueued),undefined);
 assert.match(await off.evaluate(()=>interruptedProduct.publishError),/Sprawdz wynik/);
 assert.equal(await off.evaluate(()=>publicationBodies.length),2,'Interrupted publication markers never replay a request automatically');
 const standard=await page(true,'wystawiacz');await standard.waitForFunction(()=>ListingOvoko.connected());
 await standard.evaluate(()=>{
  const base=getFormProduct('base');state.products=Array.from({length:100},(_,i)=>({...base,id:'standard-'+i,title:'Sterownik '+i,photoNames:[],price:'100'}));
  sessionNameInput.value='Standard test';activeProductId='';titleInput.value='Nowy sterownik 101';priceInput.value='77';stockInput.value='1';renderProducts();
 });
 assert.equal(await standard.evaluate(()=>continueStandardSession()),true);
 assert.equal(await standard.locator('#sessionNameInput').inputValue(),'Standard test - czesc 2');
 assert.equal(await standard.locator('#titleInput').inputValue(),'Nowy sterownik 101','Standard continuation retains the new offer form');
 assert.equal(await standard.evaluate(()=>state.products.length),0);
 assert.ok([...rows.values()].some(row=>row.payload.name==='Standard test'&&row.payload.products.length===100),'Standard old hundred retained on server');
 await standard.evaluate(()=>{addCurrentProductToList(false);return cloudSessions.save();});
 assert.equal(await standard.evaluate(()=>state.products.length),1);
 await standard.reload();const restoredStandard=await standard.evaluate(()=>cloudSessions.ready);if(!restoredStandard)console.log(await standard.locator('#sessionStatus').textContent());assert.equal(restoredStandard,true);
 assert.equal(await standard.evaluate(()=>state.products.length),1,'Standard continuation restores after reload');
 assert.equal(await standard.evaluate(async()=>{state.products[0].ovokoListing={enabled:false,target:'allegro'};return cloudSessions.save();}),true,'Legacy partial Ovoko settings cannot block STANDARD save');
 const standardOff=await page(false,'wystawiacz');
 await standardOff.waitForFunction(()=>document.documentElement.classList.contains('ovoko-unavailable'));
 await standardOff.evaluate(()=>{const base=getFormProduct('no-ovoko');state.products=[{...base,title:'Klient bez Ovoko',price:'100'}];editProduct('no-ovoko');});
 let savedOff=await standardOff.evaluate(()=>cloudSessions.save());
 if(!savedOff)console.log('NO OVOKO SAVE:',await standardOff.locator('#sessionStatus').textContent());
 assert.equal(savedOff,true,'STANDARD without Ovoko can save a prepared offer');
 const noOvokoId=[...rows].find(([,row])=>row.payload.products.some(p=>p.id==='no-ovoko'))[0];
 assert.equal(await standardOff.evaluate(()=>cloudSessions.newSession()),true);
 assert.equal(await standardOff.evaluate(id=>cloudSessions.open(id),noOvokoId),true);
 assert.equal(await standardOff.evaluate(()=>cloudSessions.newSession()),true,'Second session switch without Ovoko succeeds');
 assert.equal(await standardOff.evaluate(id=>cloudSessions.open(id),noOvokoId),true);
 await standardOff.evaluate(()=>{
  const legacy={enabled:true,target:'both',price:'80',vehicleId:'car',vehicleName:'Original car',categoryId:'123',stockMode:'shared',custom:'retained'};
  state.products[0].ovokoListing=legacy;window.retainedOvokoSettings=JSON.stringify(legacy);
  state.allegroConnected=true;validateProductBeforePublish=()=>null;validateListingParameters=()=>null;
  getPublishLocation=()=>({countryCode:'PL',city:'Mnich',postCode:'43-520'});
  loadCategoryParameterDefinitions=async()=>[];uploadProductImages=async()=>['image'];
  window.noOvokoPublications=0;const previous=apiRequest;
  apiRequest=async(path,options)=>path==='/api/product-offers'?(noOvokoPublications++,{id:'10002',publication:{status:'ACTIVE'}}):previous(path,options);
  editProduct('no-ovoko');return publishProduct('no-ovoko','allegro');
 });
 assert.equal(await standardOff.evaluate(()=>noOvokoPublications),1,await standardOff.locator('#sessionStatus').textContent());
 assert.equal(await standardOff.evaluate(()=>state.products[0].allegroOfferId),'10002');
 assert.equal(await standardOff.evaluate(()=>JSON.stringify(state.products[0].ovokoListing)),await standardOff.evaluate(()=>retainedOvokoSettings),'Unavailable Ovoko never rewrites saved settings during Allegro publication');
 await standardOff.evaluate(()=>cloudSessions.save());
 sessionFailure=true;
 await standardOff.evaluate(()=>{const base=getFormProduct('blocked-save');state.products.push({...base,title:'Niezapisana aukcja',price:'200'});editProduct('blocked-save');return publishProduct('blocked-save','allegro');});
 assert.equal(await standardOff.evaluate(()=>noOvokoPublications),1,'Server save failure cannot create a live offer');
 assert.match(await standardOff.evaluate(()=>state.products.find(p=>p.id==='blocked-save').publishError),/serwer sesji odmowil zapisu.*HTTP 503/);
 assert.equal(await standardOff.evaluate(id=>cloudSessions.open(id),noOvokoId),false,'Unconfirmed nonempty work stays protected');
 assert.ok(await standardOff.evaluate(()=>state.products.some(p=>p.id==='blocked-save')));
 sessionFailure=false;
 console.log('PASS STANDARD without Ovoko: save, repeated switches, Allegro-only publication, untouched legacy Ovoko metadata; HTTP 503 exposes save cause and prevents publication/switch without losing local work.');
 assert.deepEqual(errors,[]);
 console.log('PASS: stable keyed 100-row DOM, single-row updates, wheel-safe prices, automatic/manual Ovoko prices, EUR readback, unconfigured Ovoko hidden, continuation saves old 100 and restores new session. All network calls mocked.');
}finally{await browser.close();}
