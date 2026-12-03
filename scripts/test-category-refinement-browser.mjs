import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const root=new URL('../public/wystawiacz-beta/',import.meta.url),queries=[],suggestions=[],held=new Map();
let holdName='',holdParameter='';
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://fixture'),path=url.pathname;
  const send=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
  if(path.startsWith('/api/')){
    if(path.endsWith('/status'))return send({allowed:true,aiEnabled:true});
    if(path.endsWith('/health'))return send({connected:false});
    if(path.endsWith('/ocr'))return send({model:'fixture-vision',lines:['S118731201'],numbers:[{number:'S118731201',lineIndex:0,kind:'unknown',legibility:'clear'}],warnings:[]});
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
    state.products.find(p=>p.id===activeProductId).photoNames=[...state.selectedPhotoNames];BetaStorage.setItem('label-ocr-consent','true');renderPhotos();BetaWorkflow.refresh();
  });
  await page.locator('#betaSuggest').click();await page.locator('#betaLabelResult').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('betaSuggest').disabled);
  assert.equal(await page.locator('#partNumber').inputValue(),'','Unknown OCR type must not fill a number automatically');
  assert.equal(suggestions.length,beforeUnknown,'Unconfirmed OCR cannot launch a search as an approved part number');
  assert.match(await page.locator('#betaLabelResult').textContent(),/label-a.png/);
  assert.equal(await page.locator('#betaLabelResult img').getAttribute('src'),await page.evaluate(()=>state.localPhotosByName.get('label-a.png').url),'OCR result shows its actual source image');
  await page.evaluate(()=>{previewPhotoName='label-b.png';renderPhotos();});assert.equal(await page.locator('#betaLabelResult').isVisible(),false,'Changing the preview hides the previous image result');
  assert.deepEqual(errors,[]);
  console.log('Category refinement and OCR source: final-title refresh, manual locks, stale requests, unknown-number blocking and exact source image association passed. Allegro/AI mocked.');
}finally{for(const resolve of held.values())resolve();await browser?.close();await new Promise(resolve=>server.close(resolve));}
