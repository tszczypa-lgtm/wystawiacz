(function () {
  "use strict";
  const format = "wystawiacz-allegro-session";
  const uuid = value => typeof value === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value);
  const clone = value => JSON.parse(JSON.stringify(value));
  const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])) : value;
  const comparable = payload => JSON.stringify(stable({...payload, savedAt:undefined}));
  const node = (tag, text, id) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (id) element.id = id;
    if (tag === "button") element.type = "button";
    return element;
  };
  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("wystawiacz-standard-cloud-v1", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("records", {keyPath:"key"});
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(Error("Zamknij inne karty, aby uruchomic kopie lokalne."));
    });
  }
  function storage(db, mode, action) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("records", mode);
      const result = action(transaction.objectStore("records"));
      transaction.oncomplete = () => resolve(result?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error || Error("Nie zapisano kopii lokalnej."));
    });
  }
  window.CloudSessions = {
    mount({snapshot, restore, status, canChange = () => true}) {
      let owner, db, id, revision = 0, previous = "", baseline = null, conflict = false, startupBlocked = false, allowEmpty = false;
      let initialized = false, restoring = false, edits = 0, pending = 0, queue = Promise.resolve(), savePending, timer, backupTimer;
      const client = crypto.randomUUID(); // A recovery slot per tab: never delete another tab's work.
      const message = value => { status.textContent = value; const visible=document.getElementById("standardSessionsStatus");if(visible)visible.textContent=value; };
      const validate = raw => window.SessionSafety.validate(clone(raw));
      const capture = () => validate(snapshot());
      const name = key => window.SessionSeries?.name(key) || `Sesja ${new Date().toLocaleString("pl-PL")} ${key.slice(0,8)}`;
      function tokenOwner(value) {
        try {
          const part = value.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
          const subject = JSON.parse(atob(part)).sub;
          if (uuid(subject)) return subject;
        } catch {}
        throw Error("Nie rozpoznano konta. Otworz STANDARD z zalogowanego panelu.");
      }
      async function token() {
        const value = await window.getWystawiaczToken();
        if (tokenOwner(value) !== owner) throw Error("Zmieniono konto. Otworz ponownie STANDARD; nie zapisano danych na innym koncie.");
        return value;
      }
      async function request(path, method = "GET", payload) {
        const access = await token(), controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        try {
          const response = await fetch(`/api/workspace${path}`, {method, signal:controller.signal, cache:"no-store", headers:{Authorization:`Bearer ${access}`, "Content-Type":"application/json"}, body:payload ? JSON.stringify(payload) : undefined});
          const data = await response.json().catch(() => ({}));
          if (response.status === 409 || data.conflict || data.latestVersion != null || data.latestversion != null) throw Object.assign(Error("Konflikt wersji. Nie nadpisujemy serwera. Zachowaj kopie jako nowa sesje lub wyeksportuj ja."), {conflict:true});
          if (!response.ok) throw Error(`${data.message || "Serwer sesji jest niedostepny."} (HTTP ${response.status})`);
          return data;
        } finally { clearTimeout(timeout); }
      }
      function checkpoint(payload = capture()) {
        if (!db || !owner || !id) throw Error("Brak trwalej kopii lokalnej. Eksportuj prace do pliku.");
        const key = `${owner}:backup:${id}:${client}`;
        const record = {key, owner, id, revision, payload, baseline, dirty:conflict || startupBlocked || comparable(payload) !== previous, conflict, updatedAt:new Date().toISOString()};
        return storage(db, "readwrite", store => {
          store.put(record);
          store.put({key:`${owner}:current`, owner, id, revision, backupKey:key});
        });
      }
      function serverPayload(result) {
        if (!Number.isSafeInteger(result.revision) || result.revision < 1) throw Error("Nieprawidlowa wersja sesji.");
        return validate(result.payload);
      }
      async function initialize() {
        // app.js mounts before its catalog helpers exist; wait for synchronous setup.
        const initial = comparable(capture()), epoch = edits;
        owner = tokenOwner(await window.getWystawiaczToken());
        db = await openDatabase();
        const ref = await storage(db, "readonly", store => store.get(`${owner}:current`));
        if (!ref) {
          id = crypto.randomUUID(); previous = initial;
          initialized = true; await checkpoint();
          return true; // Never PUT the initial empty/default form.
        }
        if (ref.owner !== owner || !uuid(ref.id) || !Number.isSafeInteger(ref.revision) || ref.revision < 0) throw Error("Nieprawidlowy lokalny identyfikator sesji. Uzyj odzyskiwania.");
        id = ref.id; revision = ref.revision;
        const local = await storage(db, "readonly", store => store.get(ref.backupKey));
        if (local && (local.owner !== owner || local.id !== id || local.revision !== revision)) throw Error("Niezgodna kopia lokalna. Uzyj odzyskiwania.");
        const localPayload = local ? validate(local.payload) : null;
        baseline = local?.baseline ? validate(local.baseline) : null;
        let remote, offline;
        try { const result = await request(`/session?id=${id}`); serverPayload(result); remote = result; }
        catch (error) { offline = error; }
        // Portal defaults can arrive during GET; only editor events signify new local work.
        if (edits !== epoch) {
          startupBlocked = true; initialized = true; previous = initial;
          await checkpoint(); message("Podczas odczytu sesji zmieniono formularz. Zachowano prace lokalnie. Uzyj odzyskiwania jako nowej sesji."); return false;
        }
        const payload = local?.dirty || !remote ? localPayload : serverPayload(remote);
        if (!payload) throw offline || Error("Brak poprawnej kopii sesji.");
        restoring = true;
        try { await restore(payload); } finally { restoring = false; }
        conflict = Boolean(local?.conflict || local?.dirty && remote && remote.revision !== revision);
        if (!local?.dirty && remote) { revision = remote.revision; baseline = serverPayload(remote); }
        previous = local?.dirty ? "" : comparable(capture());
        initialized = true; await checkpoint();
        message(conflict ? "Konflikt wersji. Odtworzono lokalna prace bez nadpisywania serwera." : offline ? "Odtworzono kopie lokalna. Autozapis ponowi probe po polaczeniu." : "Odtworzono biezaca sesje. Autozapis jest zawsze wlaczony.");
        return true;
      }
      const ready = new Promise(resolve => setTimeout(resolve, 0)).then(initialize).catch(error => {
        startupBlocked = true; message(`Autozapis wstrzymany: ${error.message}`); return false;
      });
      function exclusive(action) {
        pending++;
        const next = queue.then(async () => { await ready; return action(); }).catch(error => { message(error.message); return false; }).finally(() => { pending--; });
        queue = next.then(() => undefined); return next;
      }
      async function reconcile(payload) {
        const latest = await request(`/session?id=${id}`), remote = serverPayload(latest);
        if (latest.revision < revision) return false;
        const sameLocal = comparable(remote) === comparable(payload);
        const sameBase = latest.revision > revision && baseline && comparable(remote) === comparable(baseline);
        if (!sameLocal && !sameBase) return false;
        revision = latest.revision; baseline = clone(remote); previous = comparable(remote); conflict = false;
        await checkpoint();
        message("Potwierdzono aktualna wersje sesji na serwerze. Mozesz kontynuowac.");
        return true;
      }
      async function prepareSwitch(accepted) {
        if (await flushInternal({forSwitch:true})) return true;
        if (!initialized || startupBlocked || !conflict || !await canChange()) return false;
        await token();
        const payload = capture(), fingerprint = comparable(payload);
        if (accepted.fingerprint === fingerprint) return true;
        if (!confirm("Ta sesja ma sprzeczne zmiany. Zachowamy niezmieniona kopie Twojej lokalnej pracy w Historia i odzyskiwanie. Nie nadpiszemy serwera. Czy wczytac wybrana sesje lub otworzyc nowa?")) return false;
        // A separate immutable recovery slot survives reopening this source session.
        const key = `${owner}:recovery:${id}:${crypto.randomUUID()}`;
        await storage(db,"readwrite",store=>store.put({key,owner,id,revision,payload,baseline,dirty:true,conflict:true,updatedAt:new Date().toISOString()}));
        await token();
        if(comparable(capture())!==fingerprint){message("Formularz zmienil sie podczas zabezpieczania kopii. Kliknij ponownie; zachowano obie wersje.");return false;}
        accepted.fingerprint = fingerprint;
        return true;
      }
      async function flushInternal({forSwitch = false} = {}) {
        if (!initialized || startupBlocked) return false;
        // Drain edits arriving during PUT before allowing a session switch.
        for (let attempt = 0; attempt < 10; attempt++) {
          const payload = capture(), fingerprint = comparable(payload);
          await checkpoint(payload);
          if (conflict) { if(await reconcile(payload))continue;message("Konflikt wersji. Lokalne zmiany sa zachowane. Otworz Sesje i wybierz zapis: po potwierdzeniu zachowamy osobna kopie bez nadpisywania serwera."); return false; }
          if (fingerprint === previous) {
            await token();
            if (comparable(capture()) === fingerprint) return true;
            continue;
          }
          const draft = payload.draft;
          if (!revision && !allowEmpty && !edits && !payload.products.length && !draft?.title?.trim() && !draft?.enteredPartNumber?.trim() && !draft?.photoNames?.length) {
            // Catalog/shipping defaults can change after startup without user work.
            // Keep the checkpoint, skip its PUT, but do not trap navigation here.
            if (forSwitch) return true;
            message("Nie wysylamy pustego formularza startowego. Zmiany pozostaja w kopii lokalnej.");
            return false;
          }
          try {
            const result = await request("/session", "PUT", {id, revision, payload});
            if (!Number.isSafeInteger(result.revision) || result.revision !== revision + 1) throw Object.assign(Error("Niezgodna wersja odpowiedzi. Nie ponawiamy nadpisywania."), {conflict:true});
            revision = result.revision; previous = fingerprint; baseline = clone(payload);
            await checkpoint(); message(`Zapisano automatycznie (wersja ${revision}). Zdjecia pozostaja lokalne.`);
          } catch (error) {
            conflict = Boolean(error.conflict); await checkpoint();
            if(conflict&&await reconcile(payload))continue;
            message(`${error.message} Kopia lokalna zachowana. ${conflict ? "Uzyj odzyskiwania." : "Autozapis ponowi probe po polaczeniu."}`); return false;
          }
        }
        message("Poczekaj na zapis aktualnych zmian przed zmiana sesji."); return false;
      }
      function save() {
        if (!savePending) savePending = exclusive(flushInternal).finally(() => { savePending = null; });
        return savePending;
      }
      async function activate(payload, nextId, nextRevision) {
        const before = capture(), old = {id, revision, previous, baseline, conflict, startupBlocked, allowEmpty};
        if (!await canChange() || comparable(capture()) !== comparable(before)) throw Error("Poczekaj na zakonczenie zmian i biezacej operacji.");
        clearTimeout(backupTimer); clearTimeout(timer); restoring = true;
        try {
          await restore(validate(payload));
          id = nextId; revision = nextRevision; conflict = startupBlocked = false; allowEmpty = true;
          baseline = nextRevision ? clone(payload) : null;
          previous = nextRevision ? comparable(capture()) : ""; await checkpoint();
        } catch (error) {
          ({id, revision, previous, baseline, conflict, startupBlocked, allowEmpty} = old);
          try { await restore(before); }
          catch (rollbackError) {
            // Neither the UI nor its identity is trustworthy after a failed rollback.
            // Do not let a pending backup timer replace the last known-good checkpoint.
            startupBlocked = true; initialized = false;
            throw Error(`Odtwarzanie i cofniecie zmian nie powiodly sie. Autozapis zablokowany; wyeksportuj prace. ${rollbackError.message}`);
          }
          throw error;
        } finally { restoring = false; }
      }
      function open(sessionId) {
        return exclusive(async () => {
          const accepted={};
          if (!uuid(sessionId) || !await prepareSwitch(accepted)) return false;
          const result = await request(`/session?id=${sessionId}`), payload = serverPayload(result);
          if (!await prepareSwitch(accepted)) return false; // Preserve edits made during GET too.
          await activate(payload, sessionId, result.revision); dialog.close(); return true;
        });
      }
      function rotateSession(payloadDraft, {continuation = false} = {}) {
        return exclusive(async () => {
          const supplied = payloadDraft == null ? null : clone(payloadDraft);
          if (!await prepareSwitch({})) return false;
          const current = capture(), nextId = crypto.randomUUID();
          const payload = supplied?.format ? validate(supplied) : validate({format, version:1, name:window.SessionSeries?.nextName(current.name || name(id)) || name(nextId), products:[], vehicles:current.vehicles || [], draft:supplied || undefined, activeProductId:""});
          if (!supplied) { if (!continuation) payload.name = name(nextId); delete payload.draft; }
          await activate(payload, nextId, 0); return flushInternal();
        });
      }
      function changed() {
        if (restoring) return;
        edits++; clearTimeout(backupTimer); clearTimeout(timer);
        backupTimer = setTimeout(() => { void ready.then(() => initialized && !restoring && checkpoint()).catch(error => message(`Kopia lokalna niedostepna: ${error.message}`)); }, 150);
        timer = setTimeout(() => void save(), 1500);
      }
      // Move old file controls, preserving all existing nodes/listeners and legacy files.
      const controls = node("div", "", "standardSessionsControls");
      controls.className = "cloud-session-controls session-storage-group"; controls.setAttribute("aria-label", "Sesje");
      const show = node("button", "Sesje", "standardSessionsOpen");
      controls.append(show, node("small", "Automatyczny zapis na koncie. Kopia offline na tym urzadzeniu."));
      const files = document.querySelector(".session-file-controls"); files.after(controls);
      const dialog = node("dialog", "", "standardSessionsDialog"), list = node("div", "", "standardSessionsList");
      const create = node("button", "+ Nowa sesja", "standardSessionsNew"), refreshButton = node("button", "Odswiez", "standardSessionsRefresh"), close = node("button", "Zamknij");
      const recovery = node("details", "", "standardSessionsRecovery"), recoveryList = node("div", "", "standardSessionsBackups");
      const exportButton = node("button", "Eksportuj biezaca kopie JSON"), forkButton = node("button", "Zachowaj biezaca prace jako nowa sesje"), retryButton = node("button", "Ponow zapis");
      recovery.append(node("summary", "Historia i odzyskiwanie"), files, exportButton, forkButton, retryButton, recoveryList);
      const dialogStatus=node("p", "", "standardSessionsStatus");dialogStatus.setAttribute("role","status");
      dialog.append(node("h2", "Sesje"), create, refreshButton, dialogStatus, list, recovery, close); document.body.append(dialog);
      const download = (payload, label = "sesja") => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {type:"application/json"}));
        const link = node("a"); link.href = url; link.download = `${label}.wystawiacz.json`; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      async function refresh() {
        await ready;
        try {
          const rows = new Map(); let offset = 0;
          for (;;) {
            const data = await request(`/unified-sessions?limit=100&offset=${offset}`);
            if (data.owner !== owner || data.complete !== true || !Array.isArray(data.sessions)) throw Error("Niepelny katalog sesji. Pozostawiono poprzednia liste.");
            for (const entry of data.sessions) {
              // Keep original STANDARD identities even when a TOOLS copy is preferred.
              const refs = [...(entry.workspaces || [])];
              if (entry.format === format) refs.push({workspaceId:entry.workspaceId || entry.id, format});
              if (entry.legacyWorkspaceId) refs.push({workspaceId:entry.legacyWorkspaceId, format});
              for (const ref of refs) if (ref.format === format || ref.format == null) {
                if (!uuid(ref.workspaceId)) throw Error("Nieprawidlowa sesja w katalogu.");
                rows.set(ref.workspaceId, {...entry, id:ref.workspaceId});
              }
            }
            if (data.nextOffset == null) break;
            if (!Number.isSafeInteger(data.nextOffset) || data.nextOffset <= offset) throw Error("Nieprawidlowa strona katalogu.");
            offset = data.nextOffset;
          }
          const elements = [];
          for (const entry of rows.values()) {
            const date=Number.isFinite(Date.parse(entry.updated_at))?new Date(entry.updated_at).toLocaleString('pl-PL'):'';
            const row = node("div"), button = node("button", `${entry.name || "Sesja"}${date?' - '+date:''} [${entry.id.slice(0,8)}...${entry.id.slice(-8)}]`);
            button.title = entry.id; button.dataset.sessionId = entry.id; button.onclick = () => void open(entry.id);
            const history = node("details"), versions = node("div"); history.append(node("summary", "Historia / eksport"), versions);
            history.ontoggle = async () => {
              if (!history.open) return;
              try {
                const data = await request(`/versions?id=${entry.id}`); versions.replaceChildren();
                for (const version of data.versions || []) {
                  const button = node("button", `Eksport wersji ${version.revision}`);
                  button.onclick = async () => {
                    try { const old = await request(`/session?id=${entry.id}&revision=${version.revision}`); download(old.payload, `${entry.id}-v${version.revision}`); }
                    catch (error) { message(error.message); }
                  }; versions.append(button);
                }
              } catch (error) { message(error.message); }
            }; row.append(button, history); elements.push(row);
          }
          list.replaceChildren(...elements); if (!rows.size) list.textContent = "Nie masz jeszcze zapisanych sesji STANDARD.";
          return true;
        } catch (error) { message(error.message); return false; }
      }
      async function backups() {
        await ready; if (!db) return;
        const records = await storage(db, "readonly", store => store.getAll()); recoveryList.replaceChildren();
        for (const record of records.filter(row => row.owner === owner && row.payload)) {
          const label=record.key.includes(':recovery:')?'Kopia sprzed rozstrzygniecia konfliktu: ':'';
          const row = node("div", `${label}${record.payload.name || "Kopia"} (${record.updatedAt}) `), button = node("button", "Eksportuj kopie lokalna");
          button.onclick = () => download(record.payload, `${record.id}-recovery`); row.append(button); recoveryList.append(row);
        }
      }
      function recoverAsNew() {
        return exclusive(async () => {
          if (!initialized || !await canChange()) return false;
          await token(); const payload = capture(); await checkpoint(payload);
          const nextId = crypto.randomUUID(); payload.name = `${(payload.name || "Sesja").slice(0,90)} - odzysk ${nextId.slice(0,8)}`;
          await activate(payload, nextId, 0); return flushInternal();
        });
      }
      show.onclick = () => { dialog.showModal(); void refresh(); };
      create.onclick = async () => { if(await rotateSession())dialog.close(); }; refreshButton.onclick = () => void refresh(); close.onclick = () => dialog.close();
      retryButton.onclick = () => void save(); forkButton.onclick = () => void recoverAsNew();
      exportButton.onclick = () => { try { download(snapshot()); } catch (error) { message(error.message); } };
      recovery.ontoggle = () => { if (recovery.open) void backups().catch(error => message(error.message)); };
      // Run before app.js's old import listener can replace unsaved work.
      const fileInput = files.querySelector("input[type=file]");
      if (fileInput) fileInput.addEventListener("change", event => {
        event.stopImmediatePropagation(); const file = fileInput.files?.[0]; if (!file) return;
        void exclusive(async () => {
          const payload = validate(JSON.parse(await file.text()));
          if (!await flushInternal()) return false;
          await activate(payload, crypto.randomUUID(), 0); fileInput.value = ""; return flushInternal();
        });
      }, true);
      for (const type of ["input", "change", "wystawiacz-session-change"]) document.addEventListener(type, changed);
      window.addEventListener("online", () => void save());
      setInterval(() => { if (!document.hidden) void save(); }, 15000);
      document.addEventListener("visibilitychange", () => { if (document.hidden) void save(); });
      window.addEventListener("beforeunload", event => {
        let dirty = edits > 0;
        try { dirty = startupBlocked || conflict || (!initialized ? dirty : comparable(capture()) !== previous); } catch { dirty = true; }
        if (pending || dirty) { event.preventDefault(); event.returnValue = ""; }
      });
      // Parent: await ready/flush; at 100 use await continueSession(getFormProduct('draft')).
      // newSession is now async and protected, never an unconditional identity reset.
      return {ready, save, flush:save, failureReason:()=>status.textContent, newSession:rotateSession, rotateSession, continueSession:payload => rotateSession(payload, {continuation:true}), open, refresh, recoverAsNew};
    }
  };
})();
