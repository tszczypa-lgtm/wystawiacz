import {accountContext,accountAccess,type AccountEnv} from "./account-api";
import {validateCapture,captureUuid,captureHash,captureAudioTypes,type CaptureSession} from "./mobile-capture";
async function bounded(request:Request,limit:number){
 if(Number(request.headers.get("Content-Length"))>limit)throw Object.assign(Error("Za duzy plik lub sesja."),{status:413});
 const reader=request.body?.getReader();if(!reader)throw Object.assign(Error("Brak danych."),{status:400});const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>limit){await reader.cancel();throw Object.assign(Error("Przekroczony rozmiar."),{status:413});}chunks.push(next.value);}}finally{reader.releaseLock();}
 const result=new Uint8Array(size);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}return result;
}
export async function handleCaptureApi(request:Request,env:AccountEnv){
 const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
 let stage="account";
 try{
  const context=await accountContext(request,env),url=new URL(request.url),path=url.pathname.slice("/api/capture".length),owner=context.user.id;
  if(context.account.suspended)return reply({message:"Konto zawieszone."},403);
  stage="capture";
  if(request.method!=="GET"){
   if(request.headers.get("Origin")!==url.origin||(env.APP_ORIGIN&&env.APP_ORIGIN!==url.origin))return reply({message:"Nieprawidlowe zrodlo."},403);
   const access=accountAccess(context.account,env.BILLING_ENFORCED==="true",context.isAdmin);if(!access.allowed)return reply({message:access.reason},403);
  }
  if(path==="/sessions"&&request.method==="GET")return reply({owner,accountLabel:context.account.email||owner,sessions:await context.db(`mobile_capture_sessions?owner_id=eq.${owner}&select=id,name,revision,updated_at&order=updated_at.desc&limit=100`)});
  const id=url.searchParams.get("id")||"";
  if(!captureUuid.test(id))return reply({message:"Nieprawidlowa sesja."},400);
  if(path==="/session"&&request.method==="PUT"){
   if(!request.headers.get("Content-Type")?.startsWith("application/json"))return reply({message:"Wymagany JSON."},400);
   const input=JSON.parse(new TextDecoder().decode(await bounded(request,1024*1024)));
   if(!Number.isSafeInteger(input.revision)||input.revision<0)return reply({message:"Nieprawidlowa wersja sesji."},400);
   let payload:CaptureSession;try{payload=validateCapture(input.payload);}catch(error){return reply({message:(error as Error).message},400);}
   if(payload.id!==id)return reply({message:"Niezgodna sesja."},400);
   const result=await context.db("rpc/save_mobile_capture_session",{method:"POST",body:JSON.stringify({p_owner:owner,p_id:id,p_revision:input.revision,p_payload:payload})}) as {conflict?:boolean;revision?:number};
   return reply({...result,owner},result.conflict?409:200);
  }
  const rows=await context.db(`mobile_capture_sessions?owner_id=eq.${owner}&id=eq.${id}&select=payload,revision`) as {payload:CaptureSession;revision:number}[];
  if(!rows[0])return reply({message:"Nie znaleziono sesji na tym koncie."},404);
  if(path==="/session"&&request.method==="GET")return reply({...rows[0],owner});
  if(path==="/audio"&&["GET","POST"].includes(request.method)){
   const partId=url.searchParams.get("partId")||"",audioId=url.searchParams.get("audioId")||"";
   if(!captureUuid.test(partId)||!captureUuid.test(audioId))return reply({message:"Nieprawidlowe nagranie."},400);
   const audio=rows[0].payload.parts.find(part=>part.id===partId)?.audio;
   if(!audio||audio.id!==audioId)return reply({message:"Nagranie nie nalezy do tej czesci."},404);
   const base=env.NEXT_PUBLIC_SUPABASE_URL||"https://wgshalvkjfefavnbccil.supabase.co",object=`mobile-capture-audio/${owner}/${id}/${partId}/${audioId}`;
   const headers={apikey:env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`};
   if(request.method==="POST"){
    const mime=request.headers.get("Content-Type")?.split(";")[0];if(mime!==audio.mime||!captureAudioTypes.includes(mime))return reply({message:"Niezgodny format nagrania."},400);
    const raw=await bounded(request,8*1024*1024),blob=new Blob([raw],{type:mime});
    if(raw.length!==audio.size||await captureHash(blob)!==audio.sha256)return reply({message:"Niezgodna suma kontrolna nagrania. Zachowano kopie lokalna."},400);
    const response=await fetch(`${base}/storage/v1/object/${object}`,{method:"POST",redirect:"manual",headers:{...headers,"Content-Type":mime,"x-upsert":"true"},body:blob,signal:AbortSignal.timeout(30000)});
    await response.body?.cancel();if(!response.ok)return reply({message:"Nie zapisano nagrania. Sprawdz migracje 030 i Storage. Kopia pozostala na telefonie."},503);
    return reply({saved:true,sha256:audio.sha256});
   }
   const response=await fetch(`${base}/storage/v1/object/authenticated/${object}`,{headers,redirect:"manual",signal:AbortSignal.timeout(30000)});
   if(!response.ok){await response.body?.cancel();return reply({message:"Nagranie nie zostalo jeszcze przeslane z telefonu."},response.status===404?404:503);}
   return new Response(response.body,{headers:{"Content-Type":audio.mime,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Disposition":"attachment; filename=komentarz"}});
  }
  return reply({message:"Nieznana operacja."},404);
 }catch(error){
  const status=error instanceof Error&&"status" in error?Number(error.status):error instanceof SyntaxError?400:503;
  const code=(error as {databaseCode?:string})?.databaseCode;
  const schema=stage==="capture"&&code&&["42P01","42703","42883","42501","PGRST202","PGRST204","PGRST205"].includes(code);
  const message=schema?`Baza sesji telefonu nie jest gotowa (kod ${code}). Uruchom supabase/030_mobile_capture.sql w Supabase SQL Editor. Push origin nie wykonuje migracji. Sesja i zdjecia pozostaly na telefonie; mozna je przeniesc przez ZIP.`:status===401?"Zaloguj sie ponownie.":status===413?(error as Error).message:stage==="account"&&error instanceof Error?error.message:"Nie zapisano lub nie odczytano sesji. Sprawdz internet i migracje 030. Kopia lokalna nie zostala usunieta.";
  return reply({message,...(code?{code}:{})},status);
 }
}
