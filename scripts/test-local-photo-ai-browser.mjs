import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
const root = new URL('../public/', import.meta.url), calls=[], errors=[];
let offline=true,failFirst=true;
const localJobs=new Map();
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://fixture'), path=url.pathname;
  if(path.startsWith('/api/')) {
    let raw='';for await(const chunk of req)raw+=chunk;
    const body=raw?JSON.parse(raw):null;calls.push({path,body,method:req.method});
    res.setHeader('Content-Type','application/json');
    if(path==='/api/local-photo-ai/job') {
      if(req.method==='DELETE')return res.end(JSON.stringify({cancelled:true}));
      if(offline){res.statusCode=503;return res.end(JSON.stringify({message:'Komputer offline. Bez OpenAI.'}));}
      if(req.method==='POST'){localJobs.set(url.searchParams.get('id'),{fail:failFirst&&localJobs.size===0});return res.end(JSON.stringify({state:'queued'}));}
      if(localJobs.get(url.searchParams.get('id'))?.fail)return res.end(JSON.stringify({state:'failed',result:{failureCode:'lm_label_structure',message:'Nieprawidlowa struktura zdjecia nr 1.'}}));
      return res.end(JSON.stringify({state:'done',result:{provider:'local:fixture',tier:'review',model:'wlasny-komputer',numbers:[{number:'1234567',lineIndex:0,kind:'oem',legibility:'uncertain'}],lines:['OEM 1234567'],codes:[],warnings:[]}}));
    }
    if(path.endsWith('/status'))return res.end(JSON.stringify({aiEnabled:true,publishing:true}));
    if(path.endsWith('/suggest'))return res.end(JSON.stringify({model:'fixture',proposal:{title:'POMPA TEST',partNumber:null,description:null,pricePLN:null,parameters:[],evidence:[],warnings:[],questions:[]}}));
    if(path.endsWith('/ocr')){res.statusCode=500;return res.end(JSON.stringify({message:'Unexpected cloud OCR'}));}
    return res.end(JSON.stringify({connected:false,categories:[],parameters:[],sessions:[],vehicles:[]}));
  }
  try {
    if(path.endsWith('/web-auth.js')){res.setHeader('Content-Type','text/javascript');return res.end('window.getWystawiaczToken=async()=>"fixture-token";');}
    if(!/^\/(?:wystawiacz-beta|wystawiacz)\/[a-z0-9./-]+$/i.test(path)||path.includes('..'))throw Error();
    res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL(path.slice(1),root)));
  }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  await page.goto(`http://127.0.0.1:${server.address().port}/wystawiacz-beta/index.html#owner=00000000-0000-0000-0000-000000000001&release=1&mode=phone`);
  await page.waitForFunction(()=>window.BetaWorkflow?.canEdit());
  assert.equal(await page.locator('#localPhotoProvider').inputValue(),'cloud','Existing provider remains default');
  await page.evaluate(()=>{
    for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
    for(let i=0;i<3;i++){const name=`label-${i}.jpg`,file=new File([`fixture-${i}`],name,{type:'image/jpeg'});state.localPhotosByName.set(name,{name,file,url:URL.createObjectURL(file)});}
    state.products=[{...getFormProduct('one'),id:'one',title:'Czesc 1',enteredPartNumber:'',price:'',photoNames:['label-0.jpg','label-1.jpg','label-2.jpg'],betaComment:'Pompa testowa'}];
    LabelOCR.imageData=async()=> 'data:image/jpeg;base64,/9j/AAAA';LabelOCR.fingerprint=async()=> 'fixture-fingerprint';
    document.querySelector('#betaConsent').checked=true;editProduct('one');
    document.querySelector('#localPhotoProvider').value='local';document.querySelector('#localPhotoProvider').dispatchEvent(new Event('change'));
  });
  await page.locator('#betaSuggest').click();
  await page.waitForFunction(()=>state.products[0].betaAIResult?.includes('blad'));
  assert.equal(calls.some(call=>call.path.endsWith('/ocr')),false,'No cloud OCR fallback on offline computer');
  assert.equal(calls.some(call=>call.path.endsWith('/suggest')),false,'No paid analysis after failed photo');
  assert.equal(await page.evaluate(()=>state.products[0].enteredPartNumber),'');
  await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  offline=false;
  await page.locator('#betaSuggest').click();
  await page.waitForFunction(()=>state.products[0].betaLabelOCR?.complete===false);
  await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  assert.equal(localJobs.size,3,'Every photo is attempted, including those after a bad first result');
  assert.equal(await page.evaluate(()=>state.products[0].betaLabelOCR.photos.length),2);
  assert.equal(await page.evaluate(()=>state.products[0].betaLabelOCR.failedPhotos.length),1);
  assert.equal(calls.some(call=>call.path.endsWith('/suggest')),false,'No automatic fill from incomplete image batch');
  failFirst=false;
  await page.locator('#betaSuggest').click();
  // Change preference while a source item is in flight: its provider remains frozen.
  await page.waitForFunction(()=>!document.querySelector('#betaCancelAI').disabled);
  await page.evaluate(()=>{const select=document.querySelector('#localPhotoProvider');select.value='cloud';select.dispatchEvent(new Event('change'));});
  await page.waitForFunction(()=>state.products[0].betaLabelOCR?.complete===true);
  await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  assert.equal(calls.some(call=>call.path.endsWith('/ocr')),false,'No cloud re-review of local uncertain result');
  assert.equal(await page.evaluate(()=>state.products[0].enteredPartNumber),'','Local uncertain number never auto-fills');
  assert.equal(await page.evaluate(()=>state.products[0].betaLabelOCR.photos.length),3,'Complete receipt covers all three photos');
  assert.equal(localJobs.size,4,'Retry reuses unchanged successful photo reads, never silently skips failed one');
  assert.ok(calls.some(call=>call.path.endsWith('/suggest')),'Existing text/web analysis remains available');
  assert.ok(calls.some(call=>call.path==='/api/local-photo-ai/job'&&call.method==='DELETE'),'Temporary job removed after read');
  // A local cached result must not masquerade as a cloud OCR result.
  const cloudBefore=calls.filter(call=>call.path.endsWith('/ocr')).length;
  await page.locator('#betaSuggest').click();
  await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  assert.equal(calls.filter(call=>call.path.endsWith('/ocr')).length,cloudBefore+1,'Provider-specific cache');
  await page.evaluate(()=>{const select=document.querySelector('#localPhotoProvider');select.value='local';select.dispatchEvent(new Event('change'));state.products[0].mobileExpectedPhotos=['label-0.jpg','label-1.jpg','label-2.jpg','missing.jpg'];});
  const jobsBeforeMissing=localJobs.size;
  await page.locator('#betaSuggest').click();
  await page.waitForFunction(()=>state.products[0].betaAIError?.message.includes('Brakuje plikow'));
  assert.equal(localJobs.size,jobsBeforeMissing,'Missing assigned photos block pretending the batch is complete');
  assert.deepEqual(errors,[]);
  console.log('Local photo AI browser: optional default, offline no fallback, frozen queued provider, no automatic OEM, no cloud re-review, cleanup and provider-specific cache passed. APIs mocked.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
