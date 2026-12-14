(function () {
  "use strict";
  if (!window.BetaRelease) return;
  const dialog = document.getElementById("betaSessionsDialog");
  const content = dialog?.querySelector(".beta-dialog-content");
  if (!content || window.UnifiedSessions) return;

  const owner = window.BetaOwner;
  const betaFormat = "wystawiacz-beta-session";
  const stableFormat = "wystawiacz-allegro-session";
  const uuid = value => typeof value === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value);
  const node = (tag, text, id) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (id) element.id = id;
    return element;
  };
  const button = (text, id) => {
    const element = node("button", text, id);
    element.type = "button";
    return element;
  };
  const recovery = node("details", "", "unifiedSessionsRecovery");
  recovery.append(node("summary", "Kopie awaryjne"));
  // Keep the original controls and their listeners, including local recovery paths.
  recovery.append(...Array.from(content.childNodes));
  recovery.open = false;
  const primary = node("section", "", "unifiedSessionsPrimary");
  primary.setAttribute("aria-label", "Sesje");
  const nameLabel = recovery.querySelector(".beta-session-name-label");
  if (nameLabel) primary.append(nameLabel);
  const actions = node("div");
  actions.className = "beta-actions";
  const create = button("Nowa sesja", "unifiedSessionsNew");
  const refresh = button("Od\u015bwie\u017c", "unifiedSessionsRefresh");
  actions.append(create, refresh);
  const folder = recovery.querySelector("#betaMobileFolder") || document.getElementById("betaMobileFolder");
  if (folder) actions.append(folder);
  primary.append(actions);
  primary.append(node("p", "Automatyczny zapis na serwerze. Bez internetu zachowujemy kopie na tym urzadzeniu. Zdjecia nie sa wysylane."));
  const status = node("p", "", "unifiedSessionsStatus");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const list = node("ul", "", "unifiedSessionsList");
  list.setAttribute("aria-label", "Zapisane sesje");
  primary.append(status, list);
  content.append(primary, recovery);
  const oldLabel = document.getElementById("betaWorkspaceLabel");
  if (oldLabel) recovery.append(oldLabel);
  const style = node("style");
  style.textContent = `
    #unifiedSessionsRecovery .beta-session-tabs { display: none !important; }
    #unifiedSessionsRecovery #betaPhonePane,
    #unifiedSessionsRecovery #betaCurrentPane { display: block !important; }
    #unifiedSessionsPrimary .beta-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    #unifiedSessionsList { list-style: none; padding: 0; }
    #unifiedSessionsList li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 0; border-bottom: 1px solid #ccc; }
    #unifiedSessionsList .unified-session-name { flex: 1 1 180px; overflow-wrap: anywhere; text-align: left; }
    #unifiedSessionsList time { font-size: .85em; }
    #unifiedSessionsList .unified-session-copies { flex: 1 1 100%; }
    #unifiedSessionsList .unified-session-copies li { display: list-item; padding: 2px 0; border: 0; }
  `;
  content.append(style);

  let generation = 0, controller, switching = false;
  function checkOwner() {
    if (!owner || window.BetaOwner !== owner) throw Error("Zmieniono konto. Otworz ponownie aplikacje z panelu konta.");
  }
  function message(error) {
    status.textContent = error?.name === "TimeoutError" || error?.name === "AbortError"
      ? "Przekroczono czas odczytu katalogu sesji. Sprobuj ponownie."
      : error?.message || "Nie udalo sie odczytac katalogu sesji. Sprobuj ponownie.";
  }
  async function deterministicId(value) {
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))).slice(0, 16);
    bytes[6] = (bytes[6] & 15) | 80;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  async function reference(original) {
    if (!uuid(original.id) || original.captureId && !uuid(original.captureId) || original.workspaceId && !uuid(original.workspaceId) || original.legacyWorkspaceId && !uuid(original.legacyWorkspaceId)) {
      throw Error("Nieprawidlowa sesja w katalogu. Nie zmieniono biezacej pracy.");
    }
    const ref = { ...original, workspaces: original.workspaces.map(value => ({ ...value })) };
    if (original.format === stableFormat) {
      if (!uuid(original.workspaceId)) throw Error("Brak identyfikatora zapisanej sesji.");
      ref.legacyWorkspaceId = original.workspaceId;
      ref.workspaceId = await deterministicId(`wystawiacz-unified-legacy-v1:${original.workspaceId}`);
    } else if (!original.workspaceId && original.captureId) {
      ref.workspaceId = await deterministicId(`wystawiacz-tools-phone-v1:${original.captureId}`);
    }
    if (!uuid(ref.workspaceId)) throw Error("Brak identyfikatora zapisanej sesji.");
    // Namespace local databases too: a capture and a legacy row can share a UUID.
    ref.id = ref.captureId || ref.workspaceId;
    ref.format = betaFormat;
    return ref;
  }
  async function activate(makeReference) {
    if (switching) return;
    switching = true;
    const controls = [create, refresh, ...list.querySelectorAll("button")];
    controls.forEach(control => { control.disabled = true; });
    try {
      checkOwner();
      const ref = await makeReference();
      checkOwner();
      if (typeof window.BetaWorkflow?.openSession !== "function") throw Error("Sesje nie sa jeszcze gotowe. Sprobuj ponownie.");
      await window.BetaWorkflow.openSession(ref);
      dialog.close();
    } catch (error) { message(error); }
    finally {
      switching = false;
      controls.forEach(control => { control.disabled = false; });
      list.querySelectorAll("button").forEach(control => { control.disabled = false; });
    }
  }
  function key(session) {
    const refs = session.workspaces.map(ref => [ref.workspaceId || "", ref.format || "", ref.phoneSessionId || ""]);
    refs.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return JSON.stringify([session.id, session.captureId || "", session.workspaceId || "", session.legacyWorkspaceId || "", session.format || "", refs]);
  }
  async function recoveryRead(path) {
    checkOwner();
    const token = await window.getWystawiaczToken();
    checkOwner();
    if (!token) throw Error("Zaloguj sie ponownie, aby sprawdzic kopie.");
    const response = await fetch(path, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(30000) });
    checkOwner();
    if (!response.ok) throw Error(`Nie odczytano kopii (HTTP ${response.status}). Niczego nie zmieniono.`);
    const result = await response.json();
    checkOwner();
    return result;
  }
  function showCopy(target, payload, label) {
    const products = payload?.products || payload?.parts;
    if (!Array.isArray(products)) throw Error("Nieprawidlowa kopia sesji. Niczego nie zmieniono.");
    target.replaceChildren(node("p", `${label}: ${payload.name || "Sesja"} - ${products.length} ${payload.parts ? "czesci z telefonu" : "aukcji"}.`));
    if (products.length) {
      const sample = node("ul");
      for (const product of products.slice(0, 5)) sample.append(node("li", product.title || product.enteredPartNumber || product.comment || product.id || "Czesc"));
      target.append(sample);
    }
    const download = button("Pobierz te kopie JSON");
    download.onclick = () => {
      try {
        checkOwner();
        const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
        const link = node("a"); link.href = url;
        link.download = `odzyskana-sesja-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
        link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) { target.append(node("p", error.message)); }
    };
    target.append(download);
  }
  function recoveryControls(session) {
    const details = node("details"), body = node("div");
    details.className = "unified-session-copies";
    details.append(node("summary", "Sprawdz zawartosc i starsze kopie"), body);
    let loaded = false;
    details.addEventListener("toggle", async () => {
      if (!details.open || loaded) return;
      loaded = true;
      body.replaceChildren(node("p", "Tylko podglad i pobieranie kopii. Biezaca praca nie zostanie zastapiona."));
      const refs = [...new Set([...session.workspaces.map(ref => ref.workspaceId), session.workspaceId, session.legacyWorkspaceId].filter(uuid))];
      try {
        if (session.captureId) {
          const section = node("section"); body.append(section);
          try {
            const data = await recoveryRead(`/api/capture/session?id=${session.captureId}`);
            if (data.owner !== owner) throw Error("Odpowiedz dotyczy innego konta.");
            showCopy(section, data.payload, "Oryginal z telefonu");
          } catch (error) { section.append(node("p", error.message)); }
        }
        for (const id of refs) {
          const section = node("section"), current = node("div"), history = node("div");
          section.append(node("h4", `Zapis ${id.slice(0, 8)}`), current, history); body.append(section);
          try {
            const row = await recoveryRead(`/api/workspace/session?id=${id}`);
            showCopy(current, row.payload, `Obecna wersja ${row.revision}`);
            const data = await recoveryRead(`/api/workspace/versions?id=${id}`);
            if (!Array.isArray(data.versions)) throw Error("Nieprawidlowa lista kopii.");
            history.append(node("p", data.versions.length ? "Ostatnie zapisane wersje (do 20). Kliknij, aby sprawdzic liczbe aukcji:" : "Brak starszych wersji tego zapisu."));
            for (const version of data.versions) {
              if (!Number.isSafeInteger(version.revision) || version.revision < 1) continue;
              const inspect = button(`Wersja ${version.revision} - ${new Date(version.created_at).toLocaleString("pl-PL")}`), preview = node("div");
              inspect.onclick = async () => {
                inspect.disabled = true;
                try { const old = await recoveryRead(`/api/workspace/session?id=${id}&revision=${version.revision}`); showCopy(preview, old.payload, `Wersja ${version.revision}`); }
                catch (error) { preview.replaceChildren(node("p", error.message)); }
                finally { inspect.disabled = false; }
              };
              history.append(inspect, preview);
            }
          } catch (error) { section.append(node("p", error.message)); }
        }
      } catch (error) { loaded = false; body.append(node("p", error.message)); }
    });
    return details;
  }
  function render(sessions) {
    for (const session of sessions) {
      const row = node("li");
      const name=button(session.name || "Sesja");name.className="unified-session-name";
      name.disabled=switching;name.onclick=()=>activate(()=>reference(session));row.append(name);
      const date = node("time");
      const timestamp = new Date(session.updated_at);
      date.dateTime = timestamp.toISOString();
      date.textContent = timestamp.toLocaleString("pl-PL");
      const open = button("Otw\u00f3rz");
      open.disabled = switching;
      open.onclick = () => activate(() => reference(session));
      row.append(date, open, recoveryControls(session));
      list.append(row);
    }
  }
  async function load() {
    const current = ++generation;
    controller?.abort();
    controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]);
    list.replaceChildren();
    list.setAttribute("aria-busy", "true");
    status.textContent = "Odczytuje sesje...";
    try {
      checkOwner();
      const token = await window.getWystawiaczToken();
      checkOwner();
      if (!token) throw Error("Zaloguj sie ponownie, aby odczytac sesje.");
      const sessions = new Map(), offsets = new Set();
      let offset = 0;
      while (offset !== null) {
        if (offsets.has(offset)) throw Error("Nieprawidlowa kolejna strona katalogu sesji.");
        offsets.add(offset);
        const response = await fetch(`/api/workspace/unified-sessions?limit=100&offset=${offset}`, {
          headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal,
        });
        checkOwner();
        if (!response.ok) throw Error(`Nie udalo sie odczytac katalogu sesji (HTTP ${response.status}). Sprobuj ponownie; zapisane sesje nie zostaly usuniete.`);
        const data = await response.json();
        checkOwner();
        if (data.owner !== owner) throw Error("Odpowiedz dotyczy innego konta. Nie wczytano sesji.");
        if (data.complete !== true || !Array.isArray(data.sessions) || !Number.isSafeInteger(data.total) || data.total < 0 || data.nextOffset !== null && (!Number.isSafeInteger(data.nextOffset) || data.nextOffset <= offset)) {
          throw Error("Niepelny lub nieprawidlowy katalog sesji. Sprobuj ponownie.");
        }
        for (const session of data.sessions) {
          if (!session || !uuid(session.id) || !Array.isArray(session.workspaces) || session.workspaces.some(ref => !ref || !uuid(ref.workspaceId)) || !Number.isFinite(Date.parse(session.updated_at))) {
            throw Error("Nieprawidlowa sesja w katalogu. Sprobuj ponownie.");
          }
          const identity = key(session), previous = sessions.get(identity);
          if (!previous || Date.parse(session.updated_at) > Date.parse(previous.updated_at)) sessions.set(identity, session);
        }
        offset = data.nextOffset;
      }
      if (current !== generation) return;
      checkOwner();
      render(sessions.values());
      status.textContent = sessions.size ? `Sesje: ${sessions.size}` : "Nie masz jeszcze zapisanych sesji.";
    } catch (error) { if (current === generation) message(error); }
    finally { if (current === generation) list.setAttribute("aria-busy", "false"); }
  }
  function open() {
    const ai = document.getElementById("betaAIDialog");
    if (ai?.open) ai.close();
    if (!dialog.open) dialog.showModal();
    return load();
  }
  create.onclick = () => activate(() => {
    const id = crypto.randomUUID();
    return { id, workspaceId: id, name: window.SessionSeries?.name(id)||`Sesja ${new Date().toLocaleString('pl-PL')} ${id.slice(0,8)}`, new: true, format: betaFormat };
  });
  refresh.onclick = load;
  for (const id of ["betaOpenSessions", "betaModeAssistant", "betaModeApp"]) {
    const control = document.getElementById(id);
    if (control) control.onclick = open;
  }
  window.UnifiedSessions = { open };
  if (dialog.open) void load();
})();
