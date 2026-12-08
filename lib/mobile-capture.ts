export const CAPTURE_FORMAT="wystawiacz-mobile-capture-v1";
export type CaptureFile={id:string;name:string;mime:string;size:number;sha256:string};
export type CaptureAudio=Omit<CaptureFile,"name">;
export type CapturePart={id:string;comment:string;photos:CaptureFile[];audio?:CaptureAudio};
export type CaptureSession={format:typeof CAPTURE_FORMAT;id:string;name:string;parts:CapturePart[];currentPartId:string};
export const captureUuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
export const captureAudioTypes=["audio/webm","audio/mp4","audio/ogg","audio/wav"];
export const CAPTURE_NEW_PART_LIMIT=100;
export function newCapturePart():CapturePart{return{id:crypto.randomUUID(),comment:"",photos:[]};}
export function newCaptureSession():CaptureSession{const part=newCapturePart(),id=crypto.randomUUID(),now=new Date();return{format:CAPTURE_FORMAT,id,name:`Zdjecia ${now.toLocaleDateString("pl-PL")} ${now.toLocaleTimeString("pl-PL",{hour12:false})} ${id.slice(0,8)}`,parts:[part],currentPartId:part.id};}
export function advanceCapture(session:CaptureSession):CaptureSession{
 const index=session.parts.findIndex(part=>part.id===session.currentPartId);
 if(index<0)throw Error("Brak biezacej czesci.");
 if(index<session.parts.length-1)return{...session,currentPartId:session.parts[index+1].id};
 const current=session.parts[index];if(!current.photos.length&&!current.comment.trim()&&!current.audio)return session;
 if(session.parts.length>=CAPTURE_NEW_PART_LIMIT){
  const suffix=session.name.match(/ - czesc (\d+)$/),number=suffix?Number(suffix[1])+1:2,ending=` - czesc ${number}`;
  return{...newCaptureSession(),name:session.name.replace(/ - czesc \d+$/,"").slice(0,120-ending.length)+ending};
 }
 const next=newCapturePart();return{...session,parts:[...session.parts,next],currentPartId:next.id};
}
export function photoName(partId:string,id:string,mime:string){const extension:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};return`WYST_${partId}_${id}.${extension[mime]||"jpg"}`;}
export function validateCapture(value:unknown):CaptureSession{
 const v=value as CaptureSession;if(!v||v.format!==CAPTURE_FORMAT||!captureUuid.test(v.id)||typeof v.name!=="string"||!v.name.trim()||v.name.length>120||!Array.isArray(v.parts)||v.parts.length<1||v.parts.length>200)throw Error("Nieprawidlowa sesja (maks. 200 czesci).");
 const ids=new Set<string>();let photos=0;
 const check=(file:CaptureAudio,audio:boolean)=>{if(!file||!captureUuid.test(file.id)||ids.has(file.id)||!Number.isInteger(file.size)||file.size<1||file.size>(audio?8:20)*1024*1024||!/^[a-f0-9]{64}$/.test(file.sha256)||!(audio?captureAudioTypes:["image/jpeg","image/png","image/webp"]).includes(file.mime))throw Error("Nieprawidlowy plik w sesji.");ids.add(file.id);};
 const parts=v.parts.map(part=>{
  if(!part||!captureUuid.test(part.id)||ids.has(part.id)||typeof part.comment!=="string"||part.comment.length>6000||!Array.isArray(part.photos)||part.photos.length>40)throw Error("Nieprawidlowa czesc (maks. 40 zdjec).");ids.add(part.id);
  const files=part.photos.map(file=>{check(file,false);if(file.name!==photoName(part.id,file.id,file.mime))throw Error("Niezgodna nazwa zdjecia.");return{id:file.id,name:file.name,mime:file.mime,size:file.size,sha256:file.sha256};});photos+=files.length;
  if(part.audio)check(part.audio,true);
  return{id:part.id,comment:part.comment,photos:files,...(part.audio?{audio:{id:part.audio.id,mime:part.audio.mime,size:part.audio.size,sha256:part.audio.sha256}}:{})};
 });
 if(photos>2000||!parts.some(part=>part.id===v.currentPartId))throw Error("Sesja przekracza limit lub nie ma biezacej czesci.");
 return{format:CAPTURE_FORMAT,id:v.id,name:v.name,parts,currentPartId:v.currentPartId};
}
export async function captureHash(blob:Blob){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,"0")).join("");}
