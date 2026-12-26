(function () {
  const storage = () => window.BetaStorage;
  function fullSelected() { return ['local-full','local'].includes(storage().getItem('photo-ai-provider')); }
  function selected() { return fullSelected() || storage().getItem('photo-ai-provider') === 'local' ? 'local' : 'cloud'; }
  function consentKey(provider = selected()) { return provider === 'local' ? 'local-photo-ai-consent' : 'label-ocr-all-consent'; }
  function consentMessage(provider = selected()) {
    return provider === 'local' ? 'Wyslac zdjecia tej aukcji przez serwer Wystawiacza do Twojego komputera AI? Kopie sa tymczasowo przechowywane w prywatnej kolejce do 20 minut (usuwanie przez zadanie serwera). Bez wysylania zdjec do OpenAI.' : 'AI sprawdzi zdjecia tej aukcji przez platne API OpenAI. Inne aukcje i oryginaly pozostana bez zmian. Zezwolic?';
  }
  async function request(path, method = 'GET', body, signal) {
    const token = await window.getWystawiaczToken();
    const response = await fetch(`/api/local-photo-ai/${path}`, { method, signal, cache: 'no-store', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json();
    if (!response.ok) throw Error(data.message || `Blad komputera AI: HTTP ${response.status}.`);
    return data;
  }
  function pause(ms, signal) {
    return new Promise((resolve, reject) => {
      const cancel = () => { clearTimeout(timer); signal.removeEventListener('abort', cancel); reject(new DOMException('Anulowano', 'AbortError')); };
      const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, ms);
      signal.addEventListener('abort', cancel, { once: true }); if (signal.aborted) cancel();
    });
  }
  async function read(image, signal) {
    const id = crypto.randomUUID();
    const combined = AbortSignal.any([signal, AbortSignal.timeout(10 * 60000)]);
    try {
      await request(`job?id=${id}`, 'POST', { image }, combined);
      while (true) {
        await pause(2500, combined);
        const job = await request(`job?id=${id}`, 'GET', null, combined);
        if (job.state === 'done') return job.result;
        if (job.state === 'failed') throw Object.assign(Error(job.result?.message || 'Komputer AI nie odczytal zdjecia.'), { photoFailure: true, code: job.result?.failureCode || 'lm_unknown' });
      }
    } finally { await request(`job?id=${id}`, 'DELETE', null, AbortSignal.timeout(10000)).catch(() => {}); }
  }
  async function concurrency(signal) {
    const data=await request('status','GET',null,signal);
    return data.parallel?.ready && data.parallel.parallelism===2 ? 2 : 1;
  }
  async function mapPhotos(items, limit, callback, signal) {
    const stop=new AbortController(),combined=AbortSignal.any([signal,stop.signal]),results=new Array(items.length);
    let cursor=0,firstError;
    async function consume(){
      while(!combined.aborted){
        const index=cursor++;if(index>=items.length)return;
        try{results[index]=await callback(items[index],index,combined);}
        catch(error){if(!firstError)firstError=error;stop.abort(error);return;}
      }
    }
    await Promise.all(Array.from({length:Math.min(items.length,limit===2?2:1)},consume));
    if(firstError)throw firstError;
    if(signal.aborted)throw signal.reason;
    return results;
  }
  function mount(container) {
    const label = document.createElement('label'), select = document.createElement('select'), link = document.createElement('a');
    select.id = 'localPhotoProvider'; select.setAttribute('aria-label', 'Odczyt zdjec');
    for (const [value, text] of [['cloud','OpenAI'],['local-full','Moj komputer']]) { const option = document.createElement('option'); option.value = value; option.textContent = text; select.append(option); }
    select.value = fullSelected()||selected()==='local' ? 'local-full' : 'cloud';
    select.onchange = async () => {
      const before=fullSelected()||selected()==='local'?'local-full':'cloud';
      if(window.BetaWorkflow?.canChangeAIProvider?.()===false){select.value=before;return;}
      const next=select.value;select.disabled=true;
      try{if(next==='local-full')await window.LocalDraftAI.setup();storage().setItem('photo-ai-provider',next);window.BetaWorkflow?.refresh();}
      catch(error){select.value=before;alert(error.message);}
      finally{select.disabled=false;}
    };
    label.append(select); link.href = '/panel/local-ai'; link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'Polacz komputer AI';
    link.title = 'Polaczenie modeli zdjec i opisow. W trybie lokalnym nie uzywamy OpenAI.';
    container.append(label, link);
  }
  window.LocalPhotoAI = { selected, fullSelected, consentKey, consentMessage, read, mount, concurrency, mapPhotos };
})();
