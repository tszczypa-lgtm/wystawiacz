(function () {
  document.querySelector(".brand strong").textContent = window.BetaRelease ? "Wystawiacz" : "Wystawiacz Beta";
  document.querySelector(".brand small").textContent = window.BetaRelease ? "Separatory i aplikacja - osobna lista" : "Beta - przygotowanie, bez publikacji";
  if (window.BetaRelease) document.title = "Wystawiacz - separatory i aplikacja";
  for (const [href, text] of [["/panel", "Panel konta"]]) { const link = document.createElement("a"); link.href = href; link.target = "_top"; link.textContent = text; document.getElementById("accountNavigation").append(link); }
  const panel = document.createElement("section"); panel.className = "beta-workflow";
  panel.innerHTML = '<small id="betaCurrent"></small><div class="beta-comment-row"><textarea id="betaComment" rows="2" maxlength="6000" placeholder="Komentarz do tej czesci..." aria-label="Komentarz do aukcji beta"></textarea><button id="betaRecord" class="beta-mic" type="button" aria-label="Nagraj komentarz" title="Nagraj komentarz" aria-pressed="false"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg><span class="beta-stop-icon" aria-hidden="true"></span></button></div><details id="betaAIDetails"><summary>AI i nagranie</summary><audio id="betaAudio" controls hidden></audio><button id="betaDownloadAudio" type="button" disabled>Zapisz nagranie</button><label class="beta-consent"><input id="betaConsent" type="checkbox"><span>Zgadzam sie wyslac wybrany komentarz lub nagranie do OpenAI. Bez zdjec. Nie nagrywaj danych klientow ani hasel. API moze generowac koszty.</span></label><label class="beta-consent"><input id="betaAutoAI" type="checkbox"><span>Po nagraniu przepisz komentarz i przygotuj pola AI.</span></label><div class="beta-actions"><button id="betaTranscribe" type="button">Przepisz nagranie</button><button id="betaSuggest" type="button">AI: przygotuj pola</button><button id="betaCancelAI" type="button" disabled>Anuluj oczekiwanie</button></div></details><p id="betaStatus" class="beta-status" role="status"></p><div id="betaProposal" class="beta-proposal" hidden></div>';
  document.querySelector(".photos-card").append(panel);
  const storage = document.createElement("div"); storage.className = "beta-session-tools";
  storage.innerHTML = '<button id="betaSave" type="button">Zapisz bete lokalnie</button><button id="betaRestore" type="button" hidden>Przywroc zapis bety</button><button id="betaManualWorkspace" type="button" hidden>Wroc do recznej listy</button><small id="betaStorageStatus" class="beta-status" role="status"></small>';
  document.querySelector(".session-actions").append(storage);
  const el = id => document.getElementById(id);
  const ocrResult = document.createElement("div"); ocrResult.className = "beta-proposal"; ocrResult.id = "betaLabelResult"; ocrResult.hidden = true; ocrResult.style.flexBasis = "100%"; document.querySelector(".beta-comment-row").append(ocrResult);
  el("betaConsent").nextElementSibling.textContent="Zgadzam sie wyslac komentarz, pamiec ustalen, wzorce moich opisow, dane listy aut i widoczne pola do OpenAI oraz wyszukiwac publiczne informacje o czesci. Bez zdjec i nagran innych aukcji. Nie wpisuj danych klientow ani hasel. API jest platne; analiza w tle jest przechowywana u dostawcy.";
  const intelligence=document.createElement("div");intelligence.className="beta-actions";
  intelligence.innerHTML='<label><input id="betaUseWeb" type="checkbox" checked> Internet</label><label><input id="betaFillEmpty" type="checkbox" checked> Wypelniaj puste pola</label><label title="Przy Wypelnij AI oznacz zdjecia z kodami i pomin je przy publikacji. Zdjecia zostaja w sesji; kliknij ! przy zdjeciu, aby zmienic wybor."><input id="betaSkipCodePhotos" type="checkbox"> Pomijaj zdjecia z kodami</label>';
  el("betaSuggest").before(intelligence);el("betaSuggest").textContent="AI: wypelnij pola";
  window.LocalPhotoAI?.mount(intelligence);
  const photoProvider = () => window.LocalPhotoAI?.selected() || (window.BetaStorage.getItem('photo-ai-provider') === 'local' ? 'local' : 'cloud');
  const photoConsentKey = (provider = photoProvider()) => window.LocalPhotoAI?.consentKey(provider) || (provider === 'local' ? 'local-photo-ai-consent' : 'label-ocr-all-consent');
  const photoConsentMessage = (provider = photoProvider()) => window.LocalPhotoAI?.consentMessage(provider) || (provider === 'local' ? 'Wyslac zdjecia przez serwer do Twojego komputera AI?' : 'AI sprawdzi zdjecia tej aukcji przez platne API OpenAI. Zezwolic?');
  el("betaSkipCodePhotos").checked=window.BetaStorage.getItem("skip-code-photos")==="true";
  el("betaSkipCodePhotos").onchange=()=>{
    const excluded=el("betaSkipCodePhotos").checked;window.BetaStorage.setItem("skip-code-photos",String(excluded));
    for(const name of current()?.photoNames||[]){const info=getPhotoCodeInfo(name);if(info)info.excluded=excluded;}
    renderPhotos();document.dispatchEvent(new Event("wystawiacz-session-change"));
  };
  const modeSwitch = document.createElement("div"); modeSwitch.className = "beta-mode-switch"; modeSwitch.setAttribute("role", "group"); modeSwitch.setAttribute("aria-label", "Tryb pracy");
  modeSwitch.innerHTML = '<span>Tryb pracy</span><button id="betaModeStandard" type="button" aria-pressed="true">Standardowy</button><button id="betaModeAI" type="button" aria-pressed="false">AI / separatory</button><button id="betaModeApp" type="button" title="Import sesji, zdjec i komentarzy z telefonu">Z telefonu</button>';
  const assistantMode = document.createElement("button"); assistantMode.id = "betaModeAssistant"; assistantMode.type = "button"; assistantMode.textContent = "AI"; assistantMode.setAttribute("aria-pressed", "false"); modeSwitch.querySelector("#betaModeApp").before(assistantMode);
  document.querySelector(".photos-card .card-heading").before(modeSwitch);
  window.BetaMode = "standard";
  try { const saved=window.BetaStorage.getItem("workflow-mode");if(saved==="ai"||saved==="phone"||saved==="assistant")window.BetaMode=saved; } catch { /* The editor can still work without saved preferences. */ }
  if (window.BetaEntryMode) window.BetaMode = window.BetaEntryMode;
  function applyMode() {
    document.body.dataset.betaMode = window.BetaMode;
    panel.hidden = window.BetaMode === "standard" && !window.BetaBrowserDictation;
    document.querySelector(".beta-qr-tools")?.toggleAttribute("hidden", window.BetaMode !== "ai");
    el("betaModeStandard").setAttribute("aria-pressed", String(window.BetaMode === "standard"));
    el("betaModeAI").setAttribute("aria-pressed", String(window.BetaMode === "ai"));
    el("betaModeAssistant").setAttribute("aria-pressed", String(window.BetaMode === "assistant" || window.BetaMode === "phone"));
    el("betaModeApp").setAttribute("aria-pressed", String(window.BetaMode === "phone"));
    const importer=el("betaMobileImport");if(importer)importer.hidden=window.BetaMode!=="phone";
  }
  function showPhone(){qrControl?.cancel?.();window.BetaMode="phone";try{window.BetaStorage.setItem("workflow-mode","phone");}catch{}applyMode();sync();}
  for (const [id, mode] of [["betaModeStandard", "standard"], ["betaModeAI", "ai"], ["betaModeAssistant", "assistant"]]) el(id).onclick = () => {
    if (recording || pending || qrControl?.busy) return;
    window.BetaMode = mode;
    try { window.BetaStorage.setItem("workflow-mode", mode); } catch { /* Keep the selected mode for this tab. */ }
    applyMode(); sync();
  };
  const aiStatus = document.createElement("small"); aiStatus.id = "betaAIStatus"; aiStatus.textContent = "Sprawdzam konfiguracje AI..."; el("betaConsent").closest("label").before(aiStatus);
  const recordings = new Map(), persistedPhotos = new Map(), persistedAudio = new Map();
  const analysisStarts = [];
  let fieldReviewModel="gpt-6.2-astra";
  let cloudAIAvailable=false,cloudAIStatus='Sprawdzam konfiguracje AI...';
  const localFullSelected=()=>window.LocalPhotoAI?.fullSelected?.()===true;
  let db, existing, ready = false, saving = false, dirty = false, timer, recording = false, pending = false, batch = null, recorder, speech, stream, audioUrl = "", lastId = "", controller, proposal = null, aiAvailable = false, publishingAllowed = false, qrControl;
  let rolling=false,sessionRecordKey='current',sharedPhotoCache=false;
  let rollPhase = '';
  const rolloverSaveToken = Symbol('rollover-save');
  const backgroundQueue = [];
  let backgroundJob = null, backgroundPumping = false, photoAhead = null;
  const queuedAI = id => backgroundJob?.id === id || backgroundQueue.some(job => job.id === id);
  function pauseAIQueue(message){
    for(const waiting of backgroundQueue){const item=state.products.find(value=>value.id===waiting.id);if(item){item.betaAIResult='AI: wstrzymano kolejke - sprawdz dostep do silnika AI.';item.betaAIDetail=message;}}
    backgroundQueue.length=0;photoAhead?.controller.abort();schedule();
  }
  const statusDetails = document.createElement("p"); statusDetails.id = "betaStatusDetails"; statusDetails.setAttribute("role", "status"); intelligence.after(statusDetails);
  const categoryLoads = new Set();
  function trackCategoryLoad(original) { return function (...args) {
    const task = original(...args); categoryLoads.add(task);
    task.then(() => categoryLoads.delete(task), () => categoryLoads.delete(task)); return task;
  }; }
  loadCategoryDetails = trackCategoryLoad(loadCategoryDetails);
  loadAllegroCategory = trackCategoryLoad(loadAllegroCategory);
  const memory = window.BetaMemory.mount({ container: panel, blocked: () => !ready || recording || pending || Boolean(batch) || Boolean(qrControl?.busy), request: apiRequest, connected: () => state.allegroConnected, category: () => state.categoryId, notify: status });
  const current = () => state.products.find(product => product.id === activeProductId);
  const diagnosticText = value => String(value || '').replace(/Bearer\s+\S+/gi,'Bearer [ukryto]').replace(/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|authorization)\s*[=:]\s*)[^\s,;]+/gi,'$1[ukryto]').slice(0,4000);
  function recordAIError(product,error) {
    product.betaAIError={time:new Date().toISOString(),message:diagnosticText(error.message||'Nieznany blad AI.'),http:Number(error.http)||null,code:diagnosticText(error.code),endpoint:diagnosticText(error.endpoint),requestId:diagnosticText(error.requestId),providerState:diagnosticText(error.providerState),model:diagnosticText(error.model),responseId:diagnosticText(error.responseId),cancelled:error.name==='AbortError'};
    product.betaAIDetail=product.betaAIError.message;
    document.dispatchEvent(new Event('wystawiacz-ai-diagnostics'));
  }
  function aiDiagnostics() {
    const product=current(),error=product?.betaAIError;
    const ocr=product?.betaLabelOCR;
    const photoRead=ocr?[
      `Sprawdzone zdjecia: ${(ocr.photos||[]).length}${ocr.expectedPhotoCount?'/'+ocr.expectedPhotoCount:''}.`,
      ...(ocr.numbers||[]).slice(0,40).map(item=>`${item.number} | ${item.kind} | ${item.legibility==='clear'?'czytelny odczyt modelu (nie weryfikacja katalogowa)':'niepewny odczyt modelu'}${item.photoName?' | '+item.photoName:''}`),
      ...(!(ocr.numbers||[]).length?['Brak numerow w zapisanym wyniku OCR.']:[]),
      ...(ocr.photos||[]).slice(0,40).flatMap(photo=>[`Zdjecie: ${photo.photoName}`,...(photo.lines||[]).slice(0,12)]),
      ...(ocr.warnings||[]).slice(0,8),
      ...(product.betaNumberChoice?[`Wybrany numer: ${product.betaNumberChoice.number} | ${product.betaNumberChoice.method} | ${product.betaNumberChoice.reason}`]:[]),
    ].map(diagnosticText).join('\n'):'';
    const research=product?.betaAIResearch;
    const sourceRead=research?[
      'Analiza: '+String(research.at||''),
      'Reguly: '+String(research.rulesVersion||'starsza analiza bez wersji'),
      'Numer do rozpoznania: '+String(research.referenceSelection?.preferred||'brak')+'; wybor regulowy: '+String(research.referenceSelection?.dominant||'brak'),
      'Lista samochodow: '+String(research.vehicleLookup?.state||'brak')+' / '+String(research.vehicleLookup?.application||''),
      'Katalog: '+String(research.catalog||'brak')+'; WWW: '+String(research.web||'brak'),
      ...(Array.isArray(research.sources)?research.sources:[]).slice(0,8).flatMap(source=>[String(source.id||'')+' | '+String(source.number||'')+' | '+String(source.title||''),String(source.excerpt||''),String(source.url||'')]),
    ].filter(Boolean).map(diagnosticText).join('\n'):'';
    return {auction:product?`${state.products.indexOf(product)+1}. ${product.title||'Bez tytulu'}`:'Nie wybrano aukcji',photoRead,sourceRead,status:diagnosticText(product?.betaAIResult||el('betaStatus').textContent||'Brak analizy AI.'),detail:diagnosticText(product?.betaAIDetail||statusDetails.textContent),error:error?{...error,message:diagnosticText(error.message),code:diagnosticText(error.code),endpoint:diagnosticText(error.endpoint),requestId:diagnosticText(error.requestId)}:null,warnings:(product?.betaAIProposal?.warnings||[]).filter(value=>typeof value==='string').slice(0,20).map(diagnosticText)};
  }
  function status(message, error = false) {
    statusDetails.textContent = message.length > 100 ? message : "";
    el("betaStatus").title = message;
    el("betaStatus").textContent = message.length > 100 ? (error ? "AI: sprawdz informacje w Opcjach AI." : "AI: sprawdz wynik w Opcjach AI.") : message;
    el("betaStatus").classList.toggle("error", error);
  }
  function storageStatus(message, error = false) { el("betaStorageStatus").textContent = message; el("betaStorageStatus").classList.toggle("error", error); }
  function editBlockReason() { if (!ready) return existing ? "Masz poprzedni zapis Bety. Wybierz Nowa sesja z telefonu, aby pracowac osobno, albo Przywroc zapis bety, aby kontynuowac tamta liste." : "Pamiec Bety nie jest jeszcze gotowa. Poczekaj na jej otwarcie; nie usuwaj danych przegladarki."; if (recording || pending || batch || qrControl?.busy) return "Zakoncz nagranie lub przetwarzanie przed zmiana aukcji."; return ""; }
  function writable() { const reason=rolling?'Zapisuje poprzednie 100 aukcji i otwieram kolejna czesc sesji.':editBlockReason();if(reason){status(reason,true);return false;}return true; }
  el("betaModeApp").onclick=()=>{showPhone();const importer=el("betaMobileImport");if(importer){importer.open=true;importer.scrollIntoView({behavior:"smooth",block:"start"});document.dispatchEvent(new Event("wystawiacz-phone-open"));}else alert("Panel sesji telefonu nie zostal zaladowany. Odswiez strone bez czyszczenia danych przegladarki.");};
  function sync() {
    const localFull=localFullSelected();aiAvailable=localFull||cloudAIAvailable;
    aiStatus.textContent=localFull?'AI: moj komputer. Zdjecia i opisy lokalnie; dane po numerze z katalogu Allegro. Pelna wyszukiwarka WWW niepodlaczona. Bez OpenAI.':cloudAIStatus;
    el('betaConsent').closest('label').hidden=localFull;
    el('betaUseWeb').closest('label').hidden=localFull;
    el('betaTranscribe').hidden=localFull;
    el('betaAutoAI').closest('label').hidden=localFull;
    if(el('localDraftTrialButton'))el('localDraftTrialButton').hidden=localFull;
    const product = current();
    el("betaCurrent").textContent = product ? `Komentarz - aukcja ${state.products.indexOf(product) + 1}${product.betaLocation ? ` | Magazyn: ${product.betaLocation}` : ""}` : window.BetaMode==='ai'&&state.localPhotosByName.size ? "Najpierw podziel zdjecia na aukcje. Potem dodaj komentarz i uruchom AI." : "Komentarz: wybierz aukcje z listy.";
    if (lastId !== activeProductId) {
      lastId = activeProductId; el("betaComment").value = product?.betaComment || ""; clearProposal(false); ocrResult.hidden = true; status("");
      if (product?.betaAIProposal) { try { if(product.betaAIProposalComment!==product.betaComment)clearProposal();else{proposal = {id:product.id,values:product.betaAIProposal};showProposal();} } catch { clearProposal();status("Nie odczytano zapisanej propozycji AI. Mozesz ponowic analize komentarza.",true); } }
      if(window.BetaRelease && product?.betaAIResult)status(product.betaAIResult);
      statusDetails.textContent=product?.betaAIDetail||"";
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      const audio = recordings.get(activeProductId); audioUrl = audio ? URL.createObjectURL(audio) : "";
      el("betaAudio").hidden = !audioUrl; if (audioUrl) el("betaAudio").src = audioUrl; else el("betaAudio").removeAttribute("src");
    }
    el("betaComment").disabled = !product || pending || Boolean(batch) || Boolean(speech);
    el("betaRecord").disabled = !product || pending || Boolean(batch) || Boolean(qrControl?.busy) || (recording && !speech && recorder?.state !== "recording");
    el("betaRecord").setAttribute("aria-pressed", String(recording));
    const recordLabel = window.BetaBrowserDictation ? (recording ? "Zatrzymaj dyktowanie" : "Dyktuj komentarz") : (recording ? "Zatrzymaj nagranie" : "Nagraj komentarz");
    el("betaRecord").setAttribute("aria-label", recordLabel);
    el("betaRecord").title = recordLabel;
    el("betaTranscribe").disabled = !aiAvailable || !product || !recordings.has(activeProductId) || recording || pending || Boolean(batch) || backgroundPumping;
    el("betaSuggest").disabled = !aiAvailable || !product || queuedAI(product.id) || Boolean(product.allegroOfferId||product.ovokoResult?.done) || !(el("betaComment").value.trim() || partNumber.value.trim() || state.selectedPhotoNames.some(name=>state.localPhotosByName.get(name)?.file)) || recording || pending || Boolean(batch);
    el("betaDownloadAudio").disabled = !product || !recordings.has(activeProductId);
    el("betaCancelAI").disabled = !pending && !batch && !backgroundPumping;
    el("betaUseWeb").disabled = el("betaFillEmpty").disabled = el("betaConsent").disabled = el("betaSkipCodePhotos").disabled = pending || Boolean(batch);
    el("betaModeStandard").disabled = el("betaModeAI").disabled = el("betaModeAssistant").disabled = recording || pending || Boolean(batch) || Boolean(qrControl?.busy);
    if (el("betaSuggestSelected")) el("betaSuggestSelected").disabled = !aiAvailable || !ready || recording || pending || Boolean(batch) || (!window.BetaRelease&&backgroundPumping) || Boolean(qrControl?.busy) || !state.products.some(p => selectedProductIds.has(p.id));
    if(el('betaRecheckSelected')){
      el('betaRecheckSelected').hidden=!(window.BetaRelease||localFull);
      el('betaRecheckSelected').disabled=el('betaSuggestSelected').disabled;
    }
    if (el("betaCancelBatch")) el("betaCancelBatch").hidden = !batch&&!backgroundPumping;
    document.querySelectorAll(".details-card,#summaryCard,#photoBrowser,#photoBrowserEmpty,#folderSummary").forEach(node=>{node.inert=Boolean(batch)||rolling;});
    document.querySelectorAll("#productList [data-select-product-id]").forEach(input => { input.disabled = Boolean(batch) || batchPublishing || publishingProducts.has(input.dataset.selectProductId); });
    if(batch)document.querySelectorAll("#productList input").forEach(input=>{input.disabled=true;});
    qrControl?.refresh();
    memory.refresh();
    const publishBlocked=!window.BetaRelease||!publishingAllowed||!ready||recording||pending||Boolean(batch)||Boolean(qrControl?.busy)||batchPublishing||rolling;
    document.querySelectorAll("#publishCurrentButton,#publishOvokoCurrentButton,#publishBothCurrentButton,#publishSelectedProducts,[data-publish-product-id],[data-ovoko-target]").forEach(button => {const id=button.dataset.publishProductId||button.dataset.ovokoProductId||activeProductId;button.disabled=publishBlocked||publishingProducts.has(id)||queuedAI(id);button.title=queuedAI(id)?"AI jeszcze analizuje te aukcje. Mozesz pracowac nad inna.":publishBlocked?"Publikacja niedostepna podczas przetwarzania lub bez aktywnego dostepu":"";});
    if (backgroundPumping) { el("betaStatus").textContent = queuedAI(activeProductId) ? backgroundJob?.id === activeProductId ? "AI pracuje w tle..." : "AI: w kolejce." : `AI w tle: ${backgroundQueue.length + (backgroundJob ? 1 : 0)}. Mozesz pracowac dalej.`; }
  }
  const originalEdit = editProduct;
  editProduct = function (id) { if (!writable()) return; if (activeProductId && activeProductId !== id) saveActiveProductDraft(); originalEdit(id); sync(); schedule(); };
  const originalRender = renderProducts;
  renderProducts = function () { originalRender();const byId=new Map(state.products.map(product=>[product.id,product]));for(const card of productList.querySelectorAll('.product-card')){const product=byId.get(card.dataset.productId);let note=card.querySelector('.beta-ai-result');if(product?.betaAIResult){if(!note){note=document.createElement('small');note.className='beta-ai-result';card.querySelector('h3').after(note);}if(note.textContent!==product.betaAIResult)note.textContent=product.betaAIResult;}else note?.remove();}sync(); };
  document.addEventListener("change", event => { if (event.target.matches("[data-select-product-id]")) sync(); });
  const originalTogglePhoto = togglePhoto;
  togglePhoto = function (name) {
    if (!state.selectedPhotoNames.includes(name) && state.products.some(product => product.id !== activeProductId && product.photoNames?.includes(name))) { status("To zdjecie jest juz w innej aukcji. Najpierw usun je z tamtego zestawu, jesli chcesz je przeniesc.", true); return; }
    originalTogglePhoto(name); schedule();
  };
  if (!window.BetaRelease) publishProduct = async function () { status("Publikacja z bety jest zablokowana. Stabilny Wystawiacz pozostaje bez zmian.", true); };
  else {
    const publish = publishProduct;
    publishProduct = async function (id,target) {
      if (!writable()||!publishingAllowed) return;
      if (queuedAI(id)) { status("AI analizuje te aukcje. Poczekaj na wynik lub przerwij AI.", true); return; }
      try { await publish(id,target); }
      finally { schedule(); await save(); }
    };
  }
  document.addEventListener("click", event => {
    if ((recording || pending || batch || qrControl?.busy) && event.target.closest("button") && !event.target.closest("#betaRecord,#betaCancelAI,#betaCancelBatch,#betaCancelSplit,#betaModeApp,#betaMobileList,#betaMobileFile,#betaMobileCancel,#betaMobileApply,#betaOpenAI,#betaOpenSessions,[data-beta-close]")) { event.preventDefault(); event.stopImmediatePropagation(); status("Najpierw zakoncz nagranie lub anuluj oczekiwanie.", true); }
  }, true);
  el("betaComment").oninput = () => { const product = current(); if (product) product.betaComment = el("betaComment").value; clearProposal(); sync(); schedule(); };
  function clearProposal(forget = true) { if(forget&&current()){delete current().betaAIProposal;delete current().betaAIProposalComment;}proposal = null; el("betaProposal").replaceChildren(); el("betaProposal").hidden = true; }
  function stopTracks() { stream?.getTracks().forEach(track => track.stop()); stream = null; }
  function dictate() {
    if (speech) { speech.stop(); return; }
    const product = current(); if (!product || !writable()) return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) { status("Dyktowanie nie jest dostepne w tej przegladarce. Uzyj Chrome lub mikrofonu klawiatury systemowej.", true); return; }
    if (window.BetaStorage.getItem("browser-dictation-consent") !== "true") {
      if (!confirm("Rozpoznawanie mowy moze wyslac glos do uslugi przegladarki (np. Google lub Apple). Wystawiacz zapisze tylko tekst komentarza. Zezwolic?")) return;
      window.BetaStorage.setItem("browser-dictation-consent", "true");
    }
    const recognition = new Recognition(), base = el("betaComment").value.trim();
    let failed = false;
    recognition.lang = "pl-PL"; recognition.continuous = true; recognition.interimResults = true;
    recognition.onresult = event => {
      if (current()?.id !== product.id) { recognition.abort(); return; }
      const transcript = Array.from(event.results, result => result[0]?.transcript || "").join(" ").trim();
      product.betaComment = [base, transcript].filter(Boolean).join(" ").slice(0, 6000);
      el("betaComment").value = product.betaComment; clearProposal(); schedule();
    };
    recognition.onerror = event => {
      failed = true;
      status(event.error === "not-allowed" ? "Zezwol przegladarce na dostep do mikrofonu." : event.error === "no-speech" ? "Nie wykryto mowy. Kliknij mikrofon i sprobuj ponownie." : "Nie udalo sie rozpoznac mowy. Sprawdz mikrofon i polaczenie z internetem.", true);
    };
    recognition.onend = () => { if (speech !== recognition) return; speech = null; recording = false; sync(); schedule(); if (!failed) status("Dyktowanie zakonczone. Tekst zostal przy tej aukcji."); };
    speech = recognition; recording = true; sync(); status("Dyktuj komentarz. Kliknij mikrofon ponownie, aby zakonczyc.");
    try { recognition.start(); } catch { speech = null; recording = false; sync(); status("Nie uruchomiono dyktowania. Sprawdz uprawnienia mikrofonu.", true); }
  }
  el("betaRecord").onclick = async () => {
    if (window.BetaBrowserDictation) { dictate(); return; }
    if (window.BetaMode === "standard") return;
    if (recording) { if (recorder?.state === "recording") recorder.stop(); return; }
    const product = current(); if (!product || !writable()) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { status("Ta przegladarka nie obsluguje nagrywania. Mozesz wpisac komentarz tekstowy.", true); return; }
    if (recordings.has(product.id) && !confirm("Zastapic poprzednie nagranie tej aukcji? Najpierw mozesz je zapisac do pliku.")) return;
    const id = product.id; recording = true; recorder = null; sync(); status("Oczekiwanie na zgode mikrofonu...");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(type => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = []; let size = 0, tooLarge = false;
      recorder.ondataavailable = event => { if (event.data.size) { size += event.data.size; chunks.push(event.data); if (size > 8 * 1024 * 1024) { tooLarge = true; if (recorder.state === "recording") recorder.stop(); } } };
      recorder.onerror = () => { status("Blad mikrofonu. Nie zastapiono poprzedniego nagrania.", true); tooLarge = true; if (recorder.state === "recording") recorder.stop(); };
      const stopTimer = setTimeout(() => { if (recorder?.state === "recording") recorder.stop(); }, 120000);
      recorder.onstop = () => {
        clearTimeout(stopTimer); stopTracks(); recording = false;
        if (!tooLarge && size) {
          recordings.set(id, new Blob(chunks, { type: recorder.mimeType || "audio/webm" })); lastId = ""; sync(); schedule(); status("Nagranie zapisane przy tej aukcji.");
          if (!localFullSelected() && el("betaAutoAI").checked && aiAvailable && el("betaConsent").checked && activeProductId === id && !backgroundPumping) void (async () => { if (await process(true)) enqueueBackgroundAI(); })();
        }
        else { status("Nagranie puste lub za duze (maks. 8 MB). Poprzednie pozostalo bez zmian.", true); sync(); }
      };
      recorder.start(1000); sync(); status("Nagrywam (maks. 2 minuty). Kliknij mikrofon ponownie, aby zatrzymac.");
    } catch { recording = false; stopTracks(); sync(); status("Brak dostepu do mikrofonu. Zezwol w przegladarce albo wpisz komentarz.", true); }
  };
  el("betaDownloadAudio").onclick = () => { const blob = recordings.get(activeProductId); if (!blob) return; const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = `beta-komentarz-${activeProductId}.${blob.type.includes("mp4") ? "mp4" : blob.type.includes("ogg") ? "ogg" : "webm"}`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  async function ai(path, body, type, signal = controller.signal) {
    if(localFullSelected())throw Error('Wybrano lokalne AI. Nie wyslano danych do OpenAI.');
    if (!el("betaConsent").checked) throw new Error("Najpierw zaznacz zgode na wyslanie wybranego komentarza do AI.");
    const token = await window.getWystawiaczToken();
    let response;
    try { response = await fetch(`/api/beta/${path}`, { method: "POST", signal, headers: { Authorization: `Bearer ${token}`, ...(type ? { "Content-Type": type } : {}) }, body }); }
    catch(error){error.endpoint=path;throw error;}
    let data;
    try { data=await response.json(); }
    catch { const error=new Error(`Serwer nie zwrocil poprawnej odpowiedzi JSON (HTTP ${response.status}).`);error.http=response.status;error.endpoint=path;throw error; }
    if (!response.ok) {const error=new Error(data.message || `Blad AI (HTTP ${response.status}).`);error.http=response.status;error.code=data.errorCode||data.code;error.endpoint=path;error.requestId=response.headers.get('x-request-id')||data.requestId;error.terminal=data.terminal===true;error.stopQueue=data.stopQueue===true;error.providerState=data.providerState;error.model=data.model;error.responseId=data.responseId;throw error;}
    return data;
  }
  const labelCache = new WeakMap();
  const resetPhotoRead=document.createElement("button");resetPhotoRead.type="button";resetPhotoRead.textContent="Ponowny odczyt zdjec";resetPhotoRead.title="Usuwa zapis OCR i odnawia limit mocniejszej weryfikacji biezacej aukcji. Nastepne Wypelnij AI moze ponownie naliczyc koszt odczytu zdjec i analizy danych.";
  intelligence.append(resetPhotoRead);
  resetPhotoRead.onclick=()=>{
    if(!writable())return;const product=current();if(!product)return;
    if(!confirm("Usunac zapis OCR i odnowic limit mocniejszej weryfikacji tej aukcji (2 zdjecia + 1 analiza danych)? Nastepne Wypelnij AI moze ponownie naliczyc koszt odczytu i mocniejszej analizy. Pola i oryginaly zdjec pozostana bez zmian."))return;
    for(const name of product.photoNames||[]){const file=state.localPhotosByName.get(name)?.file;if(file)labelCache.delete(file);}
    delete product.betaLabelOCR;delete product.betaOCRReviewCount;delete product.betaAIReviewUsed;schedule();status("Usunieto zapis OCR i limit weryfikacji tej aukcji. Ponowny odczyt uruchomi sie dopiero po Wypelnij AI.");
  };
  const imageStarts = [];
  async function reserveAIStart(image = false) {
    const starts=image?imageStarts:analysisStarts,limit=image?60:6;
    while(starts.length&&starts[0]<=Date.now()-61000)starts.shift();
    if((batch||backgroundJob||image)&&starts.length>=limit){
      const delay=Math.max(1,starts[starts.length-limit]+61000-Date.now());
      const product=state.products.find(item=>item.id===backgroundJob?.id);
      if(product){product.betaAIResult='AI: czeka na limit analiz...';product.betaAIDetail=`Przerwa limitu AI: okolo ${Math.ceil(delay/1000)} s. Zdjecia nie sa ponownie odczytywane.`;renderProducts();}
      status("Czekam na limit AI. Kolejka wznowi sie automatycznie; mozesz kliknac Przerwij.");await waitAI(delay);
    }
    starts.push(Date.now());
  }
  async function checkLabel(product, job) {
    const signal=job?.ocrSignal || controller.signal;
    const provider = job?.photoProvider || photoProvider();
    const local = provider === 'local';
    if(local && !window.LocalPhotoAI)throw Error('Nie zaladowano modulu komputera AI. Odswiez strone. Nie wyslano zdjec do chmury.');
    const numberValue = () => job ? job.baseline.enteredPartNumber || "" : partNumber.value;
    const visible = () => current()?.id === product.id;
    const names=[...(job ? job.baseline.photoNames || [] : state.selectedPhotoNames)],snapshots=names.map(name=>({name,photo:state.localPhotosByName.get(name)}));
    const available=snapshots.filter(item=>item.photo?.file);
    if(job && !job.imagesAllowed)return {number:numberValue(),numbers:[],warning:"Bez zgody na zdjecia. AI korzysta z komentarza i wpisanych danych."};
    if(local && (available.length!==names.length || (job?.baseline.mobileExpectedPhotos || product.mobileExpectedPhotos || []).length>available.length))throw Error('Brakuje plikow zdjec tej czesci. Dodaj caly folder sesji; lokalne AI musi sprawdzic wszystkie przypisane zdjecia.');
    if(!available.length)return {number:numberValue(),numbers:[],warning:"Brak lokalnych zdjec tej aukcji. Analiza korzystala z komentarza i wpisanych danych."};
    if(window.BetaStorage.getItem(photoConsentKey(provider))!=="true"){
      if(!confirm(photoConsentMessage(provider)))return {number:numberValue(),numbers:[],warning:"Nie udzielono zgody na zdjecia. AI korzystalo tylko z komentarza i wpisanych danych."};
      window.BetaStorage.setItem(photoConsentKey(provider),"true");
    }
    const numberBefore=numberValue(),reads=[],failedPhotos=[];
    const localImageErrors=new Set(['lm_label_structure','lm_label_lines','lm_label_warnings','lm_label_codes','lm_schema','lm_json','lm_incomplete','lm_output_limit','lm_image_format']);
    const unchanged=(allowApplied=false)=> (job ? state.products.includes(product) && !product.allegroOfferId && !product.ovokoResult?.done && (product.enteredPartNumber||"")===numberBefore && JSON.stringify(product.photoNames||[])===JSON.stringify(names) : visible()&&(partNumber.value===numberBefore||allowApplied&&product.betaAIApplied?.number===partNumber.value)&&JSON.stringify(state.selectedPhotoNames)===JSON.stringify(names))&&available.every(item=>state.localPhotosByName.get(item.name)?.file===item.photo.file);
    if(visible())ocrResult.hidden=true;
    async function readPhoto({name,photo},index,photoSignal){
      if(photoSignal.aborted)throw new DOMException("Anulowano","AbortError");
      const progress=`OCR: zdjecie ${index+1}/${available.length} tej aukcji.`;
      product.betaAIDetail=progress;
      if(visible())status(progress);
      const fingerprint=await window.LabelOCR.fingerprint(photo.file);
      let data=labelCache.get(photo.file);
      if(data && Boolean(data.provider?.startsWith('local:')) !== local)data=null;
      if(local && ![1,2].includes(data?.localOrientationVersion))data=null;
      if(!data&&product.betaLabelOCR?.version===2&&Array.isArray(product.betaLabelOCR.photos)){
        const saved=product.betaLabelOCR.photos.find(read=>read?.photoName===name&&read.fingerprint===fingerprint);
        const validNumbers=Array.isArray(saved?.numbers)&&saved.numbers.length<=12&&saved.numbers.every(item=>item&&typeof item.number==="string"&&/^[A-Za-z0-9][A-Za-z0-9 ./_-]{2,79}$/.test(item.number)&&["oem","supplier","unknown"].includes(item.kind)&&["clear","uncertain"].includes(item.legibility));
        const validLines=Array.isArray(saved?.lines)&&saved.lines.length<=12&&saved.lines.every(line=>typeof line==="string"&&line.length<=160);
        const validCodes=Array.isArray(saved?.codes)&&saved.codes.length<=3&&saved.codes.every(code=>["barcode","qr","data_matrix"].includes(code));
        const validWarnings=Array.isArray(saved?.warnings)&&saved.warnings.length<=8&&saved.warnings.every(warning=>typeof warning==="string"&&warning.length<=500);
        if(validNumbers&&validLines&&validCodes&&validWarnings&&Boolean(saved.provider?.startsWith('local:'))===local&&(!local||[1,2].includes(saved.localOrientationVersion))){data=saved;labelCache.set(photo.file,data);}
      }
      if(!data){
        try{
          if(photoSignal.aborted)throw new DOMException("Anulowano","AbortError");
          if(!unchanged())throw Error('Zmieniono aukcje lub zdjecia podczas odczytu. Pola pozostaly bez zmian.');
          const image=await window.LabelOCR.imageData(photo.file,local ? 1280 : 2400,0);
          if(!local)await reserveAIStart(true);
          data=local ? await window.LocalPhotoAI.read(image,photoSignal) : await ai("ocr",JSON.stringify({image}),"application/json");
          if(local)data.localOrientationVersion=2;
        }
        catch(error){
          if(!local||!error.photoFailure||!localImageErrors.has(error.code))throw error;
          if(!unchanged())throw Error('Zmieniono aukcje lub zdjecia podczas odczytu. Pola pozostaly bez zmian.');
          failedPhotos.push({photoName:name,code:error.code});return null;
        }
        labelCache.set(photo.file,data);
      }
      if(!unchanged())throw Error("Zmieniono aukcje lub zdjecia podczas odczytu. Pola pozostaly bez zmian.");
      product.betaPhotoCodes={...(product.betaPhotoCodes||{})};
      const previous=getPhotoCodeInfo(name,product);
      if(data.codes?.length)product.betaPhotoCodes[name]={types:data.codes,size:photo.file.size,lastModified:photo.file.lastModified,excluded:previous?previous.excluded:job ? job.skipCodes : el("betaSkipCodePhotos").checked};
      else delete product.betaPhotoCodes[name];
      schedule();if(visible())renderPhotos();
      return {name,data,fingerprint};
    }
    if(local){
      const width=await window.LocalPhotoAI.concurrency(signal);
      const results=await window.LocalPhotoAI.mapPhotos(available,width,readPhoto,signal);
      reads.push(...results.filter(Boolean));
    }else{
      for(const [index,item] of available.entries())reads.push(await readPhoto(item,index,signal));
    }
    const persistReads=()=>{
      const combined=window.LabelOCR.combine(reads);
      if(failedPhotos.length)combined.warnings.unshift(`Odczyt niekompletny: ${reads.length}/${available.length} zdjec. Nieudane: ${failedPhotos.map(photo=>photo.photoName+' ['+photo.code+']').join(', ')}.`);
      product.betaLabelOCR={version:2,photoName:available[0].name,numbers:combined.numbers,photos:combined.photos,warnings:combined.warnings,...(local?{complete:failedPhotos.length===0,expectedPhotoCount:available.length,failedPhotos:[...failedPhotos]}:{}),readAt:new Date().toISOString()};schedule();return combined;
    };
    persistReads();
    if(local&&failedPhotos.length)throw Error(`Sprawdzono wszystkie ${available.length} zdjec tej czesci; odczyt udany: ${reads.length}/${available.length}. Nie uzupelniono pol z niekompletnej analizy. Nieudane odczyty: ${[...new Set(failedPhotos.map(photo=>photo.code))].join(', ')}. Ponow analize tej czesci; poprawne odczyty pozostaja zapisane.`);
    // Retry only one label-like image, and only if the entire first pass found no number.
    if(local&&!reads.some(read=>read.data.numbers.length)){
      const candidate=reads.find(read=>read.data.localOrientationVersion===2&&!read.data.localRotationChecked&&((read.data.lines||[]).some(line=>/\d/.test(line))||read.data.codes?.length));
      if(candidate){
        const photo=state.localPhotosByName.get(candidate.name);
        for(const rotation of [180,90,270]){
          signal.throwIfAborted();
          if(!unchanged())throw Error('Zmieniono aukcje lub zdjecia podczas odczytu. Pola pozostaly bez zmian.');
          product.betaAIDetail=`OCR: dodatkowy odczyt jednej etykiety, obrot ${rotation} stopni (limit 3 prob na aukcje).`;
          if(visible())status(product.betaAIDetail);
          try{
            const image=await window.LabelOCR.imageData(photo.file,1280,rotation);
            const next=await window.LocalPhotoAI.read(image,signal);
            if(!unchanged())throw Error('Zmieniono aukcje lub zdjecia podczas odczytu. Pola pozostaly bez zmian.');
            if(next.numbers.length){candidate.data={...next,codes:[...new Set([...(candidate.data.codes||[]),...(next.codes||[])])],localOrientationVersion:2};break;}
          }catch(error){
            if(!error.photoFailure||!localImageErrors.has(error.code))throw error;
            candidate.data.warnings=[...(candidate.data.warnings||[]),'Dodatkowy odczyt etykiety nieudal sie; zachowano pierwszy wynik.'].slice(0,8);break;
          }
        }
        candidate.data.localRotationChecked=true;labelCache.set(photo.file,candidate.data);persistReads();
      }
    }
    if(!Number.isInteger(product.betaOCRReviewCount)||product.betaOCRReviewCount<0)product.betaOCRReviewCount=0;
    const hasClearNumber=reads.some(read=>read.data.numbers.some(item=>item.legibility==="clear"));
    const candidates=reads.map(read=>({...read,priority:window.LabelOCR.reviewPriority(read.data)}))
      .filter(read=>read.priority>0||!hasClearNumber&&read.data.tier!=="review"&&read.data.model!=="gpt-4.1")
      .sort((a,b)=>b.priority-a.priority);
    for(const candidate of local ? [] : candidates){
      if((product.betaOCRReviewCount||0)>=2)break;
      if(candidate.priority===0&&reads.some(read=>read.data.numbers.some(item=>item.legibility==="clear")))break;
      const photo=state.localPhotosByName.get(candidate.name);
      const image=await window.LabelOCR.imageData(photo.file);
      if(signal.aborted)throw new DOMException("Anulowano","AbortError");
      await reserveAIStart(true);if(!unchanged())throw Error("Zmieniono dane podczas odczytu.");
      product.betaOCRReviewCount=(product.betaOCRReviewCount||0)+1;schedule();
      status(`Weryfikuje trudne zdjecie ${product.betaOCRReviewCount}/2 mocniejszym OCR...`);
      try{
        const verified=await ai("ocr",JSON.stringify({image,review:true}),"application/json");
        const read=reads.find(item=>item.name===candidate.name);
        read.data=verified.numbers.length?{...verified,tier:"review"}:{...candidate.data,tier:"review",warnings:[...new Set([...candidate.data.warnings,...verified.warnings,"Mocniejszy odczyt nie potwierdzil numeru."])].slice(0,8),numbers:candidate.data.numbers.map(item=>({...item,legibility:"uncertain"}))};
        labelCache.set(photo.file,read.data);
        persistReads();
      }catch(error){if(error.name==="AbortError")throw error;candidate.data.warnings=[...candidate.data.warnings,"Weryfikacja OCR niedostepna; zachowano pierwszy odczyt."].slice(0,8);break;}
      if(!unchanged())throw Error("Zmieniono dane podczas weryfikacji.");
    }
    const data=persistReads();
    if(job?.localTrial)return {number:numberBefore,numbers:window.LabelOCR.selectionCandidates(data),warning:'Odczyt lokalny bez potwierdzenia katalogowego.'};
    for(const read of reads){const photo=state.localPhotosByName.get(read.name),old=getPhotoCodeInfo(read.name,product);if(read.data.codes?.length)product.betaPhotoCodes[read.name]={types:read.data.codes,size:photo.file.size,lastModified:photo.file.lastModified,excluded:old?old.excluded:job ? job.skipCodes : el("betaSkipCodePhotos").checked};else delete product.betaPhotoCodes[read.name];}
    if(visible())renderPhotos();
    if(job?.localFull)return {number:job.replaceAutomaticNumber?'':numberBefore,numbers:window.LabelOCR.selectionCandidates(data),warning:'Odczyt lokalny bez potwierdzenia katalogowego.'};
    if(available.length!==names.length)data.warnings.push("Nie wszystkie przypisane zdjecia sa dostepne lokalnie. Dodaj brakujace pliki.");
    const compact=value=>String(value||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
    const clear=data.numbers.filter(item=>item.legibility==="clear");
    product.betaOEMNumbers=clear.filter(item=>item.kind==="oem").map(item=>item.number);
    const review=()=>{
      if(!visible() || job) return;
      window.LabelOCR.show(ocrResult,data,{
        photos:data.photos,
        photoFor:item=>{const photo=state.localPhotosByName.get(item.photoName);return photo?{name:item.photoName,url:photo.url}:null;},
        get currentNumber(){return partNumber.value;},
        valid:()=>{if(!writable()||!unchanged(true)){status("Aukcja, numer lub zdjecia zmienily sie. Uruchom odczyt ponownie.",true);return false;}return true;},
        apply:async(number,enrich,item)=>{
          if(item?.photoName){previewPhotoName=item.photoName;renderPhotos();}
          partNumber.value=number;partNumber.dispatchEvent(new Event("input",{bubbles:true}));
          clearProposal();saveActiveProductDraft();schedule();sync();
          if(enrich)await process(false,undefined,true);
        }
      });
    };
    const replaceAuto=Boolean(numberBefore&&product.betaNumberChoice?.number===numberBefore&&product.betaNumberChoice.verifiedOEM!==true&&product.betaAIApplied?.number===numberBefore);
    if(numberBefore&&!replaceAuto&&clear.some(item=>compact(item.number)===compact(numberBefore)))return {number:numberBefore,numbers:[],partName:product.betaNumberChoice?.verifiedOEM&&product.betaNumberChoice.number===numberBefore?product.betaNumberChoice.partName:null,warning:data.warnings.join(" ")};
    const selectionRows=window.LabelOCR.selectionCandidates(data);
    if((!numberBefore||replaceAuto)&&selectionRows.length){
      const candidates=selectionRows;
      const selectionKey='oem-v2:'+JSON.stringify(candidates);
      let selected=product.betaNumberChoice?.selectionKey===selectionKey?product.betaNumberChoice:null;
      if(selected&&(!selected.verifiedOEM||selected.method!=='ai-oem-v2'||!candidates.some(candidate=>candidate.number===selected.number&&candidate.legibility==='clear')))selected=null;
      if(candidates.length&&!selected){
        product.betaAIDetail='OCR zakonczony. Sprawdzam, ktory numer jest referencja OE/OEM producenta auta...';
        if(visible())status(product.betaAIDetail);
        try{
          selected=await ai('select-number',JSON.stringify({candidates}),'application/json',AbortSignal.any([signal,AbortSignal.timeout(25000)]));
          if(selected.number!==null&&(!Number.isInteger(selected.index)||candidates[selected.index]?.number!==selected.number||candidates[selected.index]?.legibility!=='clear'||selected.verifiedOEM!==true||selected.needsReview||selected.method!=='ai-oem-v2'||!selected.sourceUrl))throw Error('Niepotwierdzony wybor OEM.');
        }catch(error){
          if(error.name==='AbortError'||signal.aborted)throw error;
          if(error.stopQueue)throw error;
          product.betaNumberSelectionIssue=diagnosticText(error.message);
          selected=null;
        }
        if(!unchanged())throw Error('Dane lub zdjecia zmienily sie podczas wyboru numeru. Pola pozostaly bez zmian.');
        if(selected?.verifiedOEM){product.betaNumberChoice={...selected,selectionKey,selectedAt:new Date().toISOString()};schedule();}
      }
      if(selected?.verifiedOEM&&selected.number){product.betaNumberNeedsOEMReview=false;return {number:selected.number,replaceAuto,partName:selected.partName,numbers:[{number:selected.number,kind:'oem'}],warning:[...data.warnings,`OEM: ${selected.reason} Zrodlo: ${selected.sourceUrl}`].join(' '),review};}
      product.betaNumberNeedsOEMReview=true;schedule();
      return {number:'',replaceAuto,numbers:candidates.filter(item=>item.legibility==='clear').map(item=>({number:item.number,kind:item.kind})),warning:[...data.warnings,'Osobny wybor OEM nie dal wyniku. Przekazano czytelne numery do analizy aukcji i sprawdzenia zrodel.',...(product.betaNumberSelectionIssue?[`Wybor OEM: ${product.betaNumberSelectionIssue}`]:[]),...(replaceAuto?['Poprzedni automatyczny numer wymaga sprawdzenia; nie skasowano go ani nie uzyto jako potwierdzonego OEM.']:[])].join(' '),review};
    }
    if(!data.numbers.length)return {number:numberBefore,numbers:[],warning:`Sprawdzono ${available.length} zdjec; nie odczytano numeru. AI korzystalo z komentarza i wpisanych danych. `+data.warnings.join(" ")};
    if(!numberBefore&&!selectionRows.length)return {number:'',numbers:[],warning:'Odczytane napisy nie sa kandydatami na numer czesci. Zachowano oryginalne wiersze etykiety do sprawdzenia.',review};
    if(!numberBefore&&clear.length===data.numbers.length)return {number:"",numbers:clear.map(item=>({number:item.number,kind:item.kind})),warning:data.warnings.join(" "),review};
    review();product.betaAIResult="AI: niepewne numery pozostawiono do sprawdzenia; uzupelniam pozostale dane.";
    return {number:numberBefore,numbers:numberBefore?[]:clear.map(item=>({number:item.number,kind:item.kind})),warning:"Niepewnych numerow nie wpisano automatycznie. Pozostale dane uzupelniono z komentarza i potwierdzonych zrodel.",review};
  }
  function mergeAnalysis(first,next) {
    const values={...next.proposal},retained=new Set();
    for(const key of ["title","partName","partNumber","side","conditionNotes","pricePLN","location","description","vehicleId"]){
      if(values[key]==null&&first.proposal[key]!=null){values[key]=first.proposal[key];retained.add(key);}
    }
    values.evidence=[...(next.proposal.evidence||[]),...(first.proposal.evidence||[]).filter(item=>retained.has(item.field))];
    values.warnings=[...new Set([...(first.proposal.warnings||[]),...(next.proposal.warnings||[])])];
    const verifiedLabelNumber=[next.verifiedLabelNumber,first.verifiedLabelNumber].find(value=>value?.number===values.partNumber);
    return {...next,proposal:values,verifiedLabelNumber,sources:[...new Set([...(first.sources||[]),...(next.sources||[])])]};
  }
  function waitAI(milliseconds) {
    const signal=controller.signal;
    return new Promise((resolve,reject)=>{
      if(signal.aborted){reject(new DOMException("Anulowano","AbortError"));return;}
      const onAbort=()=>{clearTimeout(timer);reject(new DOMException("Anulowano","AbortError"));};
      const timer=setTimeout(()=>{signal.removeEventListener("abort",onAbort);resolve();},milliseconds);
      signal.addEventListener("abort",onAbort,{once:true});
    });
  }
  async function analyzeJob(product, payload) {
    try {
    const inputKey=JSON.stringify(payload);
    let job=product.betaAIJob?.inputKey===inputKey&&product.betaAIJob.expires>Date.now()?product.betaAIJob.job:undefined;
    if(!job)await reserveAIStart();
    let data=await ai("suggest",JSON.stringify({...payload,...(job?{job}:{})}),"application/json");
    const started=Date.now();
    while(data.pending){
      job=data.job;product.betaAIJob={job,inputKey,review:payload.review===true,expires:Date.now()+1800000};schedule();
      if(backgroundJob) { product.betaAIResult="AI: analizuje w tle..."; product.betaAIDetail=data.message||"AI analizuje dane i internet..."; renderProducts(); }
      else status(data.message||"AI analizuje dane i internet...");
      if(Date.now()-started>600000)throw Error("Analiza nadal trwa. Kliknij AI ponownie, aby sprawdzic to samo zadanie; nie wysylamy go drugi raz.");
      await waitAI(Math.max(3,Math.min(15,data.retryAfter||5))*1000);
      data=await ai("suggest",JSON.stringify({...payload,job}),"application/json");
    }
    delete product.betaAIJob;
    return data;
    } catch(error) {
      // Terminal results cannot improve by polling the same completed response.
      if(error.terminal||['invalid_ai_result','invalid_job'].includes(error.code)){delete product.betaAIJob;schedule();}
      if(error.stopQueue)pauseAIQueue(error.message);
      throw error;
    }
  }
  async function process(transcribe, batchToken, skipLabel = false) {
    if(backgroundPumping)return false;
    const product = current(); if (!product || (batch ? batchToken !== batch || !ready || recording || pending || qrControl?.busy : !writable())) return false;
    const previousProposal = product.betaAIProposal;
    if(!el("betaConsent").checked){status("Najpierw zaznacz zgode na wyslanie wybranego komentarza do AI w Opcjach AI.",true);document.dispatchEvent(new Event("wystawiacz-ai-options"));return false;}
    pending = true; window.BetaAIFilling = true; controller = new AbortController(); sync(); clearProposal();
    status(transcribe ? "Przepisuje wybrane nagranie..." : "AI przygotowuje propozycje. Pola nie zostana nadpisane bez zatwierdzenia.");
    try {
      clearTimeout(categoryLookupTimer);
      await Promise.all([...categoryLoads]);
      if(controller.signal.aborted)throw new DOMException("Anulowano","AbortError");
      if (transcribe) {
        const blob = recordings.get(product.id); if (!blob) throw new Error("Brak nagrania tej aukcji.");
        const form = new FormData(); form.set("audio", blob, "komentarz.webm");
        const data = await ai("transcribe", form);
        if (product.betaComment && !confirm("Zastapic obecny komentarz transkrypcja nagrania?")) { status("Komentarz pozostawiono bez zmian."); return false; }
        product.betaComment = data.text; el("betaComment").value = data.text; status("Przepisano nagranie. Sprawdz szczegolnie numer czesci, potem kliknij AI: przygotuj pola."); schedule();
      } else {
        const label = skipLabel ? {number:partNumber.value,warning:""} : await checkLabel(product);
        if (!label) return false;
        let styleExamples=await memory.loadStyle(false,controller.signal);
        if(controller.signal.aborted)throw new DOMException("Anulowano","AbortError");
        const selected=getSelectedVehicle();
        const buildPayload=()=>({comment:el("betaComment").value.trim()||"Sprawdz dane czesci po zatwierdzonym numerze z pola formularza. Brak komentarza o stanie i cenie.",useWeb:el("betaUseWeb").checked,context:{memory:memory.context(styleExamples),fixedRules:{catalogMode:el("catalogNumberFullTitle").checked?"title":el("catalogNumberWithSuffix").checked?"number":"off",catalogSuffix:el("catalogNumberSuffix").value,lockedParameterIds:state.requiredParameters.filter(p=>isCatalogNumberParameter(normalizeText(p.name))).map(p=>p.id)},selectedVehicleId:selected?.id||"",vehicles:[...(selected?[selected]:[]),...state.vehicles.filter(v=>v.id!==selected?.id)].slice(0,100).map(v=>({id:v.id,manufacturer:v.manufacturer,short:v.short,full:v.full})),categoryId:state.categoryId,categories:[...categoryInput.options].filter(o=>/^\d+$/.test(o.value)).slice(0,100).map(o=>({id:o.value,name:o.textContent})),parameters:state.requiredParameters.slice(0,80).map(p=>({id:p.id,name:p.name,type:p.type,multiple:p.restrictions?.multipleChoices===true,dictionary:p.dictionary?.slice(0,300)})),current:{title:titleInput.value,partNumber:partNumber.value,pricePLN:priceInput.value,description:state.descriptionText}}});
        const analyze = payload => analyzeJob(product,payload);
        const withLabel=()=>{const payload=buildPayload();payload.context.current.partNumber=label.number;payload.context.labelNumbers=(label.numbers||[]).slice(0,64);payload.context.memory.sessionExamples=window.BetaMemory.sessionExamples(state.products,product.id,{rules:[payload.context.memory.permanent,payload.context.memory.today,payload.comment].join("\n"),categoryId:state.categoryId});payload.context.memory.currentOrdinal=state.products.indexOf(product)+1;return payload;};
        const firstPayload=withLabel(),reviewPayload={...firstPayload,review:true};
        const resumeReview=product.betaAIJob?.review===true&&product.betaAIJob.expires>Date.now()&&product.betaAIJob.inputKey===JSON.stringify(reviewPayload);
        let data=await analyze(resumeReview?reviewPayload:firstPayload);
        const unresolved=(!data.proposal.title&&!data.proposal.partName)||(firstPayload.useWeb&&label.numbers?.length&&!data.proposal.partNumber&&!label.number&&!partNumber.value.trim());
        const usefulClues=label.number||label.numbers?.length||el("betaComment").value.trim();
        if(unresolved&&usefulClues&&data.model!==fieldReviewModel&&!resumeReview&&!product.betaAIReviewUsed){
          product.betaAIReviewUsed=true;schedule();status("Pierwsza analiza nie rozstrzygnela danych. Jednorazowo sprawdzam mocniejszym modelem...");
          try{data=mergeAnalysis(data,await analyze(reviewPayload));}
          catch(error){if(error.name==="AbortError"||product.betaAIJob?.review)throw error;data.proposal.warnings=[...(data.proposal.warnings||[]),"Mocniejsza analiza niedostepna; zachowano wynik pierwszej."];}
        }
        const categoryPhrase = data.proposal.title || data.proposal.partName;
        if((!state.categoryId||!categoryLocked)&&categoryPhrase&&state.allegroConnected&&(!state.categoryId||categorySelection.query!==categoryPhrase)){
          status("Rozpoznano czesc. Pobieram kategorie i analizuje jej parametry...");
          const previousCategoryId=state.categoryId;
          clearTimeout(categoryLookupTimer);await loadAllegroCategory(categoryPhrase);
          if(controller.signal.aborted)throw new DOMException("Anulowano","AbortError");
          if(state.categoryId&&state.categoryId!==previousCategoryId){styleExamples=await memory.loadStyle(false,controller.signal);data=mergeAnalysis(data,await analyze(withLabel()));}
          if(!state.categoryId){data.proposal.categoryId=null;data.proposal.warnings=[...(data.proposal.warnings||[]),"Nie potwierdzono kategorii dla pelnego tytulu. Wybierz ja recznie; nie przywracamy wczesniejszej sugestii."];}
        }
        if(label.warning)data.proposal.warnings=[...(data.proposal.warnings||[]),label.warning];
        if(!data.proposal.partNumber&&label.number&&!partNumber.value.trim()){
          data.proposal.partNumber=label.number;
          data.proposal.evidence=[...(data.proposal.evidence||[]),{field:"partNumber",source:"current",detail:"Czytelny OEM odczytany ze zdjec tej aukcji",url:null}];
        }
        if(label.numbers?.length&&!data.proposal.partNumber&&!partNumber.value.trim())label.review?.();
        // Recover provenance of older AI-generated fields, never of manually changed text.
        const previous=previousProposal;
        if(previous){
          if(previous.title&&previous.title.toUpperCase()===titleInput.value.toUpperCase())product.betaAIApplied={...product.betaAIApplied,title:titleInput.value};
          const oldBody=previous.description||previous.conditionNotes;
          if(oldBody&&[`{{TYTUL}}\n\n${oldBody}`,`{{TYTUL}}\n\n${oldBody}\n\n{{AUTO}}`].includes(state.descriptionText))product.betaAIApplied={...product.betaAIApplied,description:state.descriptionText};
        }
        proposal = { id: product.id, values: data.proposal };product.betaAIProposal=data.proposal;product.betaAIProposalComment=product.betaComment;product.betaAIEvidence=data.proposal.evidence||[];product.betaAIModel=data.model||"";showProposal();
        if(el("betaFillEmpty").checked)applyProposal(true);
        product.betaAIResult=el("betaFillEmpty").checked?"AI: uzupelniono puste pola - sprawdz wynik.":"AI: propozycje gotowe w Opcjach AI.";
        schedule();status(`AI przeanalizowalo komentarz, zdjecie (jesli dostepne), auta i dostepne zrodla. ${el("betaFillEmpty").checked?"Uzupelniono dostepne puste pola. ":""}${label.warning?label.warning+" ":""}Sprawdz wynik i ostrzezenia w Opcjach AI. Niczego nie wystawiono.`);
      }
      return true;
    } catch (error) { recordAIError(product,error);product.betaAIResult=error.name === "AbortError" ? "AI: przerwano oczekiwanie." : 'AI: blad - otworz Szczegoly AI.';status(error.name === "AbortError" ? "Anulowano oczekiwanie. Pola pozostaly bez zmian." : product.betaAIResult, true);schedule();return false; }
    finally { pending = false; window.BetaAIFilling = false; controller = null; renderProducts(); }
  }
  el("betaTranscribe").onclick = () => void process(true);
  function enqueueBackgroundAI(product=current(),options={}) {
    const localFull=localFullSelected();
    if(!writable() || !options.trial&&!aiAvailable)return;
    if(!product || queuedAI(product.id) || product.allegroOfferId || product.ovokoResult?.done || product.ovokoNativeStarted)return;
    if(!options.trial&&!localFull&&!el("betaConsent").checked){status("Zaznacz zgode w Opcjach AI.",true);document.dispatchEvent(new Event("wystawiacz-ai-options"));return;}
    if(backgroundQueue.length>=200){status("Kolejka AI ma juz 200 aukcji. Poczekaj na jej skrocenie.",true);return;}
    if(activeProductId===product.id&&!options.defer)saveActiveProductDraft();
    const copy=value=>JSON.parse(JSON.stringify(value));
    const baseline=copy(product),vehicles=copy(state.vehicles),selected=product.vehicleSnapshot||vehicles.find(vehicle=>vehicle.id===product.selectedVehicleId);
    const selectedPhotoProvider=options.trial?'local':photoProvider();
    let imagesAllowed=typeof options.imagesAllowed==="boolean"?options.imagesAllowed:window.BetaStorage.getItem(photoConsentKey(selectedPhotoProvider))==="true";
    if(typeof options.imagesAllowed!=="boolean"&&!imagesAllowed && baseline.photoNames?.some(name=>state.localPhotosByName.get(name)?.file)){
      imagesAllowed=confirm(photoConsentMessage(selectedPhotoProvider));
      if(imagesAllowed)window.BetaStorage.setItem(photoConsentKey(selectedPhotoProvider),"true");
    }
    const memoryContext=copy(memory.context());
    memoryContext.sessionExamples=window.BetaMemory.sessionExamples(state.products,product.id,{rules:[memoryContext.permanent,memoryContext.today,product.betaComment||""].join("\n"),categoryId:baseline.categoryId,trustedOnly:localFull});
    memoryContext.currentOrdinal=state.products.indexOf(product)+1;
    const parameters=activeProductId===product.id?copy(state.requiredParameters):[];
    const categories=activeProductId===product.id?[...categoryInput.options].filter(option=>/^\d+$/.test(option.value)).slice(0,100).map(option=>({id:option.value,name:option.textContent})):baseline.categoryId?[{id:baseline.categoryId,name:baseline.category||"Kategoria"}]:[];
    const payload={comment:product.betaComment?.trim()||"Sprawdz dane czesci po zatwierdzonym numerze z pola formularza. Brak komentarza o stanie i cenie.",useWeb:el("betaUseWeb").checked,context:{memory:memoryContext,fixedRules:{catalogMode:el("catalogNumberFullTitle").checked?"title":el("catalogNumberWithSuffix").checked?"number":"off",catalogSuffix:el("catalogNumberSuffix").value,lockedParameterIds:parameters.filter(p=>isCatalogNumberParameter(normalizeText(p.name))).map(p=>p.id)},selectedVehicleId:selected?.id||"",vehicles:[...(selected?[copy(selected)]:[]),...vehicles.filter(vehicle=>vehicle.id!==selected?.id)].slice(0,100).map(vehicle=>({id:vehicle.id,manufacturer:vehicle.manufacturer,short:vehicle.short,full:vehicle.full})),categoryId:baseline.categoryId,categories,parameters:parameters.slice(0,80).map(p=>({id:p.id,name:p.name,type:p.type,multiple:p.restrictions?.multipleChoices===true,dictionary:p.dictionary?.slice(0,300)})),current:{title:baseline.title,partNumber:baseline.enteredPartNumber,pricePLN:baseline.price,description:baseline.descriptionText}}};
    const job={id:product.id,baseline,payload,vehicles,parameters,categories,imagesAllowed,photoProvider:selectedPhotoProvider,uppercase:el("titleUppercase")?.checked===true,photos:(baseline.photoNames||[]).map(name=>({name,file:state.localPhotosByName.get(name)?.file})),skipCodes:el("betaSkipCodePhotos").checked,fill:el("betaFillEmpty").checked,connected:state.allegroConnected};
    job.localFull=localFull&&!options.trial;
    if(job.localFull){
      payload.useWeb=true;
      job.replaceAutomaticNumber=Boolean(baseline.enteredPartNumber&&baseline.betaAIApplied?.number===baseline.enteredPartNumber);
      if(job.replaceAutomaticNumber)payload.context.current.partNumber='';
      if(baseline.betaAIApplied?.title===baseline.title)payload.context.current.title='';
      if(baseline.betaAIApplied?.description===baseline.descriptionText)payload.context.current.description='';
    }
    if(options.trial)return job;
    backgroundQueue.push(job);
    product.betaAIResult="AI: w kolejce.";
    if(!options.defer){renderProducts();schedule();void pumpBackgroundAI();}
  }
  async function localTrial(){
    if(pending||backgroundPumping||batch||!writable())return;
    const product=current();if(!product||product.allegroOfferId||product.ovokoResult?.done)return;
    const job=enqueueBackgroundAI(product,{trial:true});if(!job)return;
    if(!confirm('Przeslac komentarz, odczytane oznaczenia, zasady opisu i ograniczony kontekst tej jednej aukcji do Twojego komputera AI? Bez OpenAI, bez automatycznych zmian i publikacji.'))return;
    pending=true;controller=new AbortController();job.localTrial=true;job.ocrSignal=controller.signal;sync();
    try{
      await window.LocalDraftAI.check(controller.signal);
      if(await window.LocalPhotoAI.concurrency(controller.signal)===2)throw Error('Przed proba ustaw 1 wykonawce OCR w panelu Komputer AI. Druga karta ma obslugiwac tylko model tekstowy.');
      status('Proba lokalna: sprawdzam wszystkie zdjecia tej aukcji...');
      await checkLabel(product,job);
      controller.signal.throwIfAborted();
      const labels=window.LabelOCR.selectionCandidates(product.betaLabelOCR||{});
      job.payload.useWeb=true;job.payload.context.labelNumbers=labels.map(({number,kind})=>({number,kind}));
      status('Proba lokalna: model tekstowy przygotowuje pelny szkic...');
      const result=await window.LocalDraftAI.run({payload:job.payload,labels},controller.signal);
      product.betaLocalTrial=result;schedule();await save();
      window.LocalDraftAI.show(result,()=>{
        if(activeProductId===job.id)saveActiveProductDraft();
        const same=state.products.includes(product)&&!product.allegroOfferId&&!product.ovokoResult?.done&&JSON.stringify(product.photoNames||[])===JSON.stringify(job.baseline.photoNames||[])&&(product.betaComment||'')===(job.baseline.betaComment||'')&&['title','enteredPartNumber','descriptionText','price','categoryId','selectedVehicleId'].every(key=>JSON.stringify(product[key]??'')===JSON.stringify(job.baseline[key]??''))&&job.photos.every(photo=>state.localPhotosByName.get(photo.name)?.file===photo.file);
        if(!same)throw Error('Dane aukcji zmienily sie. Uruchom nowa probe; nie nadpisano pol.');
        if(!confirm('Zatwierdzasz propozycje lokalnego modelu bez potwierdzenia katalogowego? Uzupelnimy tylko puste lub automatyczne pola. Niczego nie wystawiamy.'))return;
        const applied=window.BackgroundAI.safeApply(product,job.baseline,result.proposal,{categories:job.categories.map(category=>({...category,parameters:category.id===job.baseline.categoryId?job.parameters:[]})),vehicles:job.vehicles,parameterCategoryId:job.baseline.categoryId,parameters:job.parameters,isCatalogNumberParameter,buildDescription:window.BetaMemory.descriptionLayout});
        product.description=buildProductDescriptionForPublish(product,[]);product.betaLocalTrialAppliedAt=new Date().toISOString();
        if(activeProductId===job.id){originalEdit(product.id);sync();}renderProducts();schedule();void save();
        return `Zastosowano ${applied.appliedKeys.length} pol. Reczne wartosci pozostaly chronione. Niczego nie wystawiono.`;
      });
      status('Proba lokalna gotowa. Pola pozostaly bez zmian.');
    }catch(error){status(error.name==='AbortError'?'Przerwano probe lokalna.':error.message,true);}
    finally{pending=false;controller=null;sync();renderProducts();}
  }
  async function acceptResearchedNumber(product,job,data,label,payload) {
    const proof=data.verifiedLabelNumber;
    if(label.number||!proof?.number||proof.number!==data.proposal.partNumber||!label.numbers?.some(item=>item.number===proof.number)||!data.sources?.includes(proof.sourceUrl))return label;
    const candidates=window.LabelOCR.selectionCandidates(product.betaLabelOCR||{}),index=candidates.findIndex(item=>item.number===proof.number&&item.legibility==='clear');
    if(index<0)return label;
    if(activeProductId===job.id)saveActiveProductDraft();
    const unchanged=(product.enteredPartNumber||'')===(job.baseline.enteredPartNumber||'')&&(product.betaComment||'')===(job.baseline.betaComment||'')&&JSON.stringify(product.photoNames||[])===JSON.stringify(job.baseline.photoNames||[])&&job.photos.every(photo=>state.localPhotosByName.get(photo.name)?.file===photo.file);
    if(!unchanged||product.allegroOfferId||product.ovokoResult?.done||product.ovokoNativeStarted)return label;
    product.betaNumberChoice={...proof,index,verifiedOEM:true,needsReview:false,method:'ai-oem-v2',reason:'OEM potwierdzony podczas analizy aukcji.',partName:data.proposal.partName,selectionKey:'oem-v2:'+JSON.stringify(candidates),selectedAt:new Date().toISOString()};
    product.betaNumberNeedsOEMReview=false;delete product.betaNumberSelectionIssue;
    if(job.fill&&(!job.baseline.enteredPartNumber||label.replaceAuto)&&!(activeProductId===job.id&&document.activeElement===partNumber)){
      product.enteredPartNumber=proof.number;product.betaAIApplied={...product.betaAIApplied,number:proof.number};
      job.baseline.enteredPartNumber=proof.number;job.ocrNumber=proof.number;
      if(activeProductId===job.id)partNumber.value=proof.number;
      if(!(activeProductId===job.id&&document.activeElement===titleInput)){
        const title=data.proposal.title||[data.proposal.partName,proof.number].filter(Boolean).join(' ');
        if(title&&title.length<=75&&title!==proof.number){
          const result=window.BackgroundAI.safeApply(product,job.baseline,{title:job.uppercase?title.toUpperCase():title});
          if(result.appliedKeys.includes('title')){job.baseline.title=product.title;job.ocrTitle=product.title;if(activeProductId===job.id)titleInput.value=product.title;}
        }
      }
      renderProducts();schedule();await save();
    }
    payload.context.current.partNumber=proof.number;payload.context.current.title=product.title;
    return {...label,number:proof.number,numbers:[{number:proof.number,kind:'oem'}],warning:`OEM potwierdzony w analizie aukcji. Zrodlo: ${proof.sourceUrl}`};
  }
  async function runBackgroundAI(job) {
    const product=state.products.find(item=>item.id===job.id);
    if(!product)return;
    if(job.localFull){
      try{
        await window.LocalDraftAI.setup();
        await window.LocalDraftAI.check(controller.signal);
        if(await window.LocalPhotoAI.concurrency(controller.signal)===2)throw Error('Ustaw 1 wykonawce zdjec w Komputer AI. Druga karta przygotowuje opisy. Nie uzyto OpenAI.');
      }catch(error){error.stopQueue=true;error.localAI=true;throw error;}
    }
    if(product.allegroOfferId || product.ovokoResult?.done || product.ovokoNativeStarted || publishingProducts.has(job.id)){product.betaAIResult="AI: pominieto - aukcja jest juz wysylana lub wystawiona.";return;}
    if(activeProductId===job.id)saveActiveProductDraft();
    if((product.betaComment||"")!==(job.baseline.betaComment||"") || (product.enteredPartNumber||"")!==(job.baseline.enteredPartNumber||"") || JSON.stringify(product.photoNames||[])!==JSON.stringify(job.baseline.photoNames||[]))throw Error("Dane aukcji zmienily sie po dodaniu do kolejki. Uruchom AI ponownie.");
    if(job.photos.some(photo=>state.localPhotosByName.get(photo.name)?.file!==photo.file))throw Error("Zdjecia tej aukcji zmienily sie po dodaniu do kolejki. Uruchom AI ponownie.");
    product.betaAIResult="AI: analizuje w tle...";renderProducts();
    const payload=JSON.parse(JSON.stringify(job.payload));
    if(!job.parameters.length&&job.baseline.categoryId&&job.connected){
      const definitions=await apiRequest(`/api/category-parameters/${encodeURIComponent(job.baseline.categoryId)}`,{signal:controller.signal});
      job.parameters=definitions.parameters||[];
      payload.context.parameters=job.parameters.slice(0,80).map(p=>({id:p.id,name:p.name,type:p.type,multiple:p.restrictions?.multipleChoices===true,dictionary:p.dictionary?.slice(0,300)}));
      payload.context.fixedRules.lockedParameterIds=job.parameters.filter(p=>isCatalogNumberParameter(normalizeText(p.name))).map(p=>p.id);
    }
    const ahead=photoAhead?.job===job?photoAhead:null;
    let label;
    if(ahead){
      const result=await ahead.promise;
      if(photoAhead===ahead)photoAhead=null;
      if(result.error)throw result.error;
      label=result.label;
    }else label=await checkLabel(product,job);
    controller.signal.throwIfAborted();
    startPhotoAhead();
    product.betaAIResult='AI: tytul i opis...';
    product.betaAIDetail='OCR zakonczony. Analiza numeru, tytulu i opisu...';
    if(activeProductId===job.id)status(product.betaAIDetail);
    // The selected photo number is independent of the later enrichment request.
    // Update its baseline too, so our own fill is not mistaken for a manual edit.
    if(job.fill&&label.number&&(!job.baseline.enteredPartNumber||label.replaceAuto)){
      if(activeProductId===job.id)saveActiveProductDraft();
      const unchanged=(product.enteredPartNumber||'')===(job.baseline.enteredPartNumber||'')&&(product.betaComment||"")===(job.baseline.betaComment||"")&&JSON.stringify(product.photoNames||[])===JSON.stringify(job.baseline.photoNames||[])&&job.photos.every(photo=>state.localPhotosByName.get(photo.name)?.file===photo.file);
      if(unchanged&&!product.allegroOfferId&&!product.ovokoResult?.done&&!product.ovokoNativeStarted&&!(activeProductId===job.id&&document.activeElement===partNumber)){
        product.enteredPartNumber=label.number;product.betaAIApplied={...product.betaAIApplied,number:label.number};
        job.baseline.enteredPartNumber=label.number;job.ocrNumber=label.number;
        if(activeProductId===job.id)partNumber.value=label.number;
        renderProducts();schedule();await save();
      }
    }
    if(job.fill&&label.number&&label.partName&&product.enteredPartNumber===label.number&&label.partName.length+label.number.length<75){
      if(activeProductId===job.id)saveActiveProductDraft();
      const unchanged=(product.betaComment||'')===(job.baseline.betaComment||'')&&JSON.stringify(product.photoNames||[])===JSON.stringify(job.baseline.photoNames||[])&&job.photos.every(photo=>state.localPhotosByName.get(photo.name)?.file===photo.file);
      if(unchanged&&!(activeProductId===job.id&&document.activeElement===titleInput)){
        const title=[label.partName,label.number].join(' '),value=job.uppercase?title.toUpperCase():title;
        const result=window.BackgroundAI.safeApply(product,job.baseline,{title:value});
        if(result.appliedKeys.includes('title')){
          job.baseline.title=product.title;payload.context.current.title=product.title;job.ocrTitle=product.title;
          if(activeProductId===job.id)titleInput.value=product.title;
          renderProducts();schedule();await save();
        }
      }
    }
    payload.context.current.partNumber=label.number;
    payload.context.labelNumbers=(label.numbers||[]).slice(0,64);
    payload.context.memory.styleExamples=await memory.loadStyle(false,controller.signal,job.baseline.categoryId);
    if(controller.signal.aborted)throw new DOMException("Anulowano","AbortError");
    const analyze=async input=>{
      if(!job.localFull)return analyzeJob(product,input);
      const labels=window.LabelOCR.selectionCandidates(product.betaLabelOCR||{});
      const result=await window.LocalDraftAI.run({payload:{...input,useWeb:true},labels},controller.signal);
      return {...result,model:'Moj komputer AI'};
    };
    const reviewPayload={...payload,review:true};
    const resumeReview=product.betaAIJob?.review===true&&product.betaAIJob.expires>Date.now()&&product.betaAIJob.inputKey===JSON.stringify(reviewPayload);
    let data=await analyze(resumeReview?reviewPayload:payload);
    label=await acceptResearchedNumber(product,job,data,label,payload);
    const unresolved=(!data.proposal.title&&!data.proposal.partName)||(payload.useWeb&&label.numbers?.length&&!data.proposal.partNumber&&!label.number&&!job.baseline.enteredPartNumber);
    if(!job.localFull&&unresolved&&(label.number||label.numbers?.length||job.baseline.betaComment?.trim())&&data.model!==fieldReviewModel&&!resumeReview&&!product.betaAIReviewUsed){
      product.betaAIReviewUsed=true;schedule();
      try{data=mergeAnalysis(data,await analyzeJob(product,reviewPayload));}
      catch(error){if(error.name==="AbortError"||product.betaAIJob?.review)throw error;data.proposal.warnings=[...(data.proposal.warnings||[]),"Mocniejsza analiza niedostepna; zachowano wynik pierwszej."];}
    }
    label=await acceptResearchedNumber(product,job,data,label,payload);
    const phrase=data.proposal.title||data.proposal.partName;
    const manualCategory=job.baseline.categorySelection?.mode==="manual";
    if(phrase && job.connected && (!job.baseline.categoryId || !manualCategory)){
      try{
        const matching=job.localFull?await window.LocalListingCategories.find(data.proposal,apiRequest,controller.signal).then(result=>({matchingCategories:result.categories})):
          await apiRequest(`/api/matching-categories?name=${encodeURIComponent(phrase)}`,{signal:controller.signal});
        const categories=(matching.matchingCategories||[]).filter(category=>/^\d+$/.test(category.id));
        if(categories.length){
          const category=categories[0];
          let definitions;
          try{definitions=await apiRequest(`/api/category-parameters/${encodeURIComponent(category.id)}`,{signal:controller.signal});}
          catch(error){
            if(!job.localFull||error.name==='AbortError')throw error;
            definitions={parameters:[]};data.proposal.warnings=[...(data.proposal.warnings||[]),'Kategoria znaleziona, ale nie odczytano parametrow: '+String(error.message).slice(0,250)];
          }
          job.categories=categories;job.parameters=definitions.parameters||[];
          const changed=payload.context.categoryId!==category.id;
          payload.context.categoryId=category.id;payload.context.categories=categories;
          payload.context.parameters=job.parameters.slice(0,80).map(p=>({id:p.id,name:p.name,type:p.type,multiple:p.restrictions?.multipleChoices===true,dictionary:p.dictionary?.slice(0,300)}));
          payload.context.fixedRules.lockedParameterIds=job.parameters.filter(p=>isCatalogNumberParameter(normalizeText(p.name))).map(p=>p.id);
          if(changed){
            payload.context.memory.styleExamples=await memory.loadStyle(false,controller.signal,category.id);
            try{data=mergeAnalysis(data,await analyze(payload));}
            catch(error){if(!job.localFull||error.name==='AbortError'||error.stopQueue)throw error;data.proposal.warnings=[...(data.proposal.warnings||[]),'Nie ponowiono opisu po dopasowaniu kategorii. Zachowano pierwsza analize i znaleziona kategorie: '+String(error.message).slice(0,250)];}
          }
          data.proposal.categoryId=category.id;
        }else{data.proposal.categoryId=null;data.proposal.warnings=[...(data.proposal.warnings||[]),"Nie potwierdzono kategorii. Wybierz ja recznie."];}
      }catch(error){if(error.name==="AbortError"||error.stopQueue)throw error;data.proposal.warnings=[...(data.proposal.warnings||[]),"Nie odczytano kategorii lub parametrow. "+String(error.message).slice(0,250)];}
    }
    if(label.warning)data.proposal.warnings=[...(data.proposal.warnings||[]),label.warning];
    if(job.ocrNumber)data.proposal.partNumber=job.ocrNumber;
    else if(!data.proposal.partNumber&&label.number&&!job.baseline.enteredPartNumber)data.proposal.partNumber=label.number;
    if(controller.signal.aborted)throw new DOMException("Anulowano","AbortError");
    if(activeProductId===job.id)saveActiveProductDraft();
    if(!state.products.includes(product) || product.allegroOfferId || product.ovokoResult?.done || product.ovokoNativeStarted)return;
    const inputsChanged=(product.betaComment||"")!==(job.baseline.betaComment||"") || (product.enteredPartNumber||"")!==(job.baseline.enteredPartNumber||"") || JSON.stringify(product.photoNames||[])!==JSON.stringify(job.baseline.photoNames||[]) || job.photos.some(photo=>state.localPhotosByName.get(photo.name)?.file!==photo.file);
    if(inputsChanged){product.betaAIResult="AI: dane zmienione - uruchom ponownie.";product.betaAIDetail="Zmieniono komentarz, numer lub zdjecia w trakcie analizy. Nie zastosowano nieaktualnego wyniku.";return;}
    product.betaAIProposal=data.proposal;product.betaAIProposalComment=product.betaComment;product.betaAIEvidence=data.proposal.evidence||[];product.betaAIModel=data.model||"";
    if(job.localFull)product.betaAIResearch={at:new Date().toISOString(),rulesVersion:data.proposal.rulesVersion,referenceSelection:data.proposal.referenceSelection,vehicleLookup:data.vehicleLookup,catalog:data.catalog?.status,web:data.web?.status,sources:[...(data.catalog?.sources||[]),...(data.web?.sources||[])].slice(0,8).map(source=>({id:source.id,number:source.number,title:source.title,url:source.url,excerpt:source.excerpt||''}))};
    const editingHere=activeProductId===job.id&&document.activeElement?.matches("input,textarea,select,[contenteditable=true]");
    let applied=[],currentFormUpdated=false,ovokoCategoryWarning='';
    if(job.fill && !editingHere){
      const categories=job.categories.map(category=>({...category,parameters:category.id===payload.context.categoryId?job.parameters:[]}));
      const buildDescription=job.localFull?(body,vehicle)=>{
        const heading=[data.proposal.partName,data.proposal.partNumber].filter(Boolean).join(' ');
        const first=body.split('\n')[0],bold=first==='**'+heading+'**';
        return window.BetaMemory.descriptionLayout(heading&&(first===heading||bold)?body.replace(/^[^\n]+(?:\n\n|$)/,(bold?'**{{TYTUL}}**':'{{TYTUL}}')+'\n\n'):body,vehicle);
      }:window.BetaMemory.descriptionLayout;
      const result=window.BackgroundAI.safeApply(product,job.baseline,data.proposal,{categories,vehicles:job.vehicles,parameterCategoryId:payload.context.categoryId,parameters:job.parameters,isCatalogNumberParameter,buildDescription,replaceAutomaticNumber:job.localFull&&job.replaceAutomaticNumber});
      applied=result.appliedKeys;
      if(applied.includes("categoryId"))product.categorySelection={mode:"auto",query:phrase};
      if(applied.includes("title") && !data.proposal.title){const vehicle=job.vehicles.find(item=>item.id===product.selectedVehicleId);if(vehicle?.short)product.title=[product.title,vehicle.short].join(" ");}
      if((applied.includes("title")||applied.includes("enteredPartNumber"))&&product.enteredPartNumber){const compact=value=>String(value||"").toUpperCase().replace(/[^A-Z0-9]/g,"");if(!compact(product.title).includes(compact(product.enteredPartNumber)))product.title=[product.title,product.enteredPartNumber].filter(Boolean).join(" ");}
      if(applied.includes("title")&&job.uppercase)product.title=product.title.toUpperCase();
      if(applied.includes("title"))product.betaAIApplied={...product.betaAIApplied,title:product.title};
      for(const definition of job.parameters){const name=normalizeText(definition.name);if(!isCatalogNumberParameter(name))continue;const value=isOriginalCatalogNumberParameter(name)?product.enteredPartNumber||"":window.CatalogNumberOptions.value(product.enteredPartNumber||"",product.title||"");if(value!==null)product.parameterValues={...product.parameterValues,[definition.id]:value};}
      window.CatalogNumberOptions?.capture(product,job.parameters);
      product.description=buildProductDescriptionForPublish(product,[]);
      if(applied.length&&activeProductId===job.id){originalEdit(job.id);sync();currentFormUpdated=true;}
      if(window.ListingOvoko?.suggestCategory){
        const categoryResult=await window.ListingOvoko.suggestCategory(product,{expectedTitle:product.title,signal:controller.signal});
        if(categoryResult.applied)applied.push('ovokoCategoryId');
        else if(categoryResult.reason==='error'||categoryResult.reason==='no-match')ovokoCategoryWarning='Nie potwierdzono kategorii Ovoko. Wybierz ja recznie lub ponow dopasowanie.';
      }
    }
    product.betaAIResult=applied.length?"AI: uzupelniono pola - sprawdz wynik.":"AI: propozycje gotowe w Opcjach AI.";
    product.betaAIDetail="Gotowe. Sprawdz numer, stan i propozycje w Opcjach AI. Niczego nie wystawiono."+(ovokoCategoryWarning?' '+ovokoCategoryWarning:'');
    if(ovokoCategoryWarning)product.betaAIResult=applied.length?'AI: uzupelniono pola; sprawdz kategorie Ovoko.':'AI: nie uzupelniono pol; sprawdz wynik w Opcjach AI.';
    if(job.localFull){
      product.betaAIDetail+=' Lokalny model: sprawdz OEM i zastosowanie; bez potwierdzenia katalogowego i bez OpenAI.';
      if(data.incomplete){product.betaAIResult='AI: wynik czesciowy - nie rozpoznano nazwy lub opisu.';product.betaAIDetail+=' Nie uznano ogolnego stanu czesci za jej nazwe. Sprawdz dostepnosc zrodel internetowych w ostrzezeniach.';}
    }
    else if(product.betaNumberNeedsOEMReview){product.betaAIResult='AI: brak potwierdzonego OEM - sprawdz odczyt.';product.betaAIDetail+=' Numer OEM nie zostal potwierdzony. Nie zastepowano go innym oznaczeniem.';}
    if(activeProductId===job.id){
      if(applied.length&&!currentFormUpdated&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')){originalEdit(job.id);sync();}
      proposal={id:job.id,values:data.proposal};showProposal();status(job.localFull&&data.incomplete?'AI: wynik czesciowy. Sprawdz Szczegoly AI.':"AI: gotowe. Sprawdz wynik.");
    }
  }
  async function pumpBackgroundAI() {
    if(backgroundPumping)return;
    backgroundPumping=true;
    try{
      while(backgroundQueue.length){
        backgroundJob=backgroundQueue.shift();controller=new AbortController();sync();
        try{await runBackgroundAI(backgroundJob);}
        catch(error){
          const product=state.products.find(item=>item.id===backgroundJob.id);
          if(product){
            recordAIError(product,error);
            product.betaAIResult=error.name==='AbortError'?'AI: przerwano oczekiwanie.':'AI: blad - otworz Szczegoly AI.';
            if(error.stopQueue){
              product.betaAIResult=error.localAI?'AI: wstrzymano - komputer lokalny niedostepny.':'AI: wstrzymano - sprawdz dostep lub budzet API.';
              pauseAIQueue(product.betaAIDetail);
            }
            if(error.name!=='AbortError'&&backgroundJob.ocrNumber&&product.enteredPartNumber===backgroundJob.ocrNumber){
              product.betaAIResult=backgroundJob.ocrTitle?'AI: OEM i tytul zapisane; blad dalszej analizy.':'AI: OEM zapisany; blad dalszej analizy.';
              product.betaAIDetail+=` Numer z etykiety ${backgroundJob.ocrNumber} zostal zapisany i nie zostal cofniety. Blad dotyczy dalszej analizy aukcji.`;
            }
          }
        }
        finally{
          if(photoAhead?.job===backgroundJob){photoAhead.controller.abort();await photoAhead.promise;photoAhead=null;}
          backgroundJob=null;controller=null;renderProducts();schedule();await save();await window.BetaShared?.save();
        }
      }
    }finally{
      if(photoAhead){photoAhead.controller.abort();await photoAhead.promise;photoAhead=null;}
      backgroundPumping=false;renderProducts();status(current()?.betaAIResult||"");statusDetails.textContent=current()?.betaAIDetail||"";schedule();
    }
  }
  function startPhotoAhead(){
    if(photoAhead||controller?.signal.aborted)return;
    const job=backgroundQueue[0];
    if(!job||job.photoProvider!=='local'||!job.imagesAllowed||!job.photos.length)return;
    const product=state.products.find(item=>item.id===job.id);
    if(!product||product.allegroOfferId||product.ovokoNativeStarted||product.ovokoResult?.done||publishingProducts.has(job.id))return;
    const task={job,controller:new AbortController(),promise:null};photoAhead=task;
    product.betaAIResult='AI: odczyt zdjec w tle...';renderProducts();
    task.promise=checkLabel(product,{...job,ocrSignal:task.controller.signal}).then(label=>{
      if(!task.controller.signal.aborted){product.betaAIResult='AI: zdjecia gotowe - czeka na opis.';renderProducts();}
      return {label};
    }).catch(error=>({error}));
  }
  el("betaSuggest").onclick = () => window.BetaRelease||localFullSelected() ? enqueueBackgroundAI() : void process(false);
  function cancelAI() {
    if(batch)batch.stop=true;
    for(const job of backgroundQueue){const product=state.products.find(item=>item.id===job.id);if(product)product.betaAIResult="AI: anulowano kolejke.";}
    backgroundQueue.length=0;photoAhead?.controller.abort();controller?.abort();renderProducts();schedule();
  }
  el("betaCancelAI").onclick = cancelAI;
  document.addEventListener("wystawiacz-ai-details-open",async()=>{
    const product=current(),data=product?.betaLabelOCR;
    if(!data?.numbers?.length)return;
    const sources=(data.photos||[]).map(photo=>({...photo,file:state.localPhotosByName.get(photo.photoName)?.file}));
    try{
      for(const source of sources)if(!source.file||await window.LabelOCR.fingerprint(source.file)!==source.fingerprint){ocrResult.hidden=true;statusDetails.textContent="Zdjecia zmienily sie od odczytu. Uruchom AI ponownie; nie pokazujemy starych numerow jako odczytu nowych zdjec.";return;}
    }catch{ocrResult.hidden=true;return;}
    if(current()?.id!==product.id||product.betaLabelOCR!==data)return;
    window.LabelOCR.show(ocrResult,data,{
      photos:data.photos,
      photoFor:item=>{const photo=state.localPhotosByName.get(item.photoName);return photo?{name:item.photoName,url:photo.url}:null;},
      get currentNumber(){return partNumber.value;},
      valid:()=>current()?.id===product.id&&sources.every(source=>state.localPhotosByName.get(source.photoName)?.file===source.file)&&!queuedAI(product.id)&&writable(),
      apply:async(number,enrich,item)=>{
        if(item?.photoName){previewPhotoName=item.photoName;renderPhotos();}
        partNumber.value=number;partNumber.dispatchEvent(new Event("input",{bubbles:true}));
        clearProposal();saveActiveProductDraft();schedule();sync();if(enrich)enqueueBackgroundAI();
      }
    });
  });
  async function fillSelected(options={}) {
    const recheck=options.recheck===true;
    if(window.BetaRelease||localFullSelected()){
      if(!writable()||!aiAvailable)return;
      if(!localFullSelected()&&!el("betaConsent").checked){status("Zaznacz zgode w Opcjach AI.",true);document.dispatchEvent(new Event("wystawiacz-ai-options"));return;}
      if(activeProductId)saveActiveProductDraft();
      const selected=state.products.filter(product=>selectedProductIds.has(product.id));
      if(recheck&&(!selected.length||!confirm('Sprawdzic ponownie zaznaczone aukcje, takze juz uzupelnione? AI moze poprawic puste i automatyczne pola. Reczne zmiany i wystawione aukcje pozostana chronione. Niczego nie publikujemy.')))return;
      let imagesAllowed=window.BetaStorage.getItem(photoConsentKey())==="true";
      if(!imagesAllowed&&selected.some(product=>product.photoNames?.some(name=>state.localPhotosByName.get(name)?.file))){imagesAllowed=confirm(photoConsentMessage());if(imagesAllowed)window.BetaStorage.setItem(photoConsentKey(),"true");}
      let done=0,skipped=0,added=0;
      for(const product of selected){
        if(product.allegroOfferId||product.ovokoResult?.done||product.ovokoNativeStarted||publishingProducts.has(product.id)||queuedAI(product.id)){skipped++;continue;}
        const unverifiedAuto=product.betaNumberChoice&&product.betaNumberChoice.verifiedOEM!==true&&product.betaAIApplied?.number===product.enteredPartNumber;
        if(!recheck&&!product.betaNumberNeedsOEMReview&&!unverifiedAuto&&product.betaAIProposal&&product.betaAIProposalComment===product.betaComment&&!product.betaAIJob&&/gotowe|uzupelniono/.test(product.betaAIResult||"")&&!/^Czesc \d+/i.test(product.title||"")){done++;continue;}
        if(!product.betaComment?.trim()&&!product.enteredPartNumber&&!product.photoNames?.some(name=>state.localPhotosByName.get(name)?.file)){skipped++;continue;}
        const before=backgroundQueue.length;enqueueBackgroundAI(product,{defer:true,imagesAllowed});if(backgroundQueue.length>before)added++;else skipped++;
      }
      if(el("betaBatchStatus"))el("betaBatchStatus").textContent=`${recheck?'Ponowne sprawdzenie. ':''}Dodano do kolejki: ${added}. Gotowe pominiete: ${done}. Pozostale pominiete: ${skipped}. Mozesz pracowac dalej.`;
      renderProducts();schedule();void pumpBackgroundAI();return;
    }
    if (!writable() || !aiAvailable || backgroundPumping) return;
    if(!el("betaConsent").checked){document.dispatchEvent(new Event("wystawiacz-ai-options"));status("Zaznacz zgode w Opcjach AI, potem uruchom uzupelnianie zaznaczonych.",true);return;}
    const ids=state.products.filter(p=>selectedProductIds.has(p.id)).map(p=>p.id);if(!ids.length)return;
    if(activeProductId)saveActiveProductDraft();
    const originalId=activeProductId,draft=originalId?null:getFormProduct(crypto.randomUUID()),job={stop:false};batch=job;window.BetaAIBatchRunning=true;sync();
    let done=0,failed=0,skipped=0,published=0;
    const report=message=>{if(el("betaBatchStatus"))el("betaBatchStatus").textContent=message;};
    try {
      for(const [index,id] of ids.entries()){
        if(job.stop)break;
        const product=state.products.find(p=>p.id===id);if(!product)continue;
        if(product.allegroOfferId||product.publishStatus==="WYSTAWIONO"||publishingProducts.has(id)){product.betaAIResult="AI: pominieto - aukcja juz wystawiona.";published++;renderProducts();continue;}
        if(!product.betaComment?.trim()&&!product.enteredPartNumber&&!product.photoNames?.some(name=>state.localPhotosByName.get(name)?.file)){product.betaAIResult="AI: pominieto - brak komentarza, numeru i zdjec.";skipped++;renderProducts();continue;}
        report(`Uzupelnianie ${index+1}/${ids.length}...`);
        originalEdit(id);sync();
        const ok=await process(false,job);
        clearTimeout(categoryLookupTimer);
        await Promise.all([...categoryLoads]);
        if(ok)done++;else if(!job.stop)failed++;
        saveActiveProductDraft();schedule();
      }
    } catch(error){failed++;status(error.message,true);}
    finally {
      try {
        if(originalId&&state.products.some(p=>p.id===originalId)){originalEdit(originalId);sync();}
        else if(draft){state.products.push(draft);try{originalEdit(draft.id);}finally{state.products=state.products.filter(p=>p.id!==draft.id);activeProductId="";addButton.textContent="Dodaj do listy";}}
      } finally { batch=null;window.BetaAIBatchRunning=false;renderProducts();schedule(); }
      report(`${job.stop?"Przerwano. ":"Zakonczono. "}Gotowe: ${done}; bledy: ${failed}; bez komentarza: ${skipped}.${published?` Wystawione pominiete: ${published}.`:""}`);
    }
  }
  function proposalFields(values) {
    const name = [values.partName, values.side].filter(Boolean).join(" ");
    return [
      { id: "title", label: "Tytul aukcji", value: values.title||name, current: titleInput.value, empty: window.BackgroundAI.generatedTitle({...current(),title:titleInput.value,enteredPartNumber:partNumber.value}) },
      { id: "number", label: "Numer czesci", value: values.partNumber, current: partNumber.value, empty: !partNumber.value.trim() },
      { id: "price", label: "Twoja cena PLN", value: values.pricePLN, current: priceInput.value, empty: !priceInput.value.trim() },
      { id: "notes", label: "Opis czesci", value: values.description||values.conditionNotes, current: state.descriptionText, empty: !state.descriptionText.trim()||state.descriptionText.trim()==="{{TYTUL}}\n\nCzesc uzywana. Stan do sprawdzenia.\n\n{{AUTO}}"||current()?.betaAIApplied?.description===state.descriptionText },
      { id: "vehicle", label: "Samochod z Twojej listy", value: state.vehicles.find(v=>v.id===values.vehicleId)?.full, current: getSelectedVehicle()?.full, empty: !state.selectedVehicleId },
      { id: "category", label: "Kategoria Allegro", value: [...categoryInput.options].find(o=>o.value===values.categoryId)?.textContent, current:state.categoryId, empty:!state.categoryId },
      { id: "location", label: "Lokalizacja magazynowa (notatka)", value: values.location, current: current()?.betaLocation || "", empty: !current()?.betaLocation }
    ].concat((values.parameters||[]).flatMap(p=>{const definition=state.requiredParameters.find(d=>d.id===p.id);if(!definition||isCatalogNumberParameter(normalizeText(definition.name)))return[];const current=state.parameterValues[p.id];return[{id:`parameter:${p.id}`,label:definition.name,value:(p.valueIds?.length?p.valueIds.map(id=>definition.dictionary?.find(d=>d.id===id)?.value||id):p.values).join(", "),current,empty:!current||Array.isArray(current)&&!current.length}];})).filter(field => typeof field.value === "string" && field.value.trim());
  }
  function showProposal() {
    const box = el("betaProposal"); box.replaceChildren(); box.hidden = false;
    for (const field of proposalFields(proposal.values)) {
      const label = document.createElement("label"), checkbox = document.createElement("input"), text = document.createElement("span");
      checkbox.type = "checkbox"; checkbox.dataset.betaField = field.id; checkbox.checked = field.empty;
      text.textContent = `${field.label}: ${field.value}${field.empty ? "" : " (pole juz ma wartosc - zaznacz tylko jesli chcesz zastapic)"}`;
      label.append(checkbox, text); box.append(label);
    }
    const warning = document.createElement("p"); warning.textContent = ["Numer i stan czesci wymagaja Twojego sprawdzenia.", ...(proposal.values.warnings || [])].join("\n"); box.append(warning);
    for(const question of proposal.values.questions||[]){const text=document.createElement("p");text.textContent=`Do wyjasnienia: ${question}`;box.append(text);}
    for(const suggestion of proposal.values.memorySuggestions||[]){if(memory.has(suggestion))continue;const row=document.createElement("p"),button=document.createElement("button");row.textContent=`Ustalenie: ${suggestion.text} `;button.type="button";button.textContent=suggestion.scope==="today"?"Zapamietaj na dzis":"Zapamietaj na stale";button.onclick=()=>{if(memory.remember(suggestion)){button.disabled=true;button.textContent="Zapamietano";status("Zapisano ustalenie. Kolejna analiza uwzgledni je takze przy innych czesciach.");}};row.append(button);box.append(row);}
    const evidence=document.createElement("details"),heading=document.createElement("summary");heading.textContent="Dlaczego AI tak uzupelnilo / zrodla";evidence.append(heading);
    for(const item of proposal.values.evidence||[]){const row=document.createElement("p");row.textContent=`${item.field} (${item.source}): ${item.detail} `;if(item.source==="web"&&item.url){try{const url=new URL(item.url);if(url.protocol==="https:"&&!url.username&&!url.password){const link=document.createElement("a");link.href=url.href;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Zrodlo";row.append(link);}}catch{}}evidence.append(row);}box.append(evidence);
    const apply = document.createElement("button"); apply.type = "button"; apply.textContent = "Zastosuj zaznaczone propozycje"; apply.onclick = applyProposal; box.append(apply);
  }
  function applyProposal(automatic=false) {
    automatic=automatic===true;
    if (!proposal || proposal.id !== activeProductId || !ready || recording || qrControl?.busy || !automatic&&!writable()) return;
    const chosen = new Set([...el("betaProposal").querySelectorAll("input:checked")].map(input => input.dataset.betaField));
    const fields = proposalFields(proposal.values).filter(field => chosen.has(field.id)&&(!automatic||field.empty));
    if(automatic){chosen.clear();fields.forEach(field=>chosen.add(field.id));}
    if (!fields.length) { status("Zaznacz pola do uzupelnienia.", true); return; }
    if (!automatic&&fields.some(field => !field.empty) && !confirm("Zastapic zaznaczone, juz wypelnione pola propozycjami AI?")) return;
    const values = proposal.values, product = current();
    if (chosen.has("title")) { titleInput.value = values.title||[[values.partName, values.side].filter(Boolean).join(" "), state.vehicles.find(v=>v.id===values.vehicleId)?.short].filter(Boolean).join(" "); state.appendedPartNumber = ""; titleInput.dispatchEvent(new Event("input", { bubbles: true })); }
    if (chosen.has("number")) { partNumber.value = values.partNumber; partNumber.dispatchEvent(new Event("input", { bubbles: true })); }
    else if (chosen.has("title")) appendPartNumberToTitle();
    if (chosen.has("price")) priceInput.value = values.pricePLN.replace(",", ".");
    if (chosen.has("notes")) {
      const confirmedVehicle=values.vehicleId&&(chosen.has("vehicle")||getSelectedVehicle()?.id===values.vehicleId)&&state.vehicles.some(v=>v.id===values.vehicleId);
      descriptionTextInput.value = window.BetaMemory.descriptionLayout(values.description||values.conditionNotes,confirmedVehicle);
      state.descriptionFullLayout = true; descriptionTextInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if(chosen.has("vehicle")&&state.vehicles.some(v=>v.id===values.vehicleId))useVehicle(values.vehicleId);
    if(chosen.has("title")&&values.title){titleInput.value=values.title;state.appendedPartNumber="";const compact=value=>value.toUpperCase().replace(/[^A-Z0-9]/g,"");if(partNumber.value&&!compact(titleInput.value).includes(compact(partNumber.value)))appendPartNumberToTitle();else state.appendedPartNumber=partNumber.value;titleInput.dispatchEvent(new Event("input",{bubbles:true}));}
    const categoryChanged=chosen.has("category")&&state.categoryId!==values.categoryId;
    if(categoryChanged){categoryInput.value=values.categoryId;categoryInput.dispatchEvent(new Event("change",{bubbles:true}));categoryLocked=false;categorySelection={mode:"auto",query:titleInput.value.trim()};}
    if(!categoryChanged)for(const p of values.parameters||[])if(chosen.has(`parameter:${p.id}`)&&state.requiredParameters.some(d=>d.id===p.id)){const definition=state.requiredParameters.find(d=>d.id===p.id);if(isCatalogNumberParameter(normalizeText(definition.name)))continue;const items=definition.type==="dictionary"?p.valueIds:p.values;if(items?.length)state.parameterValues[p.id]=definition.restrictions?.multipleChoices?items:items[0];}
    // Catalog format and seller suffix are program rules, never model suggestions.
    for(const definition of state.requiredParameters){const name=normalizeText(definition.name);if(!isCatalogNumberParameter(name))continue;const value=isOriginalCatalogNumberParameter(name)?partNumber.value.trim():window.CatalogNumberOptions.value(partNumber.value,titleInput.value);if(value!==null)state.parameterValues[definition.id]=value;}
    renderRequiredParameters();
    if (chosen.has("location")) product.betaLocation = values.location;
    product.betaAIApplied={...product.betaAIApplied,...(chosen.has("number")?{number:partNumber.value}:{}),...(chosen.has("title")?{title:titleInput.value}:{}),...(chosen.has("notes")?{description:state.descriptionText}:{})};
    saveActiveProductDraft(); updateSummary(); if(automatic)showProposal();else clearProposal(); schedule(); status("Uzupelniono zaznaczone pola. Sprawdz tytul, numer i opis. Niczego nie wystawiono.");
  }
  function schedule() { dirty = true; if (!ready) return; clearTimeout(timer); timer = setTimeout(() => void save(), 900); }
  async function openDb() {
    if (!window.BetaOwner) throw new Error("Otworz bete przez panel konta.");
    const ref=window.BetaActiveSession;
    const phone=ref?ref.captureId||"":window.BetaStorage.getItem("active-phone-workspace");window.BetaPhoneWorkspace=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(phone||"")?phone:"";
    el("betaManualWorkspace").hidden=!window.BetaPhoneWorkspace;
    const prefix = window.BetaDatabasePrefix || "wystawiacz-beta";
    let name=window.BetaPhoneWorkspace?`${prefix}-phone-v1-${window.BetaOwner}-${window.BetaPhoneWorkspace}`:ref?`${prefix}-session-v1-${window.BetaOwner}-${ref.id}`:`${prefix}-v1-${window.BetaOwner}`;
    const cached=ref&&window.BetaStorage.getItem(`session-cache:${ref.id}`);
    const ownSessionDb=new RegExp(`^${prefix}-(?:phone|session)-v1-${window.BetaOwner}-[a-f\\d-]{36}$`,'i');
    if(cached&&(cached===`${prefix}-v1-${window.BetaOwner}`||ownSessionDb.test(cached)))name=cached;
    if(ref&&window.BetaStorage.getItem(`session-record:${ref.id}`)===`current:${ref.id}`)sessionRecordKey=`current:${ref.id}`;
    return new Promise((resolve, reject) => { const req = indexedDB.open(name, 1); req.onupgradeneeded = () => { for (const name of ["session", "photos", "audio"]) req.result.createObjectStore(name); }; req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
  }
  async function openSession(ref){
    const valid=value=>/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value||"");
    if(!window.BetaRelease||!valid(ref?.id)||!valid(ref.workspaceId)||ref.captureId&&!valid(ref.captureId))throw Error("Nieprawidlowa sesja.");
    if(rolling||recording||pending||batch||backgroundPumping||saving||batchPublishing||publishingProducts.size||qrControl?.busy)throw Error("Najpierw zakoncz biezaca operacje.");
    if(ready){await save();if(dirty)throw Error("Nie potwierdzono lokalnej kopii. Nie zmieniono sesji.");await window.BetaShared?.flush();}
    if(window.BetaActiveSession?.id===ref.id&&ready){await window.BetaMobile?.refreshActive(true);return false;}
    // Each session keeps its own database. Previous databases and their original photos stay intact.
    if(!window.BetaActiveSession&&ref.workspaceId===window.BetaStorage.getItem("shared-manual-session-id"))window.BetaStorage.setItem(`session-cache:${ref.id}`,db.name);
    window.BetaStorage.setItem("active-session-ref",JSON.stringify(ref));
    window.BetaStorage.setItem("active-phone-workspace",ref.captureId||"");
    window.BetaStorage.setItem("workflow-mode",ref.captureId?"phone":"assistant");
    clearTimeout(timer);dirty=false;location.reload();return true;
  }
  async function changeWorkspace(phone){
    if(window.BetaRelease&&phone)return openSession({id:phone,captureId:phone,workspaceId:await window.SharedListingSessions.phoneId(phone),name:document.getElementById("betaMobileSession")?.selectedOptions?.[0]?.textContent||"Sesja",format:"wystawiacz-beta-session"});
    if(!db||recording||pending||batch||backgroundPumping||saving||qrControl?.busy)throw Error("Poczekaj na zakonczenie biezacej operacji.");
    if(phone&&!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(phone))throw Error("Wybierz sesje telefonu z listy.");
    if(phone===window.BetaPhoneWorkspace&&ready)return false;
    // Save an active workspace, but never restore or overwrite an unopened manual list.
    if(ready){await save();if(dirty)throw Error("Nie potwierdzono zapisu biezacej listy. Nie przelaczono sesji.");}
    window.BetaStorage.removeItem("active-session-ref");window.BetaStorage.setItem("active-phone-workspace",phone||"");window.BetaStorage.setItem("restore-manual-once",phone?"":"true");window.BetaStorage.setItem("workflow-mode",phone?"phone":"standard");clearTimeout(timer);dirty=false;location.reload();return true;
  }
  el("betaManualWorkspace").onclick=()=>void changeWorkspace("").catch(error=>storageStatus(error.message,true));
  async function continueSession(draft=null){
    if(!window.BetaRelease||!ready||rolling)return false;
    rolling=true;rollPhase='waiting';clearTimeout(timer);sync();
    let checkpoint,storageBefore,createdKey;
    function restorePhotoCache(){
      for(const photo of state.localPhotosByName.values())if(photo.url)URL.revokeObjectURL(photo.url);
      state.localPhotosByName=new Map(checkpoint.photos.map(([name,photo])=>[name,{...photo,url:URL.createObjectURL(photo.file)}]));
      renderPhotos();renderProducts();
    }
    try{
      const until=Date.now()+120000;
      while(recording||pending||batch||batchPublishing||publishingProducts.size||backgroundPumping||saving||qrControl?.busy||categoryLoads.size){if(Date.now()>until)throw Error('Najpierw zakoncz operacje w tle. Dotychczasowa sesja pozostala bez zmian.');await new Promise(resolve=>setTimeout(resolve,100));}
      rollPhase='old';
      if(!await save(rolloverSaveToken))throw Error('Nie zapisano poprzedniej sesji. Nie otwarto kolejnej czesci.');
      if(!window.BetaShared||!await window.BetaShared.flush())throw Error('Nie potwierdzono serwerowego zapisu poprzedniej sesji. Popraw polaczenie i ponow kontynuacje.');
      // Cloud merging may have updated the old list. Persist that final old snapshot too.
      if(!await save(rolloverSaveToken))throw Error('Nie zapisano scalonej poprzedniej sesji.');
      const previous=JSON.parse(JSON.stringify(window.BetaSession.snapshot())),id=crypto.randomUUID();
      checkpoint={payload:previous,ref:window.BetaActiveSession,phone:window.BetaPhoneWorkspace,key:sessionRecordKey,sharedPhotoCache,lastId,photos:[...state.localPhotosByName].map(([name,photo])=>[name,{...photo}])};
      rollPhase='transition';
      const name=window.SessionSeries.nextName(previous.name),ref={id,workspaceId:id,name,new:true,format:'wystawiacz-beta-session'};
      const payload={...previous,name,products:[],activeProductId:'',draft,unifiedSession:ref};
      delete payload.phoneSessionId;delete payload.legacySessionId;
      const key=`current:${id}`;
      // The candidate is durable before active pointers change; old records are never deleted.
      await new Promise((resolve,reject)=>{const tx=db.transaction('session','readwrite');tx.objectStore('session').put({savedAt:Date.now(),payload},key);tx.objectStore('session').put(true,'shared-photo-cache');tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('Nie zapisano kolejnej czesci.'));});
      createdKey=key;
      const previousId=window.BetaActiveSession?.id||window.BetaPhoneWorkspace||window.BetaStorage.getItem('shared-manual-session-id');
      const storageKeys=['active-session-ref','active-phone-workspace',`session-cache:${id}`,`session-record:${id}`,...(previousId?[`session-cache:${previousId}`,`session-record:${previousId}`]:[])];
      storageBefore=new Map(storageKeys.map(key=>[key,window.BetaStorage.getItem(key)]));
      await window.BetaSession.restore(payload);
      // Restoring rotations must not replace the old session's cached image bytes.
      restorePhotoCache();
      if(draft){const temporary={...draft,id:crypto.randomUUID()};state.products.push(temporary);try{originalEdit(temporary.id);}finally{state.products.pop();activeProductId='';}}
      if(previousId){window.BetaStorage.setItem(`session-cache:${previousId}`,db.name);if(sessionRecordKey!=='current')window.BetaStorage.setItem(`session-record:${previousId}`,sessionRecordKey);}
      window.BetaStorage.setItem(`session-cache:${id}`,db.name);window.BetaStorage.setItem(`session-record:${id}`,key);
      window.BetaStorage.setItem('active-session-ref',JSON.stringify(ref));window.BetaStorage.setItem('active-phone-workspace','');
      sessionRecordKey=key;sharedPhotoCache=true;window.BetaActiveSession=ref;window.BetaPhoneWorkspace='';
      lastId='';
      rollPhase='new';
      if(!await save(rolloverSaveToken))throw Error('Nie potwierdzono lokalnego zapisu kolejnej czesci.');
      await window.BetaShared.save();
      storageStatus(`Kontynuujesz: ${name}. Poprzednia sesja zostala zachowana.`);return true;
    }catch(error){
      rollPhase='transition';
      let rollbackFailed=false;
      if(checkpoint){
        sessionRecordKey=checkpoint.key;sharedPhotoCache=checkpoint.sharedPhotoCache;
        window.BetaActiveSession=checkpoint.ref;window.BetaPhoneWorkspace=checkpoint.phone;
        try{
          await originalRestore(checkpoint.payload);
          qrControl.restore(checkpoint.payload.betaSeparators);
          restorePhotoCache();reorderPhotos(checkpoint.payload.betaPhotoOrder||[]);
          if(checkpoint.payload.draft){const temporary={...checkpoint.payload.draft,id:crypto.randomUUID()};state.products.push(temporary);try{originalEdit(temporary.id);}finally{state.products.pop();}}
          activeProductId=checkpoint.payload.activeProductId||'';lastId=checkpoint.lastId;dirty=false;
        }catch{rollbackFailed=true;}
      }
      if(storageBefore)for(const [key,value] of storageBefore){
        try{if(window.BetaStorage.getItem(key)!==value){if(value==null)window.BetaStorage.removeItem(key);else window.BetaStorage.setItem(key,value);}}
        catch{rollbackFailed=true;}
      }
      if(createdKey&&!rollbackFailed)try{
        await new Promise((resolve,reject)=>{const tx=db.transaction('session','readwrite');tx.objectStore('session').delete(createdKey);tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('Blad odzyskiwania.'));});
      }catch{rollbackFailed=true;}
      if(rollbackFailed){ready=false;dirty=true;clearTimeout(timer);}
      storageStatus(error.message+(rollbackFailed?' Nie przywrocono calego stanu. Zapis zablokowany; odswiez strone bez usuwania danych.':''),true);return false;
    }
    finally{rolling=false;rollPhase='';sync();}
  }
  async function appendProducts(products){
    const remaining=[...products];
    while(remaining.length){
      if(window.BetaRelease&&state.products.length>=window.SessionSeries.limit){if(!await continueSession())throw Error('Nie otwarto kolejnej czesci. Pozostale grupy zdjec nadal sa w lokalnym folderze.');}
      const count=window.BetaRelease?window.SessionSeries.limit-state.products.length:remaining.length;
      const page=remaining.splice(0,count);state.products.push(...page);renderProducts();
      if(page[0])originalEdit(page[0].id);schedule();while(saving)await new Promise(resolve=>setTimeout(resolve,25));await save();
      if(dirty)throw Error('Nie zapisano podzialu. Zachowaj folder zdjec i lokalna kopie.');
    }
  }
  async function bootstrapSession(){
    const ref=window.BetaActiveSession;
    if(!ref)return;
    const token=await window.getWystawiaczToken();
    async function read(id,tool){
      const response=await fetch(`/api/workspace/${tool?"tool-session":"session"}?id=${encodeURIComponent(id)}`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:AbortSignal.timeout(30000)});
      if(response.status===404)return null;
      const value=await response.json();if(!response.ok)throw Error(value.message||"Nie odczytano sesji z serwera.");return value.payload;
    }
    let payload=await read(ref.workspaceId,true);
    if(!payload&&ref.legacyWorkspaceId)payload=await read(ref.legacyWorkspaceId,false);
    if(payload){
      payload={...payload,format:"wystawiacz-beta-session",unifiedSession:ref,...(ref.legacyWorkspaceId?{legacySessionId:ref.legacyWorkspaceId}:{})};
      ready=true;await window.BetaSession.restore(window.SessionSafety.validate(payload));
    }else if(!ref.captureId&&!ref.new)throw Error("Nie znaleziono zapisanej sesji na serwerze. Nie zmieniono innych zapisow.");
    ready=true;if(!payload&&ref.name)sessionNameInput.value=ref.name;
    window.BetaStorage.setItem(`session-cache:${ref.id}`,db.name);
  }
  function getAll(store) { return new Promise((resolve, reject) => { const request = db.transaction(store).objectStore(store).getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
  async function save(force) {
    if (!ready || !db || rolling&&(force!==rolloverSaveToken||!['old','new'].includes(rollPhase))) return false;
    dirty = true; if (saving || recording) return false;
    saving = true; dirty = false;
    try {
      const payload = window.BetaSession.snapshot();
      const photos = [...state.localPhotosByName.values()].filter(photo => persistedPhotos.get(photo.name) !== photo.file);
      const removedPhotos = [...persistedPhotos.keys()].filter(name => !state.localPhotosByName.has(name));
      const audio = [...recordings].filter(([id, blob]) => persistedAudio.get(id) !== blob);
      await new Promise((resolve, reject) => {
        const transaction = db.transaction(["session", "photos", "audio"], "readwrite");
        transaction.objectStore("session").put({ savedAt: Date.now(), payload }, sessionRecordKey);
        if(!sharedPhotoCache)for (const name of removedPhotos) transaction.objectStore("photos").delete(name);
        for (const photo of photos) transaction.objectStore("photos").put({ name: photo.name, file: photo.file, ...(photo.betaSeparatorBefore ? { betaSeparatorBefore: photo.betaSeparatorBefore } : {}) }, photo.name);
        for (const [id, blob] of audio) transaction.objectStore("audio").put({ id, blob }, id);
        transaction.oncomplete = resolve; transaction.onabort = transaction.onerror = () => reject(transaction.error || new Error("Blad zapisu"));
      });
      for (const photo of photos) persistedPhotos.set(photo.name, photo.file);
      for (const name of removedPhotos) persistedPhotos.delete(name);
      for (const [id, blob] of audio) persistedAudio.set(id, blob);
      storageStatus(`Zapisano bete lokalnie: ${new Date().toLocaleTimeString("pl-PL")}. Zdjecia i nagrania sa w pamieci tej przegladarki. Nie czysc danych witryny bez kopii.`);
      if(!rolling)void window.BetaShared?.save();
    } catch { dirty = true; storageStatus("Nie zapisano bety! Mozliwy brak miejsca lub blokada pamieci. Nie zamykaj karty: wyeksportuj sesje JSON i nagrania; zachowaj oryginalny folder zdjec.", true); }
    finally { saving = false; if (dirty && !recording && !rolling) { clearTimeout(timer); timer = setTimeout(() => void save(), 5000); } }
    return !dirty;
  }
  async function savePublication(id){
    if(!ready||!db||rolling||recording)return false;
    for(let attempt=0;attempt<4;attempt++){
      await save();
      const until=Date.now()+5000;while(saving&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,25));
      if(saving||!ready||rolling)return false;
      try{
        const row=await new Promise((resolve,reject)=>{const request=db.transaction('session').objectStore('session').get(sessionRecordKey);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
        const expected=window.BetaSession.snapshot().products.find(product=>product.id===id);
        const stored=row?.payload?.products.find(product=>product.id===id);
        // Edits to the next offer may remain dirty; the frozen queued offer must be durable.
        if(expected&&stored&&JSON.stringify(stored)===JSON.stringify(expected))return true;
      }catch{return false;}
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    return false;
  }
  el("betaSave").onclick = () => { if (writable()) void save(); };
  async function restoreSavedWorkspace(ask=true) {
    if (recording || pending || backgroundPumping || !existing || (ask&&!confirm("Przywrocic ostatni lokalny zapis bety? Obecny formularz bety zostanie zastapiony. Stabilny Wystawiacz nie jest zmieniany."))) return;
    try {
      const photos = await getAll("photos"), audio = await getAll("audio");
      for (const photo of photos) { state.localPhotosByName.set(photo.name, { ...photo, url: URL.createObjectURL(photo.file) }); persistedPhotos.set(photo.name, photo.file); }
      for (const record of audio) { recordings.set(record.id, record.blob); persistedAudio.set(record.id, record.blob); }
      ready = true; await window.BetaSession.restore(existing.payload);
      if (existing.payload.activeProductId && state.products.some(product => product.id === existing.payload.activeProductId)) editProduct(existing.payload.activeProductId);
      el("betaRestore").hidden = true; lastId = ""; sync(); storageStatus("Przywrocono bete wraz ze zdjeciami i nagraniami. Autozapis aktywny.");
    } catch { ready = false;el("betaRestore").hidden=false;storageStatus("Nie przywrocono zapisu. Nie nadpisujemy go. Odswiez karte i sprobuj ponownie.", true); }
  }
  el("betaRestore").onclick=()=>restoreSavedWorkspace();
  document.addEventListener("input", schedule); document.addEventListener("change", schedule); document.addEventListener("wystawiacz-session-change", schedule);
  window.addEventListener("beforeunload", event => { if (rolling||recording || pending || backgroundPumping || saving || dirty) { event.preventDefault(); event.returnValue = ""; } });
  // Duplicate filenames would make photo-to-auction links ambiguous, so reject before the base importer runs.
  relinkFolderInput.addEventListener("change", event => {
    const names = new Set();
    for (const file of relinkFolderInput.files) {
      if(!file.type.startsWith("image/")&&!/\.(heic|heif|jpe?g|png|webp)$/i.test(file.name))continue;
      if (names.has(file.name)) { event.stopImmediatePropagation(); event.preventDefault(); relinkFolderInput.value = ""; status("Folder zawiera powtorzone nazwy plikow. Nadaj zdjeciom unikalne nazwy przed importem.", true); return; }
      names.add(file.name);
    }
  }, true);
  qrControl = window.BetaQR.mount({
    state, previewName: () => previewPhotoName, allowed: writable, blocked: () => recording || pending,
    selectPreview: name => { previewPhotoName = name; },
    blockReason: () => !ready ? "Najpierw kliknij Przywroc zapis bety w sekcji sesji. Chronimy poprzedni zapis przed nadpisaniem." : "Najpierw zakoncz nagranie lub przetwarzanie.",
    changed: schedule, busyChanged: sync,
    beforeScan() { if (activeProductId) saveActiveProductDraft(); },
    create(groups) {
      if (!writable()) return;
      if (activeProductId) saveActiveProductDraft();
      const settings = getFormProduct("defaults");
      const common = {};
      for (const key of ["invoice", "taxSettings", "shippingRateId", "shippingRateName", "returnPolicyId", "returnPolicyName", "impliedWarrantyId", "impliedWarrantyName", "warrantyId", "warrantyName", "selectedVehicleId", "descriptionVehicleFull", "marketedBeforeGPSRObligation"]) common[key] = settings[key];
      const products = groups.map((names, index) => ({ ...common, id: crypto.randomUUID(), title: `Czesc ${state.products.length + index + 1}`, enteredPartNumber: "", price: "", stock: 1, stockUnit: "UNIT", categoryId: "", category: "", parameterValues: {}, catalogProduct: null, catalogLinkRequested: false,
        photoNames: [...names], descriptionText: "{{TYTUL}}\n\nCzesc uzywana. Stan do sprawdzenia.\n\n{{AUTO}}", descriptionFullLayout: true, betaComment: "" }));
      return appendProducts(products).catch(error=>{storageStatus(error.message,true);throw error;});
    }
  });
  applyMode();
  const originalSnapshot = sessionSnapshot, originalRestore = restoreSessionPayload;
  sessionSnapshot = function () { return { ...originalSnapshot(), ...(window.BetaActiveSession?{unifiedSession:window.BetaActiveSession}:{}), betaSeparators: qrControl.snapshot(), betaPhotoOrder:[...state.localPhotosByName.keys()] }; };
  restoreSessionPayload = async function (payload) { if(backgroundPumping)throw Error("Najpierw zakoncz lub przerwij kolejke AI.");await originalRestore(payload); qrControl.restore(payload.betaSeparators); reorderPhotos(Array.isArray(payload.betaPhotoOrder)?payload.betaPhotoOrder:state.products.filter(p=>p.mobileCaptureSessionId).flatMap(p=>p.photoNames||[]));renderPhotos(); };
  window.BetaSession.snapshot = sessionSnapshot; window.BetaSession.restore = restoreSessionPayload;
  window.BetaWorkflow = { save, savePublication, openSession, continueSession,appendProducts,aiDiagnostics,canEdit: writable, editBlockReason, showPhone, startPhoneWorkspace:changeWorkspace, fillSelected, cancelAI, localTrial, canChangeAIProvider:()=>{if(pending||recording||batch||backgroundPumping||backgroundQueue.length){status('Zakoncz lub anuluj kolejke AI przed zmiana silnika.',true);return false;}return true;},refresh:sync,
    readSyncBaseline(id){if(!db)return;return new Promise((resolve,reject)=>{const request=db.transaction("session").objectStore("session").get(`server-baseline:${id}`);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});},
    writeSyncBaseline(id,value){if(!db)return;return new Promise((resolve,reject)=>{const transaction=db.transaction("session","readwrite");transaction.objectStore("session").put(value,`server-baseline:${id}`);transaction.oncomplete=resolve;transaction.onabort=transaction.onerror=()=>reject(transaction.error||Error("Nie zapisano potwierdzenia synchronizacji."));});},
    cloudReady: () => ready && (!rolling||rollPhase==='old'||rollPhase==='new') && !recording && !pending && !batch && !backgroundJob && !photoAhead && !qrControl?.busy && !batchPublishing && !publishingProducts.size,
    applyShared(payload, expected) {
      if (!window.BetaWorkflow.cloudReady()) throw Error("Trwa przetwarzanie. Odswiezenie sesji zostalo odlozone.");
      payload = window.SessionSafety.validate(payload);
      if (expected) {
        const snapshot = window.BetaSession.snapshot();
        const current = new Map(snapshot.products.map(product => [product.id, product]));
        if (expected.products.some(product => window.SharedListingSessions.content({products:[current.get(product.id) || null]}) !== window.SharedListingSessions.content({products:[product]}))) throw Error("Zmieniono pola podczas odczytu z konta. Nie nadpisano zmian; ponow zapis po zakonczeniu edycji.");
        if (window.SharedListingSessions.content({products:[],vehicles:snapshot.vehicles}) !== window.SharedListingSessions.content({products:[],vehicles:expected.vehicles})) throw Error("Zmieniono auta podczas odczytu z konta. Ponow zapis po zakonczeniu edycji.");
      }
      const incoming = new Map(payload.products.map(product => [product.id, product]));
      const changedActive = incoming.has(activeProductId) && window.SharedListingSessions.content({products:[state.products.find(product => product.id === activeProductId)]}) !== window.SharedListingSessions.content({products:[incoming.get(activeProductId)]});
      const before = expected?.products.find(value => value.id === activeProductId);
      const ordinaryActiveChanged = changedActive && (!before || window.SharedListingSessions.ordinaryContent({products:[before]}) !== window.SharedListingSessions.ordinaryContent({products:[incoming.get(activeProductId)]}));
      if (ordinaryActiveChanged && document.activeElement?.matches("input,textarea,select,[contenteditable=true]")) throw Error("Trwa edycja formularza. Odswiezenie pol zostalo odlozone do zakonczenia edycji.");
      const removed = new Set((expected?.products || []).filter(product => !incoming.has(product.id)).map(product => product.id));
      state.products = state.products.filter(product => !removed.has(product.id)).map(product => incoming.get(product.id) || product);
      for (const product of payload.products) if (!state.products.some(value => value.id === product.id)) state.products.push(product);
      const vehicles = new Map((payload.vehicles || []).map(vehicle => [vehicle.id, vehicle]));
      state.vehicles = state.vehicles.filter(vehicle => !expected || vehicles.has(vehicle.id)).map(vehicle => vehicles.get(vehicle.id) || vehicle);
      for (const vehicle of payload.vehicles || []) if (!state.vehicles.some(value => value.id === vehicle.id)) state.vehicles.push(vehicle);
      renderProducts(); renderVehicles();
      // Receipt-only refreshes must not rebuild the focused form or move its caret.
      if (ordinaryActiveChanged) originalEdit(activeProductId);
      lastId = activeProductId; sync(); schedule();
    },
    async importCapture(sessionId,items,options={}){
      if(!writable())throw Error("Najpierw przywroc zapis Bety lub zakoncz przetwarzanie.");
      if(!options.background)await window.BetaShared?.loadPhone(sessionId);
      if(state.products.length+items.filter(item=>!state.products.some(product=>product.id===item.id)).length>2000)throw Error("Lista Bety przekroczylaby 2000 pozycji.");
      for(const item of items){const existing=state.products.find(product=>product.id===item.id);if(existing&&existing.mobileCaptureSessionId!==sessionId)throw Error("Konflikt identyfikatora czesci. Niczego nie nadpisano.");for(const name of item.photoNames)if(state.products.some(product=>product.id!==item.id&&product.photoNames?.includes(name)))throw Error("Zdjecie jest juz przypisane do innej aukcji.");}
      if(activeProductId)saveActiveProductDraft();const previousActive=activeProductId;
      const settings=getFormProduct("defaults"),common={};for(const key of ["invoice","taxSettings","shippingRateId","shippingRateName","returnPolicyId","returnPolicyName","impliedWarrantyId","impliedWarrantyName","warrantyId","warrantyName","selectedVehicleId","descriptionVehicleFull","marketedBeforeGPSRObligation"])common[key]=settings[key];
      for(const item of items){let product=state.products.find(value=>value.id===item.id);if(!product){product={...common,id:item.id,title:`Czesc ${state.products.length+1}`,enteredPartNumber:"",price:"",stock:1,stockUnit:"UNIT",categoryId:"",category:"",parameterValues:{},catalogProduct:null,catalogLinkRequested:false,photoNames:[],descriptionText:"{{TYTUL}}\n\nCzesc uzywana. Stan do sprawdzenia.\n\n{{AUTO}}",descriptionFullLayout:true,betaComment:item.comment,mobileImportedComment:item.comment,mobileCaptureSessionId:sessionId};state.products.push(product);}else{if(!product.betaComment||typeof product.mobileImportedComment==="string"&&product.betaComment===product.mobileImportedComment)product.betaComment=item.comment;product.mobileImportedComment=item.comment;}product.photoNames=[...new Set([...product.photoNames,...item.photoNames])];product.mobileExpectedPhotos=item.expectedPhotos;if(item.audioBlob&&!recordings.has(product.id))recordings.set(product.id,item.audioBlob);}
      for(const item of items){const product=state.products.find(p=>p.id===item.id);product.photoNames=[...item.photoNames,...product.photoNames.filter(name=>!item.photoNames.includes(name))];}
      const imported=new Set(items.map(item=>item.id)),ordered=items.map(item=>state.products.find(p=>p.id===item.id));let position=0;
      state.products=state.products.map(product=>imported.has(product.id)?ordered[position++]:product);
      reorderPhotos(items.flatMap(item=>item.photoNames));
      renderPhotos();renderProducts();if(options.background&&previousActive&&state.products.some(product=>product.id===previousActive)){lastId="";sync();}else if(items[0]){editProduct(items[0].id);lastId="";sync();}schedule();while(saving)await new Promise(resolve=>setTimeout(resolve,25));await save();if(dirty)throw Error("Dane telefonu sa w pamieci, ale nie potwierdzono zapisu Bety. Nie zamykaj karty; sprawdz pamiec przegladarki i wyeksportuj sesje.");if(!options.background)showPhone();
    }
  };
  void window.getWystawiaczToken().then(token => fetch("/api/beta/status", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })).then(async response => {
    if (!response.ok) throw new Error("status");
    const data = await response.json(); cloudAIAvailable = data.aiEnabled === true;publishingAllowed=window.BetaRelease&&data.publishing===true;
    fieldReviewModel=data.reviewModel||"gpt-6.2-astra";
    cloudAIStatus = cloudAIAvailable ? `Pola: ${data.model||"model serwera"}; OCR: ${data.ocrModel||"model serwera"}. Trudne przypadki: ${data.reviewModel||"model serwera"} / ${data.ocrReviewModel||"model serwera"}. Limit automatyczny na aukcje: 2 zdjecia + 1 analiza danych.` : "AI jest wylaczone na serwerze. Mozesz dzielic zdjecia i nagrywac komentarze. Wlaczenie: BETA_AI_ENABLED=true oraz serwerowy OPENAI_API_KEY.";
    sync();
  }).catch(() => { cloudAIStatus = "Nie odczytano konfiguracji AI. Odswiez karte lub sprawdz dostep do bety. Niczego nie wyslano do AI."; sync(); });
  void openDb().then(async database => {
    db = database;
    sharedPhotoCache=await new Promise((resolve,reject)=>{const request=db.transaction('session').objectStore('session').get('shared-photo-cache');request.onsuccess=()=>resolve(request.result===true);request.onerror=()=>reject(request.error);});
    existing = await new Promise((resolve, reject) => { const request = db.transaction("session").objectStore("session").get(sessionRecordKey); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const returnToManual=window.BetaStorage.getItem("restore-manual-once")==="true";window.BetaStorage.setItem("restore-manual-once","");
    if(existing&&(window.BetaRelease||window.BetaPhoneWorkspace||returnToManual)){await restoreSavedWorkspace(false);}
    else if (existing) { el("betaRestore").hidden = false; storageStatus(`Istnieje lokalny zapis bety z ${new Date(existing.savedAt).toLocaleString("pl-PL")}. Mozesz go przywrocic albo rozpoczac osobna sesje z telefonu. Poprzedni zapis pozostaje chroniony.`); }
    else if(window.BetaRelease&&window.BetaActiveSession){ready=false;storageStatus("Otwieram sesje z serwera...");await bootstrapSession();}
    else { ready = true; storageStatus("Beta gotowa. Autozapis lokalny aktywny. Zacznij od wskazania folderu zdjec."); }
    sync();
    await window.BetaShared?.connect();
    if(window.BetaRelease){document.dispatchEvent(new Event("wystawiacz-session-ready"));if(window.BetaMobile)await window.BetaMobile.refreshActive(true);}
  }).catch(error => storageStatus(`Nie udalo sie otworzyc sesji: ${error?.message || "Nieznany blad odczytu."} Sprawdz polaczenie i odswiez karte, aby ponowic odczyt. Nie usuwaj danych przegladarki ani lokalnych kopii.`, true));
  sync();
})();
