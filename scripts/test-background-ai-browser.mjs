import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
const root = new URL("../public/", import.meta.url), calls = [], held = [], errors = [], seen = [];
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://fixture").pathname.replace(/^\/api\/listing-tools\//, "/api/beta/");
  if (path.startsWith("/api/")) {
    seen.push([req.method,path]);
    res.setHeader("Content-Type", "application/json");
    if(path==='/api/beta/select-number'){
      let raw='';for await(const chunk of req)raw+=chunk;
      const {candidates}=JSON.parse(raw);
      return res.end(JSON.stringify({index:0,number:candidates[0].number,method:'ai-oem-v2',verifiedOEM:true,needsReview:false,sourceUrl:'https://example.com/oem',partName:null,reason:'Fixture verified OEM'}));
    }
    if (path === "/api/beta/suggest" || path === "/api/beta/ocr") {
      let raw = ""; for await (const chunk of req) raw += chunk;
      calls.push({ path, body: JSON.parse(raw) }); held.push(res); return;
    }
    if (path === "/api/beta/status") { res.end(JSON.stringify({ aiEnabled: true, publishing: true })); return; }
    res.end(JSON.stringify({ connected: false, categories: [], parameters: [], sessions: [], vehicles: [] })); return;
  }
  try {
    if (path.endsWith("/web-auth.js")) { res.setHeader("Content-Type", "text/javascript"); res.end('window.getWystawiaczToken=async()=>"fixture-token";'); return; }
    if (!/^\/(?:wystawiacz-beta|wystawiacz)\/[a-z0-9./-]+$/i.test(path) || path.includes("..")) throw Error();
    res.setHeader("Content-Type", path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" : "text/javascript");
    res.end(await readFile(new URL(path.slice(1), root)));
  } catch { res.statusCode = 404; res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const result = (title, number) => ({ proposal: { title, partNumber: number, pricePLN: "150", description: "Sprawna czesc.", warnings: [], parameters: [], evidence: [] }, model: "fixture" });
const release = value => { const response = held.shift(); assert.ok(response); response.end(JSON.stringify(value)); };
const waitCalls = async n => { for (let i=0;i<400 && calls.length<n;i++) await new Promise(resolve=>setTimeout(resolve,25)); assert.equal(calls.length,n); };
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", dialog => dialog.accept());
  await page.goto(`http://127.0.0.1:${server.address().port}/wystawiacz-beta/index.html#owner=00000000-0000-0000-0000-000000000001&release=1&mode=phone`);
  await page.waitForFunction(() => window.BetaWorkflow?.canEdit());
  await page.evaluate(() => {
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    const base = getFormProduct("one");
    state.products = [
      { ...base, id: "one", title: "Czesc 1", enteredPartNumber: "", price: "", photoNames: [], betaComment: "Pierwsza pompa" },
      { ...base, id: "two", title: "Czesc 2", enteredPartNumber: "", price: "999", photoNames: [], betaComment: "Drugi modul" },
      { ...base, id: "three", title: "Gotowa trzecia czesc", enteredPartNumber: "333", price: "300", photoNames: [], betaComment: "Trzecia" },
    ];
    document.querySelector("#betaConsent").checked = true; editProduct("one");
  });
  await page.locator("#betaSuggest").click(); await waitCalls(1);
  assert.equal(await page.evaluate(() => BetaWorkflow.canEdit()), true, "AI does not lock navigation");
  await page.locator("#nextProductButton").click();
  assert.equal(await page.evaluate(() => activeProductId), "two");
  await page.locator("#betaSuggest").click();
  assert.equal(calls.length, 1, "Second item queues without another concurrent paid request");
  await page.locator("#nextProductButton").click();
  assert.equal(await page.evaluate(() => activeProductId), "three");
  assert.equal(await page.locator("#publishCurrentButton").isDisabled(), false, "Other prepared offers may be published while AI works");
  assert.equal(await page.locator("#betaAIDialog").evaluate(node => node.open), false);
  assert.equal(await page.locator(".beta-comment-row #betaLabelResult").count(), 0, "OCR explanations stay in options, not above photos");
  release({ pending: true, job: "fixture-job", retryAfter: 3 }); await waitCalls(2);
  assert.equal(calls[1].body.job, "fixture-job"); assert.equal(calls[1].body.comment, "Pierwsza pompa");
  release(result("POMPA ABS", "1234567")); await waitCalls(3);
  assert.equal(calls[2].body.comment, "Drugi modul", "Queue freezes each original comment");
  await page.waitForFunction(() => state.products[0].enteredPartNumber === "1234567");
  assert.equal(await page.evaluate(() => activeProductId), "three", "Completion never changes active item");
  assert.equal(await page.locator("#titleInput").inputValue(), "Gotowa trzecia czesc");
  release(result("MODUL BSI", "7654321"));
  await page.waitForFunction(() => state.products[1].enteredPartNumber === "7654321");
  assert.equal(await page.evaluate(() => state.products[1].price), "999", "A manual price is never replaced");
  assert.equal(await page.evaluate(() => state.products[0].price), "150");
  assert.equal(await page.locator("#betaAIDialog").evaluate(node => node.open), false);
  await page.waitForFunction(() => document.querySelector("#betaCancelAI").disabled);

  // Change a title during analysis: keep it, while still applying unchanged empty fields.
  await page.evaluate(() => { editProduct("one"); partNumber.value=""; priceInput.value=""; saveActiveProductDraft(); });
  await page.locator("#betaSuggest").click(); await waitCalls(4);
  await page.locator("#titleInput").fill("MOJ RECZNY TYTUL");
  await page.locator("#nextProductButton").click();
  release(result("NIE NADPISUJ", "1234568"));
  await page.waitForFunction(() => state.products[0].enteredPartNumber === "1234568");
  assert.match(await page.evaluate(() => state.products[0].title), /^MOJ RECZNY TYTUL/);

  // Navigation during OCR uses the source item's file, never the next item's photo.
  await page.evaluate(() => {
    const file = new File(["fixture"], "label.jpg", {type:"image/jpeg"});
    state.localPhotosByName.set("label.jpg", { name:"label.jpg", file, url:URL.createObjectURL(file) });
    Object.assign(state.products[2], {photoNames:["label.jpg"],enteredPartNumber:"",title:"Czesc 3",price:""});
    LabelOCR.imageData=async()=>"fixture-image"; LabelOCR.fingerprint=async()=>"fixture-fingerprint";
    BetaStorage.setItem("label-ocr-all-consent","true");editProduct("three");
  });
  await page.waitForFunction(() => !document.querySelector("#betaSuggest").disabled);
  await page.locator("#betaSuggest").click(); await waitCalls(5);
  assert.equal(calls[4].path, "/api/beta/ocr");
  await page.locator("#previousProductButton").click();
  release({ numbers:[{number:"9876543",lineIndex:0,kind:"oem",legibility:"clear"},{number:"9876544",lineIndex:1,kind:"oem",legibility:"clear"},{number:"SUP1234",lineIndex:2,kind:"supplier",legibility:"clear"}],lines:["9876543","9876544","SUP1234"],codes:[],warnings:[] });
  await waitCalls(6); assert.equal(calls[5].body.context.current.partNumber,"9876543");
  assert.equal(await page.evaluate(()=>state.products[2].enteredPartNumber),"9876543","Several OEM candidates still fill the best clear number before enrichment finishes");
  release(result("TRZECI MODUL", null));
  await page.waitForFunction(() => state.products[2].enteredPartNumber === "9876543");
  assert.equal(await page.evaluate(() => activeProductId), "two");
  assert.equal(await page.locator("#betaAIDialog").evaluate(node => node.open), false);
  assert.ok((await page.locator("#betaStatus").textContent()).length <= 100);
  await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  await page.evaluate(()=>editProduct("three"));await page.locator('#betaOpenAI').click();
  await page.locator('#betaLabelResult').waitFor({state:"visible"});
  assert.match(await page.locator('#betaLabelResult').textContent(),/9876543/);
  await page.keyboard.press('Escape');

  await page.evaluate(()=>editProduct("one"));await page.locator('#betaSuggest').click();await waitCalls(7);
  await page.locator('#betaComment').fill("Zmieniony komentarz juz po uruchomieniu");
  release(result("STARY KONTEKST", "1111111"));
  await page.waitForFunction(()=>state.products[0].betaAIResult.includes('dane zmienione'));
  assert.notEqual(await page.evaluate(()=>state.products[0].enteredPartNumber),"1111111","Changed source inputs reject stale results");
  await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);

  await page.locator('#betaSuggest').click();await waitCalls(8);
  assert.equal(await page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),true,"Running queue warns before closing the tab");
  await page.locator('#nextProductButton').click();await page.locator('#betaSuggest').click();
  await page.locator('#betaCancelAI').click();release(result("NIE ZAPISUJ", "2222222"));
  await page.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  assert.equal(calls.length,8,"Cancellation drops waiting items without another paid request");
  assert.notEqual(await page.evaluate(()=>state.products[0].enteredPartNumber),"2222222");
  assert.match(await page.evaluate(()=>state.products[1].betaAIResult),/anulowano kolejke/);
  const batchContext=await browser.newContext(),batchPage=await batchContext.newPage();batchPage.on('pageerror',error=>errors.push(error.message));
  await batchPage.goto(`http://127.0.0.1:${server.address().port}/wystawiacz-beta/index.html#owner=00000000-0000-0000-0000-000000000001&release=1&mode=phone`);
  await batchPage.waitForFunction(()=>window.BetaWorkflow?.canEdit());
  await batchPage.evaluate(()=>{
    for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
    const base=getFormProduct('ready');state.products=[
      {...base,id:'ready',title:'GOTOWA POMPA',price:'900',betaComment:'Gotowa',betaAIResult:'AI: uzupelniono pola - sprawdz wynik.',betaAIProposal:{title:'GOTOWA POMPA'},betaAIProposalComment:'Gotowa'},
      {...base,id:'batch-two',title:'Czesc 2',price:'',betaComment:'Druga do analizy'},
      {...base,id:'batch-three',title:'Czesc 3',price:'',betaComment:'Trzecia do analizy'}];
    for(const product of state.products)selectedProductIds.add(product.id);
    document.querySelector('#betaConsent').checked=true;editProduct('ready');
  });
  await batchPage.locator('#betaSuggestSelected').click();await waitCalls(9);
  assert.equal(await batchPage.evaluate(()=>activeProductId),'ready','Selected analysis never navigates the editor');
  assert.equal(await batchPage.evaluate(()=>BetaWorkflow.canEdit()),true);
  assert.equal(await batchPage.locator('#publishCurrentButton').isDisabled(),false,'Already recognized item stays usable during selected analysis');
  assert.equal(calls[8].body.comment,'Druga do analizy');
  await batchPage.locator('#betaSuggestSelected').click();assert.equal(calls.length,9,'Clicking selected analysis again does not duplicate jobs');
  release(result('DRUGA CZESC','2000001'));await waitCalls(10);assert.equal(calls[9].body.comment,'Trzecia do analizy');
  release(result('TRZECIA CZESC','3000001'));
  await batchPage.waitForFunction(()=>state.products[2].enteredPartNumber==='3000001'&&document.querySelector('#betaCancelAI').disabled);
  assert.equal(await batchPage.evaluate(()=>activeProductId),'ready');assert.equal(await batchPage.locator('#priceInput').inputValue(),'900');
  assert.equal(await batchPage.locator('#betaAIDialog').evaluate(dialog=>dialog.open),false);
  await batchPage.evaluate(()=>{
    const file=new File(['oem fixture'],'oem.jpg',{type:'image/jpeg'});
    state.localPhotosByName.set('oem.jpg',{name:'oem.jpg',file,url:URL.createObjectURL(file)});
    state.products=[{...getFormProduct('oem'),id:'oem',title:'Czesc 1',enteredPartNumber:'',photoNames:['oem.jpg'],betaComment:'Sprawny modul'}];
    LabelOCR.imageData=async()=>'fixture-image';LabelOCR.fingerprint=async()=>'oem-fingerprint';
    BetaStorage.setItem('label-ocr-all-consent','true');editProduct('oem');
  });
  await batchPage.locator('#betaSuggest').click();await waitCalls(11);
  await batchPage.locator('#titleInput').focus();
  release({numbers:[{number:'5Q0907530AJ',lineIndex:0,kind:'oem',legibility:'clear'},{number:'5Q0907530AK',lineIndex:1,kind:'oem',legibility:'clear'}],lines:['5Q0907530AJ','5Q0907530AK'],codes:[],warnings:[]});
  await waitCalls(12);
  assert.equal(await batchPage.locator('#partNumber').inputValue(),'5Q0907530AJ','Focused title does not prevent filling the empty OEM field');
  assert.equal(await batchPage.locator('#titleInput').evaluate(node=>document.activeElement===node),true,'OCR fill does not reset the focused editor');
  const failed=held.shift();failed.statusCode=503;failed.end(JSON.stringify({message:'Fixture enrichment unavailable'}));
  await batchPage.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  assert.equal(await batchPage.locator('#partNumber').inputValue(),'5Q0907530AJ','OCR number remains saved when later AI enrichment fails');
  await batchPage.evaluate(()=>{const now=Date.now;Date.now=()=>now()+120000;document.querySelector('#betaComment').value='Retry fixture';document.querySelector('#betaComment').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#titleInput').blur();});
  await batchPage.locator('#betaSuggest').click();await waitCalls(13);
  release({pending:true,job:'invalid-result-ticket',retryAfter:3});await waitCalls(14);
  const invalidResult=held.shift();invalidResult.statusCode=502;invalidResult.end(JSON.stringify({message:'Invalid AI structure [schema]',errorCode:'invalid_ai_result',validationStage:'schema'}));
  await batchPage.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  assert.equal(await batchPage.evaluate(()=>state.products[0].betaAIJob),undefined,'Terminal validation failure clears the unusable response ticket');
  assert.equal(await batchPage.evaluate(()=>state.products[0].betaAIError.code),'invalid_ai_result');
  await batchPage.locator('#betaOpenAIDiagnostics').click();
  assert.match(await batchPage.locator('#betaAIDiagnosticReport').inputValue(),/Odrzucono wynik analizy, nie odczyt zdjec/);
  await batchPage.evaluate(()=>document.querySelector('#betaAIDiagnosticsDialog').close());
  await batchPage.locator('#betaSuggest').click();await waitCalls(15);
  assert.equal(calls[14].body.job,undefined,'Explicit retry starts fresh instead of polling a permanently invalid result');
  release({pending:true,job:'transport-ticket',retryAfter:3});await waitCalls(16);
  const transport=held.shift();transport.statusCode=503;transport.end(JSON.stringify({message:'Temporary transport failure',errorCode:'provider_error'}));
  await batchPage.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  assert.equal(await batchPage.evaluate(()=>state.products[0].betaAIJob.job),'transport-ticket','Transient errors retain the running ticket');
  await batchPage.locator('#betaSuggest').click();await waitCalls(17);
  assert.equal(calls[16].body.job,'transport-ticket','Transient retry reuses paid job without duplication');
  release(result('GATEWAY OEM',null));await batchPage.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  await batchPage.evaluate(()=>{
    const now=Date.now;Date.now=()=>now()+120000;
    const base=getFormProduct('budget-a');state.products=['budget-a','budget-b'].map((id,index)=>({...base,id,title:'Czesc '+(index+1),enteredPartNumber:'',photoNames:[],betaComment:'Budget fixture '+index}));
    selectedProductIds.clear();for(const product of state.products)selectedProductIds.add(product.id);editProduct('budget-a');
  });
  await batchPage.locator('#betaSuggestSelected').click();await waitCalls(18);
  release({pending:true,job:'budget-ticket',retryAfter:3});await waitCalls(19);
  const noBudget=held.shift();noBudget.statusCode=429;noBudget.end(JSON.stringify({message:'OpenAI: brak srodkow API.',errorCode:'credit_balance_exhausted',terminal:true,stopQueue:true,providerState:'failed',model:'fixture',responseId:'resp_budget'}));
  await batchPage.waitForFunction(()=>document.querySelector('#betaCancelAI').disabled);
  assert.equal(calls.length,19,'No next paid job starts after exhausted credit balance');
  assert.equal(await batchPage.evaluate(()=>state.products[0].betaAIJob),undefined,'Terminal failed background ticket is discarded');
  assert.match(await batchPage.evaluate(()=>state.products[1].betaAIResult),/wstrzymano kolejke/);
  assert.equal(await batchPage.evaluate(()=>state.products[0].betaAIError.code),'credit_balance_exhausted');
  await batchContext.close();
  assert.deepEqual(errors, []);
  console.log("Background AI: single + selected queues, ready-item skipping, no duplicate jobs, stable snapshots, pending reuse, navigation/publishing other items, safe autofill, OCR, quiet details, stale-input guard, cancellation and unload warning passed. No live AI/portal calls.");
} catch (error) {
  for(const page of browser.contexts().flatMap(context=>context.pages()))console.error(await page.evaluate(()=>({active:activeProductId,comment:document.querySelector('#betaComment').value,config:document.querySelector('#betaAIStatus').textContent,status:document.querySelector('#betaStatusDetails').textContent,products:state.products,ready:BetaWorkflow.canEdit()})));
  console.error(errors,seen);throw error;
} finally {
  for (const response of held) response.destroy();
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
