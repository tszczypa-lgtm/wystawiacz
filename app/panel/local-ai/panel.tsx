'use client';
import { useEffect, useRef, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase';

type Device = { id: string; online: boolean; model: string | null; lastSeen: string | null; expiresAt: string };
async function api(path: string, method = 'GET', body?: unknown) {
    const client = createSupabaseBrowserClient(); const { data } = await client.auth.getSession();
    if (!data.session) throw Error('Zaloguj sie ponownie.');
    const owner = data.session.user.id;
    const response = await fetch(`/api/local-photo-ai/${path}`, { method, headers: { Authorization: `Bearer ${data.session.access_token}`, ...(body ? {'Content-Type':'application/json'} : {}) }, ...(body?{body:JSON.stringify(body)}:{}), cache: 'no-store' });
    const result = await response.json() as { device?: Device | null; token?: string; message?: string; parallel?: {ready:boolean;parallelism:number};enabled?:boolean;online?:boolean;model?:string };
    if ((await client.auth.getSession()).data.session?.user.id !== owner) throw Error('Zmieniono konto. Odswiez strone.');
    if (!response.ok) throw Error(result.message || 'Nie odczytano komputera AI.');
    return result;
}
export function LocalAIPanel() {
  const changing = useRef(false);
  const instructionField = useRef<HTMLTextAreaElement>(null);
  const button = 'rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold hover:bg-white/10 disabled:opacity-40';
  const [device, setDevice] = useState<Device | null>(null), [token, setToken] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [parallel, setParallel] = useState({ready:false,parallelism:1});
  const [trial,setTrial]=useState({enabled:false,online:false,model:''}),[trialMessage,setTrialMessage]=useState('');
  const [instruction, setInstruction] = useState(''), [copyStatus, setCopyStatus] = useState('');
  async function refresh() { try { const result = await api('status'); setDevice(result.device || null); setParallel(result.parallel || {ready:false,parallelism:1}); setMessage(''); } catch (error) { setMessage((error as Error).message); } }
  useEffect(() => {
    let active = true;
    const instructionsAbort = new AbortController();
    void fetch('/KOMPUTER-AI-DWIE-KARTY.md', { credentials:'omit', cache:'no-store', signal:instructionsAbort.signal })
      .then(async response => { if(!response.ok)throw Error();const text=await response.text();if(!text.startsWith('# Komputer AI v3:')||text.length>20000)throw Error();if(active)setInstruction(text); })
      .catch(() => { if(active)setCopyStatus('Nie wczytano instrukcji. Odswiez strone lub pobierz plik ponizej.'); });
    void api('status').then(result => { if (active) {setDevice(result.device || null);setParallel(result.parallel || {ready:false,parallelism:1});} }).catch(error => { if (active) setMessage(error.message); });
    void api('draft/status').then(result=>{if(active)setTrial({enabled:result.enabled===true,online:result.online===true,model:result.model||''});}).catch(error=>{if(active)setTrialMessage(error.message);});
    const { data } = createSupabaseBrowserClient().auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') { setToken(''); setDevice(null); setParallel({ready:false,parallelism:1});setTrial({enabled:false,online:false,model:''});setTrialMessage(''); }
    });
    return () => { active = false; instructionsAbort.abort(); data.subscription.unsubscribe(); };
  }, []);
  async function copyInstruction(){
    if(!instruction)return;
    try{await navigator.clipboard.writeText(instruction);setCopyStatus('Skopiowano instrukcje. Wklej ja do GPT na drugim komputerze.');}
    catch{instructionField.current?.focus();instructionField.current?.select();setCopyStatus('Zaznaczono cala instrukcje. Nacisnij Ctrl+C.');}
  }
  async function change(method: 'POST' | 'DELETE') {
    if (changing.current) return;
    if (!confirm(method === 'POST' ? 'Utworzyc klucz tylko do odczytu zdjec? Poprzedni komputer i jego zadania zostana odlaczone.' : 'Odlaczyc komputer AI i anulowac jego zadania? Sesje i oryginalne zdjecia zostaja bez zmian.')) return;
    changing.current = true; setBusy(true); setToken('');
    try { const result = await api('device', method); if (result.token) setToken(result.token); await refresh(); }
    catch (error) { setMessage((error as Error).message); } finally { changing.current = false; setBusy(false); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ server: location.origin, token }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'komputer-ai.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function changeParallelism(value:number){
    if(changing.current || ![1,2].includes(value) || value===parallel.parallelism)return;
    if(!confirm(value===2?'Wlaczyc dwa rownolegle odczyty? Potrzebne sa dwa osobne lokalne serwery, kazdy przypisany do jednej karty. Nie uruchamiaj dwoch kopii modelu na tej samej karcie.':'Wrocic do jednego odczytu naraz?'))return;
    changing.current=true;setBusy(true);
    try{await api('parallelism','POST',{parallelism:value});await refresh();}
    catch(error){setMessage((error as Error).message);}
    finally{changing.current=false;setBusy(false);}
  }
  async function configureTrial(){
    if(changing.current)return;
    if(!confirm(trial.enabled?'Wylaczyc probe tekstowa i usunac jej tymczasowe zadania? Sesje i oryginaly zostaja bez zmian.':'Zezwalasz swojemu komputerowi AI na otrzymywanie komentarza, zasad opisu i ograniczonego kontekstu JEDNEJ wybranej aukcji do pelnej proby tekstowej? Bez kluczy Allegro, bez automatycznych zmian i publikacji. Dotychczasowy dostep do zdjec zostaje oddzielony.'))return;
    changing.current=true;setBusy(true);
    try{await api('draft/configure','POST',{enabled:!trial.enabled});const result=await api('draft/status');setTrial({enabled:result.enabled===true,online:result.online===true,model:result.model||''});setTrialMessage('Zapisano zgode. Uruchom osobny program tekstowy na drugim komputerze.');}
    catch(error){setTrialMessage((error as Error).message);}finally{changing.current=false;setBusy(false);}
  }
  async function refreshTrial(){try{const result=await api('draft/status');setTrial({enabled:result.enabled===true,online:result.online===true,model:result.model||''});setTrialMessage('');}catch(error){setTrialMessage((error as Error).message);}}
  async function copyTrialGuide(){try{const response=await fetch('/PROBA-PELNEJ-AUKCJI.md',{cache:'no-store',credentials:'omit'});if(!response.ok)throw Error();const text=await response.text();if(!text.startsWith('# Proba pelnej aukcji:')||text.length>16000)throw Error();await navigator.clipboard.writeText(text);setTrialMessage('Skopiowano instrukcje na drugi komputer.');}catch{setTrialMessage('Nie skopiowano. Otworz lub pobierz instrukcje ponizej.');}}
  return <section className="space-y-5"><h1 className="text-2xl font-bold">Moj komputer AI</h1>
    <p>Odczyt zdjec przez internet. Osobna proba tekstowa otrzymuje ograniczony kontekst wybranej aukcji tylko po Twojej zgodzie. Bez dostepu do publikowania i rezerwacji.</p>
    <p role="status">{message || (device ? `${device.online ? 'Online' : 'Offline'} · ${device.model || 'Model jeszcze niepolaczony'}` : 'Brak polaczonego komputera.')}</p>
    <div className="flex flex-wrap gap-3"><button className={button} disabled={busy} onClick={() => void refresh()}>Odswiez</button><button className={button} disabled={busy} onClick={() => void change('POST')}>Utworz klucz komputera</button><button className={button} disabled={busy || !device} onClick={() => void change('DELETE')}>Odlacz komputer</button></div>
    <div className="flex flex-wrap items-center gap-3"><label>Wykonawcy <select className={button} value={parallel.parallelism} disabled={busy || !device || !parallel.ready} onChange={event=>void changeParallelism(Number(event.target.value))}><option value={1}>1 - dotychczasowy tryb</option><option value={2}>2 - osobny model na kazdej karcie</option></select></label></div>
    {!parallel.ready && <p className="text-sm text-white/60">Dwie karty wymagaja migracji 035_local_photo_parallel.sql. Dotychczasowy tryb dziala bez niej.</p>}
    <section className="space-y-3 rounded-xl border border-orange-500/40 p-4"><h2 className="font-bold">Opisy i numery na moim komputerze</h2>
      <p>GTX: zdjecia. RX: tekstowy Qwen3-4B-Instruct-2507. W Opcjach AI wybierz raz &quot;AI: moj komputer (zdjecia i opisy)&quot;, potem korzystaj ze zwyklego Wypelnij AI lub Wypelnij AI zaznaczone. Bez OpenAI i bez awaryjnego przejscia na platne API. Bez wyszukiwania internetowego i transkrypcji nagran; brakujace dane pozostaja puste. Wynik wymaga sprawdzenia.</p>
      <p role="status">{trialMessage||`${trial.enabled?'Wlaczone':'Wylaczone'} · ${trial.online?'Model tekstowy online':'Model tekstowy offline'} ${trial.model}`}</p>
      <div className="flex flex-wrap gap-3"><button className={button} disabled={busy||!device} onClick={()=>void configureTrial()}>{trial.enabled?'Wylacz opisy lokalne':'Wlacz opisy lokalne (zgoda)'}</button><button className={button} onClick={()=>void refreshTrial()}>Sprawdz model tekstowy</button><button className={button} onClick={()=>void copyTrialGuide()}>Kopiuj konfiguracje dla GPT</button></div>
      <p>Najpierw <a className="text-orange-400 underline" href="https://github.com/tszczypa-lgtm/wystawiacz/blob/main/supabase/036_local_listing_trial.sql" target="_blank" rel="noopener noreferrer">migracja 036 w Supabase</a>. Nie zmienia sesji, ofert ani rezerwacji. Dotychczasowy OCR dziala bez tej migracji.</p>
      <div className="flex flex-wrap gap-3"><a className="text-orange-400 underline" href="/PROBA-PELNEJ-AUKCJI.md" download>Instrukcja proby</a><a className="text-orange-400 underline" href="/local-draft-worker.mjs?v=trial-1" download>Program tekstowy RX</a><a className="text-orange-400 underline" href="/local-photo-worker.mjs?v=first-only-4" download>Program zdjec GTX</a><a className="text-orange-400 underline" href="/URUCHOM-ZDJECIA-GTX.cmd" download>Start zdjec GTX</a><a className="text-orange-400 underline" href="/URUCHOM-PROBE-AUKCJI.cmd" download>Start proby RX</a></div>
      <p className="text-sm text-white/60">Zachowaj obecny komputer-ai.json. Po zakonczeniu aktywnych zadan wybierz 1 wykonawce OCR, a pelna probe uruchom osobnym programem. Nie uruchamiaj starego OCR na RX razem z modelem tekstowym.</p>
    </section>
    <section className="space-y-3 rounded-xl border border-white/15 p-4" aria-labelledby="dualGpuInstructions"><h2 id="dualGpuInstructions" className="font-bold">Instrukcja na drugi komputer / dla GPT</h2>
      <div className="flex flex-wrap items-center gap-3"><button className={button} disabled={!instruction} onClick={()=>void copyInstruction()}>Kopiuj dla GPT</button><a className="text-orange-400 underline" href="/KOMPUTER-AI-DWIE-KARTY.md" download>Pobierz instrukcje</a></div>
      <textarea ref={instructionField} aria-label="Instrukcja konfiguracji dwoch kart dla GPT" readOnly rows={8} value={instruction || 'Wczytywanie instrukcji...'} className="w-full rounded-lg border border-white/15 bg-black/20 p-3 font-mono text-sm" />
      <p className="text-sm text-white/60" role="status">{copyStatus || 'Mozesz tez zaznaczyc i skopiowac tekst. Instrukcja nie zawiera Twojego klucza ani danych sesji.'}</p>
    </section>
    {token && <div className="space-y-3 rounded-xl border border-orange-500 p-4"><p>Klucz jest dostepny tylko teraz. Pliku nie publikuj ani nie wysylaj na czat.</p><div className="flex flex-wrap gap-3"><button className={button} onClick={download}>Pobierz komputer-ai.json</button><button className={button} onClick={() => setToken('')}>Ukryj klucz</button></div></div>}
    <ol className="list-inside list-decimal space-y-3"><li>Na komputerze z GTX 1070 uruchom model VL i serwer LM Studio pod 127.0.0.1:1234. Serve on Local Network i CORS pozostaja wylaczone.</li>
      <li>Pobierz <a className="text-orange-400 underline" href="/local-photo-worker.mjs?v=two-lanes-3" download>program komputera AI v3</a>, <a className="text-orange-400 underline" href="/URUCHOM-KOMPUTER-AI.cmd" download>skrot uruchamiania</a> oraz konfiguracje powyzej do jednego folderu. Przy aktualizacji zachowaj obecny komputer-ai.json, nie tworz nowego klucza.</li>
      <li>Program wymaga Node.js 22 lub nowszego. Kliknij URUCHOM-KOMPUTER-AI.cmd. Wybierz numer modelu VL, nie Codera.</li>
      <li>W opcjach AI Wystawiacza wybierz „Zdjecia: moj komputer”. Opisy i wyszukiwanie internetowe nadal korzystaja z dotychczasowego AI.</li></ol>
    <details><summary>Informacje</summary><p>Klucz dziala 30 dni i mozna go uniewaznic. Kolejka jest prywatna, maksymalnie 5 aktywnych zdjec. Dane wygasaja po 20 minutach; zadanie serwera usuwa wygasle wpisy. Obrazy sa usuwane z kolejki po otrzymaniu wyniku, zakonczeniu odczytu lub anulowaniu. Numery lokalnego AI wymagaja sprawdzenia. Komputer nie musi byc w tej samej sieci. Nie otwieraj portow routera.</p></details>
  </section>;
}
