(() => {
  const full = document.getElementById("catalogNumberFullTitle");
  const number = document.getElementById("catalogNumberWithSuffix");
  const suffix = document.getElementById("catalogNumberSuffix");
  let mode = "title";
  let context = () => ({ products: [] });
  const normalize = value => String(value || "").trim().replace(/\s+/g, " ");
  const key = value => normalize(value).toLocaleLowerCase("pl");
  function fallback(title, settings = context()) {
    const word = normalize(title).split(" ")[0];
    if (!word) return null;
    const base = [word, normalize(settings.vehicle?.buttonLabel || settings.vehicle?.short), suffix.value.trim()].filter(Boolean).join(" ");
    const existing = settings.products?.find(product => product.id === settings.id)?.catalogNumberFallback;
    const used = new Set();
    for (const product of settings.products || []) {
      if (product.id === settings.id) continue;
      for (const value of Object.values(product.parameterValues || {})) for (const item of Array.isArray(value) ? value : [value]) used.add(key(item));
      if (product.catalogNumberFallback?.value) used.add(key(product.catalogNumberFallback.value));
    }
    if (existing && key(existing.base) === key(base) && Number.isInteger(existing.sequence) && existing.sequence >= 0 && existing.value === (existing.sequence ? `${existing.base} ${existing.sequence}` : existing.base) && !used.has(key(existing.value))) return existing;
    let sequence = 0;
    const escaped = key(base).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escaped}(?: (\\d+))?$`);
    for (const value of used) {
      const match = pattern.exec(value);
      if (match) sequence = Math.max(sequence, Number(match[1] || 0) + 1);
    }
    const storageKey = `wystawiacz-catalog-fallback-v1:${context().owner || window.BetaOwner || "standard"}`;
    try { const counters = JSON.parse(window.BetaStorage.getItem(storageKey) || "{}"); if (Number.isInteger(counters[key(base)])) sequence = Math.max(sequence, counters[key(base)] + 1); } catch {}
    while (used.has(key(sequence ? `${base} ${sequence}` : base))) sequence++;
    return { base, sequence, value: sequence ? `${base} ${sequence}` : base };
  }
  try {
    const saved = window.BetaStorage.getItem("wystawiacz-catalog-number-mode");
    if (["title", "number", "off"].includes(saved)) mode = saved;
    suffix.value = Array.from(window.BetaStorage.getItem("wystawiacz-catalog-number-suffix") || "").slice(0, 10).join("");
  } catch {}
  function refresh() {
    full.checked = mode === "title";
    number.checked = mode === "number";
    suffix.disabled = mode !== "number";
  }
  function changed() {
    refresh();
    try {
      window.BetaStorage.setItem("wystawiacz-catalog-number-mode", mode);
      window.BetaStorage.setItem("wystawiacz-catalog-number-suffix", suffix.value);
    } catch {}
    document.dispatchEvent(new Event("catalog-number-options-change"));
  }
  full.addEventListener("change", () => { mode = full.checked ? "title" : "off"; changed(); });
  number.addEventListener("change", () => { mode = number.checked ? "number" : "off"; changed(); });
  suffix.addEventListener("input", () => {
    suffix.value = Array.from(suffix.value).slice(0, 10).join("");
    changed();
  });
  window.CatalogNumberOptions = {
    configure(provider) { context = provider; },
    capture(product, definitions) {
      if (mode === "off" || product.enteredPartNumber?.trim()) { delete product.catalogNumberFallback; return; }
      const catalog = definitions.filter(parameter => {
        const name = parameter.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        return (name.includes("numer katalogowy") || name.includes("numer czesci")) && !/oryginalu|oryginalny|oe/.test(name) && parameter.type !== "dictionary";
      });
      if (!catalog.length) return;
      const settings = { ...context(), id: product.id, vehicle: product.vehicleSnapshot };
      const record = fallback(product.title, settings);
      if (!record) return;
      const storageKey = `wystawiacz-catalog-fallback-v1:${context().owner || window.BetaOwner || "standard"}`;
      try {
        const counters = JSON.parse(window.BetaStorage.getItem(storageKey) || "{}");
        counters[key(record.base)] = Math.max(Number.isInteger(counters[key(record.base)]) ? counters[key(record.base)] : -1, record.sequence);
        window.BetaStorage.setItem(storageKey, JSON.stringify(counters));
      } catch { /* Saved product metadata still prevents duplicates within the session. */ }
      product.catalogNumberFallback = record;
      for (const parameter of catalog) product.parameterValues[parameter.id] = record.value;
    },
    value(partNumber, title) {
      if (mode === "off") return null;
      if (!partNumber.trim()) return fallback(title)?.value || "";
      if (mode === "title") return title.trim();
      const part = partNumber.trim();
      return part ? [part, suffix.value.trim()].filter(Boolean).join(" ") : "";
    }
  };
  refresh();
})();
