(function () {
  window.BetaPhoneImportIsolated = true;
  window.BetaBrowserDictation = true;
  const el = id => document.getElementById(id);
  const toolbar = document.createElement("div");
  toolbar.className = "beta-toolbar";
  toolbar.innerHTML = '<div class="beta-toolbar-actions"><button id="betaOpenAI" type="button" aria-haspopup="dialog">Opcje AI</button><button id="betaOpenSessions" type="button" aria-haspopup="dialog">Sesje</button><small id="betaWorkspaceLabel"></small></div>';
  document.querySelector(".creation-heading").after(toolbar);
  if (window.BetaShared) { const badge = document.createElement("small"); badge.id = "sharedListingBadge"; badge.textContent = "Wspolny zapis na koncie"; toolbar.querySelector(".beta-toolbar-actions").append(badge); }
  document.getElementById("accountNavigation").prepend(document.querySelector(".beta-mode-switch"));
  const comment = document.createElement("section");
  comment.className = "beta-comment-panel";
  comment.setAttribute("aria-label", "Komentarz do aukcji");
  comment.append(el("betaCurrent"), document.querySelector(".beta-comment-row"), el("betaStatus"));
  el("betaSuggest").textContent = "Wype\u0142nij AI";
  el("betaSuggest").title = "Sprawdza zdjecie etykiety, komentarz, samochody i dostepne zrodla. Otworz zdjecie etykiety przed analiza.";
  el("betaCancelAI").textContent = "Przerwij";
  comment.querySelector(".beta-comment-row").append(el("betaSuggest"), el("betaCancelAI"));
  const batchButton=document.createElement("button");batchButton.id="betaSuggestSelected";batchButton.type="button";batchButton.textContent="Wype\u0142nij AI zaznaczone";
  const recheckButton=document.createElement('button');recheckButton.id='betaRecheckSelected';recheckButton.type='button';recheckButton.textContent='Sprawdź ponownie zaznaczone';recheckButton.title='Ponawia analizę także gotowych aukcji. Poprawia pola automatyczne, chroni ręczne zmiany i nie publikuje.';
  const batchCancel=document.createElement("button");batchCancel.id="betaCancelBatch";batchCancel.type="button";batchCancel.textContent="Przerwij AI";batchCancel.hidden=true;
  const batchStatus=document.createElement("small");batchStatus.id="betaBatchStatus";batchStatus.setAttribute("role","status");
  renderBatchToolbar();
  el("publishSelectedProducts").before(batchButton,recheckButton,batchCancel,batchStatus);
  batchButton.onclick=()=>void window.BetaWorkflow.fillSelected();batchCancel.onclick=()=>window.BetaWorkflow.cancelAI();
  recheckButton.onclick=()=>void window.BetaWorkflow.fillSelected({recheck:true});
  try { el("betaConsent").checked=window.BetaStorage.getItem("ai-processing-consent")==="true"; } catch {}
  el("betaConsent").addEventListener("change",()=>window.BetaStorage.setItem("ai-processing-consent",String(el("betaConsent").checked)));
  document.querySelector(".photos-card .card-heading").after(comment);
  el("betaRecord").setAttribute("aria-label", "Dyktuj komentarz");
  el("betaRecord").title = "Dyktuj komentarz";

  function dialog(id, title) {
    const node = document.createElement("dialog");
    node.id = id;
    node.className = "beta-tools-dialog";
    node.setAttribute("aria-labelledby", `${id}Title`);
    node.innerHTML = `<header><h2 id="${id}Title">${title}</h2><button type="button" data-beta-close>Zamknij</button></header><div class="beta-dialog-content"></div>`;
    document.body.append(node);
    node.querySelector("[data-beta-close]").onclick = () => node.close();
    node.addEventListener("click", event => { if (event.target === node && (event.clientX < node.getBoundingClientRect().left || event.clientX > node.getBoundingClientRect().right || event.clientY < node.getBoundingClientRect().top || event.clientY > node.getBoundingClientRect().bottom)) node.close(); });
    return node;
  }
  const ai = dialog("betaAIDialog", "Opcje AI");
  const sessions = dialog("betaSessionsDialog", "Sesje");
  const diagnostics=dialog('betaAIDiagnosticsDialog','Szczegoly AI');
  const diagnosticsContent=diagnostics.querySelector('.beta-dialog-content');
  const report=document.createElement('textarea');report.id='betaAIDiagnosticReport';report.readOnly=true;report.rows=15;report.setAttribute('aria-label','Raport diagnostyczny AI');report.style.cssText='box-sizing:border-box;width:100%;resize:vertical;white-space:pre-wrap';
  const copyReport=document.createElement('button');copyReport.type='button';copyReport.textContent='Kopiuj raport';
  const copyStatus=document.createElement('p');copyStatus.setAttribute('role','status');
  const diagnosticNote=document.createElement('p');diagnosticNote.textContent='Szczegoly dotycza wybranej aukcji. Ostatni blad pozostaje dostepny takze po ponowieniu. Otwarcie okna nie uruchamia AI.';
  diagnosticsContent.append(diagnosticNote,report,copyReport,copyStatus);
  function refreshDiagnostics(){
    const data=window.BetaWorkflow.aiDiagnostics(),error=data.error;
    const advice=error?.code==='invalid_ai_result'?'Odrzucono wynik analizy, nie odczyt zdjec. Ponowienie rozpocznie nowa analize z zapisanym OCR.':error?.code==='invalid_job'?'Poprzednie zadanie wygaslo. Mozesz uruchomic nowa analize.':error?.http===401||error?.http===403?'Sprawdz logowanie i dostep do AI.':error?.http===429?'Sprawdz limit AI lub srodki. Nie ponawiaj wielokrotnie.':error?.http>=500?'Blad serwera lub dostawcy AI. Zachowaj raport i ponow pozniej.':error?'Przekaz raport do sprawdzenia. Dane aukcji pozostaja zapisane.':'';
    report.value=[`Aukcja: ${data.auction}`,`Status: ${data.status}`,data.detail?`Informacja: ${data.detail}`:'',data.photoRead?'\nOdczyt zdjec:\n'+data.photoRead:'',error?'\nOstatni blad:':'',error?.time?`Czas: ${error.time}`:'',error?.message?`Komunikat: ${error.message}`:'',error?.http?`HTTP: ${error.http}`:'',error?.code?`Kod: ${error.code}`:'',error?.endpoint?`Etap / API: ${error.endpoint}`:'',error?.requestId?`Identyfikator zadania: ${error.requestId}`:'',!error?'Brak zapisanego raportu technicznego. Starsze bledy moga miec tylko powyzszy komunikat.':'',advice,data.warnings.length?'\nOstrzezenia:\n'+data.warnings.join('\n'):''].filter(Boolean).join('\n');
    if(error?.providerState)report.value+='\nStan zadania API: '+error.providerState;
    if(error?.model)report.value+='\nModel API: '+error.model;
    if(error?.responseId)report.value+='\nId odpowiedzi API: '+error.responseId;
    if(data.sourceRead)report.value+='\n\nZrodla i dopasowanie samochodu:\n'+data.sourceRead;
    copyStatus.textContent='';
  }
  copyReport.onclick=async()=>{try{await navigator.clipboard.writeText(report.value);copyStatus.textContent='Skopiowano raport.';}catch{report.focus();report.select();copyStatus.textContent='Zaznaczono raport. Skopiuj go Ctrl+C.';}};
  const diagnosticButton=document.createElement('button');diagnosticButton.type='button';diagnosticButton.id='betaOpenAIDiagnostics';diagnosticButton.textContent='Szczegoly AI';diagnosticButton.setAttribute('aria-haspopup','dialog');
  el('betaStatus').after(diagnosticButton);
  const optionsDiagnosticButton=diagnosticButton.cloneNode(true);optionsDiagnosticButton.id='betaOptionsAIDiagnostics';ai.querySelector('.beta-dialog-content').append(optionsDiagnosticButton);
  for(const button of [diagnosticButton,optionsDiagnosticButton])button.onclick=()=>{refreshDiagnostics();open(diagnostics);};
  document.addEventListener('wystawiacz-ai-diagnostics',()=>{if(diagnostics.open)refreshDiagnostics();});
  const aiContent = ai.querySelector(".beta-dialog-content");
  const sessionContent = sessions.querySelector(".beta-dialog-content");
  aiContent.append(document.querySelector(".beta-workflow"));
  aiContent.append(el("betaLabelResult"));
  document.querySelector(".beta-workflow").hidden = false;
  el("betaAIDetails").open = true;
  sessionContent.innerHTML = '<div class="beta-session-tabs" role="tablist" aria-label="Obsluga sesji"><button id="betaSessionsPhone" type="button" role="tab" aria-controls="betaPhonePane" aria-selected="true">Z telefonu</button><button id="betaSessionsCurrent" type="button" role="tab" aria-controls="betaCurrentPane" aria-selected="false">Biezaca praca</button></div><section id="betaPhonePane" role="tabpanel" aria-labelledby="betaSessionsPhone"></section><section id="betaCurrentPane" role="tabpanel" aria-labelledby="betaSessionsCurrent" hidden></section>';
  const phonePane = el("betaPhonePane"), currentPane = el("betaCurrentPane");
  currentPane.append(document.querySelector(".session-card"));
  document.querySelector(".session-card h2").textContent = window.BetaRelease ? "Wspolna praca i kopia lokalna" : "Zapis na tym komputerze";
  if (el("sharedListingControls")) sessionContent.prepend(el("sharedListingControls"));
  el("sessionNameInput").setAttribute("placeholder", "Nazwa biezacej pracy");
  const nameLabel = document.createElement("label");
  nameLabel.className = "beta-session-name-label";
  nameLabel.textContent = "Nazwa biezacej pracy";
  el("sessionNameInput").before(nameLabel);
  nameLabel.append(el("sessionNameInput"));
  el("betaSave").textContent = "Zapisz biezaca prace";
  el("betaRestore").textContent = "Wznow poprzednia prace";
  el("betaMobileNewWorkspace").textContent = "Otworz te sesje";
  el("betaMobileList").textContent = "Odswiez liste";
  el("betaMobileFolder").textContent = "Dodaj zdjecia z folderu";
  el("betaMobileApply").textContent = "Odswiez komentarze i podzial";
  el("betaModeStandard").textContent = "Standard";
  el("betaModeStandard").onclick = () => window.open("/panel/offers", "_blank", "noopener,noreferrer");
  el("betaModeAI").textContent = "Separatory";
  el("betaModeAssistant").textContent = "Z aplikacji";
  el("betaModeApp").textContent = "Telefon";
  el("betaModeApp").hidden = true;
  document.querySelector(".beta-mode-switch > span").textContent = "Sposob wystawiania";
  const phone = el("betaMobileImport");
  phonePane.append(phone);
  phone.querySelector("summary").hidden = true;
  phone.querySelector("p").remove();
  const phoneActions = phone.querySelector(".beta-actions");
  const fallback = phoneActions.querySelector("details");
  const phoneLink = phoneActions.querySelector("a");
  const steps = document.createElement("div");
  steps.className = "beta-phone-steps";
  steps.innerHTML = '<section><h3>1. Wybierz sesje z telefonu</h3><div id="betaPhonePicker"></div></section><section><h3>2. Otworz wybrana sesje</h3><p>Otworzy sie osobna lista. Twoja poprzednia praca zostanie zachowana.</p><div id="betaPhoneOpen"></div></section><section id="betaPhonePhotos" hidden><h3>3. Dodaj zdjecia</h3><p>Podzial na aukcje i komentarze wczytamy automatycznie z serwera.</p></section>';
  phoneActions.before(steps);
  el("betaPhonePicker").append(el("betaMobileSession"), el("betaMobileList"));
  el("betaPhoneOpen").append(el("betaMobileNewWorkspace"));
  const opened = document.createElement("p");
  opened.id = "betaPhoneOpened";
  opened.textContent = "Ta sesja jest juz otwarta. Teraz dodaj jej zdjecia.";
  opened.hidden = true;
  el("betaPhoneOpen").append(opened);
  el("betaPhonePhotos").append(el("betaMobileFolder"));
  phoneActions.append(el("betaMobileCancel"));

  const advanced = document.createElement("details");
  advanced.className = "beta-session-advanced";
  advanced.innerHTML = '<summary>Kopia do pliku i pozostale ustawienia</summary>';
  advanced.append(document.querySelector(".session-file-controls"), document.querySelector(".session-photo-controls"), el("sessionStatus"));
  const storageNote = document.querySelector(".beta-storage-note");
  if (storageNote) advanced.append(storageNote);
  currentPane.append(advanced);
  const recovery = document.createElement("details");
  recovery.className = "beta-session-advanced";
  recovery.innerHTML = '<summary>Pomoc i ponowny import</summary>';
  recovery.append(el("betaMobileApply"), fallback, el("betaMobileRestore"), phoneLink, el("betaMobileAccount"));
  phonePane.append(recovery);

  function phoneSteps() {
    const active = Boolean(window.BetaPhoneWorkspace && el("betaMobileSession").value === window.BetaPhoneWorkspace);
    el("betaPhonePhotos").querySelector("p").textContent=window.BetaMobile?.isFileSession()?"Podzial na aukcje i komentarze wczytamy z Twojego pliku JSON, nie z serwera.":"Podzial na aukcje i komentarze wczytamy automatycznie z serwera.";
    el("betaPhonePhotos").hidden = !active;
    el("betaMobileNewWorkspace").hidden = active;
    opened.hidden = !active;
    el("betaWorkspaceLabel").textContent = window.BetaRelease ? (window.BetaActiveSession?.name || "Sesja") : window.BetaPhoneWorkspace ? "Sesja z telefonu" : "Lista reczna";
  }
  new MutationObserver(phoneSteps).observe(el("betaMobileSession"), {childList:true});
  el("betaMobileSession").addEventListener("change", phoneSteps);
  function selectTab(phoneSelected) {
    phonePane.hidden = !phoneSelected;
    currentPane.hidden = phoneSelected;
    el("betaSessionsPhone").setAttribute("aria-selected", String(phoneSelected));
    el("betaSessionsCurrent").setAttribute("aria-selected", String(!phoneSelected));
    if (phoneSelected) {
      phone.hidden = false;
      const wasOpen = phone.open;
      phone.open = true;
      if (wasOpen && !window.BetaMobile?.isFileSession()) el("betaMobileList").click();
      phoneSteps();
    }
  }
  el("betaSessionsPhone").onclick = () => selectTab(true);
  el("betaSessionsCurrent").onclick = () => selectTab(false);
  for (const id of ["betaSessionsPhone", "betaSessionsCurrent"]) el(id).addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const phoneSelected = event.key === "Home" || event.key !== "End" && id !== "betaSessionsPhone";
    selectTab(phoneSelected);
    el(phoneSelected ? "betaSessionsPhone" : "betaSessionsCurrent").focus();
  });

  function open(node) {
    for (const other of [ai, sessions, diagnostics]) if (other !== node && other.open) other.close();
    if (!node.open) node.showModal();
  }
  el("betaOpenAI").onclick = () => { open(ai); document.dispatchEvent(new Event("wystawiacz-ai-details-open")); };
  document.addEventListener("wystawiacz-ai-options",()=>open(ai));
  el("betaOpenSessions").onclick = () => { open(sessions); selectTab(true); };
  el("betaModeApp").onclick = () => { open(sessions); selectTab(true); };
  el("betaModeAssistant").onclick = () => { window.BetaWorkflow.showPhone();open(sessions); selectTab(true); };

  phoneSteps();
  window.BetaWorkflow.refresh();
  if (window.BetaRelease && window.BetaEntryMode === "phone") {
    open(sessions);
    selectTab(true);
  }
})();
