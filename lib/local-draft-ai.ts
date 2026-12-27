import { accountContext,accountAccess,type AccountEnv } from './account-api';
import { localListingInput,localListingResult,localListingSpec } from './local-listing';
import {researchLocalCatalog,localResearchNumbers,sourcePartIdentity,sourceIsSoftware,unrelatedListingSource} from './local-catalog';
import {researchLocalWeb} from './local-web';
import {context as listingContext} from './beta-ai';
import {lookupLocalVehicle,prioritizeLocalVehicles,readLocalVehicleLibrary} from './local-vehicle-lookup';
type Env=AccountEnv&{LOCAL_PHOTO_AI_ENABLED?:string;BRAVE_SEARCH_API_KEY?:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(status:number,message:string):never=>{throw Object.assign(Error(message),{status});};
async function json(response:Request|Response,max=65536){
 if(Number(response.headers.get('Content-Length'))>max)fail(413,'Przekroczono limit danych analizy lokalnej. Nie zmieniono aukcji.');
 const reader=response.body?.getReader();if(!reader)fail(400,'Brak JSON.');
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const next=await reader!.read();if(next.done)break;size+=next.value.length;if(size>max){await reader!.cancel();fail(413,'Przekroczono limit danych analizy lokalnej. Nie zmieniono aukcji.');}chunks.push(next.value);}}finally{reader!.releaseLock();}
 const body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(body));
}
async function hash(value:string){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(n=>n.toString(16).padStart(2,'0')).join('');}
async function rpc(env:Env,args:Record<string,unknown>){
 if(!env.SUPABASE_SERVICE_ROLE_KEY)fail(503,'Brak konfiguracji bazy.');
 const response=await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL||'https://wgshalvkjfefavnbccil.supabase.co'}/rest/v1/rpc/local_draft_queue`,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},body:JSON.stringify(args)});
 if(!response.ok){await response.body?.cancel();fail(503,'Proba lokalna wymaga migracji 036_local_listing_trial.sql. Dotychczasowy OCR nie zostal zmieniony.');}
 const data=await json(response,262144);
 const errors:Record<string,[number,string]>={unauthorized:[401,'Klucz komputera jest nieaktywny.'],disabled:[403,'Najpierw wlacz probe tekstowa w panelu Komputer AI.'],offline:[503,'Tekstowy komputer AI jest offline. Nie uzyto OpenAI.'],busy:[429,'Trwa juz proba jednej aukcji. Poczekaj.'],missing:[404,'Proba wygasla.'],conflict:[409,'Wynik proby jest nieaktualny.']};
 if(data.error){const [status,message]=errors[data.error]||[400,'Nieprawidlowa operacja.'];fail(status,message);}return data;
}
export async function cleanupLocalDraftAI(env:Env){try{await rpc(env,{p_action:'cleanup'});}catch{/* Optional migration does not affect the OCR queue. */}}
export async function handleLocalDraftAI(request:Request,env:Env){
 const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 try{
  if(env.LOCAL_PHOTO_AI_ENABLED!=='true')fail(503,'Komputer AI jest wylaczony.');
  const url=new URL(request.url),path=url.pathname.slice('/api/local-photo-ai/draft/'.length);
  if(['claim','finish'].includes(path)){
   if(request.method!=='POST'||request.headers.has('Origin'))fail(403,'Tylko program komputera AI.');
   const token=request.headers.get('Authorization')?.match(/^Bearer (lpa_([0-9a-f-]{36})\.[0-9a-f]{64})$/);if(!token||!uuid.test(token[2]))fail(401,'Nieprawidlowy klucz.');
   const input=await json(request),base={p_device:token![2],p_hash:await hash(token![1])};
   if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Nieprawidlowy JSON.');
   if(path==='claim'){
    if(typeof input.model!=='string'||!input.model||input.model.length>160)fail(400,'Nieprawidlowy model tekstowy.');
    const data=await rpc(env,{...base,p_action:'claim',p_payload:{model:input.model}});
    if(data.job){const {payload,...job}=data.job;data.job={...job,...localListingSpec(payload)};}return reply(data);
   }
   if(!uuid.test(input.id)||!uuid.test(input.lease)||typeof input.failed!=='boolean')fail(400,'Nieprawidlowa proba.');
   const args={...base,p_job:input.id,p_payload:{lease:input.lease}};
   const stored=await rpc(env,{...args,p_action:'inspect'});
   if(stored.saved)return reply(stored);
   let result:unknown,failed=input.failed;
   if(failed)result={message:'Lokalny model tekstowy nie ukonczyl proby. Sprawdz serwer na drugim porcie i jego model; nie uzyto OpenAI.'};
   else try{result=localListingResult(input.result,stored.payload);}catch{failed=true;result={message:'Lokalna odpowiedz nie przeszla walidacji. Pola pozostaly bez zmian.'};}
   return reply(await rpc(env,{...args,p_action:'finish',p_payload:{lease:input.lease,failed,result}}));
  }
  const context=await accountContext(request,env),access=accountAccess(context.account,env.BILLING_ENFORCED==='true',context.isAdmin);if(!access.allowed)fail(403,access.reason);
  if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin||env.APP_ORIGIN&&env.APP_ORIGIN!==url.origin)fail(403,'Nieprawidlowe zrodlo.');
  const base={p_owner:context.user.id};
  if(path==='status'&&request.method==='GET')return reply({...await rpc(env,{...base,p_action:'status'}),webConfigured:!!env.BRAVE_SEARCH_API_KEY});
  if(path==='check-web'&&request.method==='POST'){
   const webCheck=await researchLocalWeb(context.user.id,['98221SG230'],env.BRAVE_SEARCH_API_KEY);
   return reply({webCheck});
  }
  if(path==='configure'&&request.method==='POST'){
   const input=await json(request);if(typeof input.enabled!=='boolean')fail(400,'Nieprawidlowe ustawienie.');
   return reply(await rpc(env,{...base,p_action:'configure',p_payload:{enabled:input.enabled}}));
  }
  const id=url.searchParams.get('id');if(!uuid.test(id||''))fail(400,'Nieprawidlowe ID.');
  if(path==='job'&&request.method==='POST'){
   const raw=await json(request,2097152),input=localListingInput(raw);
   const library=await readLocalVehicleLibrary(context,listingContext({...raw.payload,useWeb:false}).context.vehicles);
   const vehicles=library.vehicles;
   input.libraryWarnings=library.warnings;
   const lookup=()=>lookupLocalVehicle(vehicles,{selectedId:input.input.context.selectedVehicleId,comment:input.input.comment,title:input.input.context.current.title,lines:input.labels.flatMap(label=>label.lines),catalog:[...input.catalog.sources,...input.web.sources].filter(source=>!sourceIsSoftware(source.title)&&!unrelatedListingSource(source.title))});
   input.vehicleLookup=lookup();
   input.input.context.vehicles=prioritizeLocalVehicles(vehicles,input.vehicleLookup);
   if(input.catalogRequested){
    const status=await rpc(env,{...base,p_action:'status'});if(!status.enabled)fail(403,'Najpierw wybierz Moj komputer w Opcjach AI.');if(!status.online)fail(503,'Model opisow jest niepolaczony.');
    const candidates=localResearchNumbers(input.input.context.current.partNumber,input.labels);
    const catalog=researchLocalCatalog(context.user.id,candidates,async path=>{
     const {handleAllegroApi}=await import('./allegro-api');
     const response=await handleAllegroApi(new Request(new URL(path.replace(/^\/api\//,'/api/allegro/'),url.origin),{headers:{Authorization:request.headers.get('Authorization')||''}}),env);
     if(!response.ok){await response.body?.cancel();throw Error('catalog');}return json(response,512000);
    });
    const catalogResult=await catalog;
    input.catalog=catalogResult;
    input.vehicleLookup=lookup();
    input.input.context.vehicles=prioritizeLocalVehicles(vehicles,input.vehicleLookup);
    const modelKnown=['selected','matched'].includes(input.vehicleLookup.state);
    const partKnown=sourcePartIdentity(catalogResult.sources)||sourcePartIdentity([{title:input.input.comment},{title:input.input.context.current.title}]);
    if(!modelKnown||!partKnown){
     input.webPurpose=modelKnown?'part_identity':'vehicle_fallback';
     input.web=await researchLocalWeb(context.user.id,candidates,env.BRAVE_SEARCH_API_KEY);
     input.vehicleLookup=lookup();
     input.input.context.vehicles=prioritizeLocalVehicles(vehicles,input.vehicleLookup);
    }
   }
   return reply(await rpc(env,{...base,p_action:'enqueue',p_job:id,p_payload:{input,hash:await hash(JSON.stringify(input))}}));
  }
  if(path==='job'&&['GET','DELETE'].includes(request.method))return reply(await rpc(env,{...base,p_action:request.method==='GET'?'read':'cancel',p_job:id}));
  return reply({message:'Nieznana operacja.'},404);
 }catch(error){const status=Number((error as {status?:number})?.status)||(error instanceof SyntaxError||error instanceof Error&&error.message==='input'?400:503);return reply({message:status===503?'Nie uzyskano proby z komputera AI. Sprawdz migracje 036, zgode w panelu i serwer tekstowy. Nie uzyto OpenAI.':error instanceof Error?error.message:'Blad proby.'},status);}
}
