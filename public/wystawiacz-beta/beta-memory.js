(function () {
  const key = "ai-memory-v1";
  const text = (value, limit) => typeof value === "string" ? value.slice(0, limit) : "";
  function day(now = Date.now()) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    return ["year", "month", "day"].map(name => parts.find(part => part.type === name).value).join("-");
  }
  function normalize(value) {
    return {
      permanent: text(value?.permanent, 2000),
      useStyle: value?.useStyle !== false,
      today: { date: text(value?.today?.date, 10), text: text(value?.today?.text, 2000) },
      sellerId: /^\d{1,30}$/.test(value?.sellerId || "") ? value.sellerId : "",
      styles: (Array.isArray(value?.styles) ? value.styles : []).slice(-20).filter(group => group && /^\d{1,30}$/.test(group.categoryId)).map(group => ({ categoryId: group.categoryId, examples: (Array.isArray(group.examples) ? group.examples : []).slice(0, 3).filter(item => item && /^\d+$/.test(item.id)).map(item => ({ id: item.id, categoryId: group.categoryId, title: text(item.title, 200), description: text(item.description, 2500) })) }))
    };
  }
  const words = value => String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
  function references(rules, count) {
    const result = new Set(), normalized = words(rules);
    const numbers = {jeden:1,jedna:1,dwa:2,dwie:2,trzy:3,cztery:4,piec:5,szesc:6,siedem:7,osiem:8,dziewiec:9,dziesiec:10};
    function add(number) { if (number >= 1 && number <= count && result.size < 8) result.add(number); }
    for (const match of normalized.matchAll(/(pierwsz\w*|ostatni\w*)\s+(\d+|jeden|jedna|dwa|dwie|trzy|cztery|piec|szesc|siedem|osiem|dziewiec|dziesiec)\b/g)) {
      const size = Math.min(8, Number(match[2]) || numbers[match[2]]);
      for (let i=0;i<size;i++) add(match[1].startsWith("ostatni") ? count-i : i+1);
    }
    // Resolve general numbered references, not a hard-coded set of example auctions.
    for (const match of normalized.matchAll(/(?:aukcj\w*|ofert\w*)\s*(?:nr\.?|numer|od)?\s*(\d+)(?:\s*(?:-|–|do)\s*(\d+))?((?:\s*[,i]\s*\d+)*)/g)) {
      const start=Number(match[1]),end=match[2]?Number(match[2]):start;
      for(let number=start;number<=Math.min(end,start+7);number++)add(number);
      for(const number of match[3].match(/\d+/g)||[])add(Number(number));
    }
    return [...result];
  }
  window.BetaMemory = {
    day,
    descriptionLayout(description, confirmedVehicle) {
      let value = String(description || "");
      if (!confirmedVehicle) value = value.replace(/\*\*\{\{AUTO\}\}\*\*|\{\{AUTO\}\}/g, "").trim();
      if (!/\{\{(?:TYTUL|CZESC)\}\}/.test(value)) value = `{{TYTUL}}\n\n${value}`;
      if (confirmedVehicle && !value.includes("{{AUTO}}")) value += "\n\n{{AUTO}}";
      return value;
    },
    sessionExamples(products, currentId, {rules = "", categoryId = "", trustedOnly = false} = {}) {
      const currentIndex = products.findIndex(product => product.id === currentId);
      const requested=references(rules,products.length).map(number=>number-1);
      const query=new Set(words(`${products[currentIndex]?.title || ""} ${rules}`).match(/[a-z]{3,}/g)||[]);
      const ranked=products.map((product,index)=>({index,score:
        (categoryId && product.categoryId===categoryId ? 100 : 0)
        + (words(product.title).match(/[a-z]{3,}/g)||[]).filter(word=>query.has(word)).length*5
        + (product.allegroOfferId||product.ovokoResult ? 15 : product.descriptionManuallyEdited ? 10 : 0)
        - Math.abs(index-currentIndex)/Math.max(1,products.length)
      })).filter(row=>row.index!==currentIndex&&products[row.index].descriptionText?.trim()).sort((a,b)=>b.score-a.score||a.index-b.index);
      const indices=[...new Set([...requested,...ranked.map(row=>row.index)])].filter(index=>{
        const product=products[index];
        if(index===currentIndex||!product?.descriptionText?.trim())return false;
        if(!trustedOnly||requested.includes(index))return true;
        const generated=product.betaAIApplied?.description===product.descriptionText;
        return product.descriptionText!=="{{TYTUL}}\n\nCzesc uzywana. Stan do sprawdzenia.\n\n{{AUTO}}"&&(!generated||product.allegroOfferId||product.ovokoResult?.done||product.descriptionManuallyEdited);
      }).slice(0,8);
      return indices.filter(index => index >= 0 && index < products.length && index !== currentIndex)
        .sort((a, b) => a - b).map(index => {
          const product = products[index];
          const redact = value => text(value, 2500).replace(/\b[A-HJ-NPR-Z0-9]{17}\b/gi, "[VIN pominiety]");
          return { ordinal: index + 1, categoryId: text(product.categoryId, 100), title: redact(product.title).slice(0, 200), description: redact(product.descriptionText) };
        }).filter(example => example.description.trim());
    },
    mount({ container, blocked, request, connected, category, notify }) {
      let memory = normalize(null), loading = false, saved = true;
      try { memory = normalize(JSON.parse(window.BetaStorage.getItem(key) || "null")); } catch { /* Keep an editable empty memory when storage is unavailable. */ }
      const panel = document.createElement("details"); panel.id = "betaMemory";
      panel.innerHTML = '<summary>Zasady pracy AI i styl kategorii</summary><label>Zasady pracy (pamietane do zmiany) <textarea id="betaMemoryPermanent" rows="2" maxlength="2000" placeholder="Np. krotkie opisy, zachowuj dopisek do numeru"></textarea></label><label>Tymczasowo na dzis (opcjonalnie) <textarea id="betaMemoryToday" rows="2" maxlength="2000" placeholder="Tylko gdy ustalenie ma wygasnac dzisiaj"></textarea></label><div class="beta-actions"><button id="betaStyleReload" type="button">Odswiez styl tej kategorii</button><button id="betaStyleClear" type="button">Usun wzorce stylu</button></div><small id="betaMemoryStatus" role="status"></small>';
      container.append(panel);
      const toggle=document.createElement("label");toggle.innerHTML='<input id="betaUseStyle" type="checkbox"> Styl z moich aukcji w tej samej kategorii';panel.querySelector(".beta-actions").before(toggle);
      const useStyle=toggle.querySelector("input");useStyle.checked=memory.useStyle;
      const today = panel.querySelector("#betaMemoryToday"), permanent = panel.querySelector("#betaMemoryPermanent"), status = panel.querySelector("#betaMemoryStatus");
      function save() {
        try { window.BetaStorage.setItem(key, JSON.stringify(memory)); saved = true; }
        catch { saved = false; notify("Nie zapisano pamieci AI. Nie zamykaj karty; skopiuj ustalenia przed wyjsciem.", true); }
      }
      function refresh() {
        if (memory.today.date !== day()) { memory.today = { date: day(), text: "" }; today.value = ""; save(); }
        for (const control of panel.querySelectorAll("input,textarea,button")) control.disabled = blocked() || loading;
        const categoryId=category(),count=memory.styles.find(group=>group.categoryId===categoryId)?.examples.length||0;
        status.textContent = `${saved?"":"BLAD ZAPISU PAMIECI. "}Pamiec lokalna tego konta i przegladarki. ${categoryId?`Wzorce kategorii ${categoryId}: ${count}/3.`:"Wzorce zostana dobrane po rozpoznaniu kategorii."} Dopisek do numeru i pozostale ustawienia formularza sa chronione przed AI.`;
      }
      today.value = memory.today.date === day() ? memory.today.text : ""; permanent.value = memory.permanent;
      today.oninput = () => { memory.today = { date: day(), text: today.value }; save(); };
      permanent.oninput = () => { memory.permanent = permanent.value; save(); };
      useStyle.onchange=()=>{memory.useStyle=useStyle.checked;save();};
      function plain(offer) {
        function render(node) {
          if(node.nodeType===Node.TEXT_NODE)return node.textContent;
          if(node.nodeType!==Node.ELEMENT_NODE)return "";
          if(node.tagName==="BR")return "\n";
          const content=[...node.childNodes].map(render).join("");
          if(["B","STRONG"].includes(node.tagName))return `**${content}**`;
          if(node.tagName==="LI")return `- ${content.trim()}\n`;
          return ["P","DIV","H1","H2","H3","UL","OL"].includes(node.tagName)?content.trim()+"\n\n":content;
        }
        const paragraphs = (offer.description?.sections || []).flatMap(section => section.items || []).filter(item => item.type === "TEXT").map(item => {
          const document = new DOMParser().parseFromString(item.content || "", "text/html");
          document.querySelectorAll("script,style,iframe,object").forEach(node => node.remove());
          document.querySelectorAll("br").forEach(node => node.replaceWith(document.createTextNode("\n")));
          return [...document.body.childNodes].map(render).join("");
        });
        return paragraphs.join("\n").replace(/\b[A-HJ-NPR-Z0-9]{17}\b/gi, "[VIN pominiety]").slice(0, 2500);
      }
      async function loadStyle(force = false, externalSignal, requestedCategory) {
        if (!connected()||!memory.useStyle&&!force) return [];
        const categoryId=requestedCategory === undefined ? category() : requestedCategory;
        if(!/^\d{1,30}$/.test(categoryId)||loading)return [];
        loading = true; refresh();
        try {
          const signal=externalSignal?AbortSignal.any([externalSignal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000);
          const identity = await request("/api/seller-identity",{signal});
          if (!/^\d{1,30}$/.test(identity.sellerId || "")) throw Error("Nie potwierdzono konta Allegro.");
          if (identity.sellerId !== memory.sellerId) { memory.styles = []; memory.sellerId = identity.sellerId; save(); }
          const cached=memory.styles.find(group=>group.categoryId===categoryId);
          if(cached&&!force)return cached.examples;
          const list = await request(`/api/style-examples?categoryId=${encodeURIComponent(categoryId)}`,{signal});
          if(list.categoryId!==categoryId)throw Error("Niezgodna kategoria wzorcow.");
          const examples = [];
          for (const offer of (list.offers || []).slice(0, 3)) {
            if (!/^\d+$/.test(offer.id || "")||offer.category?.id!==categoryId) continue;
            const description = plain(offer);
            if (description.trim()) examples.push({ id: offer.id, categoryId, title: text(offer.name, 200).replace(/\b[A-HJ-NPR-Z0-9]{17}\b/gi,"[VIN pominiety]"), description });
          }
          // Save only complete reads; a failed refresh must not replace an existing style.
          memory.styles=[...memory.styles.filter(group=>group.categoryId!==categoryId),{categoryId,examples}].slice(-20);save();return requestedCategory !== undefined || category()===categoryId?examples:[];
        } catch {
          notify("Nie odczytano wzorcow z Allegro. AI uzyje ustalen i biezacego opisu; nie uzyje niezweryfikowanych wzorcow.", true);
          return [];
        } finally { loading = false; refresh(); }
      }
      panel.querySelector("#betaStyleReload").onclick = () => { if (!blocked()) {memory.useStyle=true;useStyle.checked=true;save();void loadStyle(true);} };
      panel.querySelector("#betaStyleClear").onclick = () => { if (!blocked()) { memory.styles = [];memory.useStyle=false;useStyle.checked=false; save(); refresh(); } };
      refresh();
      return {
        refresh, loadStyle,
        has(suggestion) { const value=suggestion.scope==="today"?(memory.today.date===day()?memory.today.text:""):memory.permanent;return value.split("\n").includes(suggestion.text); },
        context(examples = []) { refresh(); return { date: day(), permanent: memory.permanent, today: memory.today.text, styleExamples: examples }; },
        remember(suggestion) {
          if (blocked() || !["today", "permanent"].includes(suggestion.scope)) return false;
          refresh();
          const field = suggestion.scope === "today" ? today : permanent;
          const addition = text(suggestion.text, 500).trim();
          if (!addition || field.value.split("\n").includes(addition)) return false;
          if (field.value.length + addition.length + 1 > 2000) { notify("Pamiec jest pelna. Skroc ustalenia przed dopisaniem.", true); return false; }
          field.value = [field.value, addition].filter(Boolean).join("\n"); field.dispatchEvent(new Event("input", { bubbles: true })); refresh(); return saved;
        }
      };
    }
  };
})();
