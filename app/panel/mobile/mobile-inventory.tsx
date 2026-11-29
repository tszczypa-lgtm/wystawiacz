"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {combineInventory,emptyCombinedSnapshot,filterCombinedInventory,type CombinedFilter,type CombinedSnapshot} from "@/lib/combined-inventory";
import {loadCombinedInventory} from "@/lib/combined-inventory-client";
import {BulkInventoryActions} from "../inventory/bulk-inventory-actions";
import {LogoutButton} from "../logout-button";

type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
const initial:CombinedFilter={allegro:true,ovoko:true,coverage:"all",query:"",priceFrom:"",priceTo:"",allStatuses:false,transfer:"all",lifecycle:"available"};
export function MobileInventory(){
 const [snapshot,setSnapshot]=useState<CombinedSnapshot>(emptyCombinedSnapshot),[filter,setFilter]=useState(initial),[selected,setSelected]=useState(new Set<string>()),[page,setPage]=useState(1),[onlySelected,setOnlySelected]=useState(false);
 const [busy,setBusy]=useState(true),[operating,setOperating]=useState(false),[progress,setProgress]=useState("Pobieram czesci..."),[error,setError]=useState(""),[online,setOnline]=useState(true),[request,setRequest]=useState({revision:0,more:false});
 const current=useRef(snapshot),[install,setInstall]=useState<InstallEvent>(),[installHelp,setInstallHelp]=useState(false);
 useEffect(()=>{current.current=snapshot;},[snapshot]);
 useEffect(()=>{
  const connection=()=>setOnline(navigator.onLine),offer=(event:Event)=>{event.preventDefault();setInstall(event as InstallEvent);};
  connection();window.addEventListener("online",connection);window.addEventListener("offline",connection);window.addEventListener("beforeinstallprompt",offer);
  return()=>{window.removeEventListener("online",connection);window.removeEventListener("offline",connection);window.removeEventListener("beforeinstallprompt",offer);};
 },[]);
 useEffect(()=>{
  const controller=new AbortController();setBusy(true);setError("");
  void loadCombinedInventory(request.more?current.current:undefined,controller.signal,setProgress,{force:request.revision>0&&!request.more,partial:value=>{if(!controller.signal.aborted)setSnapshot(value);}}).then(value=>{if(!controller.signal.aborted)setSnapshot(value);}).catch(error=>{if(!controller.signal.aborted){setSnapshot(emptyCombinedSnapshot());setSelected(new Set());setError(error.message);}}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return()=>controller.abort();
 },[request]);
 const parts=useMemo(()=>combineInventory(snapshot),[snapshot]);
 const selectedRows=parts.filter(row=>selected.has(row.key)&&!row.conflict);
 const rows=useMemo(()=>onlySelected?parts.filter(row=>selected.has(row.key)):filterCombinedInventory(parts,filter,snapshot),[parts,filter,snapshot,onlySelected,selected]);
 const pages=Math.max(1,Math.ceil(rows.length/20)),actualPage=Math.min(page,pages),visible=rows.slice((actualPage-1)*20,actualPage*20),complete=snapshot.allegroComplete&&snapshot.ovokoComplete;
 const reload=(more=false)=>{if(operating)return;setSelected(new Set());setPage(1);if(!more)setSnapshot(emptyCombinedSnapshot());setRequest(value=>({revision:value.revision+1,more}));};
 const button="min-h-11 rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-40";
 return <main className="min-h-screen bg-[#0d1117] p-3 pb-28 text-white [padding-top:max(12px,env(safe-area-inset-top))] [&_dialog_button]:min-h-11 [&_dialog_select]:min-h-11">
  <header className="mx-auto flex max-w-3xl items-center justify-between gap-3"><h1 className="text-lg font-black text-orange-400">Wystawiacz <span className="text-xs font-normal text-white/55">telefon</span></h1><a className="text-xs underline" href="/panel/inventory">Pelny panel</a><div className="w-24"><LogoutButton/></div></header>
  <section className="mx-auto mt-4 max-w-3xl space-y-3" aria-label="Mobilna lista czesci">
   <div className="flex flex-wrap gap-3 text-sm text-cyan-200"><a className="underline" href="/panel/mobile/capture">Zdjecia i komentarze do aukcji</a><a className="underline" href="/telefon">Instalacja / QR / iPhone</a></div>
   <div className="flex gap-2"><button className={button} onClick={async()=>{if(install){try{await install.prompt();await install.userChoice;}finally{setInstall(undefined);}}else setInstallHelp(value=>!value);}}>Dodaj na telefon</button><button className={button} disabled={!online||busy||operating} onClick={()=>reload()}>Odswiez</button></div>
   {installHelp&&<p className="rounded-lg bg-[#14223a] p-3 text-sm">Android: menu przegladarki → Zainstaluj aplikacje lub Dodaj do ekranu glownego. iPhone: Udostepnij → Do ekranu poczatkowego w Safari, nie wewnatrz komunikatora. Wlacz Otworz jako aplikacje, jesli widzisz te opcje. <a className="underline" href="/telefon">Pelna instrukcja</a>. Aplikacja wymaga internetu.</p>}
   {!online&&<p role="alert" className="rounded-lg bg-amber-500/15 p-3 text-amber-200">Brak internetu. Wycofywanie jest zablokowane. Niczego nie wyslemy automatycznie po odzyskaniu sieci.</p>}
   <label className="block text-sm">Szukaj czesci<input className="mt-1 min-h-12 w-full rounded-lg border border-white/20 bg-[#111b2c] p-3 text-base" type="search" value={filter.query} maxLength={100} onChange={event=>{setFilter(value=>({...value,query:event.target.value}));setPage(1);setOnlySelected(false);}} placeholder="Numer, fragment numeru lub nazwa..."/></label>
   <div className="flex gap-2"><select className={`${button} min-w-0 flex-1 bg-[#111b2c]`} aria-label="Kanal mobilny" value={filter.allegro&&filter.ovoko?"both":filter.allegro?"allegro":"ovoko"} onChange={event=>{setFilter(value=>({...value,allegro:event.target.value!=="ovoko",ovoko:event.target.value!=="allegro"}));setPage(1);}}><option value="both">Allegro i Ovoko</option><option value="allegro">Allegro</option><option value="ovoko">Ovoko</option></select><button className={button} aria-pressed={onlySelected} onClick={()=>{setOnlySelected(value=>!value);setPage(1);}}>Zaznaczone ({selected.size})</button></div>
   <p role="status" className="text-xs text-white/60">{busy?progress:`Wyniki: ${rows.length}; wczytano ${parts.length}.`}{!complete&&" Lista niepelna - szukanie obejmuje wczytane czesci."}</p>
   {error&&<p role="alert" className="text-amber-200">{error}</p>}{snapshot.errors.map(message=><p role="alert" key={message} className="text-sm text-amber-200">{message}</p>)}
   <div className="space-y-2">{visible.map(row=><label key={row.key} data-mobile-key={row.key} className={`flex min-h-24 items-start gap-3 rounded-xl border p-3 ${selected.has(row.key)?"border-orange-500 bg-orange-500/10":"border-white/15 bg-[#11161d]"}`}>
    <input className="mt-2 h-6 w-6 shrink-0" type="checkbox" aria-label={`Zaznacz ${row.name}`} checked={selected.has(row.key)} disabled={operating||row.conflict} onChange={event=>setSelected(value=>{const next=new Set(value);event.target.checked?next.add(row.key):next.delete(row.key);return next;})}/>
    {row.image&&<img src={row.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-14 w-14 shrink-0 rounded object-contain"/>}
    <span className="min-w-0"><strong className="block break-words text-sm">{row.name}</strong><span className="mt-1 block break-all text-xs text-white/55">{row.ovoko?.manufacturerCode||row.allegro?.externalId||""}{row.allegro&&` · A: ${row.allegro.id}`}{row.ovoko&&` · O: ${row.ovoko.id}`}</span><span className="mt-1 block text-xs text-orange-200">{row.allegro?.price&&`${row.allegro.price.amount} ${row.allegro.price.currency}`}{row.ovoko?.price&&` / Ovoko: ${row.ovoko.price} (waluta wg Ovoko)`}</span>{row.conflict&&<span className="block text-xs text-amber-200">Niejednoznaczne powiazanie - sprawdz w pelnym panelu.</span>}</span>
   </label>)}</div>
   {!busy&&!visible.length&&<p>Brak dopasowan w odczytanej czesci listy.</p>}
   <div className="flex items-center justify-between gap-2"><button className={button} disabled={actualPage===1||operating} onClick={()=>setPage(actualPage-1)}>Poprzednia</button><span className="text-xs">{actualPage} / {pages}</span><button className={button} disabled={actualPage===pages||operating} onClick={()=>setPage(actualPage+1)}>Nastepna</button></div>
   {!complete&&<button className={`${button} w-full`} disabled={busy||!online||operating} onClick={()=>reload(true)}>Wczytaj dalsze czesci</button>}
  </section>
  <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-white/20 bg-[#0d1117] p-3 [padding-bottom:max(12px,env(safe-area-inset-bottom))]"><div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 [&_button]:min-h-11"><span className="text-sm">Wybrane: {selectedRows.length}</span><BulkInventoryActions rows={selectedRows} onFinished={()=>{setSelected(new Set());setPage(1);setSnapshot(emptyCombinedSnapshot());setRequest(value=>({revision:value.revision+1,more:false}));}} onBusyChange={setOperating} withdrawOnly enabled={online&&snapshot.admin&&!busy}/></div></footer>
 </main>;
}
