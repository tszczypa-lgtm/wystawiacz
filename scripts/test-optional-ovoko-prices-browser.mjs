import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({channel:'chrome',headless:true});
const origin='https://optional-prices.test',root=new URL('../public/',import.meta.url),owner='00000000-0000-4000-8000-000000000001';
const errors=[],handlerGaps=[];
async function openPage(app,connected){
  const context=await browser.newContext(),calls=[],offers=new Map();
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname;
    if(url.origin!==origin){await route.abort();return;}
    if(path.startsWith('/api/')){
      const body=request.postData()?request.postDataJSON():null;calls.push({path,body});
      let data={connected:false,vehicles:[],sessions:[],parameters:[],categories:[]};
      if(path==='/api/ovoko/status')data={connected};
      else if(path.endsWith('/status'))data={allowed:true,publishing:true,aiEnabled:true};
      else if(path==='/api/workspace/unified-sessions')data={owner,sessions:[],complete:true,total:0,nextOffset:null};
      else if(path==='/api/ovoko/workspace-category')data={category:null,suggestions:[]};
      else if(['/api/ovoko/editor','/api/allegro/edit-offer'].includes(path)){
        const values=offers.get(String(body.id))||{title:'Published',description:'Description',descriptionFormat:'markdown',number:'OEM-123',price:'100',currency:'PLN'};
        if(body.operation==='save')Object.assign(values,body.changes);
        data={id:body.id,revision:'a'.repeat(64),values,...(body.operation==='save'?{state:'done',message:'Mock saved'}:{})};
      }
      await route.fulfill({contentType:'application/json',body:JSON.stringify(data)});return;
    }
    try{
      const body=path.endsWith('/web-auth.js')?'window.getWystawiaczToken=async()=>"fixture-token";':await readFile(new URL(path.slice(1),root));
      await route.fulfill({contentType:path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'text/javascript',body});
    }catch{await route.fulfill({status:404,body:''});}
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  const status=page.waitForResponse(response=>response.url().includes('/api/ovoko/status'));
  await page.goto(`${origin}/${app}/index.html#owner=${owner}&release=1`);await status;
  if(app==='wystawiacz-beta')await page.waitForFunction(()=>window.BetaWorkflow?.cloudReady());
  await page.waitForFunction(value=>window.ListingOvoko?.connected()===value,connected);
  await page.evaluate(()=>{for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();document.querySelector('#summaryCard').classList.remove('hidden');for(let node=document.querySelector('#priceInput');node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;});
  return {page,context,calls,offers};
}
async function restore(page,data,extra={}){
  await page.evaluate(({data,extra})=>{ListingOvoko.restore({price:'100',ovokoListing:data,...extra});}, {data,extra});
}
async function published(page,product){
  await page.evaluate(async product=>{PublishedForm.reset();state.products=[product];activeProductId=product.id;ListingOvoko.restore(product);await PublishedForm.open(product);},product);
}
try{
  for(const app of ['wystawiacz','wystawiacz-beta']){
    const {page,context,calls,offers}=await openPage(app,true);
    await restore(page,{});await page.locator('#priceInput').fill('123.45');
    assert.equal(await page.locator('#listingOvokoPrice').inputValue(),'123.45');
    await page.locator('#listingOvokoPrice').fill('80');await page.locator('#priceInput').fill('200');
    assert.equal(await page.locator('#listingOvokoPrice').inputValue(),'80');
    assert.equal(await page.evaluate(()=>ListingOvoko.capture(null).priceSource),'manual');
    await restore(page,{price:'100'});await page.locator('#priceInput').fill('201');
    assert.equal(await page.locator('#listingOvokoPrice').inputValue(),'100','Legacy non-empty independent price is preserved');
    for(const currency of ['EUR','',null]){
      const listing={price:'12.50',currency,priceSource:'allegro'};
      await restore(page,listing);await page.locator('#priceInput').fill('999');
      assert.equal(await page.locator('#listingOvokoPrice').inputValue(),'12.50');
      assert.equal(await page.evaluate(()=>ListingOvoko.capture(null).currency),currency===null?'':currency);
      if(currency==='EUR')assert.equal(await page.locator('#listingOvokoPrice').locator('..').locator('b').textContent(),'EUR');
      const before=calls.length;
      const error=await page.evaluate(async data=>{try{await ListingOvoko.preflight({ovokoListing:{...data,enabled:true,stockMode:'shared'}});}catch(error){return error.message;}},listing);
      assert.match(error,/PLN/);assert.equal(calls.length,before,'Currency refusal precedes any portal call');
    }
    await restore(page,{price:'120',currency:'PLN',priceSource:'allegro'},{ovokoResult:{done:true}});
    await page.locator('#priceInput').fill('300');assert.equal(await page.locator('#listingOvokoPrice').inputValue(),'120','Published Ovoko amount never follows a draft Allegro edit');
    await page.evaluate(()=>{const dialog=document.createElement('dialog');dialog.id='priceFixture';dialog.innerHTML='<input data-price type="number" value="42"><input id="stockFixture" type="number" value="3">';document.body.append(dialog);dialog.showModal();});
    await page.waitForFunction(()=>document.querySelector('#priceFixture [data-price]').dataset.priceControl==='true');
    const price=page.locator('#priceFixture [data-price]');
    assert.equal(await price.evaluate(node=>getComputedStyle(node).appearance),'textfield');
    await price.focus();await price.hover();await page.mouse.wheel(0,200);
    assert.equal(await price.inputValue(),'42');
    assert.equal(await page.locator('#stockFixture').getAttribute('data-price-control'),null,'Non-price numeric controls are untouched');
    await page.evaluate(()=>document.querySelector('#priceFixture').remove());
    if(app==='wystawiacz-beta'){
      offers.set('a1',{title:'Published',price:'100',currency:'PLN',description:'Description',descriptionFormat:'markdown'});
      offers.set('o1',{price:'120',currency:'PLN',number:'OEM-123',description:'Description'});
      const product={id:'published',title:'Published',price:'100',stock:1,photoNames:[],allegroOfferId:'a1',ovokoResult:{done:true,partId:'o1'},ovokoListing:{enabled:true,target:'both',price:'100',currency:'PLN',priceSource:'allegro'}};
      await published(page,product);
      assert.equal(await page.locator('#listingOvokoPrice').inputValue(),'120','Server PLN readback cannot retain an automatic Allegro linkage');
      assert.equal(await page.evaluate(()=>state.products[0].ovokoListing.priceSource),'manual');
      await page.locator('#priceInput').fill('150');assert.equal(await page.locator('#listingOvokoPrice').inputValue(),'120');
      const before=calls.length;await page.evaluate(()=>PublishedForm.save(state.products[0]));
      const writes=calls.slice(before).filter(call=>call.body?.operation==='save');
      assert.equal(writes.length,1);assert.equal(writes[0].path,'/api/allegro/edit-offer');assert.equal(writes[0].body.changes.price,'150');
      offers.set('o1',{price:'12.50',currency:'EUR',number:'OEM-123',description:'Description'});
      offers.set('o2',{price:'100',currency:'PLN',number:'OEM-123',description:'Description'});
      await published(page,{...product,ovokoResult:{done:true,partIds:['o1','o2']}});
      assert.equal(await page.locator('#listingOvokoPrice').isDisabled(),true);
      const beforeMixed=calls.length;
      await page.evaluate(async()=>{document.querySelector('#listingOvokoPrice').value='999';await PublishedForm.save(state.products[0]);});
      assert.equal(calls.slice(beforeMixed).filter(call=>call.body?.operation==='save').length,0,'Mixed-currency prices cannot be saved even by a programmatic field change');
      assert.match(await page.locator('#publishedFormStatus').textContent(),/waluty/);
      await page.evaluate(()=>PublishedForm.reset());
    }
    // Observe the parent-owned app handlers without changing their implementations.
    const observed=await page.evaluate(()=>{
      activeProductId='';const base=getFormProduct('handler');
      state.products=[{...base,id:'unknown',price:'100',ovokoListing:{price:'12',currency:'',priceSource:'allegro'}},{...base,id:'published-row',price:'100',ovokoListing:{price:'120',currency:'PLN',priceSource:'allegro'},ovokoResult:{done:true,partId:'55'}}];renderProducts();
      for(const input of productList.querySelectorAll('.product-price-input')){input.value='999';input.dispatchEvent(new Event('change',{bubbles:true}));}
      return state.products.map(product=>({id:product.id,price:product.ovokoListing.price}));
    });
    if(observed[0].price!=='12')handlerGaps.push(`${app}/app.js: explicit unknown currency overwritten by Allegro row handler`);
    if(observed[1].price!=='120')handlerGaps.push(`${app}/app.js: published Ovoko row amount overwritten by Allegro row handler`);
    await context.close();
    const off=await openPage(app,false),p=off.page;
    await p.evaluate(()=>{
      document.querySelector('#titleInput').value='Pompa';document.querySelector('#titleInput').dispatchEvent(new Event('input',{bubbles:true}));
      const search=document.querySelector('#listingOvokoCategorySearch');search.onfocus();search.value='pompa';search.oninput();
      document.querySelector('#workspaceCarOvokoDetails').open=true;document.querySelector('#workspaceCarBrandId').onchange();
      const base=getFormProduct('hidden');state.products=[{...base,id:'hidden',title:'Hidden channel',ovokoListing:{price:'100',enabled:true},ovokoError:'Hidden portal error'}];renderProducts();
    });
    await p.waitForTimeout(1400);
    for(const selector of ['#listingOvokoPrice','#publishBothCurrentButton','#publishOvokoCurrentButton','#listingOvokoCategorySearch','#workspaceCarOvokoDetails','.product-ovoko-price','.ovoko-field + .publish-error'])assert.equal(await p.locator(selector).first().isVisible(),false,`${app}: hidden ${selector}`);
    assert.ok(!off.calls.some(call=>['/api/ovoko/read','/api/ovoko/test','/api/ovoko/workspace-category'].includes(call.path)),'Disconnected hidden controls never request categories or dictionaries');
    if(app==='wystawiacz-beta'){
      const before=off.calls.length;
      await published(p,{id:'disconnected-published',title:'Published',price:'100',stock:1,photoNames:[],allegroOfferId:'a1',ovokoResult:{done:true,partId:'o1'},ovokoListing:{price:'12.50',currency:'EUR',priceSource:'manual'}});
      assert.ok(!off.calls.slice(before).some(call=>call.path==='/api/ovoko/editor'),'Disconnected published edit reads Allegro only');
      assert.equal(await p.evaluate(()=>state.products[0].ovokoListing.currency),'EUR');
    }
    await off.context.close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS optional Ovoko/price modules on both apps: draft PLN follow, manual and legacy protection, preserved EUR/unknown currencies, publication refusal before network, published PLN isolation, mixed-currency locks, disconnected controls/dictionaries, dynamic dialog price spinners/wheel. All network traffic mocked.');
  assert.deepEqual(handlerGaps,[], 'Both app price handlers protect published and unknown-currency Ovoko amounts');
}finally{await browser.close();}
