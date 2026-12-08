import assert from "node:assert/strict";
import {readFile,mkdir,mkdtemp} from "node:fs/promises";
import {createServer} from "node:http";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=new URL('../public/',import.meta.url),allRates=[{id:'old',name:'Stary cennik'},{id:'chosen',name:'Ostatnio wybrany'},{id:'individual',name:'Osobny dla czesci'}];
let rates=allRates;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://fixture').pathname;
  if(path.startsWith('/api/')){
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(path.endsWith('/shipping-rates')?{shippingRates:rates}:path.endsWith('/status')?{aiEnabled:false,publishing:false}:{connected:false,categories:[],parameters:[],sessions:[],vehicles:[]}));return;
  }
  try{
    if(!/^\/(wystawiacz|wystawiacz-beta)\/[a-z0-9./-]+$/i.test(path)||path.includes('..'))throw Error();
    res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript');
    if(path.endsWith('/web-auth.js')){res.end('window.getWystawiaczToken=async()=>"fixture";');return;}
    res.end(await readFile(new URL(path.slice(1),root)));
  }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
let browser;
try{
  await mkdir(new URL('../outputs/checks/',import.meta.url),{recursive:true});
  for(const mode of ['wystawiacz','wystawiacz-beta']){
    const profile=await mkdtemp(fileURLToPath(new URL('../outputs/checks/shipping-',import.meta.url)));
    browser=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,viewport:{width:1440,height:1000}});
    const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
    const ready=async()=>{await page.waitForFunction(()=>typeof state!=='undefined'&&typeof loadShippingRates==='function'&&(!window.BetaWorkflow||document.querySelector('#betaStorageStatus')?.textContent));if(mode==='wystawiacz-beta'&&!await page.evaluate(()=>BetaWorkflow.canEdit()))await page.evaluate(()=>document.querySelector('#betaRestore').onclick());};
    rates=allRates;
    await page.goto(`http://127.0.0.1:${server.address().port}/${mode}/index.html#owner=00000000-0000-0000-0000-000000000001`);await ready();
    await page.evaluate(async()=>{await loadShippingRates();document.querySelector('#summaryCard').classList.remove('hidden');});
    await page.locator('[data-shipping-rate-id="chosen"]').click();
    assert.equal(await page.evaluate(()=>shippingRateInput.value),'chosen');
    await page.evaluate(()=>{
      const base=getFormProduct('one');
      state.products=[{...base,id:'one',title:'Czesc pierwsza',shippingRateId:'old',shippingRateExplicit:false},{...base,id:'individual',title:'Czesc z osobna wysylka',shippingRateId:'individual',shippingRateExplicit:true}];renderProducts();editProduct('one');
    });
    assert.equal(await page.evaluate(()=>shippingRateInput.value),'chosen','Inherited old defaults cannot overwrite the last manual choice');
    assert.equal(await page.locator('[data-shipping-rate-id="chosen"]').getAttribute('aria-pressed'),'true','Visible buttons follow the restored selection');
    await page.evaluate(()=>editProduct('individual'));assert.equal(await page.evaluate(()=>shippingRateInput.value),'individual','An explicit per-product override is preserved');
    await page.evaluate(()=>editProduct('one'));assert.equal(await page.evaluate(()=>shippingRateInput.value),'chosen','Opening another item does not redefine the default');
    await page.evaluate(()=>resetForm());assert.equal(await page.evaluate(()=>shippingRateInput.value),'chosen','New auction restores last manual choice');
    await page.reload();await ready();await page.evaluate(()=>loadShippingRates());
    assert.equal(await page.evaluate(()=>shippingRateInput.value),'chosen','Last manual profile survives a fresh page load');
    const batchProfiles=await page.evaluate(()=>{
      const inherited={shippingRateId:'old'},individual={shippingRateId:'individual',shippingRateExplicit:true},published={shippingRateId:'old',allegroOfferId:'123'};
      for(const row of [inherited,individual,published])applyDefaultAfterSalesToProduct(row);
      return [inherited,individual,published].map(row=>row.shippingRateId);
    });assert.deepEqual(batchProfiles,['chosen','individual','old'],'Batch publication uses last choice without rewriting explicit or published items');
    await page.evaluate(()=>{
      const base=getFormProduct('pending');state.products=[{...base,id:'pending',title:'Czesc przed pobraniem profili',shippingRateId:'individual',shippingRateName:'Osobny dla czesci',shippingRateExplicit:true}];
      state.shippingRates=[];state.shippingRatesLoaded=false;shippingRateInput.innerHTML='<option value="">Ladowanie</option>';editProduct('pending');
    });
    assert.equal(await page.evaluate(()=>getFormProduct('pending').shippingRateId),'individual','Early autosave cannot erase a profile while rates are still loading');
    await page.evaluate(()=>loadShippingRates());assert.equal(await page.evaluate(()=>shippingRateInput.value),'individual','Delayed rate loading honors explicit selection');
    rates=allRates.filter(rate=>rate.id!=='chosen');await page.evaluate(()=>{resetForm();return loadShippingRates();});
    assert.equal(await page.evaluate(()=>shippingRateInput.value),'old','Removed or foreign profiles are not assigned');
    rates=[];await page.evaluate(()=>loadShippingRates());assert.equal(await page.evaluate(()=>getFormProduct('draft').shippingRateId),'','An empty supplier list does not keep a stale ID');
    assert.deepEqual(errors,[]);
    await browser.close();browser=null;
  }
  console.log('Shipping memory: both editors, last choice on next auction/reload, explicit overrides, visible buttons, delayed profiles and removed-ID safeguards passed. APIs mocked.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
