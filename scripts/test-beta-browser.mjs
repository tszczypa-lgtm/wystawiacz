import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pathToFileURL, fileURLToPath } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const root = new URL("../public/wystawiacz-beta/", import.meta.url);
const requests = [];
let aiCalls = 0, aiFailure = false, advancedAI = false, pendingAI = false, holdAI = false;
const aiFailureComments = new Set();
const aiPayloads=[];
let captureFixture;
const phoneVoice=Buffer.from("phone voice"),phoneVoiceHash=Buffer.from(await crypto.subtle.digest("SHA-256",phoneVoice)).toString("hex");
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://fixture").pathname;
  if (path.startsWith("/api/")) {
    requests.push({ path, method: req.method });
    res.setHeader("Content-Type", "application/json");
    if (path === "/api/beta/status") { res.end(JSON.stringify({ allowed: true, aiEnabled: true })); return; }
    if(path==="/api/capture/sessions"){res.end(JSON.stringify({owner:"00000000-0000-0000-0000-000000000001",sessions:captureFixture?[{id:captureFixture.id,name:captureFixture.name}]:[]}));return;}
    if(path==="/api/capture/session"){res.end(JSON.stringify({owner:"00000000-0000-0000-0000-000000000001",payload:captureFixture,revision:1}));return;}
    if(path==="/api/capture/audio"){res.setHeader("Content-Type","audio/webm");res.end(phoneVoice);return;}
    if(path.endsWith("/seller-identity")){res.end(JSON.stringify({sellerId:"999"}));return;}
    if(path.endsWith("/style-examples")){const categoryId=new URL(req.url,"http://fixture").searchParams.get("categoryId");res.end(JSON.stringify({categoryId,offers:["11","12","13"].map(id=>({id,name:"Starsza czesc",category:{id:categoryId},description:{sections:[{items:[{type:"TEXT",content:`<p><b>Starsza czesc</b></p><p>Krotki opis wzorcowy kategorii ${categoryId}.</p><ul><li>Stary numer: 999999</li></ul>`}]}]}}))}));return;}
    if(path.endsWith("/inventory")){res.end(JSON.stringify({offers:[{id:"11"},{id:"12"},{id:"13"}]}));return;}
    if(/\/own-offers\/1[123]$/.test(path)){res.end(JSON.stringify({name:"Starsza czesc 999999",description:{sections:[{items:[{type:"TEXT",content:"<p><b>Starsza czesc</b></p><p>Krotki opis wzorcowy.</p><ul><li>Stary numer: 999999</li></ul>"}]}]}}));return;}
    if(path.endsWith("/matching-categories")){res.end(JSON.stringify({matchingCategories:[{id:"123",name:"Moduly PDC"}]}));return;}
    if(path.endsWith("/category-path")){res.end(JSON.stringify({categories:[{id:"123",name:"Moduly PDC"}]}));return;}
    if(path.endsWith("/category-parameters/123")){res.end(JSON.stringify({parameters:[{id:"fixture-side",name:"Strona",type:"dictionary",required:true,dictionary:[{id:"left",value:"lewa"}]}]}));return;}
    if (path === "/api/beta/transcribe") { aiCalls++; res.end(JSON.stringify({ text: "Pompa ABS 1234567 cena 200 zl, regal B3." })); return; }
    if (path === "/api/beta/suggest") {
      let body="";for await(const chunk of req)body+=chunk;const payload=JSON.parse(body);aiPayloads.push(payload);
      aiCalls++; if (aiFailure || aiFailureComments.has(payload.comment)) { res.statusCode = 502; res.end(JSON.stringify({ message: "OpenAI odrzucilo klucz API. Sprawdz sekret OPENAI_API_KEY. [pola; HTTP 401; invalid_api_key] Dane aukcji pozostaly bez zmian." })); return; }
      if(holdAI||pendingAI&&!payload.job){res.end(JSON.stringify({pending:true,job:"fixture-job",retryAfter:3}));return;}
      res.end(JSON.stringify({model:"fixture-model", proposal: { title:advancedAI?`Modul PDC ${payload.context.memory.permanent.includes("TESTOWY")?"TESTOWY ":""}DV4T-15K866-BJ`:null, partName: "Pompa ABS", partNumber: advancedAI?"DV4T-15K866-BJ":"1234567", side: "lewy przod", conditionNotes: "Pekniety uchwyt, nie sprawdzono dzialania.", pricePLN: "200", location: "B3", warnings: ["Sprawdz numer"],...(advancedAI?{description:"Modul PDC. Uchwyt uszkodzony.",vehicleId:"car-fixture",parameters:[{id:"fixture-side",values:[],valueIds:["left"]},{id:"fixture-number",values:["AI-BAD"],valueIds:[]}],evidence:[{field:"description",source:"web",detail:"Pelny numer",url:"https://example.com/part"}],questions:["Czy sprawdzono dzialanie?"],memorySuggestions:[{scope:"today",text:"Dzisiaj wystawiamy uzywane.",quote:"Dzisiaj wystawiamy uzywane."}]}:{}) } })); return;
    }
    if (path === "/api/allegro/health") { res.end(JSON.stringify({ connected: false })); return; }
    res.statusCode = 409; res.end(JSON.stringify({ message: "Fixture: brak polaczenia" })); return;
  }
  try {
    const name = path === "/" ? "index.html" : path.slice(1);
    const shared=/^wystawiacz\/(?:listing-ovoko|ovoko-editor|published-offer-editor)\.(?:js|css)$/.test(name);
    if (!shared&&!/^(?:vendor\/)?[a-z0-9.-]+$/i.test(name)) throw Error();
    let body = await readFile(shared?new URL('../public/'+name,import.meta.url):new URL(name, root));
    if (name === "index.html") body = body.toString().replace('<script src="web-auth.js"></script>', '<script>window.getWystawiaczToken=async()=>"fixture";</script>');
    res.setHeader("Content-Type", name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "text/html; charset=utf-8"); res.end(body);
  } catch { res.statusCode = 404; res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  const context = await browser.newContext({ viewport: { width: 1500, height: 1050 } });
  const layoutContext = await browser.newContext({ viewport: { width: 1500, height: 1050 } });
  const layoutPage = await layoutContext.newPage();
  await layoutPage.addInitScript(()=>{
    window.SpeechRecognition=class {
      start(){window.testDictation=this;}
      stop(){this.onend?.();}
      abort(){this.onend?.();}
    };
  });
  const layoutErrors=[];
  layoutPage.on("pageerror",error=>layoutErrors.push(error.message));
  await layoutPage.goto(`http://127.0.0.1:${server.address().port}/#owner=00000000-0000-0000-0000-000000000001`);
  await layoutPage.waitForFunction(() => Boolean(window.BetaWorkflow));
  assert.equal(await layoutPage.locator("#betaAIDialog").isVisible(), false);
  assert.equal(await layoutPage.locator("#betaSessionsDialog").isVisible(), false);
  assert.equal(await layoutPage.locator(".photos-card .beta-workflow,.photos-card .beta-qr-tools,.photos-card #betaMobileImport").count(), 0, "Photo workspace has no expanded AI or session panels");
  assert.ok(await layoutPage.locator(".beta-comment-panel #betaComment").isVisible(),"Comment stays above the photo even in Standard mode");
  assert.ok(await layoutPage.evaluate(()=>Boolean(document.querySelector(".beta-toolbar").compareDocumentPosition(document.querySelector(".workspace-grid"))&Node.DOCUMENT_POSITION_FOLLOWING)),"Mode and option toolbar is above the editor columns");
  assert.equal(await layoutPage.locator("#accountNavigation #betaModeStandard,#accountNavigation #betaModeAI,#accountNavigation #betaModeAssistant").count(),3);
  await layoutPage.locator("#betaOpenAI").click();
  assert.ok(await layoutPage.locator("#betaAIDialog").isVisible());
  assert.ok(await layoutPage.locator("#betaConsent").isVisible());
  assert.ok(await layoutPage.locator("#betaComment").isVisible());
  assert.equal(await layoutPage.locator(".beta-qr-tools").isVisible(),false);
  assert.equal(await layoutPage.locator("#betaAIDialog #betaComment").count(),0,"AI options no longer contain the comment field");
  await layoutPage.keyboard.press("Escape");
  assert.equal(await layoutPage.locator("#betaAIDialog").isVisible(), false);
  await layoutPage.locator("#betaModeAI").click();await layoutPage.locator("#betaOpenAI").click();
  assert.ok(await layoutPage.locator(".beta-qr-tools").isVisible(),"Separators have their own input mode");
  await layoutPage.keyboard.press("Escape");
  assert.equal(await layoutPage.locator("#betaModeAssistant").textContent(),"Z aplikacji");
  await layoutPage.locator("#betaModeAssistant").click();
  assert.equal(await layoutPage.evaluate(()=>window.BetaMode),"phone","Choosing Z aplikacji selects the app workflow, not another AI mode");
  await layoutPage.locator("#betaMobileStatus").filter({hasText:"Brak sesji na tym koncie"}).waitFor();
  assert.equal(await layoutPage.locator("#betaMobileFolder").isVisible(),false,"Photos are added only after opening the selected session");
  assert.equal(await layoutPage.locator("#betaSessionsDialog .beta-mode-switch").count(),0,"Import does not contain unrelated workflow switches");
  assert.equal(await layoutPage.locator("#betaMobileAccount").isVisible(),false,"Account diagnostics are not in the primary path");
  assert.equal(await layoutPage.locator("#betaSessionsDialog .session-file-controls").isVisible(), false, "Recovery copies stay collapsed");
  captureFixture={format:"wystawiacz-mobile-capture-v1",id:crypto.randomUUID(),name:"Test okna sesji",parts:[{id:crypto.randomUUID(),comment:"Komentarz przez nowe okno",photos:[]}]};
  const layoutImage=Buffer.from(await layoutPage.evaluate(()=>{const canvas=document.createElement("canvas");canvas.width=32;canvas.height=32;return canvas.toDataURL("image/png").split(",")[1];}),"base64");
  const layoutPhotoName=`WYST_${captureFixture.id}_${crypto.randomUUID()}.png`;
  captureFixture.parts[0].photos.push({name:layoutPhotoName,sha256:Buffer.from(await crypto.subtle.digest("SHA-256",layoutImage)).toString("hex")});
  const layoutFolder=fileURLToPath(new URL(`../outputs/beta-preview/layout-${crypto.randomUUID()}/`,import.meta.url));
  await mkdir(layoutFolder,{recursive:true});await writeFile(`${layoutFolder}/${layoutPhotoName}`,layoutImage);
  await layoutPage.locator("#betaMobileList").click();
  await layoutPage.waitForFunction(() => document.getElementById("betaMobileSession").options.length === 1);
  await layoutPage.locator("#betaPhonePane > details.beta-session-advanced > summary").click();
  await layoutPage.locator("#betaMobileApply").click();
  await layoutPage.locator("#betaMobileStatus").filter({hasText:"Najpierw kliknij Otworz te sesje"}).waitFor();
  assert.equal(await layoutPage.evaluate(()=>state.products.length),0,"Refreshing a session never mixes its parts into the manual list");
  const layoutNavigation=layoutPage.waitForNavigation();
  await layoutPage.locator("#betaMobileNewWorkspace").click();await layoutNavigation;
  await layoutPage.waitForFunction(()=>window.BetaPhoneWorkspace&&BetaWorkflow.canEdit());
  await layoutPage.locator("#betaOpenSessions").click();
  await layoutPage.locator("#betaMobileFolder").waitFor({state:"visible"});
  const layoutChooser=layoutPage.waitForEvent("filechooser");await layoutPage.locator("#betaMobileFolder").click();await(await layoutChooser).setFiles(layoutFolder);
  await layoutPage.locator("#betaMobileStatus").filter({hasText:"Zaimportowano/uzupelniono 1 czesci"}).waitFor();
  assert.equal(await layoutPage.evaluate(()=>state.products[0].photoNames.length),1,"The three-step flow imports photos and server grouping together");
  await layoutPage.screenshot({path:fileURLToPath(new URL("../outputs/beta-preview/sessions-dialog-desktop.png",import.meta.url))});
  await layoutPage.locator("#betaSessionsDialog [data-beta-close]").click();
  assert.equal(await layoutPage.locator("#betaComment").inputValue(), "Komentarz przez nowe okno", "Moving the UI retains server comments and the active product");
  await layoutPage.locator("#betaModeStandard").click();
  layoutPage.once("dialog",dialog=>dialog.accept());
  const transcriptionCalls=requests.filter(item=>item.path==="/api/beta/transcribe").length;
  await layoutPage.locator("#betaRecord").click();
  assert.equal(await layoutPage.locator("#betaRecord").getAttribute("aria-label"),"Zatrzymaj dyktowanie");
  assert.ok(await layoutPage.locator("#betaModeAssistant").isDisabled(),"Cannot switch modes while dictating into the active part");
  await layoutPage.evaluate(()=>testDictation.onresult({results:[[{transcript:"Modul uzywany cena sto zlotych"}]]}));
  await layoutPage.locator("#betaRecord").click();
  assert.match(await layoutPage.locator("#betaComment").inputValue(),/Komentarz przez nowe okno Modul uzywany cena sto zlotych/);
  assert.equal(requests.filter(item=>item.path==="/api/beta/transcribe").length,transcriptionCalls,"Browser dictation stores text without sending audio to the app");
  await layoutPage.screenshot({path:fileURLToPath(new URL("../outputs/beta-preview/topbar-comment-desktop.png",import.meta.url))});
  await layoutPage.locator("#betaSuggest").click();
  assert.ok(await layoutPage.locator("#betaAIDialog").isVisible(),"First use opens options for consent, not an implicit paid call");
  assert.equal(await layoutPage.locator(".beta-qr-tools").isVisible(), false, "Phone workflow does not show separator actions");
  pendingAI=true;holdAI=true;
  await layoutPage.locator("#betaConsent").check();
  await layoutPage.locator("#betaAIDialog [data-beta-close]").click();
  await layoutPage.locator("#betaSuggest").click();
  await layoutPage.waitForFunction(()=>!document.getElementById("betaCancelAI").disabled);
  await layoutPage.locator("#betaOpenAI").click();
  await layoutPage.locator("#betaAIDialog [data-beta-close]").click();
  await layoutPage.locator("#betaCancelAI").click();
  await layoutPage.waitForFunction(()=>document.getElementById("betaCancelAI").disabled);
  pendingAI=false;holdAI=false;
  const batchIds=await layoutPage.evaluate(()=>{
    window.beforeBatchId=activeProductId;
    const template=state.products[0],ids=[];
    for(const [index,comment] of ["Batch dobry","Batch blad","Batch po bledzie",""].entries()){
      const product={...structuredClone(template),id:crypto.randomUUID(),title:`Czesc ${index+2}`,enteredPartNumber:index===0?"KEEP-123":"",price:index===0?"333":"",photoNames:[],betaComment:comment};
      delete product.betaAIJob;delete product.betaAIProposal;delete product.betaAIResult;
      state.products.push(product);ids.push(product.id);
    }
    renderProducts();return ids;
  });
  aiFailureComments.add("Batch blad");
  for(const id of batchIds)await layoutPage.locator(`[data-select-product-id="${id}"]`).check();
  const batchPayloadStart=aiPayloads.length;
  await layoutPage.locator("#betaSuggestSelected").click();
  await layoutPage.locator("#betaBatchStatus").filter({hasText:"Gotowe: 2; bledy: 1; bez komentarza: 1"}).waitFor();
  assert.deepEqual(aiPayloads.slice(batchPayloadStart).map(p=>p.comment),["Batch dobry","Batch blad","Batch po bledzie"],"Batch processes only selected comments, continues after an error and skips empty ones");
  assert.equal(await layoutPage.evaluate(()=>activeProductId===beforeBatchId),true,"Batch restores the original active item");
  const batchProducts=await layoutPage.evaluate(ids=>ids.map(id=>state.products.find(p=>p.id===id)),batchIds);
  assert.equal(batchProducts[0].enteredPartNumber,"KEEP-123");assert.equal(batchProducts[0].price,"333","Existing fields are not overwritten");
  assert.match(batchProducts[0].title,/Pompa ABS/);assert.match(batchProducts[1].betaAIResult,/invalid_api_key/);assert.match(batchProducts[2].title,/Pompa ABS/);assert.match(batchProducts[3].betaAIResult,/brak komentarza/);
  aiFailureComments.clear();
  await layoutPage.locator(`.edit-button[data-product-id="${batchIds[0]}"]`).click();
  await layoutPage.locator("#betaOpenAI").click();assert.ok(await layoutPage.locator("#betaProposal").isVisible(),"Each auction retains its reviewable AI proposals after batch navigation");
  await layoutPage.locator("#betaAIDialog [data-beta-close]").click();
  await layoutPage.locator("#clearProductSelection").click();
  for(const id of batchIds.slice(0,2))await layoutPage.locator(`[data-select-product-id="${id}"]`).check();
  pendingAI=true;
  const cancelPayloadStart=aiPayloads.length;
  await layoutPage.locator("#betaSuggestSelected").click();await layoutPage.waitForFunction(()=>!document.getElementById("betaCancelAI").disabled);
  assert.ok(await layoutPage.locator(".details-card").evaluate(node=>node.inert),"Batch locks editor fields while processing a selected auction");
  await layoutPage.locator("#betaCancelBatch").click();
  await layoutPage.locator("#betaBatchStatus").filter({hasText:"Przerwano."}).waitFor();
  assert.ok(aiPayloads.length-cancelPayloadStart<=1,"Cancel prevents starting the next selected auction");pendingAI=false;
  assert.equal(await layoutPage.locator(".details-card").evaluate(node=>node.inert),false,"Cancel restores editor interaction");
  await layoutPage.evaluate(()=>editProduct(beforeBatchId));
  await layoutPage.locator("#betaModeAI").click();await layoutPage.locator("#betaComment").fill("Separator komentarz");
  const separatorPayloadStart=aiPayloads.length;
  await layoutPage.locator("#betaSuggest").click();await layoutPage.waitForFunction(()=>!document.getElementById("betaSuggest").disabled);
  assert.equal(aiPayloads[separatorPayloadStart].comment,"Separator komentarz","Separator input uses the same direct comment AI action");
  await layoutPage.locator("#clearProductSelection").click();
  const publishedId=await layoutPage.evaluate(()=>{const product={...structuredClone(state.products[0]),id:crypto.randomUUID(),title:"Juz wystawiona",allegroOfferId:"9999"};state.products.push(product);resetForm();renderProducts();return product.id;});
  await layoutPage.locator("#titleInput").fill("Nowy niezapisany szkic");await layoutPage.locator("#priceInput").fill("918");
  for(const id of [batchIds[3],publishedId])await layoutPage.locator(`[data-select-product-id="${id}"]`).check();
  const draftPayloadStart=aiPayloads.length;
  await layoutPage.locator("#betaSuggestSelected").click();await layoutPage.locator("#betaBatchStatus").filter({hasText:"Wystawione pominiete: 1"}).waitFor();
  assert.equal(await layoutPage.locator("#titleInput").inputValue(),"Nowy niezapisany szkic","Batch preserves an unsaved new-item draft");
  assert.equal(await layoutPage.locator("#priceInput").inputValue(),"918");assert.equal(await layoutPage.evaluate(()=>activeProductId),"");
  assert.equal(aiPayloads.length,draftPayloadStart,"Published and empty-comment items do not invoke paid AI");
  await layoutPage.locator("#betaOpenAI").click();
  await mkdir(new URL("../outputs/beta-preview/", import.meta.url), {recursive:true});
  await layoutPage.screenshot({path:fileURLToPath(new URL("../outputs/beta-preview/ai-dialog.png",import.meta.url))});
  await layoutPage.locator("#betaAIDialog [data-beta-close]").click();
  await layoutPage.setViewportSize({width:390,height:844});
  await layoutPage.locator(".beta-toolbar").scrollIntoViewIfNeeded();
  assert.ok(await layoutPage.locator(".beta-toolbar").evaluate(node=>node.scrollWidth<=node.clientWidth),"Top controls fit on a narrow phone screen");
  assert.ok(await layoutPage.locator(".beta-comment-row").evaluate(node=>node.scrollWidth<=node.clientWidth),"Comment and microphone fit above the photo on a phone");
  await layoutPage.screenshot({path:fileURLToPath(new URL("../outputs/beta-preview/topbar-comment-mobile.png",import.meta.url))});
  await layoutPage.locator("#betaOpenSessions").click();
  assert.ok(await layoutPage.locator("#betaSessionsDialog").evaluate(node => node.getBoundingClientRect().width <= innerWidth));
  assert.ok(await layoutPage.locator("#betaSessionsDialog").evaluate(node => node.scrollWidth <= node.clientWidth), "Phone layout does not scroll horizontally");
  await layoutPage.screenshot({path:fileURLToPath(new URL("../outputs/beta-preview/sessions-dialog-mobile.png",import.meta.url))});
  await layoutPage.locator("#betaSessionsCurrent").click();
  assert.equal(await layoutPage.locator("#betaMobileSession").isVisible(),false,"Saving the current list is separate from phone import");
  assert.ok(await layoutPage.locator("#betaSave").isVisible());
  assert.equal(await layoutPage.locator("#betaCurrentPane .session-photo-controls").isVisible(),false,"No duplicate photo-folder button in the current-work main panel");
  assert.ok(await layoutPage.locator("#betaSessionsDialog").evaluate(node=>node.scrollWidth<=node.clientWidth));
  await layoutPage.screenshot({path:fileURLToPath(new URL("../outputs/beta-preview/current-session-mobile.png",import.meta.url))});
  assert.deepEqual(layoutErrors,[],"Modal layout has no runtime errors");
  await layoutContext.close();
  captureFixture=undefined;
  aiCalls=0;aiPayloads.length=0;requests.length=0;
  // Exercise the underlying workflow separately from the modal presentation tested above.
  await context.route("**/beta-panels.js*", route => route.fulfill({contentType:"text/javascript",body:""}));
  const page = await context.newPage();
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    window.confirm = () => true;
    localStorage.setItem("allegroAssistantPhotoFolder", "STABLE-SENTINEL");
    localStorage.setItem("wystawiacz-cloud-autosave", "true");
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: async () => ({ getTracks: () => [{ stop() {} }] }) });
    window.MediaRecorder = class {
      static isTypeSupported() { return true; }
      constructor(_stream, options) { this.mimeType = options?.mimeType || "audio/webm"; this.state = "inactive"; }
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["fixture audio"], { type: this.mimeType }) }); setTimeout(() => this.onstop?.(), 0); }
    };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/#owner=00000000-0000-0000-0000-000000000001`);
  await page.getByText(/Beta gotowa/).waitFor();
  assert.equal(await page.locator("#betaModeStandard").getAttribute("aria-pressed"), "true", "First visit defaults to standard workflow");
  assert.equal(await page.locator(".beta-qr-tools").isVisible(), false);
  assert.equal(await page.locator(".beta-workflow").isVisible(), false);
  assert.equal(await page.locator("#betaModeApp").isDisabled(), false, "Phone capture import is available");
  await page.locator("#betaModeApp").click();assert.ok(await page.locator("#betaMobileList").isVisible());
  await page.locator("#betaMobileStatus").filter({hasText:"Brak sesji na tym koncie"}).waitFor();
  assert.match(await page.locator("#betaMobileAccount").textContent(),/00000000-0000-0000-0000-000000000001/,"Empty list identifies the current owner without exposing another account");
  const noManifestPath=fileURLToPath(new URL("../outputs/beta-preview/no-manifest-"+crypto.randomUUID()+"/",import.meta.url));await mkdir(noManifestPath,{recursive:true});await writeFile(noManifestPath+"/README.txt","No phone session manifest");const noManifestChooser=page.waitForEvent("filechooser");await page.locator("#betaMobileFolder").click();await(await noManifestChooser).setFiles(noManifestPath);await page.locator("#betaMobileStatus").filter({hasText:"Kliknij Odczytaj sesje telefonu"}).waitFor();assert.equal(await page.locator("#betaMobileStatus").getAttribute("role"),"alert","Photos without a selected server session show actionable instructions, not a JSON requirement");
  await page.locator("#betaModeAI").click();
  assert.equal(await page.locator(".beta-qr-tools").isVisible(), true);
  assert.equal(await page.locator("#betaSplitAI").evaluate(button => getComputedStyle(button).backgroundColor), "rgb(109, 40, 217)");
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas"); canvas.width = 40; canvas.height = 40;
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const files = new DataTransfer();
    for (const name of ["a.png", "b.png", "c.png", "d.png"]) files.items.add(new File([blob], name, { type: "image/png", lastModified: 1 }));
    relinkFolderInput.files = files.files; relinkFolderInput.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForFunction(() => state.localPhotosByName.size === 4);
  assert.equal(await page.locator("#betaBatches,#betaNew,#betaCreate").count(), 0, "No second batch list or large creation panel");
  assert.equal(await page.locator(".photos-card .beta-workflow").count(), 1, "Compact comment is below photos");
  await page.evaluate(() => { previewPhotoName = "c.png"; renderPhotos(); });
  await page.locator("#betaManualQR").click();
  assert.equal(await page.evaluate(() => state.localPhotosByName.size), 5);
  const separatorName = await page.evaluate(() => previewPhotoName);
  assert.equal(await page.locator("#photoPreview").getAttribute("src"), await page.evaluate(() => state.localPhotosByName.get(previewPhotoName).url));
  assert.deepEqual(await page.evaluate(() => [...state.localPhotosByName.values()].map(photo => photo.betaSeparatorBefore || photo.name)), ["a.png", "b.png", "c.png", "c.png", "d.png"], "Generated image sits immediately before the target photo");
  await page.locator("#photoGrid [data-photo-name]").filter({ has: page.locator(".beta-separator-badge") }).click();
  assert.equal(await page.evaluate(name => state.selectedPhotoNames.includes(name), separatorName), false, "Separator opens as a preview but is never added to the auction");
  await page.locator("#betaSplitAI").click();
  await page.locator("#betaSplitDialog").waitFor({ state: "visible" });
  assert.equal(await page.locator("#betaSplitPreview li").count(), 2);
  await page.locator("#betaConfirmSplit").click();
  assert.equal(await page.evaluate(() => state.products.length), 2);
  assert.equal(await page.locator("#productList .product-card").count(), 2, "Groups use the existing auction list");
  assert.deepEqual(await page.evaluate(() => state.products.map(product => product.photoNames)), [["a.png", "b.png"], ["c.png", "d.png"]]);
  await page.evaluate(() => {
    window.betaScrollTargets = [];
    const originalScroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) { betaScrollTargets.push(this.className || this.id); originalScroll.call(this, options); };
    productList.style.height = "150px"; productList.style.maxHeight = "150px"; productList.style.overflowY = "auto";
  });
  await page.locator("#nextProductButton").click();
  assert.equal(await page.evaluate(() => activeProductId === state.products[1].id), true);
  assert.equal(await page.evaluate(() => productList.scrollTop > 0), true, "Next auction scrolls inside the existing list");
  assert.ok((await page.evaluate(() => betaScrollTargets.at(-1))).includes("photos-card"), "Navigation opens photos, not the description");
  await page.locator("#previousProductButton").click();
  assert.equal(await page.evaluate(() => activeProductId === state.products[0].id), true);
  assert.ok(await page.evaluate(() => productList.scrollTop <= 5), "Previous auction returns to the first row, allowing list padding");
  await page.locator("#productList .product-card").nth(1).click();
  assert.ok((await page.evaluate(() => betaScrollTargets.at(-1))).includes("photos-card"), "Clicking the auction card opens the photo/comment area");
  await page.locator("#productList .edit-button").first().click();
  await page.evaluate(() => { productList.style.height = ""; productList.style.maxHeight = ""; productList.style.overflowY = ""; });
  await page.locator("#betaComment").fill("Pierwsza czesc - pompa");
  await page.locator("#betaRecord").click();
  await page.waitForFunction(() => document.querySelector("#betaRecord").getAttribute("aria-pressed") === "true" && !document.querySelector("#betaRecord").disabled).catch(async error=>{console.error({status:await page.locator("#betaStatus").textContent(),errors});throw error;});
  assert.equal(await page.locator("#betaModeStandard").isDisabled(), true, "Cannot hide an ongoing recording by switching mode");
  await page.locator("#productList .edit-button").nth(1).click();
  assert.equal(await page.evaluate(() => activeProductId), await page.evaluate(() => state.products[0].id), "Cannot switch parts while recording");
  await page.locator("#betaRecord").click();
  await page.getByText(/Nagranie zapisane przy tej aukcji/).waitFor();
  await page.locator("#productList .edit-button").nth(1).click();
  await page.evaluate(() => { togglePhoto("a.png"); });
  assert.deepEqual(await page.evaluate(() => state.selectedPhotoNames), ["c.png", "d.png"], "Photo already assigned to another part cannot be selected accidentally");
  await page.locator("#betaComment").fill("Druga czesc");
  await page.locator("#betaModeStandard").click();
  assert.equal(await page.locator(".beta-workflow").isVisible(), false);
  assert.equal(await page.evaluate(() => state.products[1].betaComment), "Druga czesc", "Switching mode does not clear comments or auctions");
  await page.locator("#betaModeAI").click();
  assert.equal(await page.evaluate(() => state.products.length), 2);
  await page.locator("#productList .edit-button").first().click();
  await page.locator("#betaAIDetails").evaluate(details => { details.open = true; });
  assert.equal(await page.locator("#betaComment").inputValue(), "Pierwsza czesc - pompa");
  assert.ok(await page.locator("#betaAudio").isVisible());
  await page.locator("#betaTranscribe").click();
  await page.getByText(/Najpierw zaznacz zgode/).waitFor(); assert.equal(aiCalls, 0);
  await page.locator("#betaConsent").check();
  await page.locator("#betaFillEmpty").uncheck();
  await page.locator("#betaTranscribe").click();
  await page.getByText(/Przepisano nagranie/).waitFor();
  aiFailure = true;
  await page.locator("#betaSuggest").click();
  await page.locator("#betaStatus").filter({ hasText: "invalid_api_key" }).waitFor();
  assert.equal(await page.locator("#partNumber").inputValue(), "", "Provider failure displays safe diagnostics without editing fields");
  assert.equal(await page.locator("#betaComment").inputValue(), "Pompa ABS 1234567 cena 200 zl, regal B3.");
  aiFailure = false;
  await page.locator("#betaSuggest").click();
  await page.locator("#betaProposal").waitFor({ state: "visible" });
  assert.equal(await page.locator("#partNumber").inputValue(), "", "AI suggestions do not silently edit fields");
  await page.getByRole("button", { name: "Zastosuj zaznaczone propozycje" }).click();
  assert.equal(await page.locator("#partNumber").inputValue(), "1234567");
  assert.equal(await page.locator("#priceInput").inputValue(), "200");
  assert.ok((await page.locator("#titleInput").inputValue()).includes("Pompa ABS"));
  assert.equal(await page.evaluate(() => state.products[1].betaComment), "Druga czesc");
  assert.equal(await page.evaluate(() => state.products[1].enteredPartNumber), "");
  assert.ok(await page.locator("#publishCurrentButton").isDisabled());
  await page.locator("#addButton").click();
  await page.locator("#productList .edit-button").first().click();
  assert.equal(await page.locator("#betaComment").inputValue(), "Pompa ABS 1234567 cena 200 zl, regal B3.", "Normal save-changes button preserves beta comment metadata");
  assert.ok(await page.locator("#betaAudio").isVisible());
  await page.evaluate(() => applyOwnOffer({ name: "Pompa z mojej oferty", description: { sections: [{ items: [{ type: "TEXT", content: "<p>Opis z oferty</p>" }] }] }, productSet: [], stock: { available: 1 } }, "7654321"));
  assert.equal(await page.evaluate(() => activeProductId), await page.evaluate(() => state.products[0].id), "Copying offer details fills the current beta group instead of detaching it");
  assert.equal(await page.locator("#betaComment").inputValue(), "Pompa ABS 1234567 cena 200 zl, regal B3.");
  assert.deepEqual(await page.evaluate(() => state.products[0].photoNames), ["a.png", "b.png"]);
  await page.evaluate(() => BetaWorkflow.save());
  await page.getByText(/Zapisano bete lokalnie/).waitFor();
  await page.reload(); await page.locator("#betaRestore").waitFor({ state: "visible" });
  assert.equal(await page.locator("#betaModeAI").getAttribute("aria-pressed"), "true", "Workflow choice survives reload");
  assert.equal(await page.evaluate(() => state.products.length), 0, "Old local save is never overwritten by blank startup");
  await page.locator("#betaModeStandard").click();
  await page.locator("#betaModeApp").click();
  await page.locator("#betaMobileStatus").filter({hasText:"Brak sesji na tym koncie"}).waitFor();
  assert.equal(await page.evaluate(()=>BetaWorkflow.canEdit()),false,"Previous save remains protected before restore");
  await page.locator("#betaMobileApply").click();
  await page.locator("#betaMobileStatus").filter({hasText:"Masz poprzedni zapis Bety"}).waitFor();
  assert.equal(await page.locator("#betaMobileStatus").getAttribute("role"),"alert","Blocked import explains the reason next to the button, even in standard mode");
  assert.equal(await page.evaluate(()=>state.products.length),0,"Reading phone sessions does not overwrite the saved Beta workspace");
  await page.locator("#betaMobileRestore").waitFor({state:"visible"});await page.evaluate(()=>window.confirm=()=>false);await page.locator("#betaMobileRestore").click();await page.locator("#betaMobileStatus").filter({hasText:"Nie przywrocono zapisu"}).waitFor();assert.equal(await page.evaluate(()=>BetaWorkflow.canEdit()),false,"Canceling inline restore leaves the previous save protected");assert.equal(await page.evaluate(()=>state.products.length),0);await page.evaluate(()=>window.confirm=()=>true);

  await page.locator("#betaRestore").click();
  await page.getByText(/Przywrocono bete wraz/).waitFor();
  await page.locator("#betaModeAI").click();
  assert.equal(await page.evaluate(() => state.products.length), 2);
  assert.equal(await page.evaluate(() => state.localPhotosByName.size), 5);
  assert.equal(await page.evaluate(() => [...state.localPhotosByName.values()].filter(photo => photo.betaSeparatorBefore === "c.png").length), 1, "Generated image survives restore without duplication");
  assert.deepEqual(await page.evaluate(() => BetaSession.snapshot().betaSeparators), ["c.png"], "Manual QR boundaries survive local restore");
  await page.locator("#betaAIDetails").evaluate(details => { details.open = true; });
  assert.ok(await page.locator("#betaAudio").isVisible());
  await page.locator("#productList .edit-button").nth(1).click();
  assert.equal(await page.locator("#betaComment").inputValue(), "Druga czesc");
  assert.ok(await page.locator("#betaAudio").isHidden());
  advancedAI=true;pendingAI=true;
  await page.evaluate(()=>{
    state.vehicles=[{id:"car-fixture",manufacturer:"Ford",short:"Focus MK3",full:"Ford Focus MK3, rok 2015"}];
    state.selectedVehicleId="car-fixture";
    state.categoryId="123";categoryInput.innerHTML='<option value="123">Moduly PDC</option>';
    state.requiredParameters=[{id:"fixture-side",name:"Strona",type:"dictionary",dictionary:[{id:"left",value:"lewa"}]},{id:"fixture-number",name:"Numer katalogowy czesci",type:"string"}];state.parameterValues={};renderRequiredParameters();
    document.querySelector("#catalogNumberWithSuffix").checked=true;document.querySelector("#catalogNumberWithSuffix").dispatchEvent(new Event("change",{bubbles:true}));
    document.querySelector("#catalogNumberSuffix").value="TEST";document.querySelector("#catalogNumberSuffix").dispatchEvent(new Event("input",{bubbles:true}));
    priceInput.value="333";titleInput.value="Moja wlasna nazwa";descriptionTextInput.value="Moj opis. Stan do sprawdzenia.";descriptionTextInput.dispatchEvent(new Event("input",{bubbles:true}));
  });
  await page.locator("#betaAIDetails").evaluate(details=>{details.open=true;});
  await page.locator("#betaConsent").check();
  await page.locator("#betaMemory").evaluate(details=>{details.open=true;});
  await page.locator("#betaMemoryToday").fill("Bez deklaracji sprawnosci.");
  await page.locator("#betaMemoryPermanent").fill("Krotkie opisy, bez marketingu.");
  await page.locator("#betaFillEmpty").check();await page.locator("#betaComment").fill("Dzisiaj wystawiamy uzywane. Modul DV4T-15K866-BJ, cena 200 zl, pekniety uchwyt.");
  await page.locator("#betaSuggest").click();
  await page.waitForFunction(()=>document.querySelector("#partNumber").value==="DV4T-15K866-BJ",null,{timeout:10000}).catch(async error=>{console.error({status:await page.locator("#betaStatus").textContent(),errors,payload:aiPayloads.at(-1),number:await page.locator("#partNumber").inputValue()});throw error;});
  await page.waitForFunction(()=>!document.querySelector("#betaSuggest").disabled);
  assert.equal(aiPayloads.at(-1).job,"fixture-job","Pending analysis is polled rather than submitted again");
  assert.equal(aiPayloads.at(-1).context.vehicles[0].id,"car-fixture");
  assert.equal(aiPayloads.at(-1).context.parameters[0].dictionary[0].id,"left");
  assert.equal(await page.locator("#priceInput").inputValue(),"333","Autofill never overwrites seller price");
  assert.equal(await page.evaluate(()=>state.descriptionText),"Moj opis. Stan do sprawdzenia.","Placeholder substring inside a real description is not treated as empty");
  assert.equal(await page.evaluate(()=>state.parameterValues["fixture-side"]),"left");
  assert.equal(aiPayloads.at(-1).context.memory.permanent,"Krotkie opisy, bez marketingu.");
  assert.equal(aiPayloads.at(-1).context.memory.today,"Bez deklaracji sprawnosci.");
  assert.equal(await page.locator("#catalogNumberSuffix").inputValue(),"TEST");
  assert.equal(await page.evaluate(()=>state.parameterValues["fixture-number"]),"DV4T-15K866-BJ TEST","Program preserves catalog suffix when AI fills OEM number");
  assert.equal(await page.locator('[data-beta-field="parameter:fixture-number"]').count(),0,"Protected catalog value cannot be selected as an AI change");
  await page.getByRole("button",{name:"Zapamietaj na dzis"}).click();
  assert.match(await page.locator("#betaMemoryToday").inputValue(),/Dzisiaj wystawiamy uzywane/);
  await page.locator("#betaProposal details").evaluate(details=>{details.open=true;});
  assert.equal(await page.locator('#betaProposal a').getAttribute("href"),"https://example.com/part");
  assert.match(await page.locator("#betaProposal").textContent(),/Czy sprawdzono/);
  pendingAI=false;const beforeCategory=aiPayloads.length;
  await page.evaluate(()=>{titleInput.value="Czesc 1 DV4T-15K866-BJ";state.categoryId="";categoryInput.innerHTML="";state.requiredParameters=[];state.parameterValues={};state.allegroConnected=true;});
  await page.locator("#betaSuggest").click();
  await page.waitForFunction(()=>document.querySelector("#betaSuggest").disabled===false);
  assert.equal(aiPayloads.length,beforeCategory+2,"Empty category triggers recognition, GET category/definitions and one parameter analysis");
  assert.equal(aiPayloads.at(-1).context.parameters[0].id,"fixture-side");
  assert.equal(await page.locator('#titleInput').inputValue(),"Modul PDC DV4T-15K866-BJ","Full AI title replaces a numbered placeholder without duplicating OEM");
  assert.equal(aiPayloads.at(-1).context.memory.styleExamples.length,3,"Reads three owned published offers as style examples");
  assert.match(aiPayloads.at(-1).context.memory.styleExamples[0].description,/Krotki opis wzorcowy/);
  assert.match(aiPayloads.at(-1).context.memory.styleExamples[0].description,/\*\*Starsza czesc\*\*/);
  assert.match(aiPayloads.at(-1).context.memory.styleExamples[0].description,/- Stary numer/);
  assert.match(aiPayloads.at(-1).context.memory.today,/Dzisiaj wystawiamy uzywane/);
  assert.equal(await page.evaluate(()=>state.parameterValues["fixture-side"]),"left");
  assert.equal(aiPayloads.at(-1).context.memory.styleExamples[0].categoryId,"123");
  await page.evaluate(()=>{state.categoryId="456";categoryInput.innerHTML='<option value="456">Kola</option>';});
  await page.locator("#betaSuggest").click();await page.waitForFunction(()=>!document.querySelector("#betaSuggest").disabled);
  assert.ok(aiPayloads.at(-1).context.memory.styleExamples.every(example=>example.categoryId==="456"),"Wheels never use style samples from another category");
  await page.evaluate(()=>{state.categoryId="123";categoryInput.innerHTML='<option value="123">Moduly</option>';});
  await page.locator("#betaSuggest").click();await page.waitForFunction(()=>!document.querySelector("#betaSuggest").disabled);
  assert.ok(aiPayloads.at(-1).context.memory.styleExamples.every(example=>example.categoryId==="123"));
  const styleReads=requests.filter(request=>request.path.endsWith("/style-examples")).length;
  assert.equal(styleReads,2,"Per-category cache avoids reloading the previous category");
  await page.locator("#betaUseStyle").uncheck();await page.locator("#betaSuggest").click();
  await page.waitForFunction(()=>!document.querySelector("#betaSuggest").disabled);
  assert.deepEqual(aiPayloads.at(-1).context.memory.styleExamples,[],"Style opt-out excludes cached samples from paid request");
  assert.equal(requests.filter(request=>request.path.endsWith("/style-examples")).length,styleReads);
  await page.locator('#betaMemoryPermanent').fill('Dopisz TESTOWY do tytulu.');await page.locator('#betaSuggest').click();await page.waitForFunction(()=>!document.querySelector('#betaSuggest').disabled);
  assert.match(await page.locator('#titleInput').inputValue(),/TESTOWY/,'New seller rules can update a previously AI-filled, unedited title');
  assert.equal(aiPayloads.at(-1).context.memory.permanent,'Dopisz TESTOWY do tytulu.');
  await page.locator('#betaMemoryPermanent').fill('Krotkie opisy, bez marketingu.');
  const blocked = await page.evaluate(async () => {
    const results = [];
    for (const url of ["/api/allegro/product-offers", "/api/allegro/auth/logout", "/api/workspace/session"]) results.push((await fetch(url, { method: "POST", body: "{}" })).status);
    const preferences = await fetch("/api/workspace/preferences", { method: "PUT", body: JSON.stringify({ descriptionTemplate: "beta-only" }) });
    return { results, preferences: preferences.status, stableFolder: localStorage.getItem("allegroAssistantPhotoFolder"), stableAutosave: localStorage.getItem("wystawiacz-cloud-autosave") };
  });
  assert.deepEqual(blocked.results, [403, 403, 403]); assert.equal(blocked.preferences, 200);
  assert.equal(blocked.stableFolder, "STABLE-SENTINEL"); assert.equal(blocked.stableAutosave, "true");
  assert.ok(requests.every(request => request.method === "GET" || request.path.startsWith("/api/beta/")), "No mutations reach stable or Allegro endpoints");
  assert.equal(await page.evaluate(() => BetaSession.snapshot().format), "wystawiacz-beta-session");
  const stableSafety = await readFile(new URL("../public/wystawiacz/session-safety.js", import.meta.url), "utf8");
  const rejected = await page.evaluate(source => {
    const betaValidate = SessionSafety.validate; const payload = BetaSession.snapshot();
    (0, eval)(source);
    let rejected = false; try { SessionSafety.validate(payload); } catch { rejected = true; }
    SessionSafety.validate = betaValidate; return rejected;
  }, stableSafety);
  assert.ok(rejected, "Stable session importer rejects beta session files");
  assert.deepEqual(errors, []);
  await mkdir(new URL("../outputs/beta-preview/", import.meta.url), { recursive: true });
  await page.locator(".beta-workflow").screenshot({ path: fileURLToPath(new URL("../outputs/beta-preview/workflow.png", import.meta.url)) });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Beta workflow does not overflow mobile viewport");
  await page.evaluate(() => { previewPhotoName = [...state.localPhotosByName.values()].find(photo => photo.betaSeparatorBefore).name; renderPhotos(); });
  await page.locator("#betaManualQR").click();
  assert.equal(await page.evaluate(() => state.localPhotosByName.size), 4, "Removing a generated separator preserves all original photos");
  await page.evaluate(() => BetaWorkflow.save());
  await page.reload(); await page.locator("#betaRestore").waitFor({ state: "visible" });
  await page.locator("#betaRestore").click(); await page.getByText(/Przywrocono bete wraz/).waitFor();
  assert.equal(await page.evaluate(() => state.localPhotosByName.size), 4, "Removed separator does not reappear from IndexedDB");
  assert.deepEqual(await page.evaluate(() => BetaSession.snapshot().betaSeparators), []);
  assert.equal(await page.locator("#betaMemoryPermanent").inputValue(),"Krotkie opisy, bez marketingu.","Standing preferences survive reload and session restore");
  assert.match(await page.locator("#betaMemoryToday").inputValue(),/Dzisiaj wystawiamy uzywane/);
  await page.evaluate(()=>{window.originalDateNow=Date.now;Date.now=()=>originalDateNow()+86400000;});
  await page.locator("#betaAIDetails").evaluate(details=>{details.open=true;});
  await page.locator("#betaConsent").check();await page.locator("#betaSuggest").click();
  await page.waitForFunction(()=>!document.querySelector("#betaSuggest").disabled);
  assert.equal(aiPayloads.at(-1).context.memory.today,"","Daily memory expires before next day's analysis");
  assert.equal(aiPayloads.at(-1).context.memory.permanent,"Krotkie opisy, bez marketingu.");
  await page.evaluate(()=>{Date.now=originalDateNow;});
  const other=await page.context().newPage();
  await other.goto(`http://127.0.0.1:${server.address().port}/#owner=00000000-0000-0000-0000-000000000002`);
  await other.getByText(/Beta gotowa/).waitFor();
  assert.equal(await other.locator("#betaMemoryPermanent").inputValue(),"","Different owner never inherits remembered preferences");
  await other.close();
  const photo=await page.evaluate(async()=>{const partId=crypto.randomUUID(),id=crypto.randomUUID(),name=`WYST_${partId}_${id}.png`,file=state.localPhotosByName.get("a.png").file,sha256=[...new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer()))].map(n=>n.toString(16).padStart(2,"0")).join("");window.phonePhoto={name,file:new File([file],name,{type:"image/png"}),url:URL.createObjectURL(file)};state.localPhotosByName.set(name,phonePhoto);return{partId,id,name,mime:"image/png",size:file.size,sha256};});
  const {partId,...file}=photo;
  captureFixture={format:"wystawiacz-mobile-capture-v1",id:crypto.randomUUID(),name:"Telefon",currentPartId:partId,parts:[{id:partId,comment:"Komentarz z telefonu",photos:[{...file,sha256:"0".repeat(64)}],audio:{id:crypto.randomUUID(),mime:"audio/webm",size:phoneVoice.length,sha256:phoneVoiceHash}}]};
  await page.locator("#betaModeApp").click();await page.locator("#betaMobileList").click();await page.waitForFunction(()=>document.getElementById("betaMobileSession").options.length===1);await page.locator("#betaMobileApply").click();await page.locator("#betaMobileStatus").filter({hasText:"inna zawartosc"}).waitFor({timeout:8000}).catch(async error=>{console.error({mobile:await page.locator("#betaMobileStatus").textContent(),beta:await page.locator("#betaStatus").textContent(),errors});throw error;});assert.equal(await page.evaluate(()=>state.products.length),2,"Mismatched photo checksum aborts before adding products");
  captureFixture.parts[0].photos[0].sha256=file.sha256;await page.evaluate(()=>{window.mobileOriginalPhotos=[...state.localPhotosByName];state.localPhotosByName.clear();});await page.locator("#betaMobileApply").click();await page.locator("#betaMobileStatus").filter({hasText:"Brakujace zdjecia: 1"}).waitFor();assert.equal(await page.evaluate(()=>state.products.length),3);assert.equal(await page.locator("#betaComment").inputValue(),"Komentarz z telefonu");assert.ok(await page.locator("#betaAudio").isVisible());
  await page.locator("#betaComment").fill("Poprawiony komentarz na komputerze");await page.evaluate(()=>{for(const [name,photo] of mobileOriginalPhotos)if(name!==phonePhoto.name)state.localPhotosByName.set(name,photo);state.localPhotosByName.set("IMG_original.png",{...phonePhoto,name:"IMG_original.png",file:new File([phonePhoto.file],"IMG_original.png",{type:"image/png"})});});await page.locator("#betaMobileApply").click();await page.locator("#betaMobileStatus").filter({hasText:"Brakujace zdjecia: 0"}).waitFor();assert.equal(await page.evaluate(()=>state.products.length),3);assert.equal(await page.locator("#betaComment").inputValue(),"Poprawiony komentarz na komputerze");assert.equal(await page.evaluate(()=>state.products.at(-1).photoNames.length),1);
  assert.deepEqual(errors, []);
  const localPart=crypto.randomUUID(),localPhoto=crypto.randomUUID(),localFixture={...captureFixture,id:crypto.randomUUID(),currentPartId:localPart,name:"Sesja bez serwera",parts:[{id:localPart,comment:"Komentarz z ZIP",photos:[{...file,id:localPhoto,name:`WYST_${localPart}_${localPhoto}.png`}]}]};
  await page.evaluate(fixture=>{const photo=fixture.parts[0].photos[0],file=new File([phonePhoto.file],photo.name,{type:"image/png"});state.localPhotosByName.set(photo.name,{name:photo.name,file,url:URL.createObjectURL(file)});},localFixture);
  await page.locator("#betaMobileFileInput").setInputFiles({name:"sesja-telefon.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(localFixture))});await page.locator("#betaMobileStatus").filter({hasText:"Odczytano sesje z pliku"}).waitFor();
  const serverReads=requests.filter(value=>value.path.startsWith("/api/capture/")).length;await page.locator("#betaMobileApply").click();await page.locator("#betaMobileStatus").filter({hasText:"Brakujace zdjecia: 0"}).waitFor();assert.equal(await page.evaluate(()=>state.products.length),4);assert.equal(await page.locator("#betaComment").inputValue(),"Komentarz z ZIP");assert.equal(requests.filter(value=>value.path.startsWith("/api/capture/")).length,serverReads,"ZIP manifest imports photos/comments without session server");
  await page.locator("#betaMobileApply").click();await page.waitForFunction(()=>!document.getElementById("betaMobileApply").disabled);assert.equal(await page.evaluate(()=>state.products.length),4,"Local manifest retries do not duplicate products");
  assert.deepEqual(errors, []);

  await page.locator("#betaModeAI").click();assert.ok(await page.locator(".beta-qr-tools").isVisible());await page.locator("#betaModeApp").click();
  assert.equal(await page.evaluate(()=>document.body.dataset.betaMode),"phone");assert.equal(await page.locator("#betaModeApp").getAttribute("aria-pressed"),"true");assert.equal(await page.locator(".beta-qr-tools").isVisible(),false);assert.equal(await page.locator(".beta-workflow").isVisible(),true,"Phone mode retains per-part comment and AI tools without separators");
  const beforeFolderPhotos=await page.evaluate(()=>state.localPhotosByName.size);
  const folderFixture=await page.evaluate(async()=>{
    const sessionId=crypto.randomUUID(),parts=[],images=[];
    for(let p=0;p<2;p++){const id=crypto.randomUUID(),photos=[];for(let n=0;n<(p===0?2:1);n++){
      const canvas=document.createElement("canvas");canvas.width=48;canvas.height=48;const context=canvas.getContext("2d");context.fillStyle=["red","lime","blue"][images.length];context.fillRect(0,0,48,48);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png")),photoId=crypto.randomUUID(),sha256=[...new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,"0")).join("");
      const name="IMG_phone_"+images.length+".png";images.push(new File([blob],name,{type:"image/png"}));photos.push({id:photoId,name:`WYST_${id}_${photoId}.png`,mime:"image/png",size:blob.size,sha256});
    }parts.push({id,comment:p===0?"Pierwsza czesc - komentarz A":"Druga czesc - komentarz B",photos});}
    window.phoneFolderManifest={format:"wystawiacz-mobile-capture-v1",id:sessionId,name:"Folder telefonu",currentPartId:parts[0].id,parts};window.phoneFolderImages=images;

    return {manifest:phoneFolderManifest,images:await Promise.all(images.map(async image=>({name:image.name,bytes:[...new Uint8Array(await image.arrayBuffer())]})))};
  });
  const folderSession=folderFixture.manifest,folderPath=fileURLToPath(new URL("../outputs/beta-preview/phone-folder-"+folderSession.id+"/",import.meta.url));
  await mkdir(folderPath,{recursive:true});for(const file of folderFixture.images)await writeFile(folderPath+"/"+file.name,Buffer.from(file.bytes));
  captureFixture=undefined;await page.locator("#betaMobileList").click();await page.locator("#betaMobileStatus").filter({hasText:"Brak sesji na tym koncie"}).waitFor();const beforeServerImport=requests.filter(value=>value.path==="/api/capture/session").length;
  assert.equal(await page.locator("#relinkFolderInput").getAttribute("accept"),null,"Directory selection must include JSON, not only images");
  const directoryChooser=page.waitForEvent("filechooser");await page.locator("#betaMobileFolder").click();await(await directoryChooser).setFiles(folderPath);
  assert.equal(await page.locator("#relinkFolderInput").evaluate(input=>[...input.files].filter(file=>file.name==="sesja-telefon.json").length),0,"Server workflow uses a real image-only directory, without any local JSON");
  await page.locator("#betaMobileStatus").filter({hasText:"Kliknij Odczytaj sesje telefonu"}).waitFor();captureFixture=folderSession;await page.locator("#betaMobileList").click();
  await page.locator("#betaMobileStatus").filter({hasText:"Zaimportowano/uzupelniono 2 czesci."}).waitFor();await page.waitForFunction(()=>!document.getElementById("betaMobileApply").disabled);
  assert.ok(requests.filter(value=>value.path==="/api/capture/session").length>beforeServerImport,"Grouping and comments are fetched from the server after selecting image-only folder");
  const groups=await page.evaluate(id=>state.products.filter(product=>product.mobileCaptureSessionId===id).map(product=>({id:product.id,comment:product.betaComment,photos:product.photoNames})),folderSession.id);
  assert.deepEqual(groups,folderSession.parts.map((part,index)=>({id:part.id,comment:part.comment,photos:index===0?["IMG_phone_0.png","IMG_phone_1.png"]:["IMG_phone_2.png"]})),"A plain folder import creates separate parts with their own comments and ordered photos");
  assert.equal(await page.evaluate(()=>state.localPhotosByName.size),beforeFolderPhotos+3,"Hash matching does not add duplicate alias images to the gallery");
  await page.evaluate(id=>editProduct(id),folderSession.parts[1].id);assert.equal(await page.locator("#betaComment").inputValue(),"Druga czesc - komentarz B");await page.locator("#addButton").click();assert.equal(await page.evaluate(id=>state.products.find(product=>product.id===id).mobileCaptureSessionId,folderSession.parts[1].id),folderSession.id,"Normal Save changes retains phone-session identity");
  await page.evaluate(id=>editProduct(id),folderSession.parts[0].id);await page.locator("#betaComment").fill("Poprawiony na komputerze");
  captureFixture.parts[0].comment="Zmieniony na telefonie";captureFixture.parts[1].comment="Nowy drugi komentarz";
  await page.evaluate(()=>{phoneFolderManifest.parts[0].comment="Zmieniony na telefonie";phoneFolderManifest.parts[1].comment="Nowy drugi komentarz";const files=new DataTransfer();for(const image of phoneFolderImages)files.items.add(new File([image],image.name,{type:image.type,lastModified:image.lastModified+100000}));relinkFolderInput.files=files.files;relinkFolderInput.dispatchEvent(new Event("change",{bubbles:true}));});
  await page.waitForFunction(id=>state.products.find(product=>product.id===id)?.betaComment==="Nowy drugi komentarz",folderSession.parts[1].id);await page.waitForFunction(()=>!document.getElementById("betaMobileApply").disabled);
  assert.equal(await page.evaluate(id=>state.products.find(product=>product.id===id).betaComment,folderSession.parts[0].id),"Poprawiony na komputerze","Reimport never overwrites a manually edited comment");assert.equal(await page.evaluate(id=>state.products.filter(product=>product.mobileCaptureSessionId===id).length,folderSession.id),2,"Folder retries do not duplicate parts");
  assert.equal(await page.evaluate(()=>[...state.localPhotosByName.keys()].filter(name=>name.startsWith("IMG_phone_")).length),3,"Renamed originals are not duplicated as generated aliases");
  await page.evaluate(()=>{window.goodPhonePhoto=state.localPhotosByName.get("IMG_phone_0.png").file;const files=new DataTransfer();files.items.add(new File(["wrong image"],"IMG_phone_0.png",{type:"image/png"}));relinkFolderInput.files=files.files;relinkFolderInput.dispatchEvent(new Event("change",{bubbles:true}));});await page.locator("#sessionStatus").filter({hasText:"ma inna zawartosc"}).waitFor();assert.equal(await page.evaluate(()=>state.localPhotosByName.get("IMG_phone_0.png").file===goodPhonePhoto),true,"Changed content never replaces a saved image under the same name");
  await page.evaluate(()=>BetaWorkflow.save());await page.reload();await page.locator("#betaRestore").waitFor({state:"visible"});assert.equal(await page.evaluate(()=>document.body.dataset.betaMode),"phone","Phone mode survives reload");await page.locator("#betaMobileApply").click();await page.locator("#betaMobileRestore").waitFor({state:"visible"});await page.locator("#betaMobileRestore").click();await page.locator("#betaMobileStatus").filter({hasText:"Zaimportowano/uzupelniono 2 czesci."}).waitFor();assert.equal(await page.locator("#betaMobileRestore").isVisible(),false,"Successful inline restore continues the selected server import and removes the blocker");await page.evaluate(id=>editProduct(id),folderSession.parts[1].id);assert.equal(await page.locator("#betaComment").inputValue(),"Nowy drugi komentarz");assert.equal(await page.locator(".beta-qr-tools").isVisible(),false);
  await page.locator(".photos-card").screenshot({path:fileURLToPath(new URL("../outputs/beta-preview/phone-mode.png",import.meta.url))});assert.deepEqual(errors,[]);

  const manualProducts=await page.evaluate(()=>state.products.map(product=>({id:product.id,comment:product.betaComment,photos:product.photoNames})));
  await page.evaluate(()=>BetaWorkflow.save());await page.reload();await page.locator("#betaRestore").waitFor({state:"visible"});await page.locator("#betaModeApp").click();await page.waitForFunction(id=>document.getElementById("betaMobileSession").value===id,folderSession.id);
  await page.evaluate(()=>window.confirm=()=>{localStorage.setItem("unexpectedManualRestore","yes");return true;});
  const newPhoneNavigation=page.waitForNavigation();await page.locator("#betaMobileNewWorkspace").click();await newPhoneNavigation;await page.waitForFunction(id=>window.BetaPhoneWorkspace===id&&BetaWorkflow.canEdit(),folderSession.id);
  assert.equal(await page.evaluate(()=>state.products.length),0,"New phone workspace does not restore the manual product list");assert.equal(await page.evaluate(()=>localStorage.getItem("unexpectedManualRestore")),null,"Starting phone work never asks to restore the manual list");
  const phoneChooser=page.waitForEvent("filechooser");await page.locator("#betaMobileFolder").click();await(await phoneChooser).setFiles(folderPath);await page.locator("#betaMobileStatus").filter({hasText:"Zaimportowano/uzupelniono 2 czesci."}).waitFor();await page.waitForFunction(()=>!document.getElementById("betaMobileApply").disabled);assert.equal(await page.evaluate(()=>state.products.length),2,"Isolated phone workspace contains only selected phone parts");
  const untouchedManual=await page.evaluate(()=>new Promise((resolve,reject)=>{const request=indexedDB.open(`wystawiacz-beta-v1-${window.BetaOwner}`,1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,read=db.transaction("session").objectStore("session").get("current");read.onsuccess=()=>{resolve(read.result.payload.products.map(product=>({id:product.id,comment:product.betaComment,photos:product.photoNames})));db.close();};};}));assert.deepEqual(untouchedManual,manualProducts,"Phone saves leave the manual database unchanged");
  await page.reload();await page.waitForFunction(()=>BetaWorkflow.canEdit()&&state.products.length===2);assert.equal(await page.evaluate(()=>window.BetaPhoneWorkspace),folderSession.id,"Phone workspace resumes independently after reload");
  const manualNavigation=page.waitForNavigation();await page.locator("#betaManualWorkspace").click();await manualNavigation;await page.waitForFunction(()=>BetaWorkflow.canEdit());assert.deepEqual(await page.evaluate(()=>state.products.map(product=>({id:product.id,comment:product.betaComment,photos:product.photoNames}))),manualProducts,"Return to manual workspace restores exactly the old list, without phone additions");assert.equal(await page.evaluate(()=>window.BetaPhoneWorkspace),"");
  assert.deepEqual(errors,[]);
  console.log("Beta browser: real copied editor, photo grouping, per-part comments/audio, recording switch guard, AI review, IndexedDB recovery and stable storage/network isolation passed. Audio/AI mocked.");
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
