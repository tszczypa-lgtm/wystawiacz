import {createSupabaseBrowserClient} from "./supabase";
import {captureHash,validateCapture,type CaptureSession,type CaptureFile} from "./mobile-capture";
export type CaptureDraft={payload:CaptureSession;revision:number;dirty:boolean;updatedAt?:number;localVersion?:string;nextSessionId?:string};
let authClient:ReturnType<typeof createSupabaseBrowserClient>|undefined;
export async function captureIdentity(){authClient||=createSupabaseBrowserClient();let timer:ReturnType<typeof setTimeout>|undefined;try{const {data}=await Promise.race([authClient.auth.getSession(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("Logowanie nie odpowiedzialo w 15 sekund. Otworz aplikacje ponownie; nie usuwaj danych telefonu.")),15000);})]);if(!data.session)throw Error("Zaloguj sie ponownie.");return data.session;}finally{clearTimeout(timer);}}
export async function captureRequest(path:string,options:RequestInit={},expectedOwner?:string){
 const session=await captureIdentity();if(expectedOwner&&session.user.id!==expectedOwner)throw Error("Zmieniono konto. Nie przeslano lokalnych danych.");const response=await fetch(`/api/capture/${path}`,{...options,headers:{Authorization:`Bearer ${session.access_token}`,...options.headers},signal:options.signal||AbortSignal.timeout(40000)});
 let data:Record<string,any>;try{data=await response.json();}catch{throw Error(`Serwer zwrocil nieprawidlowa odpowiedz (HTTP ${response.status}). Zapis nie zostal potwierdzony. Kopia pozostaje na telefonie.`);}if(!response.ok)throw Object.assign(Error(data.message||`Nie odczytano sesji (HTTP ${response.status}).`),{status:response.status});
 if(data.owner&&data.owner!==session.user.id)throw Error("Zmieniono konto. Odswiez aplikacje.");return data;
}
export function openCaptureStore(owner:string):Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const request=indexedDB.open(`wystawiacz-mobile-capture-${owner}`,1);request.onupgradeneeded=()=>{request.result.createObjectStore("drafts");request.result.createObjectStore("files");request.result.createObjectStore("receipts");};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
export function captureRead<T>(db:IDBDatabase,store:string,key?:string):Promise<T>{return new Promise((resolve,reject)=>{const transaction=db.transaction(store),request=key===undefined?transaction.objectStore(store).getAll():transaction.objectStore(store).get(key);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
export function captureWrite(db:IDBDatabase,store:string,key:string,value:unknown):Promise<void>{return new Promise((resolve,reject)=>{const transaction=db.transaction(store,"readwrite"),target=transaction.objectStore(store);if(store==="drafts"){const read=target.get(key);read.onsuccess=()=>{const draft=value as CaptureDraft;target.put({...draft,revision:Math.max(draft.revision,read.result?.revision||0)},key);};}else target.put(value,key);transaction.oncomplete=()=>resolve();transaction.onerror=transaction.onabort=()=>reject(transaction.error||Error("Brak miejsca na zapis lokalny."));});}
export function captureDelete(db:IDBDatabase,store:string,key:string):Promise<void>{return new Promise((resolve,reject)=>{const transaction=db.transaction(store,"readwrite");transaction.objectStore(store).delete(key);transaction.oncomplete=()=>resolve();transaction.onerror=transaction.onabort=()=>reject(transaction.error||Error("Nie usunieto lokalnego pliku."));});}
export function captureFileKey(session:string,part:string,file:string){return`${session}/${part}/${file}`;}
function acknowledgeCapture(db:IDBDatabase,snapshot:CaptureDraft,revision:number,clean:boolean):Promise<CaptureDraft>{return new Promise((resolve,reject)=>{
 const transaction=db.transaction("drafts","readwrite"),store=transaction.objectStore("drafts"),read=store.get(snapshot.payload.id);let result:CaptureDraft;
 read.onsuccess=()=>{const latest=read.result as CaptureDraft|undefined;if(!latest){transaction.abort();return;}
  const unchanged=latest.localVersion===snapshot.localVersion&&JSON.stringify(latest.payload)===JSON.stringify(snapshot.payload);
  result={...latest,revision:Math.max(latest.revision,revision),dirty:!clean||!unchanged};store.put(result,snapshot.payload.id);
 };
 transaction.oncomplete=()=>resolve(result);transaction.onerror=transaction.onabort=()=>reject(transaction.error||Error("Nie potwierdzono lokalnego zapisu sesji."));
});}
const captureSyncs=new WeakMap<IDBDatabase,Promise<unknown>>();
export function syncCapture(db:IDBDatabase,draft:CaptureDraft,owner:string,uploadAudio=true):Promise<CaptureDraft>{
 const pending=(captureSyncs.get(db)||Promise.resolve()).catch(()=>{}).then(async()=>{
  const latest=await captureRead<CaptureDraft|undefined>(db,"drafts",draft.payload.id);
  if(!latest)throw Error("Brak lokalnego zapisu sesji. Zapisz ja przed synchronizacja.");
  return syncStoredCapture(db,latest,owner,uploadAudio);
 });captureSyncs.set(db,pending);return pending;
}
async function syncStoredCapture(db:IDBDatabase,draft:CaptureDraft,owner:string,uploadAudio:boolean){
 const identity=await captureIdentity();if(identity.user.id!==owner)throw Error("Zmieniono konto. Nie przeslano lokalnych danych.");
 let saved;
 try{saved=await captureRequest(`session?id=${draft.payload.id}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({revision:draft.revision,payload:draft.payload})},owner);}
 catch(error){
  if((error as {status?:number}).status!==409)throw error;
  const remote=await captureRequest(`session?id=${draft.payload.id}`,{},owner);
  if(JSON.stringify(validateCapture(remote.payload))!==JSON.stringify(validateCapture(draft.payload)))throw Error("Konflikt: sesje zmieniono na innym urzadzeniu. Kopia lokalna pozostaje. Nie nadpisano serwera; zachowaj ZIP i manifest. Nie edytuj tej samej sesji na dwoch telefonach jednoczesnie.");
  saved=remote;
 }
 const result={...draft,revision:saved.revision,dirty:false};
 if(!Number.isInteger(result.revision)||result.revision<1)throw Error("Nie potwierdzono wersji zapisu.");
 // Commit the revision before audio so a partial upload never repeats an old metadata write.
 await acknowledgeCapture(db,draft,result.revision,false);
 const confirmed=await captureRequest(`session?id=${draft.payload.id}`,{},owner);
 if(confirmed.revision!==result.revision||JSON.stringify(validateCapture(confirmed.payload))!==JSON.stringify(validateCapture(draft.payload)))throw Error("Serwer nie potwierdzil identycznej sesji po zapisie. Zachowano kopie lokalna. Nie usuwaj zdjec; mozesz przeniesc sesje przez ZIP.");
 for(const part of draft.payload.parts){
  if(!uploadAudio)continue;
  if(!part.audio)continue;const key=captureFileKey(draft.payload.id,part.id,part.audio.id);
  if(await captureRead<string>(db,"receipts",key)===part.audio.sha256)continue;
  const blob=await captureRead<Blob|undefined>(db,"files",key);
  if(!blob){
   const response=await fetch(`/api/capture/audio?id=${draft.payload.id}&partId=${part.id}&audioId=${part.audio.id}`,{headers:{Authorization:`Bearer ${identity.access_token}`},signal:AbortSignal.timeout(40000)});
   if(!response.ok||await captureHash(await response.blob())!==part.audio.sha256)throw Error("Brakuje nagrania. Otworz sesje na telefonie, na ktorym nagrano komentarz, i ponow synchronizacje.");
  }else{
   const reply=await captureRequest(`audio?id=${draft.payload.id}&partId=${part.id}&audioId=${part.audio.id}`,{method:"POST",headers:{"Content-Type":part.audio.mime},body:blob},owner);
   if(!reply.saved||reply.sha256!==part.audio.sha256)throw Error("Nie potwierdzono zapisu nagrania.");
  }
  await captureWrite(db,"receipts",key,part.audio.sha256);
 }
 return acknowledgeCapture(db,draft,result.revision,true);
}
// ZIP STORE: original image bytes, no recompression. Batches bound phone memory usage.
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes:Uint8Array){let n=0xffffffff;for(const byte of bytes)n=crcTable[(n^byte)&255]^(n>>>8);return(n^0xffffffff)>>>0;}
export async function captureZip(entries:{name:string;blob:Blob}[]):Promise<Blob>{
 if(entries.reduce((sum,file)=>sum+file.blob.size,0)>64*1024*1024)throw Error("Paczka przekracza 64 MB. Pobierz mniejsza paczke.");
 const chunks:BlobPart[]=[],directory:BlobPart[]=[];let offset=0,directorySize=0;
 for(const entry of entries){
  if(!/^[a-zA-Z0-9_.-]+$/.test(entry.name))throw Error("Nieprawidlowa nazwa pliku ZIP.");
  const bytes=new Uint8Array(await entry.blob.arrayBuffer()),name=new TextEncoder().encode(entry.name),crc=crc32(bytes),header=new Uint8Array(30+name.length),view=new DataView(header.buffer);
  view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);view.setUint16(12,33,true);view.setUint32(14,crc,true);view.setUint32(18,bytes.length,true);view.setUint32(22,bytes.length,true);view.setUint16(26,name.length,true);header.set(name,30);chunks.push(header,bytes);
  const central=new Uint8Array(46+name.length),cv=new DataView(central.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,bytes.length,true);cv.setUint32(24,bytes.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);central.set(name,46);directory.push(central);directorySize+=central.length;offset+=header.length+bytes.length;
 }
 const end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,entries.length,true);ev.setUint16(10,entries.length,true);ev.setUint32(12,directorySize,true);ev.setUint32(16,offset,true);return new Blob([...chunks,...directory,end],{type:"application/zip"});
}
export function capturePhotoBatches(payload:CaptureSession){const batches:{partId:string;file:CaptureFile}[][]=[];let batch:{partId:string;file:CaptureFile}[]=[],size=0;for(const part of payload.parts)for(const file of part.photos){if(size+file.size>60*1024*1024){batches.push(batch);batch=[];size=0;}batch.push({partId:part.id,file});size+=file.size;}if(batch.length)batches.push(batch);return batches;}
