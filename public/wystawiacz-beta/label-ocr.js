(function () {
  const fingerprints=new WeakMap();
  function fingerprint(file) {
    if(!fingerprints.has(file))fingerprints.set(file,file.arrayBuffer().then(buffer=>crypto.subtle.digest("SHA-256",buffer)).then(buffer=>Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,"0")).join("")));
    return fingerprints.get(file);
  }
  async function imageData(file, maxDimension = 2400, rotation = 0) {
    if (![0,90,180,270].includes(rotation)) throw Error("Nieprawidlowy obrot kopii OCR.");
    const prepared = window.PhotoUpload ? await window.PhotoUpload.prepare(file) : file;
    const url = URL.createObjectURL(prepared), image = new Image();
    try {
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(Error("Nie odczytano fotografii. Wybierz JPEG, PNG lub WebP.")); image.src = url; });
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 80000000) throw Error("Nieprawidlowy lub zbyt duzy obraz.");
      const scale = Math.min(1, Math.min(2400, Math.max(256, maxDimension)) / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.round(image.naturalWidth * scale), height = Math.round(image.naturalHeight * scale);
      const canvas = document.createElement("canvas"); canvas.width = rotation % 180 ? height : width; canvas.height = rotation % 180 ? width : height;
      const ctx = canvas.getContext("2d"); if (!ctx) throw Error("Przegladarka nie przygotowala zdjecia.");
      ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width / 2, canvas.height / 2); ctx.rotate(rotation * Math.PI / 180);
      ctx.drawImage(image, -width / 2, -height / 2, width, height);
      const data = canvas.toDataURL("image/jpeg", 0.94);
      if (!data.startsWith("data:image/jpeg;base64,") || data.length > 4 * 1024 * 1024) throw Error("Zdjecie etykiety jest zbyt duze. Wybierz blizsze ujecie samej etykiety.");
      return data;
    } finally { URL.revokeObjectURL(url); }
  }
  const compact = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const nonPartMarking=value=>/^(?:dane|data|example|placeholder)_\d+$/i.test(value)||/^(?:PBT|PA6|PA66|PP|ABS)[ +_-]*(?:GF|TD)\d{1,2}$/i.test(value)||/^\d{1,3}\s*V(?:DC|AC)?$/i.test(value);
  function reviewPriority(data) {
    if(data.tier==="review"||data.model==="gpt-4.1")return 0;
    if(data.numbers.some(item=>item.legibility!=="clear"))return 3;
    if(!data.numbers.length&&(data.lines?.length||data.codes?.length))return 2;
    if(data.numbers.some(item=>item.kind==="unknown"))return 1;
    return 0;
  }
  const compare = (a,b) => a<b?-1:a>b?1:0;
  function evidence(item, read) {
    const hasLineIndex=item.lineIndex!==undefined;
    const line=Number.isInteger(item.lineIndex)&&item.lineIndex>=0?read.data.lines?.[item.lineIndex]||"":"",visible=value=>String(value).toUpperCase().replace(/\s/g,"");
    const number=visible(item.number),source=visible(line),at=source.indexOf(number);
    const positions=[];for(let i=0;i<line.length;i++)if(!/\s/.test(line[i]))positions.push(i);
    const grounded=!!number&&at>=0&&!/[A-Z0-9]/i.test(line[positions[at]-1]||"")&&!/[A-Z0-9]/i.test(line[positions[at+number.length-1]+1]||"");
    const prefix=grounded?source.slice(0,at):"";
    const serial=item.kind==="serial"||/(?:S\/N|SERIAL(?:NO|NR|NUMBER)?|SER(?:NO|NR)|SERIEN(?:NR|NUMMER))[.:#=/-]*$/.test(prefix);
    const supplier=item.kind==="supplier"||/(?:SUPPLIER|VENDOR)(?:NO|NR|NUMBER)?[.:#=/-]*$/.test(prefix);
    const explicitOEM=/(?:OEM|OE)(?:NO|NR|NUMBER)?[.:#=/-]*$/.test(prefix);
    const legibility=item.legibility==="clear"&&hasLineIndex&&!grounded?"uncertain":item.legibility;
    return {number:item.number,lineIndex:item.lineIndex,kind:serial?"serial":supplier?"supplier":item.kind,legibility,
      photoName:read.name||"",fingerprint:read.fingerprint||"",line,grounded,explicitOEM,model:read.data.model,tier:read.data.tier};
  }
  const strength = item => item.explicitOEM?3:item.grounded?2:1;
  function sourceOrder(a,b) {
    return strength(b)-strength(a)||compare(a.photoName,b.photoName)||compare(a.number,b.number)||(a.lineIndex||0)-(b.lineIndex||0);
  }
  function summarize(items) {
    const oem=items.filter(item=>item.kind==="oem"),supplier=items.some(item=>item.kind==="supplier"),serial=items.some(item=>item.kind==="serial");
    // Unknown is an absence of classification, not a vote against clear OEM evidence.
    // Positive supplier/serial evidence is a real conflict and must never autofill.
    const kind=oem.length?(supplier||serial?"unknown":"oem"):supplier&&!serial?"supplier":"unknown";
    const supporting=items.filter(item=>item.kind===kind),clear=supporting.filter(item=>item.legibility==="clear");
    const primary=[...(clear.length?clear:supporting.length?supporting:items)].sort(sourceOrder)[0];
    return {number:primary.number,lineIndex:primary.lineIndex,kind,legibility:clear.length?"clear":"uncertain",photoName:primary.photoName,
      photoNames:[...new Set(items.map(item=>item.photoName).filter(Boolean))].sort(compare),evidence:[...items].sort(sourceOrder)};
  }
  function chooseOEM(data, currentNumber="") {
    if(String(currentNumber||"").trim())return null;
    // Reconstruct old saved aggregates from their original per-photo labels as well.
    const candidates=Array.isArray(data.photos)?combine(data.photos.map(photo=>({name:photo.photoName,fingerprint:photo.fingerprint,data:photo}))).numbers:
      (data.numbers||[]).map(item=>summarize(item.evidence?.length?item.evidence:[evidence(item,{name:item.photoName,data})]));
    const ranked=candidates.filter(item=>item.kind==="oem"&&item.legibility==="clear").map(item=>{
      const clear=item.evidence.filter(value=>value.kind==="oem"&&value.legibility==="clear");
      const frequency=new Set(clear.map(value=>value.fingerprint||value.photoName||"single-photo")).size;
      return {item,quality:Math.max(...clear.map(strength)),frequency};
    });
    ranked.sort((a,b)=>b.quality-a.quality||b.frequency-a.frequency||compare(compact(a.item.number),compact(b.item.number)));
    return ranked[0]?.item||null;
  }
  function selectionCandidates(data){
    const candidates=(data.numbers||[]).filter(item=>!nonPartMarking(item.number)&&!/^[A-HJ-NPR-Z0-9]{17}$/i.test(compact(item.number))&&!item.evidence?.every(value=>value.kind==='serial'))
      .slice(0,64).map(item=>({number:item.number,kind:['oem','supplier'].includes(item.kind)?item.kind:'unknown',legibility:item.legibility==='clear'?'clear':'uncertain',lines:[...new Set((item.evidence||[]).map(value=>value.line).filter(Boolean))].slice(0,4)}));
    // Recover an omitted whole numeric line only when separate photos agree.
    // It still needs the same independent OEM/source check, not a pattern autofill.
    const known=new Set((data.numbers||[]).map(item=>compact(item.number))),lines=new Map();
    for(const photo of data.photos||[])for(const line of photo.lines||[]){
      const number=String(line).trim();if(!/^\d{8,12}$/.test(number)||known.has(number))continue;
      if(!lines.has(number))lines.set(number,new Set());
      const source=photo.fingerprint||photo.photoName;if(source)lines.get(number).add(source);
    }
    for(const [number,sources] of lines)if(sources.size>=2&&candidates.length<64)candidates.push({number,kind:'unknown',legibility:'clear',lines:[number]});
    return candidates;
  }
  function combine(reads) {
    const numbers=new Map(),warnings=[];
    for(const read of reads){
      for(const warning of read.data.warnings||[])warnings.push(`${read.name}: ${warning}`);
      for(const item of read.data.numbers||[]){
        if(nonPartMarking(item.number))continue;
        const key=compact(item.number);
        if(!key)continue;
        if(!numbers.has(key))numbers.set(key,[]);
        numbers.get(key).push(evidence(item,read));
      }
    }
    const priority=item=>item.legibility!=="clear"?3:item.kind==="oem"?0:item.kind==="supplier"?1:2;
    const ordered=[...numbers.values()].map(summarize).sort((a,b)=>priority(a)-priority(b)||compare(compact(a.number),compact(b.number)));
    return {numbers:ordered,warnings:[...new Set(warnings)],photos:reads.map(read=>({photoName:read.name,fingerprint:read.fingerprint,lines:read.data.lines||[],numbers:read.data.numbers,codes:read.data.codes||[],warnings:read.data.warnings||[],model:read.data.model,tier:read.data.tier,...(read.data.provider?{provider:read.data.provider}:{}),...(read.data.localOrientationVersion?{localOrientationVersion:read.data.localOrientationVersion}:{}),...(read.data.localRotationChecked?{localRotationChecked:true}:{})}))};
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
  window.LabelOCR = { imageData, show, combine, fingerprint, reviewPriority, chooseOEM, selectionCandidates };
})();
