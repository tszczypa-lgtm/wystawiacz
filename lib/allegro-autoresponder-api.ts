import {accountContext,accountAccess} from './account-api';
import {AutoError,autoRows,autoresponderConnection,type AutoEnv} from './allegro-autoresponder-connection';
import {autoBody,autoTemplate} from './allegro-autoresponder';
import {betaRead,readConversation,target,type AutoChannel} from './allegro-autoresponder-channels';
import {autoChannels,legacyAutoRules,parseAutoRules,explainAutoSelection,scheduleAllows,type AutoRules} from './allegro-autoresponder-rules';
type StoredSettings={seller_id:string;enabled:boolean;template:string;delay_minutes:number;include_discussions:boolean;rules?:AutoRules|null;armed_at?:string;last_checked_at?:string|null;last_error?:string|null};
export async function handleAutoresponderApi(request:Request,env:AutoEnv){
 const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
 let stage='konto';
 try{
  const c=await accountContext(request,env),owner=c.user.id;
  const accountDb=c.db;
  c.db=async(path,options)=>{
   stage=path.startsWith('rpc/autoresponder_')?'zapis':path.startsWith('allegro_autoresponder_settings?')?'ustawienia':path.startsWith('allegro_autoresponder_jobs?')?'historia':'polaczenie';
   return accountDb(path,options);
  };
  const fields='seller_id,enabled,template,delay_minutes,include_discussions,rules,armed_at,last_checked_at,last_error';
  const read=async()=>{
   const stored=autoRows<StoredSettings>(await c.db(`allegro_autoresponder_settings?owner_id=eq.${owner}&select=${fields}`))[0]||null;
   const settings=stored?{...stored,rules:stored.rules?parseAutoRules(stored.rules):legacyAutoRules(stored)}:null;
   const jobs=autoRows(await c.db(`allegro_autoresponder_jobs?owner_id=eq.${owner}&select=id,channel,thread_id,state,due_at,reason,created_at&order=created_at.desc&limit=25`));
   return {configured:env.ALLEGRO_AUTORESPONDER_ENABLED==='true',settings,jobs,defaultTemplate:autoTemplate,defaultRules:legacyAutoRules(null)};
  };
  if(request.method==='GET'){
   const params=new URL(request.url).searchParams;
   if(params.has('diagnose')){
    const channel=params.get('channel') as AutoChannel;
    if(!autoChannels.includes(channel))return reply({message:'Wybierz kanal rozmowy.'},400);
    const id=params.get('thread')||'';
    let t;try{t=target(channel,channel==='message'?id:channel==='problem'?`problem:${id}`:channel==='claim'?`claim:${id}`:`issue:${id}`);}catch{return reply({message:'Podaj poprawny identyfikator rozmowy.'},400);}
    const status=await read(),s=status.settings;
    if(!s||!s.armed_at||!Number.isFinite(Date.parse(s.armed_at)))return reply({message:'Brak zapisanej konfiguracji autorespondera.'},409);
    const provider=await autoresponderConnection(c.db,owner,env);
    if(provider.sellerId!==s.seller_id)return reply({message:'Polaczone konto Allegro rozni sie od konta autorespondera.'},409);
    stage='diagnostyka';
    const messages=await readConversation({...provider,call:(path,init)=>{
     if(init?.method&&init.method!=='GET')throw new AutoError(400,'Diagnostyka nie wysyla wiadomosci.');
     return provider.call(path,init);
    }},t),rule=s.rules[channel],now=Date.now();
    const selection=explainAutoSelection(messages,rule,channel,Date.parse(s.armed_at),now);
    const jobs=autoRows<{state:string;reason:string|null;due_at:string}>(await c.db(`allegro_autoresponder_jobs?owner_id=eq.${owner}&thread_id=eq.${encodeURIComponent(t.key)}&select=state,reason,due_at&order=created_at.desc&limit=5`));
    return reply({diagnosis:{sellerLogin:provider.sellerLogin,configured:status.configured,enabled:s.enabled,channel,channelEnabled:rule.enabled,armedAt:s.armed_at,lastChecked:s.last_checked_at,lastError:s.last_error,scheduleAllowed:scheduleAllows(rule,now),reason:selection.reason,firstDelay:rule.firstDelay,nextDelay:rule.nextDelay,maxAge:rule.maxAge,messageCount:messages.length,messages:messages.map(m=>({actor:m.actor,eligible:m.eligible,createdAt:m.createdAt,messageType:m.messageType,deliveryStatus:m.deliveryStatus})),sourceAt:selection.source?.createdAt||null,jobs}});
   }
   return reply(await read());
  }
  if(request.method!=='PUT')return reply({message:'Niedozwolona metoda.'},405);
  if(request.headers.get('Origin')!==new URL(request.url).origin)return reply({message:'Nieprawidlowe zrodlo.'},403);
  const raw=await request.text();if(raw.length>40000)return reply({message:'Ustawienia sa zbyt duze.'},413);
  let input;try{input=JSON.parse(raw);}catch{return reply({message:'Nieprawidlowe ustawienia.'},400);}
  if(!input||typeof input.enabled!=='boolean')return reply({message:'Podaj stan autorespondera.'},400);
  if(input.rules!==undefined){
   const rules=parseAutoRules(input.rules),enabled=autoChannels.some(channel=>rules[channel].enabled);
   if(enabled!==input.enabled||input.confirm!==true)return reply({message:'Potwierdz zapis wybranych ustawien.'},400);
   let sellerId:string;
   if(enabled){
    if(c.account.suspended||!accountAccess(c.account,env.BILLING_ENFORCED==='true',c.isAdmin).allowed)return reply({message:'Brak aktywnego dostepu do autorespondera.'},403);
    if(env.ALLEGRO_AUTORESPONDER_ENABLED!=='true')return reply({message:'Automat nie jest jeszcze uruchomiony na serwerze. Wymagana migracja 033 i konfiguracja harmonogramu.'},409);
    const provider=await autoresponderConnection(c.db,owner,env);sellerId=provider.sellerId;
    if(rules.message.enabled)await provider.call('/messaging/threads?limit=1&offset=0');
    if(rules.discussion.enabled||rules.claim.enabled)await provider.call('/sale/issues?limit=1&offset=0',betaRead);
    if(rules.problem.enabled)await provider.call('/messaging/threads?limit=1&type=POST_PURCHASE_ISSUE&status=OPEN',betaRead);
   }else{
    const existing=autoRows<StoredSettings>(await c.db(`allegro_autoresponder_settings?owner_id=eq.${owner}&select=seller_id`))[0];
    if(!existing)return reply({message:'Polacz konto Allegro, zanim zapiszesz pierwsza konfiguracje.'},409);
    sellerId=existing.seller_id;
   }
   await c.db('rpc/autoresponder_configure_rules',{method:'POST',body:JSON.stringify({p_owner:owner,p_seller:sellerId,p_enabled:enabled,p_rules:rules})});
   return reply(await read());
  }
  if(!input.enabled){
   const existing=autoRows<{seller_id:string;template:string;delay_minutes:number;include_discussions:boolean}>(await c.db(`allegro_autoresponder_settings?owner_id=eq.${owner}&select=seller_id,template,delay_minutes,include_discussions`))[0];
   if(existing)await c.db('rpc/autoresponder_configure_channels',{method:'POST',body:JSON.stringify({p_owner:owner,p_seller:existing.seller_id,p_enabled:false,p_template:existing.template,p_delay:existing.delay_minutes,p_discussions:existing.include_discussions})});
   return reply(await read());
  }
  if(c.account.suspended||!accountAccess(c.account,env.BILLING_ENFORCED==='true',c.isAdmin).allowed)return reply({message:'Brak aktywnego dostepu do autorespondera.'},403);
  if(env.ALLEGRO_AUTORESPONDER_ENABLED!=='true')return reply({message:'Administrator musi wykonac migracje 031-033 i wlaczyc ALLEGRO_AUTORESPONDER_ENABLED.'},409);
  if(input.includeDiscussions!==undefined&&typeof input.includeDiscussions!=='boolean')return reply({message:'Nieprawidlowe ustawienie Dyskusji.'},400);
  if(input.confirm!==true||typeof input.template!=='string'||!input.template.trim()||input.template.trim().length>1800||!Number.isInteger(input.delayMinutes)||input.delayMinutes<1||input.delayMinutes>60)return reply({message:'Potwierdz wlaczenie, podaj tresc do 1800 znakow i opoznienie 1-60 minut.'},400);
  if(autoBody(input.template.trim()).length>2000)return reply({message:'Skroc odpowiedz.'},400);
  const provider=await autoresponderConnection(c.db,owner,env);
  await provider.call('/messaging/threads?limit=1&offset=0');
  if(input.includeDiscussions===true){
   await provider.call('/sale/issues?limit=1&offset=0&status=DISPUTE_ONGOING',betaRead);
   await provider.call('/messaging/threads?limit=1&type=POST_PURCHASE_ISSUE&status=OPEN',betaRead);
  }
  const rules=legacyAutoRules({template:input.template.trim(),delay_minutes:input.delayMinutes,include_discussions:input.includeDiscussions===true});
  await c.db('rpc/autoresponder_configure_rules',{method:'POST',body:JSON.stringify({p_owner:owner,p_seller:provider.sellerId,p_enabled:true,p_rules:rules})});
  return reply(await read());
 }catch(error){
  if(error instanceof AutoError)return reply({message:error.message},error.status);
  if(error instanceof Error&&'status' in error&&error.status===401)return reply({message:'Zaloguj sie ponownie.'},401);
  const rawCode=error instanceof Error&&'databaseCode' in error?error.databaseCode:undefined;
  const code=typeof rawCode==='string'&&/^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(rawCode)?rawCode:'BRAK_KODU';
  const schema=['42P01','42703','42883','PGRST200','PGRST202','PGRST204','PGRST205'].includes(code);
  const moduleStage=['ustawienia','historia','zapis'].includes(stage);
  const message=schema&&moduleStage?'Baza autorespondera ma niepelny schemat. Administrator musi sprawdzic migracje 031-033 w Supabase.':code==='42501'?'Serwer nie ma uprawnien do bazy autorespondera. Administrator musi sprawdzic uprawnienia bazy.':stage==='konto'?'Nie odczytano konta. Sprawdz konfiguracje bazy kont na serwerze.':'Nie potwierdzono operacji autorespondera. Odswiez status przed ponownym zapisem.';
  return reply({message:`${message} [${stage}: ${code}]`,diagnostic:{stage,code}},503);
 }
}
