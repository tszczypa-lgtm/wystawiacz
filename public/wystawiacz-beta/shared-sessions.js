(function () {
  const clone = value => JSON.parse(JSON.stringify(value));
  function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
    return value;
  }
  function comparableProduct(product) {
    return {...product,invoice:product.invoice??"VAT",taxSettings:product.taxSettings??null,...(product.ovokoListing?{ovokoListing:{price:"",vehicleId:"",vehicleName:"",categoryId:"",stockMode:"shared",...product.ovokoListing}}:{})};
  }
  const content = payload => JSON.stringify(stable({ products: payload.products.map(comparableProduct), vehicles: payload.vehicles || [] }));
  const equal = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
  const receiptKeys = ["allegroOfferId", "allegroPublicationStatus", "allegroResponse", "allegroActivationErrors", "allegroStatusCheckedAt", "allegroStatusReadError", "publishStatus", "publishError", "ovokoResult", "ovokoStatus", "ovokoError", "ovokoErrorCode", "ovokoNotes", "ovokoPendingActivation", "ovokoNativeStarted", "ovokoNativeSource"];
  const ordinary = product => Object.fromEntries(Object.entries(product).filter(([key]) => !receiptKeys.includes(key) && key !== "image"));
  const ordinaryContent = payload => content({ ...payload, products: payload.products.map(ordinary) });
  const conflict = () => Object.assign(Error("Sesja zmienila sie na drugim komputerze. Sprzeczne pola lub identyfikatory ofert; nie nadpisano zmian. Zapisz kopie JSON i uzyj Otworz z konta."), { code: "SHARED_CONFLICT" });
  function mergeValue(base, local, remote) {
    if (equal(local, remote) || equal(base, remote)) return local;
    if (equal(base, local)) return remote;
    throw conflict();
  }
  function mergeProduct(base, local, remote) {
    const result = {};
    for (const key of new Set([...Object.keys(base || {}), ...Object.keys(local), ...Object.keys(remote)])) {
      if (!receiptKeys.includes(key)) result[key] = mergeValue(base?.[key], local[key], remote[key]);
    }
    // A confirmed portal identity is monotonic, but activity is never inferred from it.
    for (const key of ["allegroOfferId", "ovokoResult"]) {
      const identity = value => String((key === "ovokoResult" ? value?.partId : value) || "");
      const values = [base?.[key], local[key], remote[key]];
      const ids = new Set(values.map(identity).filter(Boolean));
      if (ids.size > 1) throw conflict();
      if (key === "ovokoResult") {
        const sets = values.filter(value => identity(value) && value.partIds?.length).map(value => [...value.partIds].map(String).sort());
        if (sets.some(value => !equal(value, sets[0]))) throw conflict();
      }
      const confirmed = values.find(value => identity(value) && (key !== "ovokoResult" || value.done));
      const localLost = confirmed && (!identity(local[key]) || key === "ovokoResult" && !local[key]?.done);
      const remoteLost = confirmed && (!identity(remote[key]) || key === "ovokoResult" && !remote[key]?.done);
      const keys = key === "allegroOfferId" ? receiptKeys.filter(name => !name.startsWith("ovoko")) : receiptKeys.filter(name => name.startsWith("ovoko"));
      const checkedAt = product => key === "allegroOfferId" && identity(product?.[key]) && Number.isFinite(product.allegroStatusCheckedAt) ? product.allegroStatusCheckedAt : 0;
      const localTime = checkedAt(local), remoteTime = checkedAt(remote), baseTime = checkedAt(base);
      const newest = baseTime > Math.max(localTime, remoteTime) ? base : localTime > remoteTime ? local : remoteTime > localTime ? remote : null;
      for (const name of keys) {
        if (localLost || remoteLost) {
          const source = !localLost ? local : !remoteLost ? remote : base;
          result[name] = source?.[name];
        } else if (newest) {
          result[name] = newest[name];
        } else {
          // Status reads on the server supersede an unchanged local receipt.
          result[name] = mergeValue(base?.[name], local[name], remote[name]);
        }
      }
      if (confirmed) result[key] = result[key] || confirmed;
    }
    return result;
  }
  function mergeRows(base, local, remote, products) {
    const b = new Map((base || []).map(row => [row.id, row])), l = new Map(local.map(row => [row.id, row])), r = new Map(remote.map(row => [row.id, row]));
    const rows = [];
    for (const id of new Set([...l.keys(), ...r.keys(), ...b.keys()])) {
      const before = b.get(id), left = l.get(id), right = r.get(id);
      if (left && right) rows.push(products ? mergeProduct(before, left, right) : mergeValue(before, left, right));
      else {
        const value = mergeValue(before, left, right);
        if (before && products && (before.allegroOfferId || before.ovokoResult?.partId) && !value) throw conflict();
        if (value) rows.push(value);
      }
    }
    return rows;
  }
  function merge(base, local, remote) {
    return { ...local, products: mergeRows(base?.products, local.products, remote.products, true), vehicles: mergeRows(base?.vehicles, local.vehicles || [], remote.vehicles || [], false) };
  }
  function receipts(local, remote) {
    const incoming = new Map(remote.products.map(product => [product.id, product]));
    return { ...local, products: local.products.map(product => {
      const other = incoming.get(product.id);
      if (!other) return product;
      return mergeProduct(product, product, { ...ordinary(product), ...Object.fromEntries(receiptKeys.map(key => [key, other[key]])) });
    }) };
  }
  const placeholder = product => !product.betaAIProposal && !product.betaAIStatus && !product.betaAIResult && !product.betaAIApplied && !product.enteredPartNumber && !product.categoryId && !product.allegroOfferId && !product.ovokoResult && !product.price && !product.betaLocation && !product.ovokoListing?.enabled && !Object.keys(product.parameterValues || {}).length && (!product.descriptionText || product.descriptionText === "{{TYTUL}}\n\nCzesc uzywana. Stan do sprawdzenia.\n\n{{AUTO}}") && /^Czesc \d+$/i.test(product.title || "");
  async function phoneId(id) {
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`wystawiacz-tools-phone-v1:${id}`))).slice(0, 16);
    bytes[6] = (bytes[6] & 15) | 80; bytes[8] = (bytes[8] & 63) | 128;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  }
  function create({ request, apply, notify, loadBaseline, saveBaseline }) {
    const known = new Map();
    let blocked = false, generation = 0;
    async function remember(id,row){known.set(id,row);if(saveBaseline)await saveBaseline(id,clone(row));}
    async function read(id) {
      const currentGeneration = generation;
      const result = await request(`/tool-session?id=${id}`);
      if (generation !== currentGeneration) return null;
      await remember(id, result ? { revision: result.revision, payload: clone(result.payload) } : { revision: 0, payload: null });
      if (generation !== currentGeneration) return null;
      return result?.payload || null;
    }
    async function saveOne(id, payload) {
      const currentGeneration = generation;
      for (let attempt = 0; attempt < 3; attempt++) {
        if(!known.has(id)&&loadBaseline){const saved=await loadBaseline(id);if(saved&&Number.isSafeInteger(saved.revision)&&saved.revision>=0&&saved.payload?.format==="wystawiacz-beta-session"&&Array.isArray(saved.payload.products))known.set(id,clone(saved));}
        const previous = known.get(id);
        const row = await request(`/tool-session?id=${id}`);
        if (generation !== currentGeneration) return;
        const remote = row?.payload;
        let merged = payload;
        try {
        if (previous?.payload && !remote) throw conflict();
        if (remote && previous) merged = merge(previous.payload, payload, remote);
        else if (remote) {
          // Without a baseline only receipt-only differences or untouched placeholders are safe.
          if (ordinaryContent(remote) === ordinaryContent(payload)) merged = merge(payload, payload, remote);
          else {
          const localById = new Map(payload.products.map(product => [product.id, product]));
          // Only untouched import placeholders may be replaced automatically on first contact.
          if (remote.products.every(product => localById.has(product.id) && (placeholder(localById.get(product.id)) || content({products:[localById.get(product.id)]}) === content({products:[product]})))) {
            await apply(remote, payload); if (generation !== currentGeneration) return; await remember(id, { revision: row.revision, payload: clone(remote) }); notify("Wczytano rozpoznane aukcje z konta. Nie uruchamiaj AI ponownie."); return;
          }
          if (!remote.products.every(placeholder)) throw conflict();
          }
        }
        } catch (error) {
          if (remote && error.code === "SHARED_CONFLICT") {
            // Show safe receipts even when ordinary fields need human resolution. Never PUT this snapshot.
            const confirmed = receipts(payload, remote);
            if (content(confirmed) !== content(payload)) await apply(confirmed, payload);
          }
          throw error;
        }
        if (content(merged) !== content(payload)) { await apply(merged, payload); payload = merged; }
        if (generation !== currentGeneration) return;
        known.set(id, { revision: row?.revision || 0, payload: remote ? clone(remote) : null });
        if (remote && content(remote) === content(payload)) {await remember(id,{revision:row.revision,payload:clone(remote)});return;}
        try {
          const result = await request("/tool-session", "PUT", { id, revision: row?.revision || 0, payload });
          if (generation !== currentGeneration) return;
          await remember(id, { revision: result.revision, payload: clone(payload) }); return;
        } catch (error) { if (error.status !== 409 || attempt === 2) throw error; }
      }
    }
    async function refreshReceipts(id, payload) {
      const currentGeneration = generation;
      const row = await request(`/tool-session?id=${id}`);
      if (!row?.payload || currentGeneration !== generation) return;
      const confirmed = receipts(payload, row.payload);
      if (content(confirmed) !== content(payload)) await apply(confirmed, payload);
    }
    return {
      read, block() { blocked = true; }, retry() { blocked = false; }, reset() { blocked = false; generation++; known.clear(); },
      async phone(id) { return read(await phoneId(id)); },
      async save(payload, manualId) {
        if (!payload.products.length && !payload.unifiedSession?.new) return;
        payload = clone(payload);
        const currentGeneration = generation;
        try {
          const receiptsOnly = blocked;
          const ref=payload.unifiedSession;
          if(ref?.workspaceId){
            await (receiptsOnly?refreshReceipts:saveOne)(ref.workspaceId,{...payload,...(ref.captureId?{phoneSessionId:ref.captureId}:{}),...(ref.legacyWorkspaceId?{legacySessionId:ref.legacyWorkspaceId}:{})});
            if(generation!==currentGeneration)return;
            notify(receiptsOnly?"Statusy odswiezono; konflikt zmian wymaga sprawdzenia.":"Sesja zapisana na serwerze.",receiptsOnly);return;
          }
          const phones = [...new Set(payload.products.map(product => product.mobileCaptureSessionId).filter(Boolean))];
          for (const phone of phones) {
            const products = payload.products.filter(product => product.mobileCaptureSessionId === phone);
            await (receiptsOnly ? refreshReceipts : saveOne)(await phoneId(phone), { ...payload, products, draft: null, activeProductId: "", phoneSessionId: phone, name: `${payload.name || "Sesja"} - telefon ${phone.slice(0,8)}` });
            if (generation !== currentGeneration) return;
          }
          if (!phones.length || payload.products.some(product => !product.mobileCaptureSessionId)) await (receiptsOnly ? refreshReceipts : saveOne)(manualId, payload);
          if (generation !== currentGeneration) return;
          if (receiptsOnly) { notify("Statusy publikacji odswiezono. Konflikt pol nadal wymaga sprawdzenia; nie wyslano lokalnych zmian. Uzyj Otworz z konta po zapisaniu kopii JSON.", true); return; }
          notify("Zapisano na koncie. Rozpoznanie AI i pola aukcji sa dostepne na innych komputerach. Zdjecia pozostaja lokalne.");
        } catch (error) { blocked = blocked || error.code === "SHARED_CONFLICT"; notify(`Nie zsynchronizowano: ${error.message} Lokalne pola zostaly zachowane.`, true); }
      }
    };
  }
  window.SharedListingSessions = { create, phoneId, content, ordinaryContent, placeholder, merge, receipts };
})();
