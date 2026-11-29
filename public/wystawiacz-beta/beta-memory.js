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
      examples: (Array.isArray(value?.examples) ? value.examples : []).slice(0, 3).filter(item => item && /^\d+$/.test(item.id)).map(item => ({ id: item.id, title: text(item.title, 200), description: text(item.description, 2500) }))
    };
  }
  window.BetaMemory = {
    day,
    mount({ container, blocked, request, connected, notify }) {
      let memory = normalize(null), loading = false, saved = true;
      try { memory = normalize(JSON.parse(window.BetaStorage.getItem(key) || "null")); } catch { /* Keep an editable empty memory when storage is unavailable. */ }
      const panel = document.createElement("details"); panel.id = "betaMemory";
      panel.innerHTML = '<summary>Pamiec AI i styl</summary><label>Na dzis <textarea id="betaMemoryToday" rows="2" maxlength="2000" placeholder="Np. dzisiaj wystawiamy czesci uzywane"></textarea></label><label>Stale zasady <textarea id="betaMemoryPermanent" rows="2" maxlength="2000" placeholder="Np. krotki opis, bez obietnic sprawnosci"></textarea></label><div class="beta-actions"><button id="betaStyleReload" type="button">Odswiez styl z moich aukcji</button><button id="betaStyleClear" type="button">Usun wzorce stylu</button></div><small id="betaMemoryStatus" role="status"></small>';
      container.append(panel);
      const toggle=document.createElement("label");toggle.innerHTML='<input id="betaUseStyle" type="checkbox"> Dostosuj styl do moich aukcji Allegro';panel.querySelector(".beta-actions").before(toggle);
      const useStyle=toggle.querySelector("input");useStyle.checked=memory.useStyle;
      const today = panel.querySelector("#betaMemoryToday"), permanent = panel.querySelector("#betaMemoryPermanent"), status = panel.querySelector("#betaMemoryStatus");
      function save() {
        try { window.BetaStorage.setItem(key, JSON.stringify(memory)); saved = true; }
        catch { saved = false; notify("Nie zapisano pamieci AI. Nie zamykaj karty; skopiuj ustalenia przed wyjsciem.", true); }
      }
      function refresh() {
        if (memory.today.date !== day()) { memory.today = { date: day(), text: "" }; today.value = ""; save(); }
        for (const control of panel.querySelectorAll("input,textarea,button")) control.disabled = blocked() || loading;
        status.textContent = `${saved?"":"BLAD ZAPISU PAMIECI. "}Pamiec lokalna tego konta i przegladarki. Na dzis: do polnocy w Polsce. Wzorce stylu: ${memory.examples.length}/3. Dopisek do numeru i pozostale ustawienia formularza sa chronione przed AI.`;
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
      async function loadStyle(force = false, externalSignal) {
        if (!connected()||!memory.useStyle&&!force) return [];
        if (loading) return memory.examples;
        loading = true; refresh();
        try {
          const signal=externalSignal?AbortSignal.any([externalSignal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000);
          const identity = await request("/api/seller-identity",{signal});
          if (!/^\d{1,30}$/.test(identity.sellerId || "")) throw Error("Nie potwierdzono konta Allegro.");
          if (identity.sellerId !== memory.sellerId) { memory.examples = []; memory.sellerId = identity.sellerId; save(); }
          if (memory.examples.length && !force) return memory.examples;
          const list = await request("/api/inventory?status=ACTIVE&limit=20&offset=0",{signal});
          const examples = [];
          for (const item of (list.offers || []).slice(0, 3)) {
            if (!/^\d+$/.test(item.id || "")) continue;
            const offer = await request(`/api/own-offers/${item.id}`,{signal});
            const description = plain(offer);
            if (description.trim()) examples.push({ id: item.id, title: text(offer.name, 200).replace(/\b[A-HJ-NPR-Z0-9]{17}\b/gi,"[VIN pominiety]"), description });
          }
          // Save only complete reads; a failed refresh must not replace an existing style.
          memory.examples = examples; save(); return examples;
        } catch {
          notify("Nie odczytano wzorcow z Allegro. AI uzyje ustalen i biezacego opisu; nie uzyje niezweryfikowanych wzorcow.", true);
          return [];
        } finally { loading = false; refresh(); }
      }
      panel.querySelector("#betaStyleReload").onclick = () => { if (!blocked()) {memory.useStyle=true;useStyle.checked=true;save();void loadStyle(true);} };
      panel.querySelector("#betaStyleClear").onclick = () => { if (!blocked()) { memory.examples = [];memory.useStyle=false;useStyle.checked=false; save(); refresh(); } };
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
