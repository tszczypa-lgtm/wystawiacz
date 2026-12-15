import {accountContext,accountAccess} from './account-api';
import {AutoError,autoRows,autoresponderConnection,type AutoEnv} from './allegro-autoresponder-connection';
import {autoBody,autoTemplate} from './allegro-autoresponder';
import {betaRead} from './allegro-autoresponder-channels';
export async function handleAutoresponderApi(request:Request,env:AutoEnv){
 const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
 try{
  const c=await accountContext(request,env),owner=c.user.id;
  const fields='seller_id,enabled,template,delay_minutes,include_discussions,armed_at,last_checked_at,last_error';
  const read=async()=>{
   const settings=autoRows(await c.db(`allegro_autoresponder_settings?owner_id=eq.${owner}&select=${fields}`))[0]||null;
   const jobs=autoRows(await c.db(`allegro_autoresponder_jobs?owner_id=eq.${owner}&select=id,channel,thread_id,state,due_at,reason,created_at&order=created_at.desc&limit=25`));
   return {configured:env.ALLEGRO_AUTORESPONDER_ENABLED==='true',settings,jobs,defaultTemplate:autoTemplate};
  };
  if(request.method==='GET')return reply(await read());
  if(request.method!=='PUT')return reply({message:'Niedozwolona metoda.'},405);
  if(request.headers.get('Origin')!==new URL(request.url).origin)return reply({message:'Nieprawidlowe zrodlo.'},403);
  const raw=await request.text();if(raw.length>5000)return reply({message:'Ustawienia sa zbyt duze.'},413);
  let input;try{input=JSON.parse(raw);}catch{return reply({message:'Nieprawidlowe ustawienia.'},400);}
  if(!input||typeof input.enabled!=='boolean')return reply({message:'Podaj stan autorespondera.'},400);
  if(!input.enabled){
   const existing=autoRows<{seller_id:string;template:string;delay_minutes:number;include_discussions:boolean}>(await c.db(`allegro_autoresponder_settings?owner_id=eq.${owner}&select=seller_id,template,delay_minutes,include_discussions`))[0];
   if(existing)await c.db('rpc/autoresponder_configure_channels',{method:'POST',body:JSON.stringify({p_owner:owner,p_seller:existing.seller_id,p_enabled:false,p_template:existing.template,p_delay:existing.delay_minutes,p_discussions:existing.include_discussions})});
   return reply(await read());
  }
  if(c.account.suspended||!accountAccess(c.account,env.BILLING_ENFORCED==='true',c.isAdmin).allowed)return reply({message:'Brak aktywnego dostepu do autorespondera.'},403);
  if(env.ALLEGRO_AUTORESPONDER_ENABLED!=='true')return reply({message:'Administrator musi wykonac migracje 031/032 i wlaczyc ALLEGRO_AUTORESPONDER_ENABLED.'},409);
  if(input.includeDiscussions!==undefined&&typeof input.includeDiscussions!=='boolean')return reply({message:'Nieprawidlowe ustawienie Dyskusji.'},400);
  if(input.confirm!==true||typeof input.template!=='string'||!input.template.trim()||input.template.trim().length>1800||!Number.isInteger(input.delayMinutes)||input.delayMinutes<1||input.delayMinutes>60)return reply({message:'Potwierdz wlaczenie, podaj tresc do 1800 znakow i opoznienie 1-60 minut.'},400);
  if(autoBody(input.template.trim()).length>2000)return reply({message:'Skroc odpowiedz.'},400);
  const provider=await autoresponderConnection(c.db,owner,env);
  await provider.call('/messaging/threads?limit=1&offset=0');
  if(input.includeDiscussions===true){
   await provider.call('/sale/issues?limit=1&offset=0&status=DISPUTE_ONGOING',betaRead);
   await provider.call('/messaging/threads?limit=1&type=POST_PURCHASE_ISSUE&status=OPEN',betaRead);
  }
  await c.db('rpc/autoresponder_configure_channels',{method:'POST',body:JSON.stringify({p_owner:owner,p_seller:provider.sellerId,p_enabled:true,p_template:input.template.trim(),p_delay:input.delayMinutes,p_discussions:input.includeDiscussions===true})});
  return reply(await read());
 }catch(error){
  if(error instanceof AutoError)return reply({message:error.message},error.status);
  if(error instanceof Error&&'status' in error&&error.status===401)return reply({message:'Zaloguj sie ponownie.'},401);
  return reply({message:'Nie odczytano lub nie zapisano autorespondera. Sprawdz migracje 031/032, polaczenie i przypisanie konta Allegro. Nie zmieniono sesji ani ofert.'},503);
 }
}
