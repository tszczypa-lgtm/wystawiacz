(function () {
  const el = id => document.getElementById(id);
  const toolbar = document.createElement("div");
  toolbar.className = "beta-toolbar";
  toolbar.innerHTML = '<button id="betaOpenAI" type="button" aria-haspopup="dialog">AI</button><button id="betaOpenSessions" type="button" aria-haspopup="dialog">Sesje</button><small id="betaWorkspaceLabel"></small>';
  document.querySelector(".photos-card .card-heading").before(toolbar);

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
  const ai = dialog("betaAIDialog", "AI - komentarz i ustawienia");
  const sessions = dialog("betaSessionsDialog", "Sesje");
  const aiContent = ai.querySelector(".beta-dialog-content");
  const sessionContent = sessions.querySelector(".beta-dialog-content");
  aiContent.append(document.querySelector(".beta-workflow"), document.querySelector(".beta-qr-tools"));
  el("betaAIDetails").open = true;
  sessionContent.append(document.querySelector(".beta-mode-switch"), el("betaMobileImport"), document.querySelector(".session-card"));
  document.querySelector(".session-card h2").textContent = "Zapis i kopie sesji";
  el("betaSave").textContent = "Zapisz teraz";
  el("betaRestore").textContent = "Kontynuuj zapis lokalny";
  el("betaMobileNewWorkspace").textContent = "Otworz osobna sesje";
  el("betaMobileList").textContent = "Odswiez liste";
  el("betaMobileFolder").textContent = "Wybierz folder zdjec";
  el("betaMobileApply").textContent = "Uzupelnij zdjecia i komentarze";
  el("betaModeStandard").textContent = "Recznie";
  el("betaModeAI").textContent = "Separatory QR";
  el("betaModeApp").textContent = "Telefon";
  const phone = el("betaMobileImport");
  phone.querySelector("summary").textContent = "Z telefonu";
  phone.querySelector("p").textContent = "1. Wybierz sesje. 2. Otworz ja osobno. 3. Wskaz folder zdjec. Komentarze i podzial pobierzemy z serwera.";
  // Keep file recovery and joining the old list available, but out of the main path.
  const advanced = document.createElement("details");
  advanced.className = "beta-session-advanced";
  advanced.innerHTML = '<summary>Kopie i opcje dodatkowe</summary>';
  advanced.append(document.querySelector(".session-file-controls"), el("betaMobileRestore"));
  const storageNote = document.querySelector(".beta-storage-note");
  if (storageNote) advanced.append(storageNote);
  const phoneActions = phone.querySelector(".beta-actions");
  const fallback = phoneActions.querySelector("details");
  const phoneLink = phoneActions.querySelector("a");
  advanced.append(fallback, phoneLink);
  phoneActions.append(el("betaMobileSession"), el("betaMobileNewWorkspace"), el("betaMobileFolder"), el("betaMobileApply"), el("betaMobileList"), el("betaMobileCancel"));
  sessionContent.append(advanced);

  function open(node) {
    for (const other of [ai, sessions]) if (other !== node && other.open) other.close();
    if (!node.open) node.showModal();
  }
  el("betaOpenAI").onclick = () => {
    if (window.BetaMode === "standard") el("betaModeAI").click();
    if (window.BetaMode !== "standard") open(ai);
  };
  el("betaOpenSessions").onclick = () => open(sessions);
  const phoneClick = el("betaModeApp").onclick;
  el("betaModeApp").onclick = () => { phoneClick(); open(sessions); };

  el("betaWorkspaceLabel").textContent = window.BetaPhoneWorkspace ? "Sesja z telefonu" : "Lista reczna";
})();
