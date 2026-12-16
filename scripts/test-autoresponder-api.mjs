import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({stdin:{contents:'export {handleAutoresponderApi} from "./lib/allegro-autoresponder-api";export {autoresponderConnection} from "./lib/allegro-autoresponder-connection";export {openConnection,sealConnection} from "./lib/allegro-api";export {legacyAutoRules} from "./lib/allegro-autoresponder-rules";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm'});
const {handleAutoresponderApi:api,autoresponderConnection,openConnection,sealConnection,legacyAutoRules}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const owner=crypto.randomUUID(),raw=crypto.getRandomValues(new Uint8Array(32));
const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
const env={NEXT_PUBLIC_SUPABASE_URL:'https://database.test',SUPABASE_SERVICE_ROLE_KEY:'server-secret',ALLEGRO_ENCRYPTION_KEY:Buffer.from(raw).toString('base64'),OVOKO_ENCRYPTION_KEY:Buffer.alloc(32,3).toString('base64'),ALLEGRO_CLIENT_ID:'app',ALLEGRO_CLIENT_SECRET:'app-secret',ALLEGRO_AUTORESPONDER_ENABLED:'true'};
const connection={clientId:'app',accessToken:'private-access',refreshToken:'private-refresh',expiresAt:Date.now()+3600000,sellerId:'123'};
let sealed=await sealConnection(connection,key,owner),settings=null,suspended=false,scopeDenied=false,disputesDenied=false,casConflict=false,seller='123';
const calls=[],original=globalThis.fetch;
let dbFailure=null;
globalThis.fetch=async(input,init={})=>{
 const url=new URL(input),headers=new Headers(init.headers),method=init.method||'GET';calls.push({url:url.href,method,body:init.body});
 if(url.pathname==='/auth/v1/user')return headers.get('Authorization')==='Bearer user'?Response.json({id:owner,email_confirmed_at:'2026-01-01'}):Response.json({}, {status:401});
 if(url.hostname==='allegro.pl')return Response.json({access_token:'new-access',refresh_token:'new-refresh',expires_in:3600});
 if(url.hostname==='api.allegro.pl'){
  assert.ok(headers.get('Authorization')?.startsWith('Bearer '));assert.equal(headers.get('Accept'),url.pathname==='/sale/issues'||url.searchParams.has('type')?'application/vnd.allegro.beta.v1+json':'application/vnd.allegro.public.v1+json');assert.equal(method,'GET','API configuration never sends customer messages');
  if(url.pathname==='/me')return Response.json({id:seller});
  if(url.pathname==='/messaging/threads/thread-1/messages')return Response.json({messages:[{id:'buyer-1',createdAt:new Date().toISOString(),author:{isInterlocutor:true},type:'ASK_QUESTION',status:'DELIVERED',text:'PRIVATE BUYER TEXT'}]});
  if(url.pathname==='/sale/issues')return disputesDenied?Response.json({private:'provider-error'},{status:403}):Response.json({issues:[]});
  assert.equal(url.pathname,'/messaging/threads');return scopeDenied?Response.json({private:'provider-error'},{status:403}):Response.json({threads:[]});
 }
 assert.equal(url.hostname,'database.test');assert.equal(headers.get('apikey'),'server-secret');
 if(dbFailure&&url.pathname.endsWith('/'+dbFailure.table))return Response.json({code:dbFailure.code,message:'private database details server-secret'},{status:400});
 if(url.pathname.endsWith('/customer_accounts')){assert.equal(url.searchParams.get('owner_id'),`eq.${owner}`);return Response.json([{owner_id:owner,suspended,company:{},subscription_until:null,trial_until:null}]);}
 if(url.pathname.endsWith('/account_admins'))return Response.json([]);
 if(url.pathname.endsWith('/allegro_connections')){
  assert.equal(url.searchParams.get('owner_id'),`eq.${owner}`);
  if(method==='PATCH'){assert.equal(url.searchParams.get('sealed'),`eq.${sealed}`);if(casConflict)return Response.json([]);sealed=JSON.parse(init.body).sealed;return Response.json([{sealed}]);}
  return Response.json([{sealed}]);
 }
 if(url.pathname.endsWith('/rpc/autoresponder_configure_channels')){
  const b=JSON.parse(init.body);assert.equal(b.p_owner,owner);settings={seller_id:b.p_seller,template:b.p_template,enabled:b.p_enabled,delay_minutes:b.p_delay,include_discussions:b.p_discussions};return Response.json(null);
 }
 if(url.pathname.endsWith('/rpc/autoresponder_configure_rules')){
  const b=JSON.parse(init.body);assert.equal(b.p_owner,owner);settings={seller_id:b.p_seller,template:b.p_rules.message.firstText,enabled:b.p_enabled,delay_minutes:b.p_rules.message.firstDelay,include_discussions:b.p_rules.discussion.enabled||b.p_rules.problem.enabled||b.p_rules.claim.enabled,rules:b.p_rules};return Response.json(null);
 }
 assert.equal(url.searchParams.get('owner_id'),`eq.${owner}`,'All status/history queries scoped to authenticated owner');
 assert.ok(!url.searchParams.get('select').includes('sealed'));
 if(url.pathname.endsWith('/allegro_autoresponder_settings'))return Response.json(settings?[settings]:[]);
 assert.ok(url.pathname.endsWith('/allegro_autoresponder_jobs'));assert.equal(url.searchParams.get('limit'),url.searchParams.has('thread_id')?'5':'25');assert.ok(!url.searchParams.get('select').includes('body'));return Response.json([]);
};
const request=(body,origin='https://app.test',token='user')=>new Request('https://app.test/api/autoresponder',{method:body===undefined?'GET':'PUT',headers:{Origin:origin,Authorization:`Bearer ${token}`},...(body===undefined?{}:{body:JSON.stringify(body)})});
const valid={enabled:true,confirm:true,template:'Otrzymalismy wiadomosc.',delayMinutes:10};
const configureCount=()=>calls.filter(c=>c.url.includes('rpc/autoresponder_configure')).length;
try{
 assert.equal((await api(request(undefined,'https://app.test','bad'),env)).status,401);
 const initial=await api(request(),env);assert.equal(initial.status,200);assert.equal((await initial.json()).settings,null);assert.equal(configureCount(),0);
 for(const [table,code,stage,schema] of [['allegro_autoresponder_settings','42P01','ustawienia',true],['allegro_autoresponder_settings','PGRST204','ustawienia',true],['allegro_autoresponder_jobs','PGRST205','historia',true],['allegro_autoresponder_settings','42501','ustawienia',false],['customer_accounts','42P01','konto',false],['allegro_autoresponder_settings','secret-error-detail','ustawienia',false]]){
  dbFailure={table,code};const before=calls.length,result=await api(request(),env);assert.equal(result.status,503);const body=await result.json();assert.deepEqual(body.diagnostic,{stage,code:code==='secret-error-detail'?'BRAK_KODU':code});assert.equal(body.message.includes('niepelny schemat'),schema);assert.ok(!JSON.stringify(body).includes('server-secret'));assert.ok(!JSON.stringify(body).includes('secret-error-detail'));assert.ok(!calls.slice(before).some(c=>c.method!=='GET'),'A failed load never writes or contacts Allegro');
 }
 dbFailure=null;assert.equal((await api(request(),env)).status,200);
 for(const b of [{...valid,confirm:false},{...valid,template:''},{...valid,template:'a'.repeat(1801)},{...valid,delayMinutes:0},{...valid,delayMinutes:1.2},{...valid,delayMinutes:61}])assert.equal((await api(request(b),env)).status,400);
 assert.equal((await api(request(valid,'https://foreign.test'),env)).status,403);
 assert.equal((await api(request(valid),{...env,ALLEGRO_AUTORESPONDER_ENABLED:'false'})).status,409);
 suspended=true;assert.equal((await api(request(valid),env)).status,403);suspended=false;
 scopeDenied=true;const denied=await api(request(valid),env);assert.equal(denied.status,409);assert.ok(!(await denied.text()).includes('provider-error'));assert.equal(configureCount(),0);scopeDenied=false;
 assert.equal((await api(request({...valid,includeDiscussions:'yes'}),env)).status,400);
 disputesDenied=true;assert.equal((await api(request({...valid,includeDiscussions:true}),env)).status,409);assert.equal(configureCount(),0);disputesDenied=false;
 const enabled=await api(request(valid),env);assert.equal(enabled.status,200);assert.equal((await enabled.json()).settings.enabled,true);assert.equal(configureCount(),1);
 const before=calls.length;suspended=true;assert.equal((await api(request({enabled:false}),{...env,ALLEGRO_AUTORESPONDER_ENABLED:'false'})).status,200);assert.equal(settings.enabled,false);
 assert.ok(!calls.slice(before).some(c=>c.url.includes('allegro_connections')||c.url.includes('api.allegro.pl')),'Disabling does not need working Allegro credentials or an active subscription');suspended=false;
 const allChannels=await api(request({...valid,includeDiscussions:true}),env);assert.equal(allChannels.status,200);assert.equal((await allChannels.json()).settings.include_discussions,true);
 const prefs=legacyAutoRules(null);prefs.message.enabled=true;prefs.message.firstText='M FIRST';prefs.message.nextText='M NEXT';prefs.discussion.firstText='D FIRST';prefs.discussion.nextText='D NEXT';prefs.message.firstDelay=90;prefs.message.nextDelay=95;prefs.message.maxAge=120;
 const custom=await api(request({enabled:true,confirm:true,rules:prefs}),env);assert.equal(custom.status,200);const customState=await custom.json();assert.equal(customState.settings.rules.message.firstDelay,90);assert.equal(customState.settings.rules.discussion.firstText,'D FIRST');
 settings.armed_at=new Date(Date.now()-60000).toISOString();
 const diagStart=calls.length,diag=await api(new Request('https://app.test/api/autoresponder?diagnose=1&channel=message&thread=thread-1',{headers:{Authorization:'Bearer user'}}),env);
 assert.equal(diag.status,200);const report=await diag.json();assert.equal(report.diagnosis.reason,'eligible');assert.equal(report.diagnosis.messages[0].actor,'buyer');assert.ok(!JSON.stringify(report).includes('PRIVATE BUYER TEXT'));assert.ok(!JSON.stringify(report).includes('private-access'));assert.ok(calls.slice(diagStart).every(c=>c.method==='GET'),'Diagnostics only reads with a current token; no queue/configuration writes or message sends');
 assert.equal(report.diagnosis.messages[0].messageType,'ASK_QUESTION');assert.equal(report.diagnosis.messages[0].deliveryStatus,'DELIVERED');
 const invalidDiagStart=calls.length;assert.equal((await api(new Request('https://app.test/api/autoresponder?diagnose=1&channel=message&thread=../status',{headers:{Authorization:'Bearer user'}}),env)).status,400);assert.ok(!calls.slice(invalidDiagStart).some(c=>c.url.includes('api.allegro.pl')));
 const beforeInvalid=configureCount();assert.equal((await api(request({enabled:true,confirm:true,rules:{...prefs,message:{...prefs.message,maxAge:10}}}),env)).status,400);assert.equal(configureCount(),beforeInvalid);
 const paused=structuredClone(prefs);paused.message.enabled=false;const beforePause=calls.length;suspended=true;
 assert.equal((await api(request({enabled:false,confirm:true,rules:paused}),{...env,ALLEGRO_AUTORESPONDER_ENABLED:'false'})).status,200);assert.ok(!calls.slice(beforePause).some(c=>c.url.includes('api.allegro.pl')));suspended=false;
 const db=async(path,init={})=>{const response=await fetch(`https://database.test/rest/v1/${path}`,{...init,headers:{apikey:'server-secret',...init.headers}});return response.json();};
 const provider=await autoresponderConnection(db,owner,env),beforeForbidden=calls.length;
 for(const [path,body] of [['/sale/issues/00000000-0000-4000-8000-000000000001/status',{status:'ACCEPTED_REFUND',message:'test'}],['/payments/refunds',{amount:1}],['/sale/issues/00000000-0000-4000-8000-000000000001/message',{text:'test',type:'END_REQUEST',attachments:[]}],['/messaging/threads/thread-1/messages',{text:'test',attachments:[{id:'secret'}]}]])await assert.rejects(provider.call(path,{method:'POST',body:JSON.stringify(body)}),/jedynie/);
 await assert.rejects(provider.call('/messaging/threads/thread-1/read',{method:'PUT'}),/dozwolona/);
 assert.equal(calls.length,beforeForbidden,'Forbidden actions never leave the server');
 sealed=await sealConnection({...connection,expiresAt:0},key,owner);await autoresponderConnection(db,owner,env);
 assert.equal((await openConnection(sealed,key,owner)).accessToken,'new-access','Uses Allegro encryption key, not unrelated Ovoko key');
 sealed=await sealConnection({...connection,expiresAt:0},key,owner);casConflict=true;await assert.rejects(autoresponderConnection(db,owner,env),/zmienilo sie/);casConflict=false;
 sealed=await sealConnection(connection,key,owner);seller='456';await assert.rejects(autoresponderConnection(db,owner,env),/sprzedawcy/);
 console.log('Autoresponder API: authenticated owner isolation, strict origin/input/consent, flag and account guards, messaging probe, token refresh CAS, correct encryption key, seller identity and disabling without provider access passed.');
}finally{globalThis.fetch=original;}
