import {autoresponderConnection,autoRows,AutoError,type AutoEnv,type AutoDb} from './allegro-autoresponder-connection';
import {salesSyncDb} from './sales-sync-store';
import {syncAuthorization} from './sales-sync-connections';
export const autoTemplate='Dziekujemy za wiadomosc. Otrzymalismy ja. Sprzedawca odpowie na Twoje pytanie oddzielnie.';
export const autoBody=(text:string)=>`Automatyczne potwierdzenie odbioru.\n${text}`;
export type AutoSettings={owner_id:string;seller_id:string;enabled:boolean;template:string;delay_minutes:number;epoch:string;armed_at:string;lease:string;lease_until:string;scan_offset:number};
type AutoProvider={sellerId:string;sealed?:string;call:(path:string,init?:RequestInit)=>Promise<Record<string,unknown>>};
type Message={id:string;createdAt:string;status:string;type:string;author:{isInterlocutor:boolean}};
type Job={id:string;thread_id:string;source_message_id:string;body:string;epoch:string};
const identifier=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(id);
const uuid=(id:unknown)=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
function latest(data:Record<string,unknown>){
 if(!Array.isArray(data.messages)||data.messages.length>20)throw new AutoError(502,'Nieprawidlowa lista wiadomosci.');
 const messages=data.messages as Message[];
 if(messages.some(m=>!m||!identifier(m.id)||!Number.isFinite(Date.parse(m.createdAt))||typeof m.author?.isInterlocutor!=='boolean'||typeof m.type!=='string'||typeof m.status!=='string'))throw new AutoError(502,'Nie potwierdzono autora wiadomosci.');
 return [...messages].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
}
async function thread(provider:AutoProvider,id:string){return latest(await provider.call(`/messaging/threads/${encodeURIComponent(id)}/messages?limit=20&offset=0`));}
const candidate=(messages:Message[],armed:number,now:number)=>{
 const message=messages[0];
 if(!message||messages.some(m=>!m.author.isInterlocutor)||!message.author.isInterlocutor||message.type!=='MESSAGE_CENTER'||message.status!=='DELIVERED'||Date.parse(message.createdAt)<armed||Date.parse(message.createdAt)>now)return null;
 return message;
};
const json=(body:unknown,method='POST'):RequestInit=>({method,headers:{Prefer:'return=representation','Content-Type':'application/json'},body:JSON.stringify(body)});
export async function processAutoresponder(db:AutoDb,s:AutoSettings,provider:AutoProvider,now=Date.now()){
 if(!s.enabled||!uuid(s.owner_id)||!uuid(s.epoch)||!uuid(s.lease)||!/^\d{1,30}$/.test(s.seller_id)||!Number.isFinite(Date.parse(s.armed_at))||!Number.isFinite(Date.parse(s.lease_until))||!Number.isInteger(s.delay_minutes)||s.delay_minutes<1||s.delay_minutes>60||typeof s.template!=='string'||!s.template.trim()||s.template.length>1800)throw new AutoError(503,'Nieprawidlowe ustawienia autorespondera.');
 if(provider.sellerId!==s.seller_id)throw new AutoError(409,'Konto Allegro zmienilo sie. Wylacz i skonfiguruj automat ponownie.');
 const owner=`owner_id=eq.${s.owner_id}`,current=`${owner}&epoch=eq.${s.epoch}&lease=eq.${s.lease}&enabled=eq.true`;
 async function active(){return autoRows(await db(`allegro_autoresponder_settings?${current}&lease_until=gt.${encodeURIComponent(new Date().toISOString())}&select=owner_id`)).length===1;}
 async function canSend(){
  if(!await active())return false;
  if(provider.sealed){const rows=autoRows<{sealed:string}>(await db(`allegro_connections?${owner}&select=sealed`));if(rows.length!==1||rows[0].sealed!==provider.sealed)return false;}
  return true;
 }
 const due=autoRows<Job>(await db(`allegro_autoresponder_jobs?${owner}&epoch=eq.${s.epoch}&seller_id=eq.${s.seller_id}&state=eq.pending&due_at=lte.${encodeURIComponent(new Date(now).toISOString())}&order=due_at,id&limit=1`));
 for(const job of due){
  if(!uuid(job.id)||!identifier(job.thread_id)||!identifier(job.source_message_id)||job.epoch!==s.epoch||typeof job.body!=='string'||!job.body.trim()||job.body.length>2000)throw new AutoError(503,'Nieprawidlowe zadanie autorespondera.');
  const path=`allegro_autoresponder_jobs?id=eq.${job.id}&${owner}&state=eq.pending`;
  if(!await active())return;
  const message=candidate(await thread(provider,job.thread_id),Date.parse(s.armed_at),now);
  if(!message){await db(path,json({state:'skipped',reason:'seller_replied_or_ineligible'},'PATCH'));continue;}
  if(message.id!==job.source_message_id){await db(path,json({source_message_id:message.id,due_at:new Date(Date.parse(message.createdAt)+s.delay_minutes*60000).toISOString()},'PATCH'));continue;}
  if(!await canSend())return;
  const claim=autoRows<Job>(await db('rpc/autoresponder_claim_job',json({p_owner:s.owner_id,p_epoch:s.epoch,p_lease:s.lease,p_job:job.id})));
  if(claim.length!==1)continue;
  // The committed sending marker is never retried, even after a timeout/crash.
  const receiptPath=`allegro_autoresponder_jobs?id=eq.${job.id}&${owner}&state=eq.sending`;
  try{
   // A concurrent disable can still race an external POST; never promise recall.
   if(!await canSend()){await db(receiptPath,json({state:'skipped',reason:'disabled_or_connection_changed'},'PATCH'));continue;}
   const result=await provider.call(`/messaging/threads/${encodeURIComponent(job.thread_id)}/messages`,{method:'POST',headers:{'Content-Type':'application/vnd.allegro.public.v1+json'},body:JSON.stringify({text:job.body})});
   if(!identifier(result.id))throw new AutoError(502,'Nie potwierdzono identyfikatora wyslanej wiadomosci.');
   await db(receiptPath,json({state:'sent',sent_message_id:result.id,reason:'acknowledgement_only',updated_at:new Date().toISOString()},'PATCH'));
  }catch{
   await db(receiptPath,json({state:'uncertain',reason:'verify_in_allegro_no_retry',updated_at:new Date().toISOString()},'PATCH'));
  }
 }
 if(!await active())return;
 const offset=Number.isSafeInteger(s.scan_offset)&&s.scan_offset>=0?s.scan_offset:0;
 const data=await provider.call(`/messaging/threads?limit=20&offset=${offset}`);
 if(!Array.isArray(data.threads)||data.threads.length>20||data.threads.some(t=>!t||!identifier(t.id)||!Number.isFinite(Date.parse(t.lastMessageDateTime))))throw new AutoError(502,'Nieprawidlowa lista rozmow Allegro.');
 for(const item of data.threads){
  if(Date.parse(item.lastMessageDateTime)<Date.parse(s.armed_at))continue;
  if(!await active())return;
  const message=candidate(await thread(provider,item.id),Date.parse(s.armed_at),now);
  if(!message)continue;
  const body=autoBody(s.template);if(body.length>2000)throw new AutoError(400,'Skroc szablon odpowiedzi.');
  await db('allegro_autoresponder_jobs?on_conflict=seller_id,thread_id',{...json({owner_id:s.owner_id,seller_id:s.seller_id,epoch:s.epoch,thread_id:item.id,source_message_id:message.id,due_at:new Date(Date.parse(message.createdAt)+s.delay_minutes*60000).toISOString(),body}),headers:{Prefer:'resolution=ignore-duplicates,return=representation','Content-Type':'application/json'}});
 }
 await db(`allegro_autoresponder_settings?${current}`,json({scan_offset:data.threads.length===20?offset+20:0},'PATCH'));
}
export async function runAutoresponder(env:AutoEnv){
 if(env.ALLEGRO_AUTORESPONDER_ENABLED!=='true')return false;
 const db=salesSyncDb(env);let s:AutoSettings|undefined;
 try{
  s=autoRows<AutoSettings>(await db('rpc/autoresponder_claim_owner',json({})))[0];if(!s)return false;
  await syncAuthorization(db,s.owner_id,env);
  const provider=await autoresponderConnection(db,s.owner_id,env);
  await processAutoresponder(db,s,provider);
  await db(`allegro_autoresponder_settings?owner_id=eq.${s.owner_id}&epoch=eq.${s.epoch}&lease=eq.${s.lease}`,json({last_checked_at:new Date().toISOString(),last_error:null},'PATCH'));
 }catch(error){
  if(s)await db(`allegro_autoresponder_settings?owner_id=eq.${s.owner_id}&epoch=eq.${s.epoch}&lease=eq.${s.lease}`,json({last_error:error instanceof AutoError?error.message:'Nie zakonczono kontroli. Sprawdz migracje 031 i polaczenie Allegro.'},'PATCH')).catch(()=>{});
 }finally{if(s)await db(`allegro_autoresponder_settings?owner_id=eq.${s.owner_id}&lease=eq.${s.lease}`,json({lease:null,lease_until:null},'PATCH')).catch(()=>{});}
 return Boolean(s);
}
