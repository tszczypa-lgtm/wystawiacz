import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {pathToFileURL,fileURLToPath} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const root=new URL('../public/wystawiacz-beta/',import.meta.url),queries=[],suggestions=[],held=new Map();
let holdName='',holdParameter='',ocrCount=0;
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://fixture'),path=url.pathname;
  const send=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
  if(path.startsWith('/api/')){
    if(path.endsWith('/status'))return send({allowed:true,aiEnabled:true});
    if(path.endsWith('/health'))return send({connected:false});
    if(path.endsWith('/ocr')){ocrCount++;return send({model:'fixture-vision',codes:ocrCount===1?['qr','barcode']:[],lines:['S118731201'],numbers:[{number:'S118731201',lineIndex:0,kind:'unknown',legibility:'clear'}],warnings:[]});}
    if(path.endsWith('/matching-categories')){
      const name=url.searchParams.get('name');queries.push(name);
      if(name===holdName)await new Promise(resolve=>held.set('name',resolve));
      return send({matchingCategories:[{id:/sterownik lpg/i.test(name)?'222':/recznie/i.test(name)?'333':'111',name:'Kategoria '+name}]});
    }
    if(path.endsWith('/category-path'))return send({categories:[{id:url.searchParams.get('id'),name:'Sciezka '+url.searchParams.get('id')}]});
    if(path.includes('/category-parameters/')){
      const id=path.split('/').at(-1);
      if(id===holdParameter)await new Promise(resolve=>held.set('parameter',resolve));
      return send({parameters:[{id:'p'+id,name:'Parametr '+id,type:'string',required:true}]});
    }
    if(path.endsWith('/suggest')){
      let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);suggestions.push(body);
      return send({proposal:{title:'Sterownik LPG BRC DE815402',partName:'Sterownik LPG BRC',partNumber:null,description:'Sterownik LPG.',vehicleId:null,categoryId:null,parameters:[],evidence:[],warnings:[],questions:[]}});
    }
    res.statusCode=409;return send({message:'Fixture: nie polaczono'});
  }
  try{
    const name=path==='/'?'index.html':path.slice(1),shared=/^wystawiacz\/(?:listing-ovoko|ovoko-editor|published-offer-editor)\.(?:js|css)$/.test(name);
    if(!shared&&!/^(?:vendor\/)?[a-z0-9.-]+$/i.test(name))throw Error('path');
    let body=await readFile(shared?new URL('../public/'+name,import.meta.url):new URL(name,root));
    if(name==='index.html')body=body.toString().replace('<script src="web-auth.js"></script>','<script>window.getWystawiaczToken=async()=>"fixture";</script>');
    res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(body);
  }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
  const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/#owner=00000000-0000-0000-0000-000000000001`);
  await page.waitForFunction(()=>window.BetaWorkflow?.canEdit());
  assert.equal(await page.locator('#betaSkipCodePhotos').isChecked(),false,'Detection does not exclude photos by default');
  await page.evaluate(()=>{state.allegroConnected=true;state.products.push({id:'a',title:'Czesc 1',photoNames:[],categoryId:'',betaComment:'Sterownik LPG DE815402'}, {id:'b',title:'Inna czesc',photoNames:[],categoryId:''});editProduct('a');});

  holdName='Niepelna nazwa';await page.evaluate(()=>{titleInput.value='Niepelna nazwa';void loadAllegroCategory(titleInput.value);});
  await page.waitForFunction(()=>document.getElementById('categoryStatus').textContent.includes('Pobieramy'));
  while(!held.has('name'))await new Promise(resolve=>setTimeout(resolve,10));
  await page.locator('#titleInput').fill('Sterownik LPG BRC DE815402');
  await page.waitForFunction(()=>state.categoryId==='222');
  held.get('name')();holdName='';await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>state.categoryId),'222','Older partial-title response cannot overwrite the final title');
  assert.equal(await page.evaluate(()=>categoryLocked),false,'Automatic suggestions never become manual locks');
  await page.locator('#titleInput').fill('Inna pelna nazwa');await page.waitForFunction(()=>state.categoryId==='111');
  await page.locator('#titleInput').fill('Sterownik LPG nowy tytul');await page.waitForFunction(()=>state.categoryId==='222');

  holdParameter='111';await page.evaluate(()=>{categoryLocked=false;void loadAllegroCategory('Wolne parametry');});
  while(!held.has('parameter'))await new Promise(resolve=>setTimeout(resolve,10));
  await page.evaluate(()=>selectCategory('333','Wybor reczny'));await page.waitForFunction(()=>state.requiredParameters[0]?.id==='p333');
  held.get('parameter')();holdParameter='';await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>state.requiredParameters[0].id),'p333','Late parameters from another category are ignored');
  const manualQueries=queries.length;
  await page.locator('#titleInput').fill('Sterownik LPG inny opis');await page.waitForTimeout(1000);
  assert.equal(queries.length,manualQueries,'Title edits preserve a manually selected category');
  await page.evaluate(()=>saveActiveProductDraft());
  assert.equal(await page.evaluate(()=>state.products[0].categorySelection.mode),'manual');
  await page.evaluate(()=>{editProduct('b');editProduct('a');});
  assert.equal(await page.evaluate(()=>categoryLocked),true,'Manual selection survives reopening a product');

  holdName='Opozniona poprzednia aukcja';await page.evaluate(()=>{categoryLocked=false;void loadAllegroCategory('Opozniona poprzednia aukcja');});
  while(!held.has('name')||!queries.includes(holdName))await new Promise(resolve=>setTimeout(resolve,10));
  await page.evaluate(()=>editProduct('b'));held.get('name')();holdName='';await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>state.categoryId),'','Late category response cannot affect the next product');

  await page.evaluate(()=>{const a=state.products[0];a.categoryId='111';a.categorySelection={mode:'auto',query:'Czesc 1'};editProduct('a');document.getElementById('betaConsent').checked=true;document.getElementById('betaUseWeb').checked=false;document.getElementById('betaUseStyle').checked=false;});
  assert.equal(await page.evaluate(()=>categoryLocked),false,'Saved automatic category remains refreshable');
  await page.locator('#betaSuggest').click();await page.waitForFunction(()=>!document.getElementById('betaSuggest').disabled);
  assert.equal(await page.evaluate(()=>state.categoryId),'222','AI refreshes an existing automatic category using the final full title');
  assert.equal(queries.at(-1),'Sterownik LPG BRC DE815402');
  assert.equal(suggestions.length,2,'Only one recognition pass and one final-category parameter pass');
  assert.equal(suggestions.at(-1).context.parameters[0].id,'p222');
  const completedQueries=queries.length;await page.waitForTimeout(1000);assert.equal(queries.length,completedQueries,'Applying AI title does not start a premature competing lookup');
  await page.evaluate(()=>saveActiveProductDraft());assert.equal(await page.evaluate(()=>state.products[0].categorySelection.mode),'auto');
  const beforeUnknown=suggestions.length;
  await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=80;canvas.height=80;canvas.getContext('2d').fillRect(0,0,80,80);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    for(const name of ['label-a.png','label-b.png']){const file=new File([blob],name,{type:'image/png'});state.localPhotosByName.set(name,{name,file,url:URL.createObjectURL(file)});}
    state.selectedPhotoNames=['label-a.png','label-b.png'];previewPhotoName='label-a.png';partNumber.value='';
    state.products.find(p=>p.id===activeProductId).photoNames=[...state.selectedPhotoNames];BetaStorage.setItem('label-ocr-all-consent','true');document.getElementById('betaSkipCodePhotos').checked=true;renderPhotos();BetaWorkflow.refresh();
  });
  await page.locator('#betaSuggest').click();await page.locator('#betaLabelResult').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('betaSuggest').disabled);
  assert.equal(await page.locator('#partNumber').inputValue(),'','Unknown OCR type must not fill a number automatically');
  assert.ok(suggestions.length>beforeUnknown,'Clear unknown markings are researched without being treated as an approved number');
  assert.equal(suggestions.at(-1).context.current.partNumber,'');
  assert.equal(suggestions.at(-1).context.labelNumbers[0].number,'S118731201');
  assert.equal(ocrCount,2,'All assigned photos are checked, not just the preview');
  assert.deepEqual(await page.evaluate(()=>publicationPhotoNames(state.products.find(p=>p.id===activeProductId))),['label-b.png'],'Photo with a code is excluded from publication, not from OCR');
  assert.deepEqual(await page.evaluate(()=>state.selectedPhotoNames),['label-a.png','label-b.png'],'Code photo stays assigned to the auction');
  assert.equal(await page.locator('#photoGrid [data-code-photo="label-a.png"]').getAttribute('aria-pressed'),'true');
  await page.locator('#photoGrid [data-code-photo="label-a.png"]').click();
  assert.deepEqual(await page.evaluate(()=>publicationPhotoNames(state.products.find(p=>p.id===activeProductId))),['label-a.png','label-b.png'],'Badge can restore a code photo without removing or moving it');
  await page.locator('#photoGrid [data-code-photo="label-a.png"]').click();
  const uploaded=await page.evaluate(async()=>{const original=apiRequest,names=[];apiRequest=async(path,options)=>{names.push(options.body.name);return {url:'https://fixture.test/image.jpg'};};try{await uploadProductImages(state.products.find(p=>p.id===activeProductId));return names;}finally{apiRequest=original;}});
  assert.deepEqual(uploaded,['label-b.png'],'The common Allegro/Ovoko uploader does not upload excluded photos');
  assert.equal(await page.evaluate(async()=>{const p=state.products.find(p=>p.id===activeProductId);try{await uploadProductImages({...p,photoNames:['label-a.png']});return false;}catch(error){return /Nie ma zdjec/.test(error.message);}}),true,'All-excluded auctions stop before publishing');
  await page.evaluate(()=>{const option=document.getElementById('betaSkipCodePhotos');option.checked=false;option.dispatchEvent(new Event('change',{bubbles:true}));});
  assert.deepEqual(await page.evaluate(()=>publicationPhotoNames(state.products.find(p=>p.id===activeProductId))),['label-a.png','label-b.png'],'The small option also updates already detected code photos');
  await page.evaluate(()=>{const option=document.getElementById('betaSkipCodePhotos');option.checked=true;option.dispatchEvent(new Event('change',{bubbles:true}));saveActiveProductDraft();});
  assert.equal(await page.evaluate(()=>JSON.parse(JSON.stringify(BetaSession.snapshot())).products.find(p=>p.id===activeProductId).betaPhotoCodes['label-a.png'].excluded),true,'Code flags survive a serializable session snapshot');
  assert.equal(await page.evaluate(()=>{const photo=state.localPhotosByName.get('label-a.png'),original=photo.file;photo.file=new File(['replacement'],'label-a.png',{type:'image/png',lastModified:1});const result=getPhotoCodeInfo('label-a.png');photo.file=original;return result===null;}),true,'Replacing a same-name photo does not silently inherit exclusions');
  await mkdir(new URL('../outputs/beta-preview/',import.meta.url),{recursive:true});
  await page.locator('#photoGrid').screenshot({path:fileURLToPath(new URL('../outputs/beta-preview/photo-codes.png',import.meta.url))});
  assert.match(await page.locator('#betaLabelResult').textContent(),/label-a.png/);
  assert.equal(await page.locator('#betaLabelResult img').getAttribute('src'),await page.evaluate(()=>state.localPhotosByName.get('label-a.png').url),'OCR result shows its actual source image');
  await page.evaluate(()=>{previewPhotoName='label-b.png';renderPhotos();});assert.equal(await page.locator('#betaLabelResult').isVisible(),true,'Multi-image results retain explicit sources when the preview changes');
  await page.locator('#betaSuggest').click();await page.waitForFunction(()=>!document.getElementById('betaSuggest').disabled);assert.equal(ocrCount,2,'Repeat analysis reuses both photo reads');
  await page.evaluate(()=>{for(const photo of state.localPhotosByName.values()){if(!photo.file)continue;photo.file=new File([photo.file],photo.name,{type:photo.file.type,lastModified:photo.file.lastModified});}});
  await page.locator('#betaSuggest').click();await page.waitForFunction(()=>!document.getElementById('betaSuggest').disabled);
  assert.equal(ocrCount,2,'Reopened files with the same bytes reuse the persisted OCR result, not only the in-memory file cache');
  await page.evaluate(()=>{const photo=state.localPhotosByName.get('label-a.png');photo.file=new File([photo.file,'changed bytes'],photo.name,{type:photo.file.type,lastModified:photo.file.lastModified});});
  await page.locator('#betaSuggest').click();await page.waitForFunction(()=>!document.getElementById('betaSuggest').disabled);
  assert.equal(ocrCount,3,'Changed image bytes invalidate the saved OCR even with the same filename and timestamp');
  await page.setViewportSize({width:1500,height:1000});await page.locator('[data-list-layout="left"]').click();
  await page.addScriptTag({url:'/wystawiacz/listing-ovoko.js'});
  await page.evaluate(()=>window.ListingOvoko.mount({selected:getSelectedVehicle,toast:showToast,upload:product=>uploadProductImages(product),publishCurrent:publishCurrentTarget,useHistory(){}}));
  await page.evaluate(()=>{for(let n=0;n<12;n++)state.products.push({...state.products[0],id:'layout-'+n,title:'Sterownik testowy dluzszy tytul '+n,ovokoListing:{price:'45.50'},price:'80'});renderProducts();});
  const layoutCard=page.locator('[data-product-id="layout-0"].product-card');
  assert.deepEqual(await layoutCard.locator('.product-row-actions button').allTextContents(),['Allegro','Na obu','Ovoko'],'Both portals stays between Allegro and Ovoko');
  assert.equal(await layoutCard.locator('.product-card-tools button').count(),2,'Draft editing and removal are compact tools above prices');
  assert.ok(await layoutCard.locator('.publish-both-button').evaluate(node=>getComputedStyle(node).backgroundImage.includes('linear-gradient')),'Both portals uses the combined channel colors');
  assert.ok(await layoutCard.locator('.product-card-tools').evaluate(node=>node.getBoundingClientRect().bottom<=node.closest('.product-price').querySelector('label').getBoundingClientRect().top),'Icon tools sit above the prices');
  assert.equal(await layoutCard.locator('.product-price-input').inputValue(),'80');assert.equal(await layoutCard.locator('.product-ovoko-price-input').inputValue(),'45.50');
  assert.ok(await layoutCard.evaluate(card=>{const box=card.getBoundingClientRect();return [...card.querySelectorAll('button,input')].every(control=>{const b=control.getBoundingClientRect();return b.left>=box.left&&b.right<=box.right+1&&b.top>=box.top&&b.bottom<=box.bottom+1;});}),'Every button and both prices stay inside the card');
  await layoutCard.locator('.product-ovoko-price-input').fill('59.90');await layoutCard.locator('.product-ovoko-price-input').dispatchEvent('change');
  assert.equal(await page.evaluate(()=>state.products.find(p=>p.id==='layout-0').ovokoListing.price),'59.90');assert.equal(await page.evaluate(()=>state.products.find(p=>p.id==='layout-0').price),'80','Ovoko price does not overwrite Allegro price');
  await page.evaluate(()=>editProduct('layout-0'));
  await layoutCard.locator('.product-ovoko-price-input').fill('61.00');await layoutCard.locator('.product-ovoko-price-input').dispatchEvent('change');await page.evaluate(()=>saveActiveProductDraft());
  assert.equal(await page.evaluate(()=>state.products.find(p=>p.id==='layout-0').ovokoListing.price),'61.00','Saving the open draft preserves its inline Ovoko price');
  assert.equal(await layoutCard.locator('.product-ovoko-price-input').inputValue(),'61.00','The list continues displaying the saved Ovoko price');
  await mkdir(new URL('../outputs/beta-preview/',import.meta.url),{recursive:true});
  await page.locator('.list-section').screenshot({path:fileURLToPath(new URL('../outputs/beta-preview/compact-prices.png',import.meta.url))});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await layoutCard.evaluate(card=>{const box=card.getBoundingClientRect();return [...card.querySelectorAll('button,input')].every(control=>{const b=control.getBoundingClientRect();return b.left>=box.left&&b.right<=box.right+1&&b.top>=box.top&&b.bottom<=box.bottom+1;});}),'Compact actions and both prices also fit on a narrow screen');
  assert.deepEqual(errors,[]);
  console.log('Category/OCR: category refresh, source photos, code badges, exclusion controls, session metadata, shared upload filtering and compact card layout passed. Allegro/AI mocked.');
}finally{for(const resolve of held.values())resolve();await browser?.close();await new Promise(resolve=>server.close(resolve));}
