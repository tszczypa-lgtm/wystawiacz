import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({channel:'chrome',headless:true});
const source=await readFile(new URL('../public/wystawiacz/listing-ovoko.js',import.meta.url),'utf8');
async function fixture(connected=true){
 const p=await browser.newPage();
 await p.setContent('<div class="pricing-final-row"><input id="priceInput" value="100"></div><input id="categoryInput"><input id="titleInput"><div><button id="publishCurrentButton"></button></div><button id="openVehiclesButton"></button><button id="addVehicleButton"></button>');
 await p.evaluate(connected=>{
  window.state={products:[]};window.activeProductId='';window.publishingProducts=new Set();window.plans=[];window.requests=[];window.timeoutDelays=[];
  window.getWystawiaczToken=async()=> 'fixture';
  const timer=window.setTimeout.bind(window);window.setTimeout=(fn,ms,...args)=>{if(ms===12000){timeoutDelays.push(ms);if(window.fastTimeout)ms=30;}return timer(fn,ms,...args);};
  window.fetch=async(path,options)=>{
   if(path==='/api/ovoko/status')return Response.json({connected});
   if(path!=='/api/ovoko/workspace-category')throw Error('Unexpected mocked path '+path);
   const entry={body:JSON.parse(options.body),signal:options.signal};requests.push(entry);
   const plan=plans.shift()||{category:{id:'987',name:'Sterowniki',path:'Elektronika / Sterowniki'}};
   if(plan.defer)return new Promise(resolve=>{entry.finish=(body=plan.result)=>resolve(Response.json(body));});
   if(plan.error)throw Error('Offline fixture');return Response.json(plan);
  };
  window.setup=(listing={},extra={})=>{
   window.product={id:'a',title:'Sterownik silnika',price:'100',ovokoListing:{enabled:false,target:'allegro',price:'100',stockMode:'shared',vehicleId:'',vehicleName:'',...listing},...extra};
   window.other={id:'b',title:'Pompa ABS',ovokoListing:{categoryId:'55',categoryName:'Pompy',categorySource:'manual'}};
   state.products=[product,other];activeProductId='a';document.getElementById('titleInput').value=product.title;ListingOvoko.restore(product);window.out=null;
  };
  window.start=options=>{window.pending=ListingOvoko.suggestCategory(product,{expectedTitle:product.title,...options}).then(value=>{window.out=value;return value;});};
  window.manual=()=>{const select=document.getElementById('listingOvokoCategory');select.add(new Option('Wybor reczny','321'));select.value='321';select.dispatchEvent(new Event('change',{bubbles:true}));};
 },connected);
 await p.addScriptTag({content:source});await p.evaluate(()=>ListingOvoko.mount({selected:()=>null,publishCurrent(){},useHistory(){},toast(){}}));
 await p.waitForFunction(value=>ListingOvoko.connected()===value,connected);return p;
}
try{
 const p=await fixture();
 await p.evaluate(()=>setup());
 let result=await p.evaluate(()=>ListingOvoko.suggestCategory(product,{expectedTitle:product.title}));
 assert.deepEqual(result,{applied:true,category:{id:'987',name:'Sterowniki'}});
 let data=await p.evaluate(()=>({listing:product.ovokoListing,captured:ListingOvoko.capture(null)}));
 assert.equal(data.listing.categorySource,'auto');assert.equal(data.listing.categoryTitle,'Sterownik silnika');assert.equal(data.captured.categoryId,'987');assert.equal(data.captured.categorySource,'auto');
 assert.equal(data.captured.price,'100','Category writes preserve prices');
 await p.addScriptTag({content:await readFile(new URL('../public/wystawiacz-beta/local-listing-categories.js',import.meta.url),'utf8')});
 await p.evaluate(()=>{setup();product.betaAIModel='Moj komputer AI';product.betaAIProposal={partName:'Sterownik systemu bezkluczykowego'};plans.push({category:{id:'1836',name:'Sterownik / Nastawnik turbiny'}});});
 result=await p.evaluate(()=>ListingOvoko.suggestCategory(product,{expectedTitle:product.title}));
 assert.equal(result.reason,'no-match','Local keyless is not a turbo actuator just because both are controllers');
 assert.equal(await p.evaluate(()=>Boolean(product.ovokoListing.categoryId)),false);
 await p.evaluate(()=>setup());
 await p.evaluate(()=>{const saved=structuredClone(product);ListingOvoko.restore(saved);window.restored=ListingOvoko.capture(null);});
 assert.equal(await p.evaluate(()=>restored.categorySource),'auto','Roundtrip must not convert automatic categories to manual');
 await p.evaluate(()=>{setup();activeProductId='b';document.getElementById('titleInput').value=other.title;ListingOvoko.restore(other);});
 result=await p.evaluate(()=>ListingOvoko.suggestCategory(product,{expectedTitle:product.title}));
 assert.equal(result.applied,true);assert.equal(await p.evaluate(()=>ListingOvoko.capture(null).categoryId),'55','Nonactive lookups never alter the current editor');
 assert.equal(await p.evaluate(()=>product.ovokoListing.categoryId),'987');
 await p.evaluate(()=>{setup();plans.push({defer:true,result:{category:{id:'987',name:'Sterowniki'}}});start();});
 await p.waitForFunction(()=>requests.at(-1)?.finish);
 await p.evaluate(()=>{activeProductId='b';document.getElementById('titleInput').value=other.title;ListingOvoko.restore(other);requests.at(-1).finish();});
 result=await p.evaluate(()=>pending);assert.equal(result.applied,false);assert.equal(result.reason,'stale');assert.equal(await p.evaluate(()=>ListingOvoko.capture(null).categoryId),'55');
 await p.evaluate(()=>{setup();plans.push({defer:true,result:{category:{id:'987',name:'Sterowniki'}}});start();});
 await p.waitForFunction(()=>requests.at(-1)?.finish);
 await p.evaluate(()=>{manual();requests.at(-1).finish();});result=await p.evaluate(()=>pending);
 assert.equal(result.applied,false);assert.equal(await p.evaluate(()=>product.ovokoListing.categoryId),'321');
 await p.evaluate(()=>{setup();plans.push({defer:true,result:{category:{id:'987',name:'Sterowniki'}}});start();});
 await p.waitForFunction(()=>requests.at(-1)?.finish);
 await p.evaluate(()=>{product.title='Zmieniony tytul';requests.at(-1).finish();});result=await p.evaluate(()=>pending);assert.equal(result.reason,'stale');
 await p.evaluate(()=>setup({categoryId:'321',categoryName:'Stary reczny'}));
 const beforeManual=await p.evaluate(()=>requests.length);result=await p.evaluate(()=>ListingOvoko.suggestCategory(product,{expectedTitle:product.title}));
 assert.equal(result.reason,'manual');assert.equal(await p.evaluate(()=>ListingOvoko.capture(null).categorySource),'manual');assert.equal(await p.evaluate(()=>requests.length),beforeManual);
 for(const extra of [{allegroOfferId:'1'},{ovokoResult:{done:true}},{ovokoNativeStarted:true},{publicationPhase:'queued'}]){
  await p.evaluate(extra=>setup({},extra),extra);const before=await p.evaluate(()=>JSON.stringify(product));result=await p.evaluate(()=>ListingOvoko.suggestCategory(product,{expectedTitle:product.title}));
  assert.equal(result.reason,'published');assert.equal(await p.evaluate(()=>JSON.stringify(product)),before);
 }
 for(const plan of [{error:true},{category:null,suggestions:[{id:'123',name:'Not selected'}]},{category:{id:'0',name:'Invalid'}},{category:{id:'1234567890123',name:'Too long'}},{category:{id:'-1',name:'Invalid'}},{category:{id:123,name:'Wrong type'}}]){
  await p.evaluate(plan=>{setup({categoryId:'88',categoryName:'Old auto',categorySource:'auto',categoryTitle:'Old title'});plans.push(plan);},plan);
  const before=await p.evaluate(()=>JSON.stringify(product));result=await p.evaluate(()=>ListingOvoko.suggestCategory(product,{expectedTitle:product.title}));
  assert.equal(result.applied,false);assert.ok(['error','no-match'].includes(result.reason));assert.equal(await p.evaluate(()=>JSON.stringify(product)),before,'Failed and malformed lookups cannot rewrite stored categories');
  assert.equal(await p.evaluate(()=>ListingOvoko.capture(null).categoryId),'','Old automatic category cannot be captured for a different title');
 }
 await p.evaluate(()=>{setup();window.abort=new AbortController();plans.push({defer:true,result:{category:{id:'987',name:'Late'}}});start({signal:abort.signal});});
 await p.waitForFunction(()=>requests.at(-1)?.finish);await p.evaluate(()=>abort.abort());result=await p.evaluate(()=>pending);assert.equal(result.reason,'aborted');
 await p.evaluate(()=>requests.at(-1).finish());assert.equal(await p.evaluate(()=>product.ovokoListing.categoryId||''),'');
 await p.evaluate(()=>{setup();window.fastTimeout=true;plans.push({defer:true,result:{category:{id:'987',name:'Late'}}});start();});
 result=await p.evaluate(()=>pending);assert.equal(result.reason,'error');assert.equal(await p.evaluate(()=>timeoutDelays.at(-1)),12000,'Production deadline is 12 seconds');
 await p.evaluate(()=>{requests.at(-1).finish();window.fastTimeout=false;});assert.equal(await p.evaluate(()=>product.ovokoListing.categoryId||''),'');
 // Exercise the normal form timer separately from the background helper.
 await p.evaluate(()=>{setup();});await p.waitForFunction(()=>product.ovokoListing.categoryId==='987');
 assert.equal(await p.evaluate(()=>ListingOvoko.capture(null).categoryId),'987');
 await p.evaluate(()=>{document.getElementById('listingOvokoCategoryAuto').click();manual();document.getElementById('titleInput').value='Inny tytul';ListingOvoko.scheduleCategory();});
 assert.equal(await p.evaluate(()=>ListingOvoko.capture(null).categoryId),'321');
 const off=await fixture(false);await off.evaluate(()=>setup());const beforeOff=await off.evaluate(()=>requests.length);
 result=await off.evaluate(()=>ListingOvoko.suggestCategory(product,{expectedTitle:product.title}));assert.equal(result.reason,'unconfigured');
 await off.evaluate(()=>ListingOvoko.scheduleCategory());assert.equal(await off.evaluate(()=>requests.length),beforeOff);
 console.log('PASS Ovoko auto categories: active/capture/roundtrip, nonactive, move-away/title/manual races, legacy manual protection, published/queued guards, verified IDs, failed/no-match lookups, AbortSignal, 12-second bound, late-result fencing and disconnected zero calls. Browser and API fully mocked; no live writes.');
}finally{await browser.close();}
