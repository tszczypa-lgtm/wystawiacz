import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
const root=new URL('../public/',import.meta.url),calls=[],errors=[];
let textOnline=true,textEnabled=true,parallelism=1,parallelBusy=false;
let categoryMode='',categoryJobs=0;
let acceptDialogs=true;
let result={catalogVerified:false,provider:'local-trial',proposal:{title:'Sterownik silnika 169102698R',partName:'Sterownik silnika',partNumber:'169102698R',description:'Dodatkowe oznaczenie Bosch: 0261 S16 707',additionalNumbers:['0261 S16 707'],pricePLN:null,conditionNotes:null,side:null,location:null,vehicleId:null,categoryId:null,parameters:[],evidence:[],warnings:['PROBA bez katalogu'],questions:[]}};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://fixture').pathname;let body='';for await(const chunk of req)body+=chunk;
 if(path.startsWith('/api/')){
  calls.push({path,query:new URL(req.url,'http://fixture').search,method:req.method,body:body?JSON.parse(body):null});res.setHeader('Content-Type','application/json');
  if(path==='/api/local-photo-ai/draft/status')return res.end(JSON.stringify({enabled:textEnabled,online:textOnline}));
  if(path==='/api/local-photo-ai/draft/configure'){textEnabled=JSON.parse(body).enabled;return res.end('{}');}
  if(path==='/api/local-photo-ai/parallelism'){if(parallelBusy){res.statusCode=409;return res.end(JSON.stringify({message:'Trwa zadanie OCR.'}));}parallelism=JSON.parse(body).parallelism;return res.end('{}');}
  if(path==='/api/local-photo-ai/draft/job'){
   if(req.method==='POST'&&Buffer.byteLength(body)>65536){res.statusCode=413;return res.end(JSON.stringify({message:'Za duze dane proby.'}));}
   if(categoryMode&&req.method==='POST'&&++categoryJobs===2&&categoryMode==='refine-fail'){res.statusCode=503;return res.end(JSON.stringify({message:'Tekstowy model chwilowo niedostepny'}));}
   return res.end(JSON.stringify(req.method==='GET'?{state:'done',result}:{}));
  }
  if(categoryMode&&path==='/api/allegro/matching-categories'){
   const name=new URL(req.url,'http://fixture').searchParams.get('name');
   return res.end(JSON.stringify({matchingCategories:name===result.proposal.partName?[]:[{id:'123',name:'Sterowniki'}]}));
  }
  if(categoryMode&&path==='/api/allegro/category-path')return res.end(JSON.stringify({categories:[{id:'3',name:'Motoryzacja'},{id:'4',name:'Części samochodowe'},{id:'123',name:'Sterowniki'}]}));
  if(categoryMode==='params-fail'&&path==='/api/allegro/category-parameters/123'){res.statusCode=503;return res.end(JSON.stringify({message:'Parametry chwilowo niedostepne'}));}
  if(categoryMode==='large-params'&&path==='/api/allegro/category-parameters/123')return res.end(JSON.stringify({parameters:Array.from({length:80},(_,i)=>({id:String(1000+i),name:'Parametr '+i,type:'dictionary',dictionary:Array.from({length:300},(_,j)=>({id:String(j),value:'Wartosc slownika '.repeat(12)+j}))}))}));
  if(path==='/api/local-photo-ai/status')return res.end(JSON.stringify({parallel:{ready:true,parallelism}}));
  if(path==='/api/allegro/seller-identity')return res.end(JSON.stringify({sellerId:'321'}));
  if(path==='/api/allegro/style-examples')return res.end(JSON.stringify({categoryId:'123',offers:[{id:'100300',category:{id:'123'},name:'STEROWNIK - WZORZEC SPRZEDAWCY',description:{sections:[{items:[{type:'TEXT',content:'<p><b>Krótki opis sprzedawcy</b></p><p>Oznaczenia poniżej.</p>'}]}]}}]}));
  if(path.endsWith('/status'))return res.end(JSON.stringify({aiEnabled:false,publishing:false,connected:false}));
  return res.end(JSON.stringify({categories:[],parameters:[],vehicles:[],connected:false,sessions:[]}));
 }
 try{if(path.endsWith('/web-auth.js')){res.setHeader('Content-Type','text/javascript');return res.end('window.getWystawiaczToken=async()=>"fixture-token";');}if(!/^\/(?:wystawiacz|wystawiacz-beta)\/[a-z0-9./-]+$/i.test(path)||path.includes('..'))throw Error();res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL(path.slice(1),root)));}catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>acceptDialogs?dialog.accept():dialog.dismiss());
 await page.goto(`http://127.0.0.1:${server.address().port}/wystawiacz-beta/index.html#owner=00000000-0000-0000-0000-000000000001&release=1&mode=phone`);await page.waitForFunction(()=>window.BetaWorkflow?.canEdit());
 await page.evaluate(()=>{
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  const file=new File(['fixture'],'label.jpg',{type:'image/jpeg'});state.localPhotosByName.set(file.name,{name:file.name,file,url:URL.createObjectURL(file)});LabelOCR.fingerprint=async()=>'fp';
  const photo={photoName:file.name,fingerprint:'fp',provider:'local:fixture',localOrientationVersion:2,localRotationChecked:true,numbers:[{number:'169102698R',lineIndex:0,kind:'oem',legibility:'clear'},{number:'0261 S16 707',lineIndex:1,kind:'supplier',legibility:'clear'}],lines:['169102698R','0261 S16 707'],codes:[],warnings:[]};
  state.products=[{...getFormProduct('trial'),id:'trial',title:'Czesc 1',enteredPartNumber:'',price:'900',betaComment:'Sterownik',photoNames:[file.name],betaLabelOCR:{version:2,photos:[photo]}}];BetaStorage.setItem('local-photo-ai-consent','true');editProduct('trial');
 });
 await page.locator('#betaOpenAI').click();await page.evaluate(()=>void BetaWorkflow.localTrial());
 await page.locator('#localDraftTrialResult').waitFor({state:'visible'});
 assert.match(await page.locator('#localDraftTrialResult').textContent(),/0261 S16 707/);
 assert.equal(await page.evaluate(()=>state.products[0].enteredPartNumber),'','Preview never silently fills OEM');
 const posted=calls.find(call=>call.path.endsWith('/draft/job')&&call.method==='POST');assert.equal(posted.body.labels.length,2);assert.equal(JSON.stringify(posted.body).includes('data:image/'),false);
 assert.equal(posted.body.payload.useWeb,true,'Preview also receives internet evidence, not an intentionally blind model');
 assert.equal(calls.some(call=>/\/(suggest|ocr|select-number)$/.test(call.path)),false,'No OpenAI routes even when AI is disabled');
 await page.getByRole('button',{name:'Zastosuj po sprawdzeniu',exact:true}).click();
 assert.equal(await page.evaluate(()=>state.products[0].enteredPartNumber),'169102698R');assert.equal(await page.evaluate(()=>state.products[0].price),'900','Manual price protected');
 await page.getByRole('button',{name:'Zamknij bez zmian',exact:true}).click();
 assert.deepEqual(await page.locator('#localPhotoProvider option').evaluateAll(options=>options.map(option=>option.value)),['cloud','local-full']);
 assert.equal(await page.locator('#localDraftTrialButton').count(),0,'No extra trial mode in the UI');
 textEnabled=false;parallelism=2;parallelBusy=true;
 await page.locator('#localPhotoProvider').selectOption('local-full');
 await page.waitForFunction(()=>!document.getElementById('localPhotoProvider').disabled);
 assert.equal(await page.evaluate(()=>LocalPhotoAI.fullSelected()),false,'Busy OCR prevents engine switch');
 assert.equal(textEnabled,false,'Busy switch does not enable another queue');
 parallelBusy=false;
 await page.locator('#localPhotoProvider').selectOption('local-full');
 await page.waitForFunction(()=>LocalPhotoAI.fullSelected());
 assert.equal(textEnabled,true,'First engine selection enables text processing with consent');
 assert.equal(parallelism,1,'One photo lane leaves the second server for text');
 assert.equal(await page.locator('#betaConsent').isVisible(),false);
 assert.equal(await page.locator('#betaUseWeb').isVisible(),false);
 assert.equal(await page.locator('#betaTranscribe').isVisible(),false);
 await page.evaluate(()=>document.getElementById('betaAIDialog').close());
 await page.evaluate(()=>{
  const original=state.products[0];state.products=[1,2].map(n=>({...getFormProduct('normal-'+n),id:'normal-'+n,title:'Czesc '+n,enteredPartNumber:'',price:'900',betaComment:'Sterownik',photoNames:original.photoNames,betaLabelOCR:original.betaLabelOCR}));
  editProduct('normal-1');document.getElementById('betaConsent').checked=false;document.getElementById('betaFillEmpty').checked=true;
 });
 await page.locator('#betaSuggest').click();
 await page.waitForFunction(()=>state.products[0].enteredPartNumber==='169102698R'&&/uzupelniono/.test(state.products[0].betaAIResult));
 await page.waitForFunction(()=>document.getElementById('betaCancelAI').disabled);
 assert.equal(await page.evaluate(()=>state.products[0].price),'900');
 assert.equal(await page.locator('#localDraftTrialResult').count(),0,'Normal local flow needs no extra preview dialog');
 await page.evaluate(()=>{selectedProductIds.clear();selectedProductIds.add('normal-2');BetaWorkflow.refresh();});
 await page.locator('#betaSuggestSelected').click();
 await page.waitForFunction(()=>state.products[1].enteredPartNumber==='169102698R'&&/uzupelniono/.test(state.products[1].betaAIResult));
 await page.waitForFunction(()=>document.getElementById('betaCancelAI').disabled);
 assert.equal(calls.some(call=>/\/(suggest|ocr|select-number|transcribe)$/.test(call.path)),false,'Normal and batch local routes never call OpenAI');
 const draftPosts=()=>calls.filter(call=>call.path.endsWith('/draft/job')&&call.method==='POST');
 await page.evaluate(()=>{
  selectedProductIds.clear();for(const product of state.products)selectedProductIds.add(product.id);
  const photoNames=state.products[0].photoNames;
  state.products.push({...getFormProduct('published'),id:'published',allegroOfferId:'100999',title:'Juz wystawiona',photoNames});selectedProductIds.add('published');
  state.products.push({...getFormProduct('not-selected'),id:'not-selected',title:'Czesc 99',photoNames});BetaWorkflow.refresh();
 });
 const beforeRecheck=draftPosts().length;
 await page.locator('#betaSuggestSelected').click();
 assert.match(await page.locator('#betaBatchStatus').textContent(),/Gotowe pominiete: 2/);
 assert.equal(draftPosts().length,beforeRecheck,'Normal bulk fill skips completed items');
 acceptDialogs=false;await page.locator('#betaRecheckSelected').click();acceptDialogs=true;
 assert.equal(draftPosts().length,beforeRecheck,'Cancelling recheck does not enqueue anything');
 await page.locator('#betaRecheckSelected').click();
 assert.match(await page.locator('#betaBatchStatus').textContent(),/Ponowne sprawdzenie.*Dodano do kolejki: 2/);
 await page.waitForFunction(()=>document.getElementById('betaCancelAI').disabled);
 assert.equal(draftPosts().length,beforeRecheck+2,'Only selected unpublished items rechecked');
 assert.deepEqual(await page.evaluate(()=>state.products.slice(0,2).map(p=>p.price)),['900','900'],'Recheck preserves manual prices');
 const afterRecheck=draftPosts().length;
 await page.locator('#betaSuggestSelected').click();
 assert.match(await page.locator('#betaBatchStatus').textContent(),/Gotowe pominiete: 2/);
 assert.equal(draftPosts().length,afterRecheck,'One-off recheck never disables normal ready-item skipping');
 await page.evaluate(()=>{state.products=state.products.filter(p=>!['published','not-selected'].includes(p.id));selectedProductIds.clear();selectedProductIds.add('normal-2');BetaWorkflow.refresh();});
 result={...result,proposal:{...result.proposal,title:'Sterownik poduszek 98221SG230',partName:'Sterownik poduszek',partNumber:'98221SG230',description:'Sterownik poduszek. Oznaczenie 150800-3650.'}};
 await page.evaluate(()=>{
  const p=state.products[0];p.enteredPartNumber='150800';p.title='150800 - Czesc uzywana';p.descriptionText='Czesc uzywana. Stan do sprawdzenia.';p.betaAIApplied={number:p.enteredPartNumber,title:p.title,description:p.descriptionText};
  const photo=p.betaLabelOCR.photos[0];photo.numbers=[{number:'150800',kind:'oem',legibility:'clear',lineIndex:0},{number:'150800-3650',kind:'supplier',legibility:'clear',lineIndex:0},{number:'98221SG230',kind:'unknown',legibility:'clear',lineIndex:1}];photo.lines=['150800-3650','98221SG230'];p.betaLabelOCR.numbers=[];editProduct(p.id);
 });
 await page.locator('#betaSuggest').click();
 await page.waitForFunction(()=>state.products[0].enteredPartNumber==='98221SG230'&&document.getElementById('betaCancelAI').disabled);
 const repairedPost=calls.filter(call=>call.path.endsWith('/draft/job')&&call.method==='POST').at(-1);
 assert.equal(repairedPost.body.payload.context.current.partNumber,'','Previously generated OEM must not be sent as manual truth');
 assert.equal(repairedPost.body.payload.context.current.title,'');assert.equal(repairedPost.body.payload.context.current.description,'');
 assert.equal(await page.evaluate(()=>state.products[0].title.includes('150800')),false,'Do not append previous wrong automatic number');
 await page.evaluate(()=>{state.products[0].enteredPartNumber='MANUAL-76';editProduct('normal-1');});
 await page.locator('#betaSuggest').click();await page.waitForFunction(()=>document.getElementById('betaCancelAI').disabled&&/uzupelniono|propozycje/.test(state.products[0].betaAIResult));
 assert.equal(await page.evaluate(()=>state.products[0].enteredPartNumber),'MANUAL-76','Manual number remains protected in local mode');
 result={...result,incomplete:true,proposal:{...result.proposal,title:null,partName:null,description:null,partNumber:null}};
 await page.evaluate(()=>{state.allegroConnected=true;state.products[0].categoryId='123';state.products[0].categorySelection={mode:'manual'};state.products[0].enteredPartNumber='';state.products[0].title='Czesc 1';editProduct('normal-1');state.categoryId='123';categoryInput.replaceChildren(new Option('Sterowniki','123'));categoryInput.value='123';});
 await page.locator('#betaSuggest').click();await page.waitForFunction(()=>/wynik czesciowy/.test(state.products[0].betaAIResult)&&document.getElementById('betaCancelAI').disabled);
 const styledPost=calls.filter(call=>call.path.endsWith('/draft/job')&&call.method==='POST').at(-1);
 assert.ok(styledPost.body.payload.context.memory.styleExamples.length,JSON.stringify({category:styledPost.body.payload.context.categoryId,styleCalls:calls.filter(call=>/style-examples|seller-identity/.test(call.path))}));
 assert.equal(styledPost.body.payload.context.memory.styleExamples[0].id,'100300','Local AI must load the same seller-owned category examples as OpenAI');
 assert.match(styledPost.body.payload.context.memory.styleExamples[0].description,/Krótki opis sprzedawcy/);
 assert.equal(calls.some(call=>/\/(suggest|ocr|select-number|transcribe)$/.test(call.path)),false,'Loading owned examples does not call OpenAI');
 for(const mode of ['params-fail','refine-fail','large-params']){
  categoryMode=mode;categoryJobs=0;
  const partName=mode==='params-fail'?'Sterownik poduszek':'Sterownik drzwi';
  result={...result,incomplete:false,proposal:{...result.proposal,partName,title:partName+' 98221SG230',partNumber:'98221SG230',description:partName+' 98221SG230\n\nDodatkowe oznaczenia: 150800-3650',warnings:[]}};
  await page.evaluate(()=>{
   const old=state.products[0];state.products=[{...getFormProduct('category-retry'),id:'category-retry',title:'Czesc 1',enteredPartNumber:'',categoryId:'',category:'',categorySelection:{mode:'auto'},price:'900',descriptionText:'{{TYTUL}}\n\nCzesc uzywana. Stan do sprawdzenia.\n\n{{AUTO}}',betaComment:'Sprawdz czesc.',photoNames:old.photoNames,betaLabelOCR:old.betaLabelOCR}];
   editProduct('category-retry');state.categoryId='';categoryInput.replaceChildren(new Option('Wybierz',''));categoryInput.value='';
  });
  await page.locator('#betaSuggest').click();
  await page.waitForFunction(()=>document.getElementById('betaCancelAI').disabled&&state.products[0].categoryId==='123');
  const stored=await page.evaluate(()=>({categoryId:state.products[0].categoryId,warnings:state.products[0].betaAIProposal.warnings,description:state.products[0].descriptionText}));
  assert.equal(stored.categoryId,'123','Keep matched category when parameter read or subsequent inference fails');
  if(mode==='large-params'){
   assert.equal(categoryJobs,2,'Category refinement must run even with large dictionaries');
   const retry=calls.filter(call=>call.path.endsWith('/draft/job')&&call.method==='POST').at(-1);
   assert.ok(Buffer.byteLength(JSON.stringify(retry.body))<=48000,'Bound task before posting, not after a transport rejection');
   assert.ok(!stored.warnings.some(w=>/Nie ponowiono|duze dane/.test(w)),JSON.stringify(stored));
  }else assert.ok(stored.warnings.some(w=>mode==='params-fail'?/Parametry chwilowo niedostepne/.test(w):/Tekstowy model chwilowo niedostepny/.test(w)),JSON.stringify(stored));
  assert.equal(stored.description.split(partName).length-1,0,'Use the automatic title block, do not repeat its part name in the body: '+JSON.stringify(stored));
 }
 categoryMode='';
 for(const sample of [
  {number:'9801916680',old:'MODUŁ STERUJĄCY VENTILATOREM 9801916680',name:'Sterownik wentylatora'},
  {number:'9823457080',old:'CENTER CONSOLE PEUGEOT 2008 9823457080',name:'Panel klimatyzacji'},
  {number:'98249153DX',oldNumber:'181024',old:'KLOCKI HAMULCOWE TYŁ HONDA CIVIC VI 181024',name:'Panel wielofunkcyjny Peugeot 3008 II'},
 ]){
  result={...result,proposal:{...result.proposal,title:sample.name+' '+sample.number,partName:sample.name,partNumber:sample.number,description:sample.name+' '+sample.number,warnings:[]}};
  await page.evaluate(sample=>{
   state.allegroConnected=false;const file=new File(['fixture'],'label.jpg',{type:'image/jpeg'});state.localPhotosByName.set(file.name,{name:file.name,file,url:URL.createObjectURL(file)});
   const photo={photoName:file.name,fingerprint:'fp',provider:'local:fixture',localOrientationVersion:2,localRotationChecked:true,numbers:[{number:sample.number,lineIndex:0,kind:'oem',legibility:'clear'}],lines:[sample.number],codes:[],warnings:[]};
   const p={...getFormProduct('repair-language'),id:'repair-language',title:sample.old,enteredPartNumber:sample.oldNumber||sample.number,price:'900',betaComment:'Sprawdz sfotografowana czesc.',categoryId:'',categorySelection:{mode:'auto'},descriptionText:'Stary opis.',photoNames:[file.name],betaLabelOCR:{version:2,photos:[photo]},betaAIApplied:{title:sample.old,number:sample.oldNumber||sample.number,description:'Stary opis.'}};
   state.products=[p];editProduct(p.id);
  },sample);
  await page.locator('#betaSuggest').click();await page.waitForFunction(()=>document.getElementById('betaCancelAI').disabled&&/uzupelniono/.test(state.products[0].betaAIResult));
  const saved=await page.evaluate(()=>({title:state.products[0].title,description:state.products[0].descriptionText,number:state.products[0].enteredPartNumber,price:state.products[0].price}));
  assert.equal(saved.title.toLocaleLowerCase(),(sample.name+' '+sample.number).toLocaleLowerCase(),'A corrected Polish result replaces the previous automatic foreign title');assert.equal(saved.number,sample.number);assert.equal(saved.price,'900');assert.doesNotMatch(saved.description,/Stary opis|ventilatore|center console/i);
 }
 textOnline=false;
 await page.evaluate(()=>{state.products[0].enteredPartNumber='';state.products[0].title='Czesc 1';editProduct(state.products[0].id);});
 const beforeOffline=calls.filter(call=>call.path.endsWith('/draft/job')&&call.method==='POST').length;
 await page.locator('#betaSuggest').click();
 await page.waitForFunction(()=>/wstrzymano/.test(state.products[0].betaAIResult));
 assert.equal(calls.filter(call=>call.path.endsWith('/draft/job')&&call.method==='POST').length,beforeOffline,'Offline fails before inference, without cloud fallback');
 assert.equal(calls.some(call=>/publish|reservation/.test(call.path)),false);
 assert.deepEqual(errors,[]);
 console.log('Local browser: trial preview, normal button and selected queue with cloud disabled, manual protection, cached OCR, text-only payload, offline fail-closed, no OpenAI/publication passed.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
