import {autoresponderConnection,autoRows,AutoError,type AutoEnv,type AutoDb} from './allegro-autoresponder-connection';
import {candidate,identifier,uuid,target,readConversation,sendReply,scanConversations,type AutoChannel,type AutoProvider,type AutoTarget,type AutoMessage} from './allegro-autoresponder-channels';
import {salesSyncDb} from './sales-sync-store';
import {syncAuthorization} from './sales-sync-connections';
export const autoTemplate='Dziekujemy za wiadomosc. Otrzymalismy ja. Sprzedawca odpowie na Twoje pytanie oddzielnie.';
export const autoBody=(text:string)=>`Automatyczne potwierdzenie odbioru.\n${text}`;
export type AutoSettings={owner_id:string;seller_id:string;enabled:boolean;template:string;delay_minutes:number;epoch:string;armed_at:string;lease:string;lease_until:string;scan_offset:number;include_discussions:boolean;issue_offset:number;problem_page:string|null;scan_channel:number};
type Job={id:string;thread_id:string;source_message_id:string;body:string;epoch:string;channel:AutoChannel};
const json=(body:unknown,method='POST'):RequestInit=>({method,headers:{Prefer:'return=representation','Content-Type':'application/json'},body:JSON.stringify(body)});
export async function processAutoresponder(db:AutoDb,s:AutoSettings,provider:AutoProvider,now=Date.now()){
 if(!s.enabled||!uuid(s.owner_id)||!uuid(s.epoch)||!uuid(s.lease)||!/^\d{1,30}$/.test(s.seller_id)||!Number.isFinite(Date.parse(s.armed_at))||!Number.isFinite(Date.parse(s.lease_until))||!Number.isInteger(s.delay_minutes)||s.delay_minutes<1||s.delay_minutes>60||typeof s.template!=='string'||!s.template.trim()||s.template.length>1800||typeof s.include_discussions!=='boolean'||!Number.isInteger(s.scan_channel)||s.scan_channel<0||s.scan_channel>2)throw new AutoError(503,'Nieprawidlowe ustawienia autorespondera. Sprawdz migracje 032.');
 if(provider.sellerId!==s.seller_id)throw new AutoError(409,'Konto Allegro zmienilo sie. Wylacz i skonfiguruj automat ponownie.');
 const owner=`owner_id=eq.${s.owner_id}`,current=`${owner}&epoch=eq.${s.epoch}&lease=eq.${s.lease}&enabled=eq.true`;
 async function active(){return autoRows(await db(`allegro_autoresponder_settings?${current}&lease_until=gt.${encodeURIComponent(new Date().toISOString())}&select=owner_id`)).length===1;}
 async function canSend(){
  if(!await active())return false;
  if(provider.sealed){const rows=autoRows<{sealed:string}>(await db(`allegro_connections?${owner}&select=sealed`));if(rows.length!==1||rows[0].sealed!==provider.sealed)return false;}
  return true;
 }
 async function enqueue(t:AutoTarget,m:AutoMessage){
  await db('rpc/autoresponder_enqueue',json({p_owner:s.owner_id,p_epoch:s.epoch,p_lease:s.lease,p_channel:t.channel,p_thread:t.key,p_source:m.id,p_due:new Date(Date.parse(m.createdAt)+s.delay_minutes*60000).toISOString(),p_body:autoBody(s.template)}));
 }
 const due=autoRows<Job>(await db(`allegro_autoresponder_jobs?${owner}&epoch=eq.${s.epoch}&seller_id=eq.${s.seller_id}&state=eq.pending&due_at=lte.${encodeURIComponent(new Date(now).toISOString())}&order=due_at,id&limit=1`));
 for(const job of due){
  if(!uuid(job.id)||!identifier(job.source_message_id)||job.epoch!==s.epoch||typeof job.body!=='string'||!job.body.trim()||job.body.length>2000||!['message','problem','discussion'].includes(job.channel))throw new AutoError(503,'Nieprawidlowe zadanie autorespondera.');
  const t=target(job.channel,job.thread_id),path=`allegro_autoresponder_jobs?id=eq.${job.id}&${owner}&state=eq.pending`;
  if(!await active())return;
  if(t.channel!=='message'&&!s.include_discussions){await db(path,json({state:'skipped',reason:'channel_disabled'},'PATCH'));continue;}
  const message=candidate(await readConversation(provider,t),Date.parse(s.armed_at),now);
  if(!message){await db(path,json({state:'skipped',reason:'seller_replied_or_ineligible'},'PATCH'));continue;}
  if(message.id!==job.source_message_id){
   await db(path,json({state:'skipped',reason:'newer_buyer_message'},'PATCH'));
   await enqueue(t,message);continue;
  }
  if(!await canSend())return;
  const claim=autoRows<Job>(await db('rpc/autoresponder_claim_job',json({p_owner:s.owner_id,p_epoch:s.epoch,p_lease:s.lease,p_job:job.id})));
  if(claim.length!==1)continue;
  // A committed sending marker is never retried, even after a timeout/crash.
  const receiptPath=`allegro_autoresponder_jobs?id=eq.${job.id}&${owner}&state=eq.sending`;
  try{
   const finalMessage=candidate(await readConversation(provider,t),Date.parse(s.armed_at),now);
   if(!finalMessage||finalMessage.id!==job.source_message_id){await db(receiptPath,json({state:'skipped',reason:'conversation_changed_before_send'},'PATCH'));continue;}
   if(!await canSend()){await db(receiptPath,json({state:'skipped',reason:'disabled_or_connection_changed'},'PATCH'));continue;}
   const result=await sendReply(provider,t,job.body);
   if(!identifier(result.id))throw new AutoError(502,'Nie potwierdzono identyfikatora wyslanej wiadomosci.');
   await db(receiptPath,json({state:'sent',sent_message_id:result.id,reason:'acknowledgement_only',updated_at:new Date().toISOString()},'PATCH'));
  }catch{
   await db(receiptPath,json({state:'uncertain',reason:'verify_in_allegro_no_retry',updated_at:new Date().toISOString()},'PATCH'));
  }
 }
 if(!await active())return;
 const channels:AutoChannel[]=['message','problem','discussion'],index=s.include_discussions?s.scan_channel:0;
 // Rotate before provider reads so a failing channel cannot starve the others.
 await db(`allegro_autoresponder_settings?${current}`,json({scan_channel:s.include_discussions?(index+1)%3:0},'PATCH'));
 const scan=await scanConversations(provider,s,channels[index],Date.parse(s.armed_at));
 for(const t of scan.targets){
  if(!await active())return;
  const message=candidate(await readConversation(provider,t),Date.parse(s.armed_at),now);
  if(message)await enqueue(t,message);
 }
 await db(`allegro_autoresponder_settings?${current}`,json(scan.cursor,'PATCH'));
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
  if(s)await db(`allegro_autoresponder_settings?owner_id=eq.${s.owner_id}&epoch=eq.${s.epoch}&lease=eq.${s.lease}`,json({last_error:error instanceof AutoError?error.message:'Nie zakonczono kontroli. Sprawdz migracje 031/032 i polaczenie Allegro.'},'PATCH')).catch(()=>{});
 }finally{if(s)await db(`allegro_autoresponder_settings?owner_id=eq.${s.owner_id}&lease=eq.${s.lease}`,json({lease:null,lease_until:null},'PATCH')).catch(()=>{});}
 return Boolean(s);
}
