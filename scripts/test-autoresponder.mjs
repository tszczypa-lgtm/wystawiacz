import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({entryPoints:['lib/allegro-autoresponder.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const {processAutoresponder,runAutoresponder,autoBody,autoReplyText}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const now=Date.now(),iso=ms=>new Date(ms).toISOString();
const s={owner_id:crypto.randomUUID(),seller_id:'123',enabled:true,template:'Otrzymalismy wiadomosc.',delay_minutes:10,epoch:crypto.randomUUID(),armed_at:iso(now-3600000),lease:crypto.randomUUID(),lease_until:iso(now+120000),scan_offset:0,include_discussions:false,issue_offset:0,problem_page:null,scan_channel:0};
const incoming=(overrides={})=>({id:'msg-1',createdAt:iso(now-700000),status:'DELIVERED',type:'MESSAGE_CENTER',author:{isInterlocutor:true},text:'PRIVATE CUSTOMER CONTENT',...overrides});
function fixture(messages=[incoming()]){
 const jobs=[],calls=[];let active=true,connectionCurrent=true,failPost=false,denyClaim=false,failReceipt=false,reads=0,disableAfterClaim=false;
 const db=async(path,init={})=>{
  calls.push({path,init});const body=init.body?JSON.parse(init.body):null;
  if(path.startsWith('allegro_connections?'))return [{sealed:connectionCurrent?'fixture':'changed-connection'}];
  if(path==='rpc/autoresponder_rule_context')return [{attempts:jobs.filter(j=>['sending','sent','uncertain'].includes(j.state)).length,recent_count:jobs.filter(j=>['sending','sent','uncertain'].includes(j.state)).length,duplicate:false}];
  if(path==='rpc/autoresponder_enqueue_rule'){
   if(active&&!jobs.some(j=>j.thread_id===body.p_thread&&(j.source_message_id===body.p_source||['pending','sending','uncertain'].includes(j.state))))jobs.push({id:crypto.randomUUID(),state:'pending',seller_id:s.seller_id,epoch:body.p_epoch,channel:body.p_channel,thread_id:body.p_thread,source_message_id:body.p_source,due_at:iso(Date.parse(body.p_received)+s.delay_minutes*60000),body:body.p_body});return null;
  }
  if(path==='rpc/autoresponder_claim_job'){
   if(denyClaim)return [];
   const job=jobs.find(j=>j.id===body.p_job&&j.state==='pending');if(!job)return [];
   job.state='sending';if(disableAfterClaim)active=false;return [job];
  }
  if(path.startsWith('allegro_autoresponder_settings?'))return init.method==='PATCH'?[]:active?[{owner_id:s.owner_id}]:[];
  assert.ok(path.startsWith('allegro_autoresponder_jobs?'));
  if(init.method==='POST'){
   if(!jobs.some(j=>j.thread_id===body.thread_id&&j.seller_id===body.seller_id))jobs.push({id:crypto.randomUUID(),state:'pending',...body});return [];
  }
  if(init.method==='PATCH'){
   const id=new URLSearchParams(path.split('?')[1]).get('id').slice(3),job=jobs.find(j=>j.id===id);
   if(body.state==='sent'&&failReceipt)throw Error('DB timeout after POST');
   Object.assign(job,body);return [job];
  }
  return jobs.filter(j=>j.state==='pending'&&Date.parse(j.due_at)<=now).slice(0,1);
 };
 const provider={sellerId:'123',sealed:'fixture',call:async(path,init={})=>{
  calls.push({remote:path,init});
  if(init.method==='POST'){if(failPost)throw Error('Timeout after send');return {id:'reply-1',status:'VERIFYING'};}
  if(path.startsWith('/messaging/threads?'))return {threads:[{id:'thread-1',lastMessageDateTime:messages[0]?.createdAt||iso(now)}]};
  reads++;return {messages:typeof messages==='function'?messages(reads):messages};
 }};
 return {db,provider,jobs,calls,setMessages(value){messages=value;},setActive(value){active=value;},changeConnection(){connectionCurrent=false;},failPost(){failPost=true;},denyClaim(){denyClaim=true;},failReceipt(){failReceipt=true;},disableAfterClaim(){disableAfterClaim=true;},posts(){return calls.filter(c=>c.remote&&c.init.method==='POST');},run(){return processAutoresponder(db,s,provider,now);}};
}
assert.equal(await runAutoresponder({}),false,'Global flag defaults off without DB access');
for(const text of ['Witamy,\n\nDzi\u0119kujemy za pytanie.\nTymoGarage','  My exact text\n\n','Automatyczne potwierdzenie odbioru.\nText deliberately included by the user'])assert.equal(autoReplyText(autoBody(text)),text,'Only one program-added envelope is removed; user formatting/text stays exact');
assert.throws(()=>autoReplyText('Unverified queue body'),/kolejce/);assert.throws(()=>autoReplyText(autoBody('')),/kolejce/);
const normal=fixture();await normal.run();assert.equal(normal.posts().length,0,'Discovery only enqueues');assert.equal(normal.jobs.length,1);
assert.equal(normal.jobs[0].due_at,iso(now-100000));assert.equal(normal.jobs[0].body,autoBody(s.template));
assert.ok(!JSON.stringify(normal.jobs).includes('PRIVATE CUSTOMER CONTENT'));
await normal.run();assert.equal(normal.posts().length,1);assert.equal(normal.jobs[0].state,'sent');await normal.run();assert.equal(normal.posts().length,1,'No repeated acknowledgements');
assert.deepEqual(JSON.parse(normal.posts()[0].init.body),{text:s.template});
const future=fixture([incoming({createdAt:iso(now-1000)})]);await future.run();await future.run();assert.equal(future.posts().length,0);assert.equal(future.jobs[0].due_at,iso(now+599000));
for(const messages of [[],[incoming({createdAt:iso(now-7200000)})],[incoming({createdAt:iso(now+10000)})],[incoming({author:{isInterlocutor:false}})],[incoming({status:'VERIFYING'})],[incoming({type:'SYSTEM'})]]){
 const f=fixture(messages);await f.run();assert.equal(f.jobs.length,0);assert.equal(f.posts().length,0);
}
const answered=fixture();await answered.run();answered.setMessages([incoming({author:{isInterlocutor:false}})]);await answered.run();assert.equal(answered.jobs[0].state,'skipped');assert.equal(answered.posts().length,0);
const changed=fixture();await changed.run();changed.setMessages([incoming({id:'msg-2',createdAt:iso(now-5000)})]);await changed.run();assert.equal(changed.jobs[0].state,'skipped');assert.equal(changed.jobs[1].source_message_id,'msg-2');assert.equal(changed.jobs[1].due_at,iso(now+595000));assert.equal(changed.posts().length,0);
const continuing=fixture([incoming(),incoming({id:'seller-old',createdAt:iso(now-800000),author:{isInterlocutor:false}})]);await continuing.run();await continuing.run();assert.equal(continuing.posts().length,1,'Older seller reply does not suppress a new buyer question');
continuing.setMessages([incoming({id:'msg-next',createdAt:iso(now-650000)})]);await continuing.run();await continuing.run();assert.equal(continuing.posts().length,2,'A later question in the same conversation gets one new acknowledgement');
for(const mode of ['failPost','failReceipt']){const f=fixture();await f.run();f[mode]();await f.run();assert.equal(f.jobs[0].state,'uncertain');await f.run();assert.equal(f.posts().length,1,'Uncertain writes never retried');}
for(const mode of ['denyClaim','disableAfterClaim']){const f=fixture();await f.run();f[mode]();await f.run();assert.equal(f.posts().length,0);}
const disabled=fixture();await disabled.run();disabled.setActive(false);await disabled.run();assert.equal(disabled.posts().length,0);
const disconnected=fixture();await disconnected.run();disconnected.changeConnection();await disconnected.run();assert.equal(disconnected.posts().length,0,'Changing connection invalidates the old send capability');
const wrong=fixture();await assert.rejects(processAutoresponder(wrong.db,s,{...wrong.provider,sellerId:'456'},now),/Konto Allegro/);assert.equal(wrong.calls.length,0);
await assert.rejects(processAutoresponder(wrong.db,{...s,armed_at:'bad-date'},wrong.provider,now),/ustawienia/);
const malformed=fixture([incoming({author:{}})]);await assert.rejects(malformed.run(),/autora/);assert.equal(malformed.posts().length,0);
console.log('Autoresponder: delayed discovery/send, no historical/own/system replies, human reply cancellation, newer message postponement, atomic claim, disable race, no uncertain retries and no customer-text persistence passed.');
