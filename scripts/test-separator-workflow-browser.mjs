import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({channel:'chrome',headless:true});
const origin='https://separator-flow.test',owner='00000000-0000-4000-8000-000000000001';
const rows=new Map(),calls=[],errors=[];
try{
 const context=await browser.newContext({viewport:{width:1500,height:1000}});
 await context.route(origin+'/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(path.startsWith('/api/')){
   calls.push({path,method:request.method()});let status=200,data={connected:false,sessions:[],categories:[],parameters:[],vehicles:[]};
   if(path==='/api/listing-tools/status')data={aiEnabled:true,publishing:true};
   if(path==='/api/workspace/tool-session'){
    if(request.method()==='PUT'){const body=request.postDataJSON();data={revision:(rows.get(body.id)?.revision||0)+1,payload:body.payload};rows.set(body.id,data);}
    else{data=rows.get(url.searchParams.get('id'));if(!data){status=404;data={};}}
   }
   if(path==='/api/listing-tools/ocr')data={number:'1234567890',numbers:[{number:'1234567890'}],photos:[],warnings:[]};
   if(path==='/api/listing-tools/suggest')data={model:'gpt-6.2-astra',proposal:{title:'STEROWNIK TEST 1234567890',partNumber:'1234567890',pricePLN:'100',description:'Sprawna czesc.',parameters:[],evidence:[],warnings:[]}};
   await route.fulfill({status,json:data});return;
  }
  try{
   const body=path.endsWith('/web-auth.js')?'window.getWystawiaczToken=async()=>"fixture-token";':await readFile(new URL('../public'+path,import.meta.url));
   await route.fulfill({contentType:path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript',body});
  }catch{await route.fulfill({status:404,body:''});}
 });
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
 await page.goto(origin+'/wystawiacz-beta/index.html#owner='+owner+'&release=1&mode=ai');
 await page.waitForFunction(()=>window.BetaWorkflow?.canEdit());
 await page.waitForFunction(()=>document.querySelector('#betaAIStatus').textContent.startsWith('Pola:'));
 assert.equal(await page.locator('#betaAIDialog').evaluate(node=>node.open),false);
 for(const selector of ['#betaMakeQR','#betaManualQR','#betaSplitAI']){
  assert.equal(await page.locator(selector).isVisible(),true,selector+' stays visible outside the closed AI options');
  assert.equal(await page.locator(selector).evaluate(node=>Boolean(node.closest('#betaAIDialog'))),false);
 }
 await page.locator('#betaMakeQR').click();
 assert.equal(await page.locator('#betaQrDialog').evaluate(node=>node.open),true);
 const qr=await page.evaluate(()=>{const canvas=document.getElementById('betaQrCanvas');return jsQR(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)?.data;});
 assert.equal(qr,'WYSTAWIACZ:BETA:SEPARATOR:1');
 await page.locator('#betaCloseQR').click();
 await page.evaluate(async()=>{
  for(const name of ['IMG_1.jpg','IMG_2.jpg','IMG_3.jpg']){
   const canvas=document.createElement('canvas');canvas.width=400;canvas.height=300;canvas.getContext('2d').fillRect(20,20,100,100);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg'));
   const file=new File([blob],name,{type:'image/jpeg'});state.localPhotosByName.set(name,{name,file,url:URL.createObjectURL(file)});
  }
  previewPhotoName='IMG_3.jpg';renderPhotos();
 });
 for(const width of [1500,390]){
  await page.setViewportSize({width,height:1000});
  const layout=await page.evaluate(()=>{const strip=document.querySelector('.beta-qr-tools'),grid=document.getElementById('photoGrid');return {adjacent:strip.nextElementSibling===grid,gap:grid.getBoundingClientRect().top-strip.getBoundingClientRect().bottom,width:strip.getBoundingClientRect().width,scroll:strip.scrollWidth,button:document.getElementById('betaManualQR').textContent};});
  assert.equal(layout.adjacent,true,'QR strip sits directly at the thumbnail list');assert.ok(layout.gap>=0&&layout.gap<=12,'No intervening preview or comment to scroll past');assert.ok(layout.scroll<=layout.width+1,'Compact strip fits desktop and phone');assert.equal(layout.button,'Wstaw QR');
 }
 await page.setViewportSize({width:1500,height:1000});
 await page.locator('#betaManualQR').click();
 const order=await page.evaluate(()=>[...state.localPhotosByName.keys()]);
 assert.equal(order.length,4,'Manual action inserts a real QR image');
 const generated=await page.evaluate(()=>[...state.localPhotosByName.values()].find(photo=>photo.betaSeparatorBefore==='IMG_3.jpg')?.name);
 assert.ok(generated);assert.equal(order.indexOf(generated),order.indexOf('IMG_3.jpg')-1);
 await page.locator('#betaSplitAI').click();await page.locator('#betaSplitDialog[open]').waitFor();
 assert.equal(await page.locator('#betaSplitPreview li').count(),2);
 await page.locator('#betaConfirmSplit').click();await page.waitForFunction(()=>state.products.length===2&&activeProductId===state.products[0].id);
 assert.equal(await page.locator('#betaComment').isEnabled(),true,'A split auction has an editable comment');
 await page.locator('#betaComment').fill('Sprawny sterownik. Cena 100 zl.');
 assert.equal(await page.evaluate(()=>state.products[0].betaComment),'Sprawny sterownik. Cena 100 zl.');
 assert.equal(await page.locator('#betaSuggest').isEnabled(),true,'AI is enabled for the selected split auction');
 await page.evaluate(()=>{document.getElementById('betaConsent').checked=true;LabelOCR.imageData=async()=> 'fixture-image';LabelOCR.fingerprint=async()=> 'fixture-image';});
 await page.locator('#betaSuggest').click();
 await page.waitForFunction(()=>state.products[0].enteredPartNumber==='1234567890');
 assert.ok(calls.some(call=>call.path==='/api/listing-tools/suggest'));
 assert.equal(await page.locator('#betaAIDialog').evaluate(node=>node.open),false,'AI and comments work without opening an options modal');
 assert.ok(await page.evaluate(name=>state.products.every(product=>!product.photoNames.includes(name)),generated),'QR marker is not uploaded as a product image');
 await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
 await page.evaluate(()=>BetaWorkflow.save());await page.reload();await page.waitForFunction(()=>window.BetaWorkflow?.canEdit()&&state.products.length===2);
 assert.equal(await page.evaluate(name=>state.localPhotosByName.has(name),generated),true,'Inserted QR survives session reload');
 assert.equal(await page.evaluate(()=>state.products[0].betaComment),'Sprawny sterownik. Cena 100 zl.');
 assert.equal(await page.locator('#betaMakeQR').isVisible(),true);
 assert.equal(await page.locator('#betaComment').isEnabled(),true);
 assert.deepEqual(errors,[]);
 console.log('PASS release separator workflow: visible printable/scannable QR, inserted QR image order, safe split into auctions, enabled comment and AI, OEM fill, no QR in product photos, and reload retention. All services mocked.');
}catch(error){console.error('Page errors:',errors);throw error;}finally{await browser.close();}
