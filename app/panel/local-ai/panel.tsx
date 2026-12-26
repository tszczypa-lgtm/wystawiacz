'use client';
import {useEffect,useRef,useState} from 'react';
import {createSupabaseBrowserClient} from '@/lib/supabase';

type WebCheck={status:string;reason?:string;sources:{id:string;title:string;url:string}[]};
type Status={device?:{online:boolean;model:string|null}|null;enabled?:boolean;online?:boolean;model?:string;token?:string;message?:string;webConfigured?:boolean;webCheck?:WebCheck};
async function api(path:string,method='GET',body?:unknown):Promise<Status>{
 const client=createSupabaseBrowserClient(),{data}=await client.auth.getSession();
 if(!data.session)throw Error('Zaloguj sie ponownie.');
 const owner=data.session.user.id;
 const response=await fetch('/api/local-photo-ai/'+path,{method,cache:'no-store',headers:{Authorization:'Bearer '+data.session.access_token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const result=await response.json() as Status;
 if((await client.auth.getSession()).data.session?.user.id!==owner)throw Error('Zmieniono konto. Odswiez strone.');
 if(!response.ok)throw Error(result.message||'Nie odczytano komputera AI.');return result;
}
export function LocalAIPanel(){
 const [photo,setPhoto]=useState<Status>({}),[text,setText]=useState<Status>({}),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[token,setToken]=useState('');
 const [webCheck,setWebCheck]=useState<WebCheck|null>(null),[checkingWeb,setCheckingWeb]=useState(false);
 const active=useRef(false),changing=useRef(false);
 const [loaded,setLoaded]=useState(false);
 const button='rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold hover:bg-white/10 disabled:opacity-40';
 async function refresh(){
  try{const p=await api('status');if(active.current){setPhoto(p);setLoaded(true);}}catch(error){if(active.current)setMessage((error as Error).message);}
  try{const t=await api('draft/status');if(active.current)setText(t);}catch(error){if(active.current)setMessage((error as Error).message);}
 }
 useEffect(()=>{
  active.current=true;const initial=setTimeout(()=>void refresh(),0),timer=setInterval(()=>void refresh(),15000);
  const {data}=createSupabaseBrowserClient().auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){setToken('');setPhoto({});setText({});setWebCheck(null);setLoaded(false);}});
  return()=>{active.current=false;clearTimeout(initial);clearInterval(timer);data.subscription.unsubscribe();};
 },[]);
 async function connect(){
  if(changing.current||!loaded||photo.device)return;
  if(!confirm('Utworzyc polaczenie tego konta z Twoim komputerem AI? Klucz sluzy do prywatnej kolejki AI, nie pozwala wystawiac ani rezerwowac czesci.'))return;
  changing.current=true;setBusy(true);
  try{const result=await api('device','POST');setToken(result.token||'');await refresh();}catch(error){setMessage((error as Error).message);}finally{changing.current=false;setBusy(false);}
 }
 function downloadKey(){
  const url=URL.createObjectURL(new Blob([JSON.stringify({server:location.origin,token},null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='komputer-ai.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function copyGuide(){
  try{const r=await fetch('/KOMPUTER-AI-START.md',{credentials:'omit',cache:'no-store'});if(!r.ok)throw Error();const value=await r.text();if(!value.startsWith('# Komputer AI - jeden start')||value.length>10000)throw Error();await navigator.clipboard.writeText(value);setMessage('Skopiowano konfiguracje dla GPT na drugim komputerze.');}catch{setMessage('Nie skopiowano instrukcji. Otworz ja z pobranego pakietu.');}
 }
 async function checkWeb(){
  if(checkingWeb)return;setCheckingWeb(true);setWebCheck(null);
  try{const result=await api('draft/check-web','POST',{});setWebCheck(result.webCheck||null);}catch(error){setMessage((error as Error).message);}finally{setCheckingWeb(false);}
 }
 return <section className="max-w-3xl space-y-5"><h1 className="text-2xl font-bold">Moj komputer AI</h1>
  <p>W Wystawiaczu wybierz tylko <strong>OpenAI</strong> albo <strong>Moj komputer</strong>. Dalej korzystasz ze zwyklego Wypelnij AI, takze dla zaznaczonych aukcji.</p>
  <div className="space-y-2 rounded-xl border border-white/15 p-4" role="status">
   <p>Zdjecia: <strong>{photo.device?.online?'Polaczone':'Niepolaczone'}</strong>{photo.device?.model?' - '+photo.device.model:''}</p>
   <p>Opisy: <strong>{text.enabled&&text.online?'Polaczone':text.enabled?'Program opisow niepolaczony':'Aktywacja przy pierwszym wyborze Moj komputer'}</strong>{text.model?' - '+text.model:''}</p>
   <p>Internet: katalog Allegro po numerze czesci. {text.webConfigured?'Wyszukiwanie WWW jest skonfigurowane; wynik i dostepnosc widac w raporcie aukcji.':'Wyszukiwanie WWW wymaga klucza Brave Search po stronie serwera; obecnie nie jest podlaczone.'} Do wyszukiwarki trafia tylko numer czesci, bez zdjec i komentarzy.</p>
   <button className={button} disabled={checkingWeb||!text.webConfigured} onClick={()=>void checkWeb()}>{checkingWeb?'Sprawdzam WWW...':'Sprawdz WWW'}</button>
   {webCheck&&<div className="space-y-2 text-sm"><p>{webCheck.status==='ready'?'WWW odpowiada. Znaleziono zrodla dla numeru 98221SG230.':webCheck.status==='empty'?'WWW odpowiedzialo, ale nie znaleziono dokladnego numeru.':webCheck.status==='not_configured'?'Brak klucza wyszukiwarki na serwerze.':webCheck.reason==='authentication'?'Wyszukiwarka odrzucila klucz lub jego uprawnienia.':webCheck.reason==='quota'?'Wyszukiwarka zwrocila limit zapytan.':'Wyszukiwarka jest chwilowo niedostepna.'} Ten test nie uruchamia AI, nie zmienia aukcji i nie publikuje.</p>{webCheck.sources.map(source=><p key={source.id}><a className="text-orange-400 underline" href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a></p>)}</div>}
  </div>
  <div className="flex flex-wrap gap-3"><a className={button} href="/komputer-ai.zip?v=one-start-1" download>Pobierz komputer AI</a><button className={button} onClick={()=>void refresh()}>Odswiez status</button></div>
  <ol className="list-inside list-decimal space-y-2"><li>Na komputerze z kartami rozpakuj pakiet do folderu z obecnym komputer-ai.json. Zachowaj ten plik; nie tworz nowego klucza przy aktualizacji.</li><li>Po zakonczeniu starych zadan zamknij stare programy AI i uruchom tylko START-KOMPUTER-AI.cmd. Jedno okno obsluguje zdjecia i opisy.</li><li>W Opcjach AI wybierz Moj komputer. Ustawienie zostaje zapamietane. Publikacja i rezerwacje pozostaja bez zmian.</li></ol>
  <p className="text-sm text-white/60">Modele musza byc uruchomione na drugim komputerze. Program sprawdza ich dostepnosc; nie przestawia kart, nie zmienia Codera i nie otwiera portow w internecie. Instrukcja jednorazowego przygotowania jest w pakiecie.</p>
  {loaded&&!photo.device&&<button className={button} disabled={busy} onClick={()=>void connect()}>Polacz ten komputer pierwszy raz</button>}
  {token&&<div className="space-y-2 rounded-xl border border-orange-500 p-4"><p>Konfiguracja polaczenia jest dostepna tylko teraz. Nie wysylaj jej na czat.</p><button className={button} onClick={downloadKey}>Pobierz komputer-ai.json</button><button className={button} onClick={()=>setToken('')}>Ukryj klucz</button></div>}
  <details><summary>Pomoc przy pierwszym uruchomieniu</summary><div className="mt-3 space-y-3"><button className={button} onClick={()=>void copyGuide()}>Kopiuj konfiguracje dla GPT</button><p>Odczyt zdjec i opisy to dwa modele, ale uruchamia je jeden program. Gdy ktoregos brakuje, status wskazuje ktorego. Nie usuwaj sesji ani danych przegladarki.</p><a className="text-orange-400 underline" href="https://github.com/tszczypa-lgtm/wystawiacz/blob/main/supabase/036_local_listing_trial.sql" target="_blank" rel="noopener noreferrer">Migracja 036, tylko jesli serwer zglosi jej brak</a></div></details>
  {message&&<p role="alert">{message}</p>}
 </section>;
}
