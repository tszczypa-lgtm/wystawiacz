window.CloudSessions = {
  mount({ snapshot, restore, status }) {
    window.BetaSession = { snapshot, restore, status };
    const note = document.createElement("p"); note.className = "beta-storage-note";
    note.textContent = window.BetaRelease ? "Osobny autozapis na tym komputerze, razem ze zdjeciami i komentarzami. Listy standardowego Wystawiacza pozostaja bez zmian. Zachowaj oryginalny folder zdjec; eksport JSON nie zawiera zdjec." : "BETA: osobny autozapis na tym komputerze (wraz ze zdjeciami i nagraniami). Stabilne sesje na serwerze nie sa uzywane. Eksport JSON nie zawiera plikow audio ani zdjec.";
    document.querySelector(".session-file-controls").after(note);
    if (!window.BetaRelease) return { newSession() {}, save() { return window.BetaWorkflow?.save(); } };
    note.textContent = "Pola aukcji i wyniki AI zapisujemy na koncie. Na drugim komputerze wskaz ten sam folder zdjec; zdjecia i nagrania pozostaja lokalne.";
    const controls = document.createElement("div"); controls.className = "beta-actions"; controls.id = "sharedListingControls";
    controls.innerHTML = '<button type="button">Zapisz na koncie</button><button type="button">Otworz z konta</button><small role="status"></small>';
    note.after(controls);
    const message = controls.querySelector("small"), buttons = controls.querySelectorAll("button"); message.id = "sharedListingStatus";
    let unsynced = false;
    const notify = (text, error = false) => {
      message.textContent = text; message.setAttribute("role", error ? "alert" : "status"); unsynced = error;
      const badge = document.getElementById("sharedListingBadge");
      if (badge) { badge.textContent = error ? "Blad zapisu na koncie - otworz Sesje" : "Zapis na koncie OK"; badge.title = text; badge.setAttribute("role", error ? "alert" : "status"); }
    };
    async function request(path, method = "GET", payload) {
      const token = await window.getWystawiaczToken();
      const response = await fetch(`/api/workspace${path}`, { method, cache: "no-store", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: payload ? JSON.stringify(payload) : undefined, signal: AbortSignal.timeout(25000) });
      if (response.status === 404 && method === "GET") return null;
      const data = await response.json();
      if (response.status === 409) throw Object.assign(Error("Sesja zmienila sie na drugim komputerze. Nie nadpisano zmian; otworz najnowsza z konta."), { status: 409 });
      if (!response.ok) throw Error(data.message || "Nie odczytano zapisu z konta.");
      return data;
    }
    let connected = false, saving = false, queued = false, acknowledged = 0;
    let manualId = window.BetaActiveSession?.workspaceId || window.BetaStorage.getItem("shared-manual-session-id") || crypto.randomUUID();
    if(!window.BetaActiveSession)window.BetaStorage.setItem("shared-manual-session-id", manualId);
    const shared = window.SharedListingSessions.create({ request, apply: (payload, expected) => window.BetaWorkflow.applyShared(payload, expected), notify,loadBaseline:id=>window.BetaWorkflow.readSyncBaseline?.(id),saveBaseline:(id,value)=>window.BetaWorkflow.writeSyncBaseline?.(id,value) });
    async function save() {
      if (!connected || !window.BetaWorkflow?.cloudReady()) return false;
      if (saving) { queued = true; return false; }
      saving = true;
      try { do {
        queued = false;
        if(!connected||!window.BetaWorkflow?.cloudReady())return false;
        const payload=window.BetaSession.snapshot();
        if(!payload.products.length&&!payload.unifiedSession?.new)return false;
        unsynced=true;
        await shared.save(payload, manualId);
        if(!unsynced)acknowledged++;
      } while (queued); }
      catch(error){notify(`Nie zsynchronizowano: ${error.message}`,true);}
      finally { saving = false; }
      return connected&&window.BetaWorkflow?.cloudReady()&&!unsynced;
    }
    window.addEventListener("beforeunload", event => { if (saving || queued || unsynced) { event.preventDefault(); event.returnValue = ""; } });
    window.addEventListener("online", () => { void save(); });
    const refresh = () => { if (!document.hidden) return save(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    setInterval(refresh, 15000);
    window.BetaShared = {
      connect() { connected = true; return save(); }, save, refresh,
      async flush() {
        if(!connected||!window.BetaWorkflow?.cloudReady())return false;
        const before=acknowledged;
        await save();const until=Date.now()+30000;
        while((saving||queued)&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,25));
        return connected&&window.BetaWorkflow?.cloudReady()&&!saving&&!queued&&!unsynced&&acknowledged>before;
      },
      async loadPhone(id) {
        try {
        const local = JSON.parse(JSON.stringify(window.BetaSession.snapshot()));
        const remote = await shared.phone(id);
        if (!remote) return;
        let ordinaryConflict = false;
        const products = remote.products.map(product => {
          const current = local.products.find(value => value.id === product.id);
          if (!current || window.SharedListingSessions.placeholder(current)) return product;
          if (window.SharedListingSessions.ordinaryContent({products:[current]}) !== window.SharedListingSessions.ordinaryContent({products:[product]})) {
            ordinaryConflict = true;
            return window.SharedListingSessions.receipts({products:[current]}, {products:[product]}).products[0];
          }
          return window.SharedListingSessions.merge({products:[current]}, {products:[current]}, {products:[product]}).products[0];
        });
        const vehicles = [...local.vehicles, ...(remote.vehicles || []).filter(vehicle => !local.vehicles.some(value => value.id === vehicle.id))];
        await window.BetaWorkflow.applyShared(window.SessionSafety.validate({...remote, products, vehicles}), {...local, products:local.products.filter(product => remote.products.some(value => value.id === product.id))});
        if (ordinaryConflict) throw Error("Ta sesja ma inne rozpoznane dane na koncie. Odczytano potwierdzenia publikacji, ale nie nadpisano Twoich pol. Zapisz JSON i otworz wspolna wersje przez Otworz z konta.");
        notify("Wczytano rozpoznanie AI z konta. Nie trzeba analizowac ponownie.");
        } catch (error) { shared.block(); notify(error.message, true); throw error; }
      }
    };
    buttons[0].onclick = () => { if (!window.BetaWorkflow?.cloudReady()) { notify("Najpierw przywroc lokalna liste i zakoncz przetwarzanie.", true); return; } shared.retry(); void save(); };
    buttons[1].onclick = async () => {
      if(window.UnifiedSessions){window.UnifiedSessions.open();return;}
      if (saving || !window.BetaWorkflow?.cloudReady()) { notify("Najpierw przywroc lokalna liste i zakoncz przetwarzanie.", true); return; }
      const dialog = document.createElement("dialog"), heading = document.createElement("h2"), list = document.createElement("div"), close = document.createElement("button");
      heading.textContent = "Wspolne sesje na koncie"; close.textContent = "Zamknij"; close.onclick = () => { dialog.close(); dialog.remove(); }; dialog.append(heading, list, close); document.body.append(dialog); dialog.showModal();
      try {
        const data = await request("/sessions?kind=tools");
        if (!data.sessions.length) list.textContent = "Brak wspolnych sesji. Otworz rozpoznana liste na pierwszym komputerze i poczekaj na zapis na koncie.";
        for (const entry of data.sessions) {
          const button = document.createElement("button"); button.textContent = `${entry.name} - ${new Date(entry.updated_at).toLocaleString("pl-PL")}`;
          button.onclick = async () => {
            if (saving || !window.BetaWorkflow.cloudReady() || !confirm("Otworzyc wspolna sesje? Biezaca lista zostanie zastapiona. Najpierw zapisz kopie JSON, jesli masz niezapisane zmiany.")) return;
            button.disabled = true;
            try {
              shared.reset(); const payload = await shared.read(entry.id);
              if (!payload) throw Error("Sesja nie jest juz dostepna.");
              await window.BetaSession.restore(payload);
              manualId = entry.id; window.BetaStorage.setItem("shared-manual-session-id", manualId);
              await window.BetaWorkflow.save(); dialog.close(); dialog.remove(); notify("Otwarto wspolna sesje z wynikami AI. Wskaz folder zdjec na tym komputerze.");
            } catch (error) { notify(error.message, true); } finally { button.disabled = false; }
          };
          list.append(button);
        }
      } catch (error) { list.textContent = error.message; }
    };
    return { newSession() { shared.reset(); manualId = crypto.randomUUID(); window.BetaStorage.setItem("shared-manual-session-id", manualId); }, save() { return window.BetaWorkflow?.save(); } };
  }
};
