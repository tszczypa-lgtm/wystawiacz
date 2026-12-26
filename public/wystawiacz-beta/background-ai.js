(() => {
  "use strict";
  const empty = value => value == null || typeof value === "string" && !value.trim() || Array.isArray(value) && !value.length;
  const equal = (a, b) => empty(a) && empty(b) || JSON.stringify(a) === JSON.stringify(b);
  const text = value => typeof value === "string" ? value.trim() : "";
  const copy = value => JSON.parse(JSON.stringify(value));
  const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const compact = value => normalize(value).replace(/[^a-z0-9]/g, "");
  function generatedTitle(product) {
    const title=text(product?.title), number=compact(product?.enteredPartNumber);
    if(!title)return true;
    const numbered=/^(?:czesc|aukcja|produkt)\s*#?\s*\d+(?:\s+(.*))?$/i.exec(normalize(title));
    if(numbered&&(!numbered[1]||number&&compact(numbered[1])===number))return true;
    if(number&&compact(title)===number)return true;
    const previous=text(product?.betaAIApplied?.title);
    return !!previous&&(normalize(previous)===normalize(title)||number&&compact(title)===compact(previous)+number);
  }
  const initialDescription = "{{TYTUL}}\n\nCzesc uzywana. Stan do sprawdzenia.\n\n{{AUTO}}";
  const layout = (body, vehicle) => {
    let value = vehicle ? body : body.replace(/\*\*\{\{AUTO\}\}\*\*|\{\{AUTO\}\}/g, "").trim();
    if (!/\{\{(?:TYTUL|CZESC)\}\}/.test(value)) value = `**{{CZESC}}**\n\n${value}`;
    return vehicle && !value.includes("{{AUTO}}") ? `${value}\n\n{{AUTO}}` : value;
  };
  // categories: [{id,name,parameters}], vehicles: [{id,...}]. Alternatively pass
  // parameters + parameterCategoryId. buildDescription(body, confirmedVehicle) returns text.
  // The parent guards comment/photos/OEM inputs and later derives catalog/rendered data.
  function safeApply(product, baseline, values = {}, options = {}) {
    const result = { appliedKeys: [], skippedKeys: [] };
    const blocked = !product || !baseline || product.id !== baseline.id || product.allegroOfferId || product.ovokoResult?.done || product.ovokoNativeStarted;
    const skip = key => { if (!result.skippedKeys.includes(key)) result.skippedKeys.push(key); };
    const apply = (key, value, placeholder = false, valid = true) => {
      if (empty(value)) return false;
      if (blocked || !valid || !equal(product[key], baseline[key]) || !(empty(product[key]) || placeholder)) { skip(key); return false; }
      product[key] = value;
      result.appliedKeys.push(key);
      return true;
    };
    if (blocked) {
      for (const [source, key] of Object.entries({title:"title",partName:"title",side:"title",partNumber:"enteredPartNumber",pricePLN:"price",description:"descriptionText",conditionNotes:"descriptionText",vehicleId:"selectedVehicleId",categoryId:"categoryId",location:"betaLocation"})) if (!empty(values[source])) skip(key);
      for (const p of values.parameters || []) skip(`parameter:${p.id}`);
      return result;
    }
    const previous = product.betaAIApplied || {};
    const title = text(values.title) || [text(values.partName), text(values.side)].filter(Boolean).join(" ");
    if (apply("title", title, generatedTitle(product))) product.betaAIApplied = {...product.betaAIApplied, title};
    const replaceNumber = options.replaceAutomaticNumber === true && !empty(previous.number) && previous.number === product.enteredPartNumber;
    if (apply("enteredPartNumber", text(values.partNumber), replaceNumber)) product.betaAIApplied = {...product.betaAIApplied, number:product.enteredPartNumber};
    const price = String(values.pricePLN ?? "").trim().replace(",", ".");
    apply("price", price, false, /^\d+(?:\.\d{1,2})?$/.test(price) && Number(price) > 0);
    apply("betaLocation", text(values.location));
    const vehicle = (options.vehicles || []).find(v => v.id === values.vehicleId);
    if (apply("selectedVehicleId", text(values.vehicleId), false, Boolean(vehicle))) {
      if (equal(product.vehicleSnapshot, baseline.vehicleSnapshot) && empty(product.vehicleSnapshot)) product.vehicleSnapshot = copy(vehicle);
      if (equal(product.descriptionVehicleFull, baseline.descriptionVehicleFull) && empty(product.descriptionVehicleFull)) product.descriptionVehicleFull = vehicle.full || "";
    }
    const category = (options.categories || []).find(c => c.id === values.categoryId);
    const autoCategory = baseline.categorySelection?.mode === "auto" && product.categorySelection?.mode === "auto";
    if (apply("categoryId", text(values.categoryId), autoCategory, Boolean(category))) {
      for (const key of ["category", "categoryPath"]) if (equal(product[key], baseline[key])) product[key] = category.name || "";
    }
    const body = text(values.description) || text(values.conditionNotes);
    const aiDescription = !empty(previous.description) && previous.description === product.descriptionText;
    const canDescribe = equal(product.descriptionFullLayout, baseline.descriptionFullLayout);
    if (body && canDescribe && equal(product.descriptionText, baseline.descriptionText) && (empty(product.descriptionText) || product.descriptionText === initialDescription || aiDescription)) {
      const confirmed = (options.vehicles || []).some(v => v.id === product.selectedVehicleId);
      if (apply("descriptionText", (options.buildDescription || layout)(body, confirmed), true)) {
        product.descriptionFullLayout = true;
        product.betaAIApplied = {...product.betaAIApplied, description:product.descriptionText};
      }
    } else if (body) skip("descriptionText");
    const definitions = (options.categories || []).find(c => c.id === product.categoryId)?.parameters || (options.parameterCategoryId === product.categoryId ? options.parameters : []) || [];
    for (const p of values.parameters || []) {
      const key = `parameter:${p.id}`, definition = definitions.find(d => d.id === p.id);
      const current = product.parameterValues?.[p.id], before = baseline.parameterValues?.[p.id];
      // Without a catalog predicate, fail closed: catalog identifiers belong to the parent.
      if (!definition || !options.isCatalogNumberParameter || options.isCatalogNumberParameter(normalize(definition.name)) || !empty(values.categoryId) && values.categoryId !== product.categoryId || !equal(current, before) || !empty(current) || ["__proto__", "constructor", "prototype"].includes(p.id)) { skip(key); continue; }
      const items = definition.type === "dictionary" ? p.valueIds : p.values;
      const valid = Array.isArray(items) && items.length && items.every(item => typeof item === "string" && item.trim() && (definition.type !== "dictionary" || definition.dictionary?.some(d => d.id === item)));
      if (!valid || !definition.restrictions?.multipleChoices && items.length !== 1) { skip(key); continue; }
      product.parameterValues = {...product.parameterValues, [p.id]:definition.restrictions?.multipleChoices ? [...items] : items[0]};
      result.appliedKeys.push(key);
    }
    return result;
  }
  globalThis.BackgroundAI = { safeApply, generatedTitle };
})();
