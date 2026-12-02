import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL, fileURLToPath } from 'node:url';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const owner = '00000000-0000-0000-0000-000000000001';
const root = new URL('../public/wystawiacz-beta/', import.meta.url);
const requests = [], published = [];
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
    if (path === '/api/allegro/category-parameters/123') return res.end(JSON.stringify({parameters:[{id:'condition',name:'Stan',type:'dictionary',required:true,dictionary:[{id:'used',value:'Uzywany'}]}]}));
    if (path === '/api/allegro/upload-image') return res.end(JSON.stringify({location:'https://example.com/fixture.jpg'}));
    if (path === '/api/allegro/product-offers') {
      let raw=''; for await (const chunk of req) raw+=chunk;
      published.push(JSON.parse(raw));
      return res.end(JSON.stringify({id:'123456789'}));
    }
    res.statusCode=409; return res.end(JSON.stringify({message:'Fixture: nie polaczono'}));
  }
  try {
    const name=path==='/'?'index.html':path.slice(1);
    if (!/^(?:vendor\/)?[a-z0-9.-]+$/i.test(name)) throw Error('path');
    let body=await readFile(new URL(name,root));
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
  await page.evaluate(()=>publishProduct('product-fixture'));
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
  const appPage=await context.newPage();
  appPage.on('pageerror',error=>errors.push(error.message));
  await appPage.goto(`${base}#owner=${owner}&release=1&mode=phone`);
  await appPage.waitForFunction(()=>window.BetaWorkflow);
  assert.ok(await appPage.locator('#betaSessionsDialog').isVisible());
  await appPage.waitForFunction(()=>document.getElementById('betaMobileSession').options.length===1);
  assert.equal(await appPage.locator('#betaMobileSession').inputValue(),phone.id);
  assert.ok(requests.some(r=>r.path==='/api/listing-tools/status'),'Released clients use the customer endpoint');
  await mkdir(new URL('../outputs/listing-tools/',import.meta.url),{recursive:true});
  await appPage.screenshot({path:fileURLToPath(new URL('../outputs/listing-tools/app-sessions.png',import.meta.url))});
  assert.deepEqual(errors,[]);
  console.log('Listing tools: customer modes, deliberate Allegro publish, repeat guard, photo/comment/offer ID recovery and stable/Beta isolation passed. External APIs mocked.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
