"use client";
import {useEffect,useRef,useState} from "react";
import {Camera as CameraIcon,Mic,Square,Trash2,Images,Settings,ArrowRight,ArrowLeft,ChevronLeft,ChevronRight} from "lucide-react";
import {normalizeCapturePhoto,takeCameraPhoto,type CameraMode} from "@/lib/mobile-camera";
import {CameraPreview} from "./camera-preview";
import {localDictation,browserDictation,type LocalRecognition} from "@/lib/mobile-dictation";
import {advanceCapture,captureHash,captureUuid,newCaptureSession,photoName,validateCapture,type CaptureSession,type CapturePart} from "@/lib/mobile-capture";
import {captureIdentity,captureRequest,captureFileKey,capturePhotoBatches,captureRead,captureWrite,captureDelete,captureZip,openCaptureStore,syncCapture,type CaptureDraft} from "@/lib/mobile-capture-client";

function Photo({db,session,part,file}:{db:IDBDatabase;session:string;part:string;file:CapturePart["photos"][number]}){
 const [url,setUrl]=useState("");
 useEffect(()=>{let active=true,value="";setUrl("");void captureRead<Blob>(db,"files",captureFileKey(session,part,file.id)).then(blob=>{if(blob&&active){value=URL.createObjectURL(blob);setUrl(value);}}).catch(()=>{});return()=>{active=false;if(value)URL.revokeObjectURL(value);};},[db,session,part,file.id]);
 return url?<img src={url} alt="Zdjecie czesci" data-photo-id={file.id} className="h-full w-full object-contain"/>:<span className="text-sm text-white/60">Brak podgladu lokalnego zdjecia.</span>;
}
export function MobileCapture(){
 const [draft,setDraft]=useState<CaptureDraft>(),[db,setDb]=useState<IDBDatabase>(),[owner,setOwner]=useState(""),[accountLabel,setAccountLabel]=useState(""),[sessions,setSessions]=useState<{id:string;name:string}[]>([]);
 const [busy,setBusy]=useState(false),[recording,setRecording]=useState(false),[ready,setReady]=useState(false),[online,setOnline]=useState(true),[message,setMessage]=useState("Otwieram pamiec telefonu..."),[error,setError]=useState("");
 const [download,setDownload]=useState<{url:string;name:string}>(),[audioUrl,setAudioUrl]=useState("");
 const [view,setView]=useState<"camera"|"gallery"|"settings">("camera"),[cameraMode,setCameraMode]=useState<CameraMode>("auto"),[cameraReady,setCameraReady]=useState(false),[cameraError,setCameraError]=useState(""),[cameraRevision,setCameraRevision]=useState(0),[pageVisible,setPageVisible]=useState(true),[photoIndex,setPhotoIndex]=useState(0);
 const [saveNotice,setSaveNotice]=useState<{state:"saving"|"ok"|"error";text:string}>();
 const video=useRef<HTMLVideoElement>(null),speech=useRef<LocalRecognition|null>(null),commentInput=useRef<HTMLTextAreaElement>(null);
 const [photoSource,setPhotoSource]=useState<"native"|"preview">("native"),[dictationPreview,setDictationPreview]=useState(""),[speechMode,setSpeechMode]=useState<"local"|"browser"|null>(null);
 const current=useRef<CaptureDraft|undefined>(undefined),stopTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),localWrite=useRef<Promise<void>>(Promise.resolve());
 const syncing=useRef<Promise<void>|undefined>(undefined),syncAgain=useRef(false);
 const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null),lock=useRef(false),mounted=useRef(true);
 useEffect(()=>{if(owner)try{setCameraMode(localStorage.getItem(`wystawiacz-camera-${owner}`)==="landscape"?"landscape":"auto");setPhotoSource(localStorage.getItem(`wystawiacz-photo-source-${owner}`)==="preview"?"preview":"native");const mode=localStorage.getItem(`wystawiacz-speech-${owner}`);setSpeechMode(mode==="browser"||mode==="local"?mode:null);}catch{}},[owner]);
 useEffect(()=>{const visibility=()=>{setPageVisible(!document.hidden);if(document.hidden)speech.current?.stop();};visibility();document.addEventListener("visibilitychange",visibility);return()=>document.removeEventListener("visibilitychange",visibility);},[]);
 function changeCameraMode(mode:CameraMode){setCameraMode(mode);try{localStorage.setItem(`wystawiacz-camera-${owner}`,mode);}catch{setError("Nie zapisano ustawienia aparatu. Bedzie dzialac tylko w tej karcie.");}}
 function show(value:CaptureDraft){current.current=value;setDraft(value);}
 async function local(value:CaptureDraft){
  value={...value,updatedAt:Date.now(),localVersion:crypto.randomUUID()};
  show(value);if(!db)throw Error("Pamiec telefonu nie jest gotowa.");
  const pending=localWrite.current.catch(()=>{}).then(()=>captureWrite(db,"drafts",value.payload.id,value));localWrite.current=pending;
  try{await pending;setSessions(items=>[...items.filter(item=>item.id!==value.payload.id),{id:value.payload.id,name:value.payload.name}]);setError("");setMessage(value.dirty?"Zapisano lokalnie. Teksty i powiazania zdjec zsynchronizuja sie automatycznie po polaczeniu z siecia.":"Sesja i komentarze zapisane na serwerze. Zdjecia pozostaja na telefonie.");}
  catch{setError("BLAD ZAPISU LOKALNEGO. Nie zamykaj aplikacji. Zwolnij miejsce i ponow zapis; nie przechodz do kolejnej czesci.");throw Error("Nie zapisano lokalnie.");}
 }
 async function update(payload:CaptureSession){if(!current.current)return;if(payload.parts.length>200||payload.parts.reduce((sum,part)=>sum+part.photos.length,0)>2000)throw Error("Limit sesji: 200 czesci i 2000 zdjec. Utworz nowa sesje.");await local({...current.current,payload,dirty:true});}
 async function refreshSessions(database:IDBDatabase){
  const locals=await captureRead<CaptureDraft[]>(database,"drafts");let remote:{id:string;name:string}[]=[];
  if(navigator.onLine)try{remote=(await captureRequest("sessions")).sessions;}catch{setError("Nie odczytano listy z serwera. Sesje lokalne sa dostepne; sprawdz migracje 030.");}
  setSessions([...new Map([...remote,...locals.map(value=>({id:value.payload.id,name:value.payload.name}))].map(item=>[item.id,item])).values()]);
 }
 useEffect(()=>{
  mounted.current=true;let database:IDBDatabase|undefined;
  void (async()=>{const identity=await captureIdentity();if(!captureUuid.test(identity.user.id))throw Error("Nieprawidlowe konto.");setOwner(identity.user.id);setAccountLabel(identity.user.email||identity.user.id);database=await openCaptureStore(identity.user.id);if(!mounted.current){database.close();return;}setDb(database);
   const locals=await captureRead<CaptureDraft[]>(database,"drafts"),latest=locals.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0];const initial=latest||{payload:newCaptureSession(),revision:0,dirty:true,updatedAt:Date.now(),localVersion:crypto.randomUUID()};if(!latest)await captureWrite(database,"drafts",initial.payload.id,initial);show(initial);setReady(true);setMessage("Zdjecia sa lokalne. Nie czysc danych aplikacji bez pobrania paczek ZIP.");await refreshSessions(database);
  })().catch(e=>setError(e.message));
  const connection=()=>setOnline(navigator.onLine);connection();window.addEventListener("online",connection);window.addEventListener("offline",connection);
  return()=>{mounted.current=false;window.removeEventListener("online",connection);window.removeEventListener("offline",connection);clearTimeout(stopTimer.current);speech.current?.abort();database?.close();};
 },[]);
 useEffect(()=>{const warn=(event:BeforeUnloadEvent)=>{if(recording||current.current?.dirty){event.preventDefault();event.returnValue="";}};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[recording]);
 useEffect(()=>()=>{if(download)URL.revokeObjectURL(download.url);},[download]);
 useEffect(()=>{
  if(!db||!owner||!ready)return;
  const run=()=>{if(navigator.onLine&&!document.hidden)void synchronize().catch(e=>{if(mounted.current)setError(e.message);});};
  const visible=()=>{if(!document.hidden)run();},timer=setTimeout(run,1000);
  window.addEventListener("online",run);window.addEventListener("focus",run);document.addEventListener("visibilitychange",visible);
  return()=>{clearTimeout(timer);window.removeEventListener("online",run);window.removeEventListener("focus",run);document.removeEventListener("visibilitychange",visible);};
 },[db,owner,ready,draft?.localVersion]);
 const part=draft?.payload.parts.find(value=>value.id===draft.payload.currentPartId);
 useEffect(()=>{
  let active=true,url="";setAudioUrl("");if(db&&draft&&part?.audio){const payload=draft.payload,selected=part;void (async()=>{let blob=await captureRead<Blob>(db,"files",captureFileKey(payload.id,selected.id,selected.audio!.id));if(!blob&&navigator.onLine){const identity=await captureIdentity();const response=await fetch(`/api/capture/audio?id=${payload.id}&partId=${selected.id}&audioId=${selected.audio!.id}`,{headers:{Authorization:`Bearer ${identity.access_token}`},signal:AbortSignal.timeout(30000)});if(response.ok)blob=await response.blob();}if(blob&&await captureHash(blob)===selected.audio!.sha256&&active){url=URL.createObjectURL(blob);setAudioUrl(url);}})().catch(()=>{});}
  return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[db,draft?.payload.id,part?.id,part?.audio?.id]);
 async function task(action:()=>Promise<void>){if(lock.current||recording)return;lock.current=true;setBusy(true);setError("");try{await action();}catch(e){setError((e as Error).message);}finally{lock.current=false;setBusy(false);}}
 async function synchronize(){
  if(!db||!current.current)throw Error("Sesja nie jest jeszcze gotowa. Poczekaj na zaladowanie aplikacji.");
  if(syncing.current){syncAgain.current=true;return syncing.current;}
  const pending=(async()=>{
   const identity=await captureIdentity();if(identity.user.id!==owner)throw Error("Zmieniono konto. Nie przeslano lokalnych danych.");
   let failure:Error|undefined;
   do{
    syncAgain.current=false;await localWrite.current;
    const locals=await captureRead<CaptureDraft[]>(db,"drafts");
    for(const value of locals.filter(value=>value.dirty)){
     if(!navigator.onLine)throw Error("Brak internetu. Lokalne sesje czekaja na synchronizacje.");
     try{await syncCapture(db,value,owner,false);}catch(error){failure=error as Error;}
     await localWrite.current;
     const active=current.current;
     if(active?.payload.id===value.payload.id){
      const stored=await captureRead<CaptureDraft>(db,"drafts",value.payload.id);
      if(current.current===active&&stored)show(active.localVersion===stored.localVersion?stored:{...active,revision:Math.max(active.revision,stored.revision),dirty:true});
     }
    }
   }while(syncAgain.current);
   if(failure)throw failure;
   setMessage("Potwierdzono zapis sesji i tekstow na serwerze. Zdjecia pozostaja na telefonie.");
  })();syncing.current=pending;
  try{await pending;}finally{syncing.current=undefined;}
 }
 async function saveNow(){
  if(lock.current||recording){setSaveNotice({state:"error",text:"Najpierw zakoncz dyktowanie lub biezaca operacje."});return;}
  if(!navigator.onLine){setSaveNotice({state:"error",text:"Brak internetu. Sesja pozostaje na telefonie; polacz sie z siecia albo pobierz ZIP."});return;}
  setSaveNotice({state:"saving",text:"Wysylam sesje i sprawdzam jej odczyt z serwera..."});
  await task(async()=>{try{await synchronize();setSaveNotice({state:"ok",text:`Sesja zapisana i odczytana z serwera. Konto: ${accountLabel}. ID sesji: ${current.current!.payload.id}. Na komputerze wybierz Beta → Z telefonu → Odczytaj sesje telefonu.`});}catch(error){setSaveNotice({state:"error",text:(error as Error).message});throw error;}});
 }
 async function storePhoto(blob:Blob,partId:string,sessionId:string){
  if(!db||current.current?.payload.id!==sessionId)throw Error("Zmieniono sesje.");
  const selected=current.current.payload.parts.find(value=>value.id===partId);
  if(!selected||selected.photos.length>=40)throw Error("Maksymalnie 40 zdjec jednej czesci.");
  if(!blob.size||blob.size>20*1024*1024)throw Error("Zdjecie moze miec maksymalnie 20 MB.");
  const id=crypto.randomUUID(),photo={id,name:photoName(partId,id,blob.type),mime:blob.type,size:blob.size,sha256:await captureHash(blob)};
  await captureWrite(db,"files",captureFileKey(sessionId,partId,id),blob);
  if(current.current?.payload.id!==sessionId)throw Error("Zmieniono sesje.");
  await update({...current.current.payload,parts:current.current.payload.parts.map(value=>value.id===partId?{...value,photos:[...value.photos,photo]}:value)});
  setMessage("Zdjecie zapisane.");
 }
 async function addPhotos(files:FileList|null,mode:CameraMode="auto"){if(!files||!db||!part||!draft)return;const selected=Array.from(files);await task(async()=>{
  if(part.photos.length+selected.length>40)throw Error("Maksymalnie 40 zdjec jednej czesci.");
  for(const file of selected){if(!file.size||file.size>20*1024*1024)throw Error("Zdjecie moze miec maksymalnie 20 MB.");await storePhoto(await normalizeCapturePhoto(file,mode),part.id,draft.payload.id);}
 });}
 async function shoot(){if(photoSource==="native"){camera.current?.click();return;}if(!part||!draft||!video.current||!cameraReady)return;const target=video.current;await task(async()=>storePhoto(await takeCameraPhoto(target,cameraMode),part.id,draft.payload.id));}
 async function removePhoto(id:string){if(!db||!part||!draft)return;await task(async()=>{await update({...current.current!.payload,parts:current.current!.payload.parts.map(value=>value.id===part.id?{...value,photos:value.photos.filter(photo=>photo.id!==id)}:value)});await captureDelete(db,"files",captureFileKey(draft.payload.id,part.id,id));setPhotoIndex(index=>Math.max(0,Math.min(index,part.photos.length-2)));setMessage("Usunieto zdjecie.");});}
 function chooseSpeechMode(mode:"local"|"browser"){setSpeechMode(mode);try{localStorage.setItem(`wystawiacz-speech-${owner}`,mode);}catch{}}
 function allowBrowserSpeech(){return confirm("Dyktowanie przegladarki moze wysylac glos do uslugi Google/Apple. Wystawiacz otrzyma i zapisze tylko tekst, bez nagran. Zgadzasz sie? OK = rozpoznawanie przegladarki, Anuluj = tylko lokalne.");}
 async function toggleRecording(){
  if(recording){speech.current?.stop();return;}
  if(lock.current||!part||!draft)return;
  const mode=speechMode||(allowBrowserSpeech()?"browser":"local");if(!speechMode)chooseSpeechMode(mode);
  const target=part.id,sessionId=draft.payload.id,base=part.comment.trim();
  lock.current=true;setRecording(true);setError("");let finalText="";
  try{
   const rec=mode==="browser"?browserDictation():await localDictation();if(!mounted.current){rec.abort();return;}speech.current=rec;
   rec.onresult=event=>{
    if(!mounted.current)return;
    let interim="";finalText="";
    for(const result of Array.from(event.results)){if(result.isFinal)finalText+=result[0].transcript+" ";else interim+=result[0].transcript;}
    setDictationPreview(interim);
    if(current.current?.payload.id===sessionId&&finalText.trim())void update({...current.current.payload,parts:current.current.payload.parts.map(value=>value.id===target?{...value,comment:[base,finalText.trim()].filter(Boolean).join(" ").slice(0,6000)}:value)}).catch(()=>{});
   };
   rec.onerror=event=>{setError(`Nie rozpoznano mowy (${event.error}). Tekst juz zapisany pozostaje; mozesz go poprawic.`);};
   rec.onend=()=>{clearTimeout(stopTimer.current);speech.current=null;setDictationPreview("");lock.current=false;setRecording(false);};
   rec.start();stopTimer.current=setTimeout(()=>rec.stop(),120000);
  }catch(e){lock.current=false;setRecording(false);setError((e as Error).message);commentInput.current?.focus();}
 }
 async function openSession(id:string){if(!db)return;await task(async()=>{await localWrite.current;const localDraft=await captureRead<CaptureDraft|undefined>(db,"drafts",id);if(localDraft){validateCapture(localDraft.payload);show(localDraft);setMessage(localDraft.dirty?"Otworzono lokalna sesje do synchronizacji.":"Otworzono lokalna kopie.");}else{const remote=await captureRequest(`session?id=${id}`);const value={payload:validateCapture(remote.payload),revision:remote.revision,dirty:false};await local(value);}});}
 async function exportBatch(index:number){if(!db||!draft)return;await task(async()=>{await localWrite.current;const batch=capturePhotoBatches(draft.payload)[index];if(!batch)throw Error("Brak zdjec w paczce.");const entries=[];for(const item of batch){const blob=await captureRead<Blob>(db,"files",captureFileKey(draft.payload.id,item.partId,item.file.id));if(!blob||await captureHash(blob)!==item.file.sha256)throw Error(`Brakuje zdjecia ${item.file.name}. Pobierz paczke na telefonie, ktory zrobil zdjecia.`);entries.push({name:item.file.name,blob});}entries.push({name:"sesja-telefon.json",blob:new Blob([JSON.stringify(draft.payload,null,2)],{type:"application/json"})});const blob=await captureZip(entries);setDownload({url:URL.createObjectURL(blob),name:`wystawiacz-${draft.payload.id}-${index+1}.zip`});});}
 const button="min-h-12 rounded-xl border border-white/25 bg-[#162236] px-4 py-3 landscape:min-h-9 landscape:px-2 landscape:py-1 disabled:opacity-40";
 const blocked=busy||recording;
 const selectedPhoto=part?.photos[Math.min(photoIndex,Math.max(0,part.photos.length-1))];
 const closePanel=()=>{setView("camera");setCameraError("");};
 const nextPart=()=>void task(async()=>{
  await localWrite.current;const previous=current.current!,next=advanceCapture(previous.payload);
  if(next===previous.payload)return;
  if(next.id===previous.payload.id){await update(next);return;}
  const existing=previous.nextSessionId?await captureRead<CaptureDraft|undefined>(db!,"drafts",previous.nextSessionId):undefined;
  if(existing){await local(existing);return;}
  if(previous.nextSessionId)next.id=previous.nextSessionId;
  // Persist the old session and link first; a failed second write can safely retry the same ID.
  await local({...previous,nextSessionId:next.id,dirty:true});
  await local({payload:next,revision:0,dirty:true});
 });
 return <main className={`mx-auto w-full max-w-5xl bg-[#0d1117] p-3 text-white [padding-top:max(12px,env(safe-area-inset-top))] [padding-bottom:max(12px,env(safe-area-inset-bottom))] ${view==="settings"?"min-h-dvh space-y-4":"flex h-dvh flex-col gap-2 overflow-hidden"}`}>
  {saveNotice&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"><section role="dialog" aria-modal="true" aria-labelledby="save-session-title" className="max-h-[85dvh] w-full max-w-lg overflow-auto rounded-xl border border-white/25 bg-[#162236] p-5"><h2 id="save-session-title" className="text-lg font-bold">{saveNotice.state==="saving"?"Zapisywanie sesji":saveNotice.state==="ok"?"Sesja na serwerze":"Nie zapisano sesji"}</h2><p className="my-4 whitespace-pre-wrap break-words text-sm" role={saveNotice.state==="error"?"alert":"status"}>{saveNotice.text}</p>{saveNotice.state!=="saving"&&<button type="button" className="min-h-11 w-full rounded-lg bg-cyan-800 p-3 font-bold" autoFocus onClick={()=>setSaveNotice(undefined)}>Zamknij komunikat</button>}</section></div>}
  <header className="flex shrink-0 items-center justify-between gap-3">
   {view==="camera"?<><h1 className="text-base font-bold">{draft&&part?`Czesc ${draft.payload.parts.indexOf(part)+1} / ${draft.payload.parts.length}`:"Wystawiacz"}</h1><div className="flex gap-2"><button type="button" aria-label="Przeglad zdjec" className="flex min-h-11 items-center gap-2 rounded-lg px-3 disabled:opacity-40" disabled={blocked||!ready} onClick={()=>{setPhotoIndex(Math.max(0,(part?.photos.length||1)-1));setView("gallery");}}><Images size={22}/><span>{part?.photos.length||0}</span></button><button type="button" aria-label="Ustawienia" className="min-h-11 rounded-lg px-3 disabled:opacity-40" disabled={blocked||!ready} onClick={()=>setView("settings")}><Settings size={22}/></button></div></>:<><button type="button" aria-label="Wroc do aparatu" className="flex min-h-11 items-center gap-2" disabled={blocked} onClick={closePanel}><ArrowLeft size={22}/>Aparat</button><h1 className="text-lg font-bold">{view==="settings"?"Ustawienia":"Zdjecia"}</h1></>}
  </header>
  <div className="flex shrink-0 items-center justify-between gap-2"><p role="status" className="text-xs text-cyan-100">{view==="settings"?message:recording?"Dyktuje komentarz...":busy?"Zapisuje...":!online?"Bez sieci - tylko telefon":draft?.dirty?"Tylko w telefonie - niezapisana na serwerze":ready?"Sesja na serwerze":"Otwieram aplikacje..."}</p>{view==="camera"&&<button type="button" className="shrink-0 rounded-lg bg-cyan-900 px-2 py-2 text-xs disabled:opacity-40" disabled={!ready} onClick={()=>void saveNow()}>Zapisz sesje na komputer</button>}</div>
  {error&&<p role="alert" className="shrink-0 rounded-lg bg-red-900/70 p-2 text-sm">{error}</p>}
  {ready&&draft&&part&&db&&<>
   <input ref={camera} aria-label="Zrob zdjecie aparatem systemowym" className="hidden" type="file" accept="image/*" capture="environment" onChange={event=>{void addPhotos(event.target.files);event.target.value="";}}/>
   <input ref={gallery} aria-label="Dodaj zdjecia z galerii" className="hidden" type="file" accept="image/*" multiple onChange={event=>{void addPhotos(event.target.files);event.target.value="";}}/>
   {view==="camera"&&<div className="flex min-h-0 flex-1 flex-col gap-2 landscape:flex-row">
    <section className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-black">
     {photoSource==="native"?<div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">{part.photos.length?<Photo db={db} session={draft.payload.id} part={part.id} file={part.photos.at(-1)!}/>:<><CameraIcon size={48}/><p>Aparat telefonu</p><p className="text-xs text-white/60">Webowa aplikacja nie gwarantuje zapisu w galerii telefonu. Zwykly aparat telefonu zapisuje oryginaly; potem dodaj je do tej czesci.</p></>}</div>:<CameraPreview videoRef={video} active={pageVisible} revision={cameraRevision} mode={cameraMode} onReady={value=>{setCameraReady(value);if(value)setCameraError("");}} onError={setCameraError}/> }
     {photoSource==="preview"&&!cameraReady&&<div className="absolute inset-0 grid place-content-center gap-3 bg-black/75 p-4 text-center text-sm">{cameraError?<><p role="alert">{cameraError}</p><button className={button} onClick={()=>{setCameraError("");setCameraRevision(value=>value+1);}}>Wlacz podglad</button><button className={button} disabled={blocked} onClick={()=>camera.current?.click()}>Aparat systemowy</button></>:<p>Uruchamiam podglad aparatu...</p>}</div>}
    </section>
    <footer className="grid shrink-0 grid-cols-2 gap-2 landscape:w-44 landscape:grid-cols-1">
     <button type="button" aria-label="Zdjecie" className={`${button} flex items-center justify-center gap-2 bg-orange-600 font-bold`} disabled={blocked||(photoSource==="preview"&&!cameraReady)} onClick={()=>void shoot()}><CameraIcon size={26}/>Zdjecie</button>
     <button type="button" aria-label={recording?"Zatrzymaj dyktowanie":"Dyktuj komentarz"} aria-pressed={recording} className={`${button} flex items-center justify-center gap-2 ${recording?"bg-red-700":""}`} disabled={busy} onClick={()=>void toggleRecording()}>{recording?<Square size={22}/>:<Mic size={24}/>}<span>{recording?"Stop":"Dyktuj"}{!recording&&part.comment&&<span className="ml-1 text-cyan-300" aria-label="Komentarz zapisany">*</span>}</span></button>
     <button type="button" aria-label="Usun ostatnie zdjecie" className={`${button} flex items-center justify-center gap-2`} disabled={blocked||!part.photos.length} onClick={()=>void removePhoto(part.photos.at(-1)!.id)}><Trash2 size={20}/><span>Usun ostatnie</span></button>
     <button type="button" aria-label="Nastepna czesc" className={`${button} flex items-center justify-center gap-2 font-bold`} disabled={blocked||(draft.payload.currentPartId===draft.payload.parts.at(-1)?.id&&!part.photos.length&&!part.comment.trim()&&!part.audio)} onClick={nextPart}><span>Nastepna</span><ArrowRight size={22}/></button>
    </footer>
   </div>}
   {view==="camera"&&<label className="shrink-0 text-xs text-white/70">Komentarz<textarea ref={commentInput} aria-label="Komentarz dla AI" rows={2} maxLength={6000} disabled={busy||recording} value={part.comment} placeholder="Nacisnij Dyktuj albo wpisz komentarz" className="mt-1 block w-full resize-none rounded-lg bg-[#162236] p-2 text-base text-white" onChange={event=>void update({...current.current!.payload,parts:current.current!.payload.parts.map(value=>value.id===part.id?{...value,comment:event.target.value}:value)}).catch(()=>{})}/>{dictationPreview&&<span role="status">{dictationPreview}</span>}</label>}
   {view==="gallery"&&<>
    <div className="flex shrink-0 items-center justify-between gap-3"><select aria-label="Wybierz czesc" className={`${button} min-w-0`} disabled={blocked} value={part.id} onChange={event=>{setPhotoIndex(0);void update({...draft.payload,currentPartId:event.target.value}).catch(()=>{});}}>{draft.payload.parts.map((item,index)=><option key={item.id} value={item.id}>Czesc {index+1} ({item.photos.length} zdj.)</option>)}</select><span className="text-sm">{selectedPhoto?Math.min(photoIndex,part.photos.length-1)+1:0} / {part.photos.length}</span></div>
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-black">{selectedPhoto?<Photo db={db} session={draft.payload.id} part={part.id} file={selectedPhoto}/>:<p className="p-4 text-white/60">Brak zdjec tej czesci.</p>}</div>
    <div className="grid shrink-0 grid-cols-[auto_1fr_auto] gap-2"><button className={button} aria-label="Poprzednie zdjecie" disabled={blocked||photoIndex<=0} onClick={()=>setPhotoIndex(value=>Math.max(0,value-1))}><ChevronLeft/></button><button className={`${button} flex items-center justify-center gap-2`} disabled={blocked||!selectedPhoto} onClick={()=>selectedPhoto&&void removePhoto(selectedPhoto.id)}><Trash2 size={20}/>Usun to zdjecie</button><button className={button} aria-label="Nastepne zdjecie" disabled={blocked||photoIndex>=part.photos.length-1} onClick={()=>setPhotoIndex(value=>value+1)}><ChevronRight/></button></div>
   </>}
   {view==="settings"&&<div className="space-y-5">
    <section className="rounded-lg bg-cyan-950 p-3 text-sm"><p>Konto Wystawiacza: {accountLabel} (ID: {owner})</p><p>Do testu Bety zaloguj telefon i komputer na to samo konto Wystawiacza (obecnie administratora). Login Allegro w przegladarce nie musi byc taki sam; nie trzeba przepinac portali ani synchronizacji.</p></section>
    <section className="space-y-2"><label className="block font-bold">Aparat<select aria-label="Metoda zdjec" className={`${button} mt-2 w-full`} value={photoSource} onChange={event=>{setPhotoSource(event.target.value as "native"|"preview");try{localStorage.setItem(`wystawiacz-photo-source-${owner}`,event.target.value);}catch{}}}><option value="native">Aparat telefonu / oryginalna jakosc</option><option value="preview">Podglad w aplikacji (wymaga zdjec HD)</option></select></label><p className="text-xs text-white/60">Najpewniejszy zapis w galerii: rob zdjecia zwyklym aparatem telefonu, potem dodaj je z galerii do czesci. Aparat otwierany przez strone nie zawsze zachowuje kopie systemowa. W webowej aplikacji nie ma automatycznego zapisu do systemowej galerii. Do takiej pracy potrzebna jest wersja natywna.</p><button className={button} onClick={()=>gallery.current?.click()}>Dodaj oryginaly z galerii</button></section>
    <section className="space-y-2"><label className="block font-bold">Kadr podgladu<select aria-label="Kadr zdjec" className={`${button} mt-2 w-full`} value={cameraMode} disabled={blocked} onChange={event=>changeCameraMode(event.target.value as CameraMode)}><option value="auto">Automatycznie - obracaj telefon jak chcesz</option><option value="landscape">Zawsze poziomo (4:3), nawet w pionie</option></select></label><p className="text-xs text-white/60">Poziomy kadr przycina gore/dol lub boki, nie obraca zdjecia bokiem. Zdjecie HD ma kadr 4:3; pole widzenia aparatu moze roznic sie od podgladu. Ustawienie dotyczy tylko zdjec HD z podgladu. Aparat telefonu i import galerii zachowuja oryginal; obroc telefon, jesli chcesz poziome zdjecie.</p></section>
    <section className="space-y-3"><h2 className="font-bold">Sesja</h2><div className="flex flex-wrap gap-2"><select aria-label="Sesja telefonu" className={`${button} min-w-0 max-w-full`} value={draft.payload.id} disabled={blocked} onChange={event=>void openSession(event.target.value)}>{[...new Map([{id:draft.payload.id,name:draft.payload.name},...sessions].map(value=>[value.id,value])).values()].map(value=><option key={value.id} value={value.id}>{value.name}</option>)}</select><button className={button} disabled={blocked} onClick={()=>void task(async()=>{await localWrite.current;await local({payload:newCaptureSession(),revision:0,dirty:true});await refreshSessions(db);})}>Nowa sesja</button></div>
     <label className="block text-sm">Nazwa sesji<input aria-label="Nazwa sesji" maxLength={120} className="mt-1 w-full rounded-lg bg-[#162236] p-3 text-base" disabled={blocked} value={draft.payload.name} onBlur={()=>{if(!current.current!.payload.name.trim())void update({...current.current!.payload,name:"Sesja z telefonu"}).catch(()=>{});}} onChange={event=>void update({...current.current!.payload,name:event.target.value}).catch(()=>{})}/></label>
     <select aria-label="Wybierz czesc" className={`${button} w-full`} disabled={blocked} value={part.id} onChange={event=>void update({...draft.payload,currentPartId:event.target.value}).catch(()=>{})}>{draft.payload.parts.map((item,index)=><option key={item.id} value={item.id}>Czesc {index+1} ({item.photos.length} zdj.)</option>)}</select>
    </section>
    <section className="space-y-2"><label className="block font-bold">Dyktowanie<select aria-label="Tryb dyktowania" value={speechMode||"ask"} className={`${button} mt-2 w-full`} disabled={blocked} onChange={event=>{const mode=event.target.value;if(mode==="local")chooseSpeechMode(mode);else if(mode==="browser"&&allowBrowserSpeech())chooseSpeechMode(mode);}}><option value="ask" disabled>Zapytaj przy pierwszym uzyciu</option><option value="browser">Przegladarka - glos moze trafic do Google/Apple</option><option value="local">Tylko lokalnie - wymaga polskiego w telefonie</option></select></label></section>
    <section className="space-y-3"><h2 className="font-bold">Komentarz tej czesci</h2><textarea aria-label="Komentarz dla AI" className="w-full rounded-xl bg-[#162236] p-3 text-base" rows={3} maxLength={6000} disabled={blocked} value={part.comment} onChange={event=>void update({...current.current!.payload,parts:current.current!.payload.parts.map(value=>value.id===part.id?{...value,comment:event.target.value}:value)}).catch(()=>{})}/>{part.audio&&(audioUrl?<audio aria-label="Komentarz glosowy" controls src={audioUrl} className="max-w-full"/>:<p className="text-sm">Nagranie chwilowo niedostepne.</p>)}</section>
    <button className={`${button} w-full`} disabled={!ready} onClick={()=>void saveNow()}>Zapisz sesje i komentarze na serwerze</button>
    <details><summary className="cursor-pointer font-bold">Zdjecia i eksport</summary><div className="mt-3 space-y-3"><div className="flex flex-wrap gap-2"><button className={button} disabled={blocked} onClick={()=>gallery.current?.click()}>Z galerii telefonu</button><button className={button} disabled={blocked} onClick={()=>camera.current?.click()}>Aparat systemowy</button></div><p className="text-sm">Pobierz ZIP i rozpakuj na komputerze. W Becie wybierz Sesje z telefonu i wskaz folder zdjec.</p><div className="flex flex-wrap gap-2">{capturePhotoBatches(draft.payload).map((batch,index)=><button key={index} className={button} disabled={blocked} onClick={()=>void exportBatch(index)}>Przygotuj ZIP {index+1} ({batch.length} zdj.)</button>)}</div>{download&&<a className="block rounded-xl bg-cyan-700 p-4 font-bold" href={download.url} download={download.name}>Pobierz ZIP / Zapisz w Plikach</a>}</div></details>
    <details className="text-sm text-white/65"><summary>Zapis i prywatnosc (i)</summary><p>Zdjecia zostaja na telefonie. Pobierz ZIP przed czyszczeniem danych. Wystawiacz zapisuje tekst i powiazania zdjec, bez nowych nagran. Po zgodzie rozpoznawanie przegladarki moze przesylac glos do Google/Apple; alternatywa jest tryb tylko lokalny w ustawieniach. Bez sieci mozna pracowac w otwartej karcie; uruchomienie aplikacji i synchronizacja wymagaja internetu.</p></details>
    <div className="flex flex-wrap gap-4 text-sm text-cyan-200"><a href="/panel/mobile">Lista czesci</a><a href="/telefon">Instalacja / iPhone</a></div>
   </div>}
  </>}
 </main>;
}
