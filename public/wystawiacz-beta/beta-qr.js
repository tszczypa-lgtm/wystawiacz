(function () {
  const payload = "WYSTAWIACZ:BETA:SEPARATOR:1";
  const collator = new Intl.Collator("pl", { numeric: true, sensitivity: "base" });
  const compare = (a, b) => collator.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  function paint(canvas) {
    if (typeof qrcode !== "function") throw new Error("Nie zaladowano generatora QR. Odswiez bete.");
    const code = qrcode(0, "H"); code.addData(payload); code.make();
    const modules = code.getModuleCount(), cell = 10, margin = 4;
    canvas.width = canvas.height = (modules + 2 * margin) * cell;
    const context = canvas.getContext("2d"); context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height); context.fillStyle = "black";
    for (let y = 0; y < modules; y++) for (let x = 0; x < modules; x++) if (code.isDark(y, x)) context.fillRect((x + margin) * cell, (y + margin) * cell, cell, cell);
    return canvas;
  }
  function partition(items, boundaries, after = new Set()) {
    const groups = []; let group = [];
    const flush = () => { if (group.length) groups.push(group); group = []; };
    for (const item of items) {
      if (boundaries.has(item.name)) flush();
      if (item.kind === "separator") { flush(); continue; }
      group.push(item.name);
      if (after.has(item.name)) flush();
    }
    flush(); return groups;
  }
  window.BetaQR = { payload, paint, partition, compare, mount(options) {
    const manual = new Set(), manualAfter = new Set(), cache = new WeakMap(), recognized = new Set();
    let scanning = false, cancelled = false, preview = null, revision = 0;
    const toolbar = document.createElement("div"); toolbar.className = "beta-qr-tools";
    toolbar.innerHTML = '<button id="betaMakeQR" type="button">Utworz QR</button><button id="betaSplitAI" type="button" title="Lokalny podzial calego folderu po QR i recznych separatorach. Bez wysylania zdjec do AI.">Utworz aukcje AI</button><button id="betaCancelSplit" type="button" hidden>Anuluj skanowanie</button><small id="betaQrStatus" role="status"></small>';
    document.querySelector(".photos-card .card-heading").after(toolbar);
    const inline = document.createElement("div"); inline.id = "betaManualSeparators";
    inline.setAttribute("role", "group"); inline.setAttribute("aria-label", "Reczny podzial zdjec");
    inline.innerHTML = '<small id="betaManualTarget"></small><button id="betaManualQR" type="button" aria-pressed="false">Separator przed</button><button id="betaManualAfterQR" type="button" aria-pressed="false">Separator po</button><small id="betaManualStatus" role="status"></small>';
    const style = document.createElement("style");
    style.textContent = '#betaManualSeparators{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0;font-size:11px;color:#64748b}#betaManualSeparators[hidden]{display:none}#betaManualSeparators button{font:inherit;border:1px solid #cbd5e1;border-radius:5px;background:transparent;color:inherit;padding:3px 6px;cursor:pointer}#betaManualSeparators button[aria-pressed="true"]{border-color:#7c3aed;color:#7c3aed}#betaManualSeparators button:disabled{opacity:.5;cursor:default}#betaManualStatus{flex-basis:100%}.beta-manual-boundary-badge{display:block;font-size:9px;color:#7c3aed;pointer-events:none}';
    document.head.append(style);
    document.querySelector(".photos-card .card-heading").after(inline);
    const el = id => document.getElementById(id);
    const report = (message, error = false, manualEdit = false) => { for (const id of ["betaQrStatus", "betaManualStatus"]) { el(id).textContent = id === (manualEdit ? "betaManualStatus" : "betaQrStatus") ? message : ""; el(id).classList.toggle("error", error); } };
    const qrDialog = document.createElement("dialog"); qrDialog.id = "betaQrDialog";
    qrDialog.innerHTML = '<h2>Nastepna czesc</h2><canvas id="betaQrCanvas" aria-label="Kod QR separatora aukcji"></canvas><p>Fotografuj te sama kartke przed kazda kolejna czescia. QR zaczyna nowa aukcje; samo zdjecie QR nie trafi do opisu ani galerii aukcji.</p><div class="beta-actions"><button id="betaPrintQR" type="button">Drukuj</button><button id="betaDownloadQR" type="button">Zapisz PNG</button><button id="betaCloseQR" type="button">Zamknij</button></div>';
    const splitDialog = document.createElement("dialog"); splitDialog.id = "betaSplitDialog";
    splitDialog.innerHTML = '<h2>Sprawdz podzial zdjec</h2><p id="betaSplitSummary"></p><ol id="betaSplitPreview"></ol><small>Sprawdz zakresy zdjec: niewyrazny QR moze nie zostac rozpoznany. Zdjecia przed pierwszym separatorem tez tworza aukcje. Istniejacych aukcji i komentarzy nie nadpisujemy.</small><div class="beta-actions"><button id="betaConfirmSplit" type="button">Utworz aukcje na liscie</button><button id="betaCloseSplit" type="button">Wroc do zdjec</button></div>';
    document.body.append(qrDialog, splitDialog);
    function ordered() {
      const photos = [...options.state.localPhotosByName.values()];
      const separators = new Map();
      for (const photo of photos) if (photo.betaSeparatorBefore) {
        const linked = separators.get(photo.betaSeparatorBefore) || []; linked.push(photo); separators.set(photo.betaSeparatorBefore, linked);
      }
      const positions=new Map((options.state.photoOrder||[]).map((name,index)=>[name,index]));
      const byOrder=(a,b)=>positions.has(a.name)||positions.has(b.name)?(positions.get(a.name)??Number.MAX_SAFE_INTEGER)-(positions.get(b.name)??Number.MAX_SAFE_INTEGER)||compare(a,b):compare(a,b);
      const originals = photos.filter(photo => !photo.betaSeparatorBefore).sort(byOrder), names = new Set(originals.map(photo => photo.name));
      return [...originals.flatMap(photo => [...(separators.get(photo.name) || []), photo]), ...photos.filter(photo => photo.betaSeparatorBefore && !names.has(photo.betaSeparatorBefore))];
    }
    function manualTarget() { return options.state.localPhotosByName.get(options.previewName())?.betaSeparatorBefore || options.previewName(); }
    function signature() { return JSON.stringify(options.state.products.map(product => [product.id, product.photoNames || []])); }
    function sameFiles(photos) { const now = ordered(); return now.length === photos.length && now.every((photo, index) => photo.name === photos[index].name && photo.file === photos[index].file); }
    function decorate() {
      document.querySelectorAll("#photoGrid [data-photo-name]").forEach(button => {
        button.querySelector(".beta-separator-badge")?.remove();
        button.querySelector(".beta-manual-boundary-badge")?.remove();
        const name = button.dataset.photoName, text = recognized.has(name) || options.state.localPhotosByName.get(name)?.betaSeparatorBefore ? "QR SEPARATOR" : "";
        button.classList.toggle("beta-boundary-photo", Boolean(text));
        if (text) { const badge = document.createElement("span"); badge.className = "beta-separator-badge"; badge.textContent = text; button.append(badge); }
        const boundaries = [manual.has(name) ? "PODZIAL PRZED" : "", manualAfter.has(name) ? "PODZIAL PO" : ""].filter(Boolean);
        if (boundaries.length) { const badge = document.createElement("span"); badge.className = "beta-manual-boundary-badge"; badge.textContent = boundaries.join(" / "); button.append(badge); }
      });
    }
    function refresh() {
      const locked = options.blocked();
      el("betaSplitAI").disabled = scanning || locked || !options.state.localPhotosByName.size;
      el("betaMakeQR").disabled = scanning || locked;
      inline.hidden = Boolean(document.body.dataset.betaMode && document.body.dataset.betaMode !== "ai");
      const name = manualTarget(), photo = options.state.localPhotosByName.get(name);
      el("betaManualTarget").textContent = name ? `Podzial przy: ${name}` : "Wybierz zdjecie, potem wstaw separator:";
      for (const [id, boundaries, side] of [["betaManualQR", manual, "przed"], ["betaManualAfterQR", manualAfter, "po"]]) {
        el(id).disabled = scanning || locked || !photo || recognized.has(name) || Boolean(photo.betaSeparatorBefore);
        el(id).setAttribute("aria-pressed", String(boundaries.has(name)));
        el(id).textContent = boundaries.has(name) ? `Usun separator ${side}` : `Separator ${side}`;
        el(id).title = `Reczny podzial ${side} wybranym zdjeciem; nie zmienia istniejacych aukcji ani nie tworzy zdjecia QR`;
      }
      el("betaCancelSplit").hidden = !scanning;
      decorate();
    }
    function allowed(manualEdit = false) {
      if (options.allowed()) return true;
      report(options.blockReason?.() || "Operacja chwilowo zablokowana. Zakoncz nagranie lub przywroc lokalny zapis bety.", true, manualEdit);
      return false;
    }
    const render = renderPhotos;
    renderPhotos = function () {
      options.state.localPhotosByName = new Map(ordered().map(photo => [photo.name, photo]));
      render(); refresh();
    };
    const toggle = togglePhoto;
    togglePhoto = function (name) { if (recognized.has(name) || options.state.localPhotosByName.get(name)?.betaSeparatorBefore) { options.selectPreview?.(name); renderPhotos(); return; } toggle(name); };
    el("betaMakeQR").onclick = () => { try { paint(el("betaQrCanvas")); qrDialog.showModal(); } catch (error) { report(error.message, true); } };
    el("betaCloseQR").onclick = () => qrDialog.close();
    el("betaPrintQR").onclick = () => window.print();
    el("betaDownloadQR").onclick = () => { const link = document.createElement("a"); link.download = "separator-aukcji.png"; link.href = el("betaQrCanvas").toDataURL("image/png"); link.click(); };
    function toggleBoundary(boundaries) {
      if (!allowed(true) || scanning) return;
      const name = manualTarget(); if (!options.state.localPhotosByName.has(name)) return;
      if (recognized.has(name) || options.state.localPhotosByName.get(name)?.betaSeparatorBefore) return;
      try {
        if (boundaries.has(name)) boundaries.delete(name); else boundaries.add(name);
        revision++; renderPhotos(); options.changed(); report("");
      } catch (error) { report(error.message, true, true); }
    }
    el("betaManualQR").onclick = () => toggleBoundary(manual);
    el("betaManualAfterQR").onclick = () => toggleBoundary(manualAfter);
    new MutationObserver(refresh).observe(document.body, { attributes: true, attributeFilter: ["data-beta-mode"] });
    async function decode(photo) {
      if (cache.has(photo.file)) return cache.get(photo.file);
      if (typeof jsQR !== "function") throw new Error("Nie zaladowano czytnika QR. Odswiez bete.");
      const file = window.PhotoUpload?.needsConversion(photo.file) ? await window.PhotoUpload.prepare(photo.file) : photo.file;
      const url = URL.createObjectURL(file), image = new Image(); let timer;
      try {
        image.src = url;
        await Promise.race([image.decode(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Przekroczono czas odczytu zdjecia")), 15000); })]);
        if (cancelled) throw new DOMException("Anulowano", "AbortError");
        if (!image.naturalWidth || !image.naturalHeight) throw new Error("Nieprawidlowe zdjecie");
        const ratio = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio)); canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
        const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(pixels.data, canvas.width, canvas.height, { inversionAttempts: "attemptBoth" });
        const kind = result?.data === payload ? "separator" : result ? "foreign" : "photo";
        cache.set(photo.file, kind); return kind;
      } finally { clearTimeout(timer); URL.revokeObjectURL(url); image.src = ""; }
    }
    async function scan() {
      if (scanning || !allowed()) return;
      options.beforeScan();
      const photos = ordered(), startSignature = signature(), startRevision = revision;
      if (!photos.length) { report("Najpierw wskaz folder zdjec.", true); return; }
      if (photos.length > 5000) { report("Podziel folder na maksymalnie 5000 zdjec na jeden skan.", true); return; }
      scanning = true; cancelled = false; preview = null; refresh(); options.busyChanged();
      const items = []; let qrCount = 0, foreignCount = 0;
      try {
        for (let index = 0; index < photos.length; index++) {
          if (cancelled) throw new DOMException("Anulowano", "AbortError");
          const photo = photos[index]; report(`Szukam QR lokalnie: ${index + 1}/${photos.length} - ${photo.name}`);
          await new Promise(resolve => setTimeout(resolve, 0));
          let kind;
          try { kind = await decode(photo); } catch (error) { if (error.name === "AbortError") throw error; throw new Error(`Nie odczytano ${photo.name}. Niczego nie dodano. Sprawdz format JPEG/PNG/WebP i plik.`); }
          items.push({ name: photo.name, kind });
          if (kind === "separator") { qrCount++; recognized.add(photo.name); }
          if (kind === "foreign") foreignCount++;
        }
        if (cancelled) throw new DOMException("Anulowano", "AbortError");
        if (!sameFiles(photos) || signature() !== startSignature || revision !== startRevision) throw new Error("Zdjecia lub aukcje zmienily sie podczas skanowania. Uruchom podzial ponownie; niczego nie dodano.");
        const assigned = new Set(options.state.products.flatMap(product => product.photoNames || []));
        if (items.some(item => item.kind === "separator" && assigned.has(item.name))) throw new Error("Zdjecie QR jest juz w istniejacej aukcji. Najpierw usun je z jej zestawu zdjec. Niczego nie nadpisano.");
        const allGroups = partition(items, manual, manualAfter), groups = []; let skipped = 0;
        for (const group of allGroups) {
          const count = group.filter(name => assigned.has(name)).length;
          if (count && count !== group.length) throw new Error("Jeden zakres zawiera zdjecia juz przypisane i nowe. Popraw reczny separator lub istniejacy zestaw; nie zmieniamy go automatycznie.");
          if (count) skipped++; else groups.push(group);
        }
        if (!groups.length) { report(`Brak nowych aukcji. Pominieto ${skipped} juz przypisanych zestawow. Lista bez zmian.`); return; }
        if (options.state.products.length + groups.length > 2000) throw new Error("Przekroczono limit 2000 aukcji w sesji. Zapisz obecna sesje i podziel folder.");
        preview = { groups, photos, signature: startSignature, revision: startRevision };
        el("betaSplitSummary").textContent = `${groups.length} nowych aukcji, ${groups.reduce((sum, group) => sum + group.length, 0)} zdjec czesci. Kolejnosc zdjec z sesji (dla folderu: 1, 2, 10). QR: ${qrCount}, reczne separatory: ${photos.filter(photo => manual.has(photo.name)).length + photos.filter(photo => manualAfter.has(photo.name)).length}. Pominiete istniejace zestawy: ${skipped}.${foreignCount ? ` Obce QR: ${foreignCount} - zachowano jako zwykle zdjecia.` : ""}${!qrCount && !manual.size && !manualAfter.size ? " Brak separatorow: wszystkie zdjecia utworza jedna aukcje. Mozesz wrocic i dodac reczne separatory." : ""}`;
        const list = el("betaSplitPreview"); list.replaceChildren();
        for (const group of groups) { const row = document.createElement("li"); row.textContent = `${group[0]}${group.length > 1 ? ` - ${group.at(-1)}` : ""} (${group.length} zdj.)`; list.append(row); }
        report(`Rozpoznano ${qrCount} QR. Sprawdz podzial przed utworzeniem listy. Zdjecia nie byly wysylane do AI.`);
      } catch (error) { report(error.name === "AbortError" ? "Anulowano skanowanie. Lista aukcji pozostala bez zmian." : error.message, true); }
      finally { scanning = false; refresh(); options.busyChanged(); if (preview) splitDialog.showModal(); }
    }
    el("betaSplitAI").onclick = () => void scan();
    el("betaCancelSplit").onclick = () => { cancelled = true; report("Anuluje skanowanie..."); };
    el("betaCloseSplit").onclick = () => { preview = null; splitDialog.close(); };
    splitDialog.addEventListener("cancel", () => { preview = null; });
    document.addEventListener("keydown", event => { if (event.key === "Escape" && scanning) { cancelled = true; event.preventDefault(); } });
    el("betaConfirmSplit").onclick = () => {
      if (!preview || !allowed()) return;
      if (!sameFiles(preview.photos) || signature() !== preview.signature || revision !== preview.revision) { report("Dane zmienily sie od podgladu. Uruchom podzial ponownie; nie dodano aukcji.", true); preview = null; splitDialog.close(); return; }
      const groups = preview.groups; preview = null; splitDialog.close();
      options.create(groups);
      report(`Utworzono ${groups.length} aukcji na zwyklej liscie. Wybierz Edytuj przy aukcji, aby nagrac komentarz pod zdjeciami.`);
    };
    renderPhotos();
    return { get busy() { return scanning; }, refresh,
      cancel() { cancelled=true;preview=null;if(splitDialog.open)splitDialog.close();if(qrDialog.open)qrDialog.close(); },
      snapshot() { return [...manual, ...[...manualAfter].map(name => ({ name, side: "after" }))]; },
      restore(names) {
        manual.clear(); manualAfter.clear(); recognized.clear();
        if (Array.isArray(names)) for (const value of names.slice(0, 10000)) {
          const name = typeof value === "string" ? value : value?.side === "after" ? value.name : null;
          if (typeof name === "string" && name.length > 0 && name.length <= 1000) (typeof value === "string" ? manual : manualAfter).add(name);
        }
        // Legacy generated QR images remain photos; never delete files or rebuild auctions on restore.
        for (const photo of options.state.localPhotosByName.values()) if (photo.betaSeparatorBefore) {
          recognized.add(photo.name); cache.set(photo.file, "separator");
        }
        revision++; renderPhotos();
      }
    };
  } };
})();
