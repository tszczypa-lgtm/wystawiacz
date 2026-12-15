"use client";
import {useEffect,useRef,useState} from 'react';
import {createSupabaseBrowserClient} from '@/lib/supabase';
import {allegroRequest} from '@/lib/allegro-client';
type Status={configured:boolean;defaultTemplate:string;settings:null|{enabled:boolean;template:string;delay_minutes:number;include_discussions:boolean;seller_id:string;last_checked_at:string|null;last_error:string|null};jobs:{id:string;channel:string;thread_id:string;state:string;due_at:string;reason:string|null;created_at:string}[]};
const button='rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-40';
const states:Record<string,string>={pending:'Czeka na opoznienie',sending:'Wysylka rozpoczeta - sprawdz wynik',sent:'Przekazano Allegro - nadal odpowiedz klientowi',uncertain:'Niepewny wynik - sprawdz Allegro, bez ponowienia',skipped:'Pominieto'};
export function AutoresponderPanel(){
 const [status,setStatus]=useState<Status|null>(null),[template,setTemplate]=useState(''),[delay,setDelay]=useState(10),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [discussions,setDiscussions]=useState(false);
 const lock=useRef(false),popup=useRef<Window|null>(null),loaded=useRef(false);
 async function request(enabled?:boolean){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const {data}=await createSupabaseBrowserClient().auth.getSession();if(!data.session)throw Error('Zaloguj sie ponownie.');
   const response=await fetch('/api/autoresponder',{method:enabled===undefined?'GET':'PUT',cache:'no-store',headers:{Authorization:`Bearer ${data.session.access_token}`,'Content-Type':'application/json'},...(enabled===undefined?{}:{body:JSON.stringify({enabled,template,delayMinutes:delay,includeDiscussions:discussions,confirm:enabled&&consent})})});
   const body=await response.json() as Status&{message?:string};if(!response.ok)throw Error(body.message||'Nie potwierdzono ustawien autorespondera.');
   if(typeof body.configured!=='boolean'||!Array.isArray(body.jobs))throw Error('Nieprawidlowy status autorespondera.');
   setStatus(body);
   if(!loaded.current||enabled!==undefined){setTemplate(body.settings?.template||body.defaultTemplate);setDelay(body.settings?.delay_minutes||10);setDiscussions(body.settings?.include_discussions===true);loaded.current=true;}
   if(enabled!==undefined)setNotice(enabled?'Wlaczono dla nowych wiadomosci od teraz.':'Wylaczono. Rozpoczetej wysylki nie mozna cofnac.');
  }catch(e){setError(e instanceof Error?e.message:'Nie odczytano ustawien.');}finally{lock.current=false;setBusy(false);}
 }
 useEffect(()=>{
  void request();
  const receive=(event:MessageEvent)=>{if(event.origin!==location.origin||event.source!==popup.current||event.data?.type!=='wystawiacz-allegro-complete')return;popup.current=null;setNotice(event.data.ok?'Zgoda zapisana. Mozesz wlaczyc autoresponder.':'Nie potwierdzono zgody Allegro. Sprawdz polaczenie w menu Allegro.');};
  window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
  // Initial status only; refresh never replaces unsaved edits.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 async function authorize(){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  const win=window.open('about:blank','wystawiacz-messaging','width=620,height=760');popup.current=win;
  try{const result=await allegroRequest<{url:string}>('/auth/start',{method:'POST',body:JSON.stringify({messaging:true,discussions})});const url=new URL(result.url);if(url.origin!=='https://allegro.pl'||url.pathname!=='/auth/oauth/authorize')throw Error('Nieprawidlowy adres zgody.');if(!win)throw Error('Zezwol na okno logowania Allegro.');win.location.href=url.href;setNotice('Zakoncz zgode na wybrane kanaly w oknie Allegro. Nie musisz rozlaczac konta.');}
  catch(e){win?.close();setError(e instanceof Error?e.message:'Nie otwarto zgody.');}finally{lock.current=false;setBusy(false);}
 }
 return <section className="max-w-3xl space-y-4">
  <h1 className="text-2xl font-bold">Autoresponder Allegro</h1>
  <p className="text-sm text-white/70">Stala odpowiedz bez AI. Domyslnie po 10 minutach, jezeli sprzedawca nie odpowiedzial. Dziala na serwerze, bez otwartej przegladarki.</p>
  <div className="rounded-xl border border-amber-400/40 p-3 text-sm text-amber-100">Automat potwierdza odbior. Nie zamyka sprawy i nie gwarantuje punktow Allegro. Klient nadal powinien dostac rzeczowa odpowiedz od sprzedawcy. <a className="underline" href="https://help.allegro.com/pl/sell/a/jak-przyznajemy-punkty-w-kazdej-z-miar-jakosci-sprzedazy-k1wmx7KYmIz" target="_blank" rel="noopener noreferrer">Zasady punktacji</a></div>
  <div className="flex flex-wrap items-center gap-2"><strong>{status?.settings?.enabled&&status.configured?'Wlaczony':'Wylaczony / wstrzymany'}</strong><button className={button} disabled={busy} onClick={()=>void request()}>Odswiez status</button><button className={button} disabled={busy} onClick={()=>void authorize()}>{discussions?'Nadaj dostep do wiadomosci i Dyskusji':'Nadaj dostep do wiadomosci Allegro'}</button></div>
  {status&&!status.configured&&<p className="text-sm text-amber-200">Przed wlaczeniem administrator musi wykonac migracje 031/032 i ustawic ALLEGRO_AUTORESPONDER_ENABLED=true. Harmonogram: co minute.</p>}
  <label className="block text-sm">Tresc odpowiedzi<textarea aria-label="Tresc automatycznej odpowiedzi" className="mt-1 w-full rounded-lg border border-white/20 bg-white/5 p-3" rows={4} maxLength={1800} value={template} onChange={event=>setTemplate(event.target.value)} disabled={busy}/></label>
  <p className="text-xs text-white/60">Do tresci dodajemy oznaczenie: Automatyczne potwierdzenie odbioru. Bez obiecywania dostepnosci, dopasowania czesci ani terminu wysylki.</p>
  <label className="flex items-center gap-2 text-sm">Opoznienie <input aria-label="Opoznienie w minutach" className="w-20 rounded border border-white/20 bg-white/5 p-2" type="number" min={1} max={60} value={delay} onChange={event=>setDelay(Number(event.target.value))} disabled={busy}/> min</label>
  <label className="flex gap-2 text-sm"><input type="checkbox" checked={discussions} disabled={busy} onChange={event=>setDiscussions(event.target.checked)}/> Odpisuj takze w Dyskusjach i Problemach z zakupem</label>
  <p className="text-xs text-white/60">Tylko powyzsza odpowiedz tekstowa. Bez zwrotow pieniedzy, decyzji reklamacyjnych, zamykania spraw ani zmian w zamowieniach.</p>
  <label className="flex gap-2 text-sm"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/> Rozumiem, ze automat nie zastepuje odpowiedzi sprzedawcy i nie gwarantuje punktow Allegro.</label>
  <div className="flex flex-wrap gap-2"><button className={`${button} bg-orange-700`} disabled={busy||!status?.configured||!consent||!template.trim()||delay<1||delay>60} onClick={()=>void request(true)}>{status?.settings?.enabled?'Zapisz i wlacz od teraz':'Wlacz od teraz'}</button><button className={button} disabled={busy||!status?.settings?.enabled} onClick={()=>void request(false)}>Wylacz</button><a className={button} href="https://salescenter.allegro.com/" target="_blank" rel="noopener noreferrer">Odpowiedz klientom w Allegro</a></div>
  <p className="text-xs text-white/60">Reaguje na kolejne nieodpowiedziane wiadomosci klienta, bez duplikatow. Odpowiedz pracownika przed terminem anuluje automat. Maksymalnie 5 automatycznych odpowiedzi na rozmowe w ciagu 24 godzin, aby zapobiec petli dwoch automatow. Bez zaleglych wiadomosci sprzed wlaczenia, odpowiedzi na wpisy Allegro i ponawiania niepewnej wysylki. Czas moze sie wydluzyc przez kolejke lub bledy API. Wysylka moze oznaczyc rozmowe jako przeczytana.</p>
  {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}{notice&&<p role="status" className="text-sm text-emerald-200">{notice}</p>}{status?.settings?.last_error&&<p role="alert" className="text-sm text-amber-200">{status.settings.last_error}</p>}
  {status?.settings?.last_checked_at&&<p className="text-xs">Ostatnia kontrola: {new Date(status.settings.last_checked_at).toLocaleString('pl-PL',{timeZone:'Europe/Warsaw'})}</p>}
  <h2 className="font-bold">Ostatnie automatyczne odpowiedzi</h2><p className="text-xs text-white/65">Wyslane potwierdzenie nie oznacza, ze pytanie klienta zostalo obsluzone.</p>
  {!status?.jobs.length?<p className="text-sm text-white/60">Brak zapisanych odpowiedzi.</p>:<div className="overflow-auto"><table className="w-full text-left text-xs" aria-label="Historia autorespondera"><thead><tr><th>Kanal / rozmowa</th><th>Stan</th><th>Termin</th></tr></thead><tbody>{status.jobs.map(job=><tr key={job.id} className="border-t border-white/10"><td className="max-w-48 break-all p-2">{{message:'Wiadomosc',problem:'Problem z zakupem',discussion:'Dyskusja'}[job.channel]||'Rozmowa'}<br/>{job.thread_id}</td><td className="p-2">{states[job.state]||'Do sprawdzenia'}</td><td className="p-2">{new Date(job.due_at).toLocaleString('pl-PL',{timeZone:'Europe/Warsaw'})}</td></tr>)}</tbody></table></div>}
 </section>;
}
