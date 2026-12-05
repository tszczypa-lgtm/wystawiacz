(function () {
  const fingerprints=new WeakMap();
  function fingerprint(file) {
    if(!fingerprints.has(file))fingerprints.set(file,file.arrayBuffer().then(buffer=>crypto.subtle.digest("SHA-256",buffer)).then(buffer=>Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,"0")).join("")));
    return fingerprints.get(file);
  }
  async function imageData(file) {
    const prepared = window.PhotoUpload ? await window.PhotoUpload.prepare(file) : file;
    const url = URL.createObjectURL(prepared), image = new Image();
    try {
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(Error("Nie odczytano fotografii. Wybierz JPEG, PNG lub WebP.")); image.src = url; });
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 80000000) throw Error("Nieprawidlowy lub zbyt duzy obraz.");
      const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas"); canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale);
      const ctx = canvas.getContext("2d"); if (!ctx) throw Error("Przegladarka nie przygotowala zdjecia.");
      ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.94);
      if (!data.startsWith("data:image/jpeg;base64,") || data.length > 4 * 1024 * 1024) throw Error("Zdjecie etykiety jest zbyt duze. Wybierz blizsze ujecie samej etykiety.");
      return data;
    } finally { URL.revokeObjectURL(url); }
  }
  const compact = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  function reviewPriority(data) {
    if(data.tier==="review"||data.model==="gpt-4.1")return 0;
    if(data.numbers.some(item=>item.legibility!=="clear"))return 3;
    if(!data.numbers.length&&(data.lines?.length||data.codes?.length))return 2;
    if(data.numbers.some(item=>item.kind==="unknown"))return 1;
    return 0;
  }
  function chooseOEM(data) {
    return data.numbers.filter(item=>item.kind==="oem"&&item.legibility==="clear")
      .sort((a,b)=>(b.photoNames?.length||1)-(a.photoNames?.length||1))[0]||null;
  }
  function combine(reads) {
    const numbers=new Map(),warnings=[];
    for(const read of reads){
      for(const warning of read.data.warnings||[])warnings.push(`${read.name}: ${warning}`);
      for(const item of read.data.numbers||[]){
        const key=compact(item.number),previous=numbers.get(key);
        if(!previous){numbers.set(key,{...item,photoName:read.name,photoNames:[read.name]});continue;}
        if(!previous.photoNames.includes(read.name))previous.photoNames.push(read.name);
        const kind=previous.kind===item.kind?item.kind:"unknown";
        if(previous.legibility!=="clear"&&item.legibility==="clear")Object.assign(previous,{...item,photoName:read.name});
        previous.kind=kind;
      }
    }
    return {numbers:[...numbers.values()],warnings:[...new Set(warnings)],photos:reads.map(read=>({photoName:read.name,fingerprint:read.fingerprint,lines:read.data.lines||[],numbers:read.data.numbers,codes:read.data.codes||[],warnings:read.data.warnings||[],model:read.data.model,tier:read.data.tier}))};
  }
  function show(container, data, context) {
    container.replaceChildren(); container.hidden = false;
    const message = document.createElement("p");
    message.textContent = data.numbers.length ? "Odczyt ze zdjecia - sprawdz oznaczenia przed zatwierdzeniem. To nie jest potwierdzenie zgodnosci z autem." : "Nie odczytano numeru. Wybierz ostre zdjecie etykiety i sprobuj ponownie.";
    container.append(message);
    if(context.photos){const count=document.createElement("p");count.textContent=`Sprawdzone zdjecia tej aukcji: ${context.photos.length}. Przy numerze pokazujemy fotografie z odczytem.`;container.append(count);}
    if(context.photo){
      const source=document.createElement("p");source.textContent=`Analizowane zdjecie: ${context.photo.name}`;container.append(source);
      if(context.photo.url?.startsWith("blob:")||context.photo.url?.startsWith("data:image/")){const thumbnail=document.createElement("img");thumbnail.src=context.photo.url;thumbnail.alt="Fotografia uzyta do tego odczytu";thumbnail.width=160;thumbnail.height=120;thumbnail.style.objectFit="contain";container.append(thumbnail);}
    }
    if(data.lines?.length){const details=document.createElement("details"),summary=document.createElement("summary"),lines=document.createElement("pre");summary.textContent="Odczytane wiersze etykiety";lines.textContent=data.lines.join("\n");lines.style.whiteSpace="pre-wrap";details.append(summary,lines);container.append(details);}
    if (context.currentNumber && !data.numbers.some(item => compact(item.number) === compact(context.currentNumber))) {
      const warning = document.createElement("p"); warning.className = "error"; warning.textContent = `Konflikt: wpisany numer ${context.currentNumber} nie zostal potwierdzony na zdjeciu. Niczego nie zmieniono.`; container.append(warning);
    }
    for (const warning of data.warnings) { const node = document.createElement("p"); node.textContent = warning; container.append(node); }
    for (const item of data.numbers) {
      const row = document.createElement("div"); row.className = "beta-actions";
      const photo=context.photoFor?.(item);
      if(photo){const source=document.createElement("small");source.textContent=photo.name;row.append(source);if(photo.url?.startsWith("blob:")||photo.url?.startsWith("data:image/")){const thumbnail=document.createElement("img");thumbnail.src=photo.url;thumbnail.alt="Zrodlo tego numeru";thumbnail.width=120;thumbnail.height=90;thumbnail.style.objectFit="contain";row.append(thumbnail);}}
      const number = document.createElement("strong"); number.textContent = item.number;
      const label = document.createElement("small"); label.textContent = `${{ oem: "Propozycja OEM", supplier: "Numer producenta podzespolu", unknown: "Rodzaj niepotwierdzony" }[item.kind]} - ${item.legibility === "clear" ? "odczyt AI, porownaj z etykieta" : "niepewny odczyt, sprawdz znaki"}`;
      const use = document.createElement("button"); use.type = "button"; use.textContent = "Uzyj numeru";
      const search = document.createElement("button"); search.type = "button"; search.textContent = "Uzyj i uzupelnij AI";
      const apply = async enrich => {
        if (!context.valid()) return;
        if ((item.legibility !== "clear" || item.kind === "unknown") && !confirm(`Odczyt ${item.number} lub rodzaj numeru jest niepotwierdzony. Porownales wszystkie znaki z etykieta i chcesz uzyc tego numeru?`)) return;
        if (context.currentNumber && item.number !== context.currentNumber && !confirm(`Zastapic wpisany numer ${context.currentNumber} numerem ${item.number}?`)) return;
        await context.apply(item.number, enrich, item);
        container.hidden = true;
      };
      use.onclick = () => void apply(false); search.onclick = () => void apply(true);
      row.append(number, label, use, search); container.append(row);
    }
    const close = document.createElement("button"); close.type = "button"; close.textContent = "Zamknij odczyt"; close.onclick = () => { container.hidden = true; }; container.append(close);
  }
  window.LabelOCR = { imageData, show, combine, fingerprint, reviewPriority, chooseOEM };
})();
