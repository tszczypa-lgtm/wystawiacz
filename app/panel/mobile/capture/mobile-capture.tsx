"use client";
import {useEffect,useRef,useState} from "react";
import {captureHash,captureUuid,newCapturePart,newCaptureSession,photoName,validateCapture,type CaptureSession,type CapturePart} from "@/lib/mobile-capture";
import {captureIdentity,captureRequest,captureFileKey,capturePhotoBatches,captureRead,captureWrite,captureZip,openCaptureStore,syncCapture,type CaptureDraft} from "@/lib/mobile-capture-client";

function Photo({db,session,part,file}:{db:IDBDatabase;session:string;part:string;file:CapturePart["photos"][number]}){
 const [url,setUrl]=useState("");useEffect(()=>{let active=true,value="";void captureRead<Blob>(db,"files",captureFileKey(session,part,file.id)).then(async blob=>{if(blob&&active){let preview=blob;if(typeof createImageBitmap==="function")try{const bitmap=await createImageBitmap(blob,{resizeWidth:160,resizeHeight:160}),canvas=document.createElement("canvas");canvas.width=160;canvas.height=160;canvas.getContext("2d")!.drawImage(bitmap,0,0);bitmap.close();preview=await new Promise<Blob>(resolve=>canvas.toBlob(image=>resolve(image||blob),"image/jpeg",0.8));}catch{}if(active){value=URL.createObjectURL(preview);setUrl(value);}}}).catch(()=>{});return()=>{active=false;if(value)URL.revokeObjectURL(value);};},[db,session,part,file.id]);
 return url?<img src={url} alt="Zdjecie czesci" className="h-20 w-20 rounded object-cover"/>:<span className="text-xs">Zdjecie na innym urzadzeniu</span>;
}
export function MobileCapture(){
 const [draft,setDraft]=useState<CaptureDraft>(),[db,setDb]=useState<IDBDatabase>(),[owner,setOwner]=useState(""),[sessions,setSessions]=useState<{id:string;name:string}[]>([]);
 const [busy,setBusy]=useState(false),[recording,setRecording]=useState(false),[ready,setReady]=useState(false),[online,setOnline]=useState(true),[message,setMessage]=useState("Otwieram pamiec telefonu..."),[error,setError]=useState("");
 const [download,setDownload]=useState<{url:string;name:string}>(),[audioUrl,setAudioUrl]=useState("");
 const current=useRef<CaptureDraft|undefined>(undefined),recorder=useRef<MediaRecorder|undefined>(undefined),tracks=useRef<MediaStream|undefined>(undefined),stopTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),localWrite=useRef<Promise<void>>(Promise.resolve());
 const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null),lock=useRef(false),mounted=useRef(true);
 function show(value:CaptureDraft){current.current=value;setDraft(value);}
 async function local(value:CaptureDraft){
  value={...value,updatedAt:Date.now()};
  show(value);if(!db)throw Error("Pamiec telefonu nie jest gotowa.");
  const pending=localWrite.current.catch(()=>{}).then(()=>captureWrite(db,"drafts",value.payload.id,value));localWrite.current=pending;
  try{await pending;setError("");setMessage(value.dirty?"Zapisano lokalnie. Zsynchronizuj sesje i nagrania przed otwarciem na komputerze.":"Sesja i komentarze zapisane na serwerze. Zdjecia pozostaja na telefonie.");}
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
  void (async()=>{const identity=await captureIdentity();if(!captureUuid.test(identity.user.id))throw Error("Nieprawidlowe konto.");setOwner(identity.user.id);database=await openCaptureStore(identity.user.id);if(!mounted.current){database.close();return;}setDb(database);
   const locals=await captureRead<CaptureDraft[]>(database,"drafts"),latest=locals.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0];show(latest||{payload:newCaptureSession(),revision:0,dirty:true});setReady(true);setMessage("Zdjecia sa lokalne. Nie czysc danych aplikacji bez pobrania paczek ZIP.");await refreshSessions(database);
  })().catch(e=>setError(e.message));
  const connection=()=>setOnline(navigator.onLine);connection();window.addEventListener("online",connection);window.addEventListener("offline",connection);
  return()=>{mounted.current=false;window.removeEventListener("online",connection);window.removeEventListener("offline",connection);clearTimeout(stopTimer.current);tracks.current?.getTracks().forEach(track=>track.stop());database?.close();};
 },[]);
 useEffect(()=>{const warn=(event:BeforeUnloadEvent)=>{if(recording||current.current?.dirty){event.preventDefault();event.returnValue="";}};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[recording]);
 useEffect(()=>()=>{if(download)URL.revokeObjectURL(download.url);},[download]);
 const part=draft?.payload.parts.find(value=>value.id===draft.payload.currentPartId);
 useEffect(()=>{
  let active=true,url="";setAudioUrl("");if(db&&draft&&part?.audio){const payload=draft.payload,selected=part;void (async()=>{let blob=await captureRead<Blob>(db,"files",captureFileKey(payload.id,selected.id,selected.audio!.id));if(!blob&&navigator.onLine){const identity=await captureIdentity();const response=await fetch(`/api/capture/audio?id=${payload.id}&partId=${selected.id}&audioId=${selected.audio!.id}`,{headers:{Authorization:`Bearer ${identity.access_token}`},signal:AbortSignal.timeout(30000)});if(response.ok)blob=await response.blob();}if(blob&&await captureHash(blob)===selected.audio!.sha256&&active){url=URL.createObjectURL(blob);setAudioUrl(url);}})().catch(()=>{});}
  return()=>{active=false;if(url)URL.revokeObjectURL(url);};
 },[db,draft?.payload.id,part?.id,part?.audio?.id]);
 async function task(action:()=>Promise<void>){if(lock.current||recording)return;lock.current=true;setBusy(true);setError("");try{await action();}catch(e){setError((e as Error).message);}finally{lock.current=false;setBusy(false);}}
 async function synchronize(){if(!db||!current.current)return;await localWrite.current;const localVersion=await captureRead<CaptureDraft>(db,"drafts",current.current.payload.id);const value={...current.current,revision:Math.max(current.current.revision,localVersion?.revision||0)};await local(value);setMessage("Wysylam sesje i nagrania (bez zdjec)...");let saved;try{saved=await syncCapture(db,value,owner);}catch(error){const partial=await captureRead<CaptureDraft>(db,"drafts",value.payload.id);if(partial?.revision>value.revision)show({...value,revision:partial.revision,dirty:true});throw error;}show(saved);setMessage("Potwierdzono zapis sesji i nagran na serwerze. Zdjecia pobierz jako ZIP.");await refreshSessions(db);}
 async function addPhotos(files:FileList|null){if(!files||!db||!part||!draft)return;const selected=Array.from(files);await task(async()=>{
  if(part.photos.length+selected.length>40)throw Error("Maksymalnie 40 zdjec jednej czesci.");const photos=[...part.photos];
  for(const file of selected){if(!file.size||file.size>20*1024*1024)throw Error("Zdjecie moze miec maksymalnie 20 MB.");let blob:Blob=file;
   if(!["image/jpeg","image/png","image/webp"].includes(file.type)){
    const image=new Image(),url=URL.createObjectURL(file);try{image.src=url;await image.decode();if(image.width*image.height>30000000)throw Error("Za duze zdjecie.");const canvas=document.createElement("canvas");canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext("2d")!.drawImage(image,0,0);blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error("Nie przekonwertowano zdjecia.")),"image/jpeg",0.94));}finally{URL.revokeObjectURL(url);}
   }
   const id=crypto.randomUUID(),photo={id,name:photoName(part.id,id,blob.type),mime:blob.type,size:blob.size,sha256:await captureHash(blob)};await captureWrite(db,"files",captureFileKey(draft.payload.id,part.id,id),blob);photos.push(photo);
   await update({...current.current!.payload,parts:current.current!.payload.parts.map(value=>value.id===part.id?{...value,photos:[...photos]}:value)});
  }
 });}
 async function toggleRecording(){
  if(recording){if(recorder.current?.state==="recording")recorder.current.stop();return;}
  if(lock.current||!db||!part||!draft)return;
  if(part.audio&&!confirm("Zastapic komentarz glosowy tej czesci?"))return;
  const target=part.id,sessionId=draft.payload.id;lock.current=true;setRecording(true);setError("");
  try{
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error("Nagrywanie wymaga HTTPS i zgody na mikrofon. Mozesz wpisac komentarz.");
   tracks.current=await navigator.mediaDevices.getUserMedia({audio:true});const mime=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(type=>MediaRecorder.isTypeSupported(type));const rec=new MediaRecorder(tracks.current,mime?{mimeType:mime}:undefined);recorder.current=rec;const chunks:Blob[]=[];let size=0,failed=false;
   rec.ondataavailable=event=>{if(event.data.size){chunks.push(event.data);size+=event.data.size;if(size>8*1024*1024){failed=true;rec.stop();}}};rec.onerror=()=>{failed=true;if(rec.state==="recording")rec.stop();};
   rec.onstop=()=>{clearTimeout(stopTimer.current);tracks.current?.getTracks().forEach(track=>track.stop());void(async()=>{try{
    if(failed||!size)throw Error("Nagranie puste, uszkodzone lub ponad 8 MB. Poprzednie pozostalo bez zmian.");const mime=rec.mimeType.split(";")[0],blob=new Blob(chunks,{type:mime}),id=crypto.randomUUID(),audio={id,mime,size:blob.size,sha256:await captureHash(blob)};
    if(current.current?.payload.id!==sessionId)throw Error("Zmieniono sesje podczas nagrania.");await captureWrite(db,"files",captureFileKey(sessionId,target,id),blob);await update({...current.current.payload,parts:current.current.payload.parts.map(value=>value.id===target?{...value,audio}:value)});
   }catch(e){setError((e as Error).message);}finally{lock.current=false;setRecording(false);}})();};
   rec.start(1000);stopTimer.current=setTimeout(()=>{if(rec.state==="recording")rec.stop();},120000);setMessage("Nagrywam komentarz do tej czesci. Maksymalnie 2 minuty.");
  }catch(e){tracks.current?.getTracks().forEach(track=>track.stop());lock.current=false;setRecording(false);setError((e as Error).message);}
 }
 async function openSession(id:string){if(!db)return;await task(async()=>{await localWrite.current;const localDraft=await captureRead<CaptureDraft|undefined>(db,"drafts",id);if(localDraft){validateCapture(localDraft.payload);show(localDraft);setMessage(localDraft.dirty?"Otworzono lokalna sesje do synchronizacji.":"Otworzono lokalna kopie.");}else{const remote=await captureRequest(`session?id=${id}`);const value={payload:validateCapture(remote.payload),revision:remote.revision,dirty:false};await local(value);}});}
 async function exportBatch(index:number){if(!db||!draft)return;await task(async()=>{await localWrite.current;const batch=capturePhotoBatches(draft.payload)[index];if(!batch)throw Error("Brak zdjec w paczce.");const entries=[];for(const item of batch){const blob=await captureRead<Blob>(db,"files",captureFileKey(draft.payload.id,item.partId,item.file.id));if(!blob||await captureHash(blob)!==item.file.sha256)throw Error(`Brakuje zdjecia ${item.file.name}. Pobierz paczke na telefonie, ktory zrobil zdjecia.`);entries.push({name:item.file.name,blob});}entries.push({name:"sesja-telefon.json",blob:new Blob([JSON.stringify(draft.payload,null,2)],{type:"application/json"})});const blob=await captureZip(entries);setDownload({url:URL.createObjectURL(blob),name:`wystawiacz-${draft.payload.id}-${index+1}.zip`});});}
 const button="min-h-12 rounded-xl border border-white/25 bg-[#162236] px-4 py-3 disabled:opacity-40";
 return <main className="mx-auto min-h-screen max-w-3xl space-y-4 bg-[#0d1117] p-4 pb-12 text-white [padding-top:max(16px,env(safe-area-inset-top))]">
  <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-xl font-black text-orange-400">Zdjecia do Wystawiacza</h1><a className="underline" href="/panel/mobile">Lista czesci</a><a className="underline" href="/telefon">Instalacja / iPhone</a></header>
  <p className="text-sm text-amber-100">Zdjecia zostaja na telefonie. Pobierz ZIP przed czyszczeniem danych.</p>
  <details className="text-xs text-white/65"><summary>Zapis i prywatnosc (i)</summary><p>Sesje i nagrania trafiaja na serwer po synchronizacji, bez publikacji ofert. Nie nagrywaj danych klientow ani hasel. Do OpenAI wysylamy komentarz dopiero po zgodzie w Becie.</p></details>
  {!online&&<p role="alert">Brak internetu. Mozesz przygotowywac czesci w otwartej karcie; synchronizacja wymaga sieci. Nie zamykaj karty podczas nagrania.</p>}
  <p role="status" className="text-sm text-cyan-100">{message}</p>{error&&<p role="alert" className="rounded bg-red-900/40 p-3">{error}</p>}
  {ready&&draft&&part&&db&&<>
   <div className="flex flex-wrap gap-2"><select aria-label="Sesja telefonu" className={`${button} min-w-0 max-w-full`} value={draft.payload.id} disabled={busy||recording} onChange={event=>void openSession(event.target.value)}>{[...new Map([{id:draft.payload.id,name:draft.payload.name},...sessions].map(value=>[value.id,value])).values()].map(value=><option key={value.id} value={value.id}>{value.name}</option>)}</select><button className={button} disabled={busy||recording} onClick={()=>void task(async()=>{await localWrite.current;await local({payload:newCaptureSession(),revision:0,dirty:true});await refreshSessions(db);})}>Nowa sesja</button></div>
   <label className="block text-sm">Nazwa sesji<input aria-label="Nazwa sesji" maxLength={120} className="mt-1 w-full rounded bg-[#162236] p-3 text-base" disabled={busy||recording} value={draft.payload.name} onBlur={()=>{if(!current.current!.payload.name.trim())void update({...current.current!.payload,name:"Sesja z telefonu"}).catch(()=>{});}} onChange={event=>void update({...current.current!.payload,name:event.target.value}).catch(()=>{})}/></label>
   <div className="flex items-center justify-between gap-3"><h2 className="font-bold">Czesc {draft.payload.parts.indexOf(part)+1} / {draft.payload.parts.length}</h2><select aria-label="Wybierz czesc" className={button} disabled={busy||recording} value={part.id} onChange={event=>void update({...draft.payload,currentPartId:event.target.value}).catch(()=>{})}>{draft.payload.parts.map((item,index)=><option key={item.id} value={item.id}>Czesc {index+1} ({item.photos.length} zdj.)</option>)}</select></div>
   <input ref={camera} aria-label="Zrob zdjecie" className="hidden" type="file" accept="image/*" capture="environment" onChange={event=>{void addPhotos(event.target.files);event.target.value="";}}/>
   <input ref={gallery} aria-label="Dodaj zdjecia z galerii" className="hidden" type="file" accept="image/*" multiple onChange={event=>{void addPhotos(event.target.files);event.target.value="";}}/>
   <div className="grid grid-cols-2 gap-3"><button className={`${button} bg-orange-600 font-bold`} disabled={busy||recording} onClick={()=>camera.current?.click()}>Zdjecie</button><button className={button} disabled={busy||recording} onClick={()=>gallery.current?.click()}>Z galerii</button><button className={`${button} ${recording?"bg-red-700":""}`} disabled={busy} onClick={()=>void toggleRecording()}>{recording?"Zatrzymaj nagranie":"Nagraj komentarz"}</button><button className={button} disabled={busy||recording||!part.photos.length} onClick={()=>void update({...draft.payload,parts:draft.payload.parts.map(value=>value.id===part.id?{...value,photos:value.photos.slice(0,-1)}:value)}).catch(()=>{})}>Usun ostatnie zdjecie</button></div>
   <p className="text-sm">Zdjecia tej czesci: {part.photos.length} (podglad ostatnich 6)</p><div className="flex flex-wrap gap-2">{part.photos.slice(-6).map(file=><Photo key={file.id} db={db} session={draft.payload.id} part={part.id} file={file}/>)}</div>
   <label className="block">Komentarz dla AI<textarea aria-label="Komentarz dla AI" className="mt-1 w-full rounded-xl bg-[#162236] p-3 text-base" rows={3} maxLength={6000} disabled={busy||recording} value={part.comment} onChange={event=>void update({...current.current!.payload,parts:current.current!.payload.parts.map(value=>value.id===part.id?{...value,comment:event.target.value}:value)}).catch(()=>{})}/></label>
   {part.audio&&(audioUrl?<audio aria-label="Komentarz glosowy" controls src={audioUrl} className="max-w-full"/>:<p className="text-sm">Nagranie do przeslania z telefonu lub chwilowo niedostepne.</p>)}
   <div className="grid gap-3"><button className={`${button} bg-orange-600 font-bold`} disabled={busy||recording||(!part.photos.length&&!part.comment.trim()&&!part.audio)} onClick={()=>void task(async()=>{await localWrite.current;const next=newCapturePart();await update({...current.current!.payload,parts:[...current.current!.payload.parts,next],currentPartId:next.id});if(navigator.onLine)await synchronize();})}>Nastepna czesc</button><button className={button} disabled={busy||recording||!online} onClick={()=>void task(synchronize)}>Zapisz sesje i nagrania na serwerze</button></div>
   <section className="space-y-2 rounded-xl border border-white/20 p-3"><h2 className="font-bold">Przenies zdjecia na komputer</h2><p className="text-sm">Przygotuj paczke, pobierz ZIP, rozpakuj na komputerze. W Becie wybierz Sesje z telefonu i wskaz folder zdjec. Paczki sa dzielone do ok. 60 MB.</p><div className="flex flex-wrap gap-2">{capturePhotoBatches(draft.payload).map((batch,index)=><button key={index} className={button} disabled={busy||recording} onClick={()=>void exportBatch(index)}>Przygotuj ZIP {index+1} ({batch.length} zdj.)</button>)}</div>{download&&<a className="block rounded-xl bg-cyan-700 p-4 font-bold" href={download.url} download={download.name}>Pobierz ZIP / Zapisz w Plikach</a>}</section>
  </>}
 </main>;
}
