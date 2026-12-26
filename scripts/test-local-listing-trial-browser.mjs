import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
const root=new URL('../public/',import.meta.url),calls=[],errors=[];
const result={catalogVerified:false,provider:'local-trial',proposal:{title:'Sterownik silnika 169102698R',partName:'Sterownik silnika',partNumber:'169102698R',description:'Dodatkowe oznaczenie Bosch: 0261 S16 707',additionalNumbers:['0261 S16 707'],pricePLN:null,conditionNotes:null,side:null,location:null,vehicleId:null,categoryId:null,parameters:[],evidence:[],warnings:['PROBA bez katalogu'],questions:[]}};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://fixture').pathname;let body='';for await(const chunk of req)body+=chunk;
 if(path.startsWith('/api/')){
  calls.push({path,method:req.method,body:body?JSON.parse(body):null});res.setHeader('Content-Type','application/json');
  if(path==='/api/local-photo-ai/draft/status')return res.end(JSON.stringify({enabled:true,online:true}));
  if(path==='/api/local-photo-ai/draft/job')return res.end(JSON.stringify(req.method==='GET'?{state:'done',result}:{}));
  if(path==='/api/local-photo-ai/status')return res.end(JSON.stringify({parallel:{ready:true,parallelism:1}}));
  if(path.endsWith('/status'))return res.end(JSON.stringify({aiEnabled:false,publishing:false,connected:false}));
  return res.end(JSON.stringify({categories:[],parameters:[],vehicles:[],connected:false,sessions:[]}));
 }
 try{if(path.endsWith('/web-auth.js')){res.setHeader('Content-Type','text/javascript');return res.end('window.getWystawiaczToken=async()=>"fixture-token";');}if(!/^\/(?:wystawiacz|wystawiacz-beta)\/[a-z0-9./-]+$/i.test(path)||path.includes('..'))throw Error();res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL(path.slice(1),root)));}catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
 await page.goto(`http://127.0.0.1:${server.address().port}/wystawiacz-beta/index.html#owner=00000000-0000-0000-0000-000000000001&release=1&mode=phone`);await page.waitForFunction(()=>window.BetaWorkflow?.canEdit());
 await page.evaluate(()=>{
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  const file=new File(['fixture'],'label.jpg',{type:'image/jpeg'});state.localPhotosByName.set(file.name,{name:file.name,file,url:URL.createObjectURL(file)});LabelOCR.fingerprint=async()=>'fp';
  const photo={photoName:file.name,fingerprint:'fp',provider:'local:fixture',localOrientationVersion:2,localRotationChecked:true,numbers:[{number:'169102698R',lineIndex:0,kind:'oem',legibility:'clear'},{number:'0261 S16 707',lineIndex:1,kind:'supplier',legibility:'clear'}],lines:['169102698R','0261 S16 707'],codes:[],warnings:[]};
  state.products=[{...getFormProduct('trial'),id:'trial',title:'Czesc 1',enteredPartNumber:'',price:'900',betaComment:'Sterownik',photoNames:[file.name],betaLabelOCR:{version:2,photos:[photo]}}];BetaStorage.setItem('local-photo-ai-consent','true');editProduct('trial');
 });
 await page.locator('#betaOpenAI').click();await page.locator('#localDraftTrialButton').click();
 await page.locator('#localDraftTrialResult').waitFor({state:'visible'});
 assert.match(await page.locator('#localDraftTrialResult').textContent(),/0261 S16 707/);
 assert.equal(await page.evaluate(()=>state.products[0].enteredPartNumber),'','Preview never silently fills OEM');
 const posted=calls.find(call=>call.path.endsWith('/draft/job')&&call.method==='POST');assert.equal(posted.body.labels.length,2);assert.equal(JSON.stringify(posted.body).includes('data:image/'),false);
 assert.equal(calls.some(call=>/\/(suggest|ocr|select-number)$/.test(call.path)),false,'No OpenAI routes even when AI is disabled');
 await page.getByRole('button',{name:'Zastosuj po sprawdzeniu',exact:true}).click();
 assert.equal(await page.evaluate(()=>state.products[0].enteredPartNumber),'169102698R');assert.equal(await page.evaluate(()=>state.products[0].price),'900','Manual price protected');
 assert.equal(calls.some(call=>/publish|reservation/.test(call.path)),false);
 assert.deepEqual(errors,[]);
 console.log('Local full trial browser: disabled cloud AI works, cached OCR reused, complete preview, explicit application, manual protection, text-only payload, no OpenAI/publication passed.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
