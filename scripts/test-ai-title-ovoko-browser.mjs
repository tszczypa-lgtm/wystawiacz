import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({channel:'chrome',headless:true});
const origin='https://ai-title-category.test',owner='00000000-0000-4000-8000-000000000001';
const rows=new Map(),calls=[],errors=[],held=[];
const parameters=[{id:'brand',name:'Producent',type:'dictionary',dictionary:[{id:'vw',value:'Volkswagen'}]}];
try{
 const context=await browser.newContext({viewport:{width:1500,height:1000}});
 await context.route(origin+'/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(path.startsWith('/api/')){
   calls.push({path,body:request.postData()?request.postDataJSON():null});let status=200,data={connected:false,sessions:[],categories:[],parameters:[],vehicles:[]};
   if(path==='/api/listing-tools/status')data={aiEnabled:true,publishing:true};
   if(path==='/api/ovoko/status')data={connected:true};
   if(path==='/api/ovoko/workspace-category')data={category:{id:'987',name:'Sterowniki reflektorow',path:'Elektryka / Sterowniki reflektorow'},suggestions:[]};
   if(path==='/api/category-parameters/123'||path==='/api/allegro/category-parameters/123')data={parameters};
   if(path==='/api/matching-categories'||path==='/api/allegro/matching-categories')data={matchingCategories:[{id:'123',name:'Sterowniki'}]};
   if(path==='/api/workspace/tool-session'){
    if(request.method()==='PUT'){const body=request.postDataJSON();data={revision:(rows.get(body.id)?.revision||0)+1,payload:body.payload};rows.set(body.id,data);}
    else{data=rows.get(url.searchParams.get('id'));if(!data){status=404;data={};}}
   }
   if(path==='/api/listing-tools/suggest'){held.push(route);return;}
   await route.fulfill({status,json:data});return;
  }
  try{
   const body=path.endsWith('/web-auth.js')?'window.getWystawiaczToken=async()=>"fixture-token";':await readFile(new URL('../public'+path,import.meta.url));
   await route.fulfill({contentType:path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript',body});
  }catch{await route.fulfill({status:404,body:''});}
 });
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(origin+'/wystawiacz-beta/index.html#owner='+owner+'&release=1&mode=ai');
 await page.waitForFunction(()=>window.BetaWorkflow?.canEdit()&&window.ListingOvoko?.connected());
 await page.waitForFunction(()=>document.querySelector('#betaAIStatus').textContent.startsWith('Pola:'));
 await page.evaluate(()=>{
  const base=getFormProduct('base');state.allegroConnected=true;
  state.products=[{...base,id:'automatic',title:'CZĘŚĆ 1 5Q0907338E',enteredPartNumber:'5Q0907338E',categoryId:'123',categorySelection:{mode:'auto'},parameterValues:{},photoNames:[],betaComment:'Sprawny sterownik reflektorow Volkswagen',descriptionText:''},
   {...base,id:'manual',title:'Moj tytul',enteredPartNumber:'OEM777',categoryId:'123',categorySelection:{mode:'auto'},parameterValues:{},photoNames:[],betaComment:'Inna czesc',descriptionText:'',ovokoListing:{enabled:false,target:'allegro',price:'',priceSource:'allegro',stockMode:'shared',categoryId:'888',categoryName:'Recznie wybrana',categorySource:'manual',vehicleId:'',vehicleName:''}}];
  document.getElementById('betaConsent').checked=true;editProduct('automatic');
 });
 const release=async()=>{for(let i=0;i<200&&!held.length;i++)await page.waitForTimeout(20);assert.ok(held.length,'AI request sent');await held.shift().fulfill({json:{model:'gpt-6.2-astra',proposal:{title:'STEROWNIK REFLEKTOROW VOLKSWAGEN',partNumber:'5Q0907338E',categoryId:'123',description:'Sprawny sterownik reflektorow.',warnings:[],evidence:[],parameters:[{id:'brand',valueIds:['vw']}]}}});};
 await page.locator('#betaSuggest').click();
 await page.evaluate(()=>editProduct('manual'));
 await release();await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
 assert.match(await page.evaluate(()=>state.products[0].title),/^STEROWNIK REFLEKTOROW VOLKSWAGEN/);
 assert.ok(await page.evaluate(()=>state.products[0].descriptionText.includes('Sprawny sterownik')));
 const brand=await page.evaluate(()=>state.products[0].parameterValues.brand);if(brand!=='vw')console.log(await page.evaluate(()=>state.products[0]),calls);assert.equal(brand,'vw');
 assert.equal(await page.evaluate(()=>state.products[0].ovokoListing.categoryId),'987','Background AI persists a real Ovoko category, not the Allegro ID');
 assert.equal(await page.evaluate(()=>activeProductId),'manual');
 assert.equal(await page.locator('#titleInput').inputValue(),'Moj tytul','Result never overwrites the next offer form');
 assert.equal(await page.evaluate(()=>state.products[1].ovokoListing.categoryId),'888');
 await page.evaluate(()=>editProduct('automatic'));
 assert.equal(await page.locator('#listingOvokoCategory').inputValue(),'987','Returning to the completed auction shows the stored category');
 await page.evaluate(()=>editProduct('manual'));await page.locator('#betaSuggest').click();await release();await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
 assert.equal(await page.evaluate(()=>state.products[1].title),'Moj tytul','Manual title remains protected');
 assert.equal(await page.evaluate(()=>state.products[1].ovokoListing.categoryId),'888','Manual Ovoko category remains protected');
 await page.evaluate(()=>BetaWorkflow.save());await page.reload();await page.waitForFunction(()=>window.BetaWorkflow?.canEdit()&&state.products.length===2);
 assert.equal(await page.evaluate(()=>state.products[0].ovokoListing.categoryId),'987','Auto category survives reload');
 assert.match(await page.evaluate(()=>state.products[0].title),/^STEROWNIK REFLEKTOROW/);
 await page.evaluate(()=>{editProduct('manual');document.getElementById('betaConsent').checked=true;});
 await page.locator('#betaSuggest').click();
 for(let i=0;i<200&&!held.length;i++)await page.waitForTimeout(20);
 assert.ok(held.length,'Failed AI request sent');
 await held.shift().fulfill({status:429,headers:{'x-request-id':'fixture-request-429'},json:{message:'Limit AI <script>window.injected=true</script> Bearer SECRET',code:'AI_LIMIT'}});
 await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
 assert.equal(await page.locator('#betaAIDiagnosticsDialog').evaluate(node=>node.open),false,'No automatic popup');
 await page.locator('#betaOpenAIDiagnostics').click();
 const report=await page.locator('#betaAIDiagnosticReport').inputValue();
 assert.match(report,/HTTP: 429/);assert.match(report,/AI_LIMIT/);assert.match(report,/fixture-request-429/);assert.match(report,/Limit AI/);assert.match(report,/Czas:/);assert.match(report,/API: suggest/);assert.ok(!report.includes('SECRET'),'Auth tokens redacted');
 assert.equal(await page.evaluate(()=>window.injected),undefined,'Server message is plain text');
 await page.locator('#betaAIDiagnosticsDialog [data-beta-close]').click();
 await page.evaluate(()=>editProduct('automatic'));await page.locator('#betaOpenAIDiagnostics').click();
 assert.ok(!(await page.locator('#betaAIDiagnosticReport').inputValue()).includes('AI_LIMIT'),'Error belongs to its auction only');
 await page.locator('#betaAIDiagnosticsDialog [data-beta-close]').click();
 await page.evaluate(()=>BetaWorkflow.save());await page.reload();await page.waitForFunction(()=>window.BetaWorkflow?.canEdit()&&state.products.length===2);
 await page.evaluate(()=>editProduct('manual'));await page.locator('#betaOpenAI').click();await page.locator('#betaOptionsAIDiagnostics').click();
 assert.match(await page.locator('#betaAIDiagnosticReport').inputValue(),/HTTP: 429/,'Diagnostic survives reload and is accessible from AI options');
 await page.locator('#betaAIDiagnosticsDialog [data-beta-close]').click();
 await page.evaluate(()=>{document.getElementById('betaConsent').checked=true;});await page.locator('#betaSuggest').click();
 for(let i=0;i<200&&!held.length;i++)await page.waitForTimeout(20);
 assert.ok(held.length);await held.shift().fulfill({status:502,contentType:'text/html',body:'<html>Proxy failure</html>'});
 await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);await page.locator('#betaOpenAIDiagnostics').click();
 assert.match(await page.locator('#betaAIDiagnosticReport').inputValue(),/HTTP: 502/);assert.match(await page.locator('#betaAIDiagnosticReport').inputValue(),/JSON/);
 assert.ok(!calls.some(call=>call.path==='/api/product-offers'||call.path.includes('publish')),'No portal offers created');
 assert.deepEqual(errors,[]);
 console.log('PASS combined AI result and diagnostic dialog: titles, categories, background navigation, manual overrides, HTTP/JSON errors, redaction, auction isolation and reload. APIs mocked.');
}finally{await browser.close();}
