(function () {
  const clone = value => JSON.parse(JSON.stringify(value));
  function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
    return value;
  }
  const content = payload => JSON.stringify(stable({ products: payload.products, vehicles: payload.vehicles || [] }));
  const placeholder = product => !product.betaAIProposal && !product.betaAIStatus && !product.betaAIResult && !product.betaAIApplied && !product.enteredPartNumber && !product.categoryId && !product.allegroOfferId && !product.ovokoResult && !product.price && !product.betaLocation && !product.ovokoListing?.enabled && !Object.keys(product.parameterValues || {}).length && (!product.descriptionText || product.descriptionText === "{{TYTUL}}\n\nCzesc uzywana. Stan do sprawdzenia.\n\n{{AUTO}}") && /^Czesc \d+$/i.test(product.title || "");
  async function phoneId(id) {
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`wystawiacz-tools-phone-v1:${id}`))).slice(0, 16);
    bytes[6] = (bytes[6] & 15) | 80; bytes[8] = (bytes[8] & 63) | 128;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  }
  function create({ request, apply, notify }) {
    const known = new Map();
    let blocked = false;
    const conflict = () => Error("Drugi komputer ma inna wersje aukcji. Nie nadpisano zmian. Zapisz kopie JSON i uzyj Otworz z konta, aby wybrac wspolna wersje.");
    async function read(id) {
      const result = await request(`/tool-session?id=${id}`);
      if (result) known.set(id, { revision: result.revision, payload: clone(result.payload) });
      else known.set(id, { revision: 0, payload: null });
      return result?.payload || null;
    }
    async function saveOne(id, payload) {
      if (!known.has(id)) {
        const remote = await read(id);
        if (remote && content(remote) !== content(payload)) {
          const localById = new Map(payload.products.map(product => [product.id, product]));
          // Only untouched import placeholders may be replaced automatically on first contact.
          if (remote.products.every(product => localById.has(product.id) && (placeholder(localById.get(product.id)) || content({products:[localById.get(product.id)]}) === content({products:[product]})))) {
            apply(remote, payload); notify("Wczytano rozpoznane aukcje z konta. Nie uruchamiaj AI ponownie."); return;
          }
          if (!remote.products.every(placeholder)) throw conflict();
        }
      }
      const previous = known.get(id);
      if (previous.payload && content(previous.payload) === content(payload)) return;
      const result = await request("/tool-session", "PUT", { id, revision: previous.revision, payload });
      known.set(id, { revision: result.revision, payload: clone(payload) });
    }
    return {
      read, block() { blocked = true; }, reset() { blocked = false; known.clear(); },
      async phone(id) { return read(await phoneId(id)); },
      async save(payload, manualId) {
        if (blocked || !payload.products.length) return;
        try {
          const phones = [...new Set(payload.products.map(product => product.mobileCaptureSessionId).filter(Boolean))];
          for (const phone of phones) {
            const products = payload.products.filter(product => product.mobileCaptureSessionId === phone);
            await saveOne(await phoneId(phone), { ...payload, products, draft: null, activeProductId: "", phoneSessionId: phone, name: `${payload.name || "Sesja"} - telefon ${phone.slice(0,8)}` });
          }
          if (!phones.length || payload.products.some(product => !product.mobileCaptureSessionId)) await saveOne(manualId, payload);
          notify("Zapisano na koncie. Rozpoznanie AI i pola aukcji sa dostepne na innych komputerach. Zdjecia pozostaja lokalne.");
        } catch (error) { blocked = true; notify(`Nie zsynchronizowano: ${error.message} Kopia lokalna pozostaje bez zmian.`, true); }
      }
    };
  }
  window.SharedListingSessions = { create, phoneId, content, placeholder };
})();
