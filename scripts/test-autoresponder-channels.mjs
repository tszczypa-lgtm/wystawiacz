import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({stdin:{contents:'export * from "./lib/allegro-autoresponder";export * from "./lib/allegro-autoresponder-channels";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm'});
const {processAutoresponder,scanConversations,readConversation,target,autoBody}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const now=Date.now(),iso=ms=>new Date(ms).toISOString(),issueId=crypto.randomUUID(),beta='application/vnd.allegro.beta.v1+json';
const base={owner_id:crypto.randomUUID(),seller_id:'123',enabled:true,template:'Otrzymalismy zgloszenie.',delay_minutes:10,epoch:crypto.randomUUID(),armed_at:iso(now-3600000),lease:crypto.randomUUID(),lease_until:iso(now+120000),scan_offset:0,issue_offset:0,problem_page:null,scan_channel:0,include_discussions:true};
function fixture(channel,options={}){
 const t=target(channel,channel==='discussion'?`issue:${issueId}`:channel==='problem'?'problem:problem-1':'thread-1');
 let messageReads=0;
 const s={...base,scan_channel:['message','problem','discussion'].indexOf(channel)},calls=[],enqueued=[];
 const job=options.discover?null:{id:crypto.randomUUID(),thread_id:t.key,source_message_id:'buyer-1',channel,epoch:s.epoch,body:autoBody(s.template),state:'pending'};
 const db=async(path,init={})=>{
  const body=init.body?JSON.parse(init.body):null;
  if(path==='rpc/autoresponder_enqueue_rule'){enqueued.push(body);return null;}
  if(path==='rpc/autoresponder_rule_context')return [{attempts:0,recent_count:0,duplicate:false}];
  if(path==='rpc/autoresponder_claim_job'){if(job?.state!=='pending')return [];job.state='sending';return [job];}
  if(path.startsWith('allegro_autoresponder_settings?'))return init.method==='PATCH'?[]:[{owner_id:s.owner_id}];
  assert.ok(path.startsWith('allegro_autoresponder_jobs?'));
  if(init.method==='PATCH'){Object.assign(job,body);return [job];}
  return job?.state==='pending'?[job]:[];
 };
 const p={sellerId:'123',call:async(path,init={})=>{
  calls.push({path,init});const isIssue=path.startsWith('/sale/issues');
  if(channel!=='message'&&s.include_discussions)assert.equal(new Headers(init.headers).get('Accept'),beta);
  if(init.method==='POST'){
   const b=JSON.parse(init.body);assert.deepEqual(b,channel==='discussion'?{text:autoBody(s.template),type:'REGULAR',attachments:[]}:{text:autoBody(s.template)});
   assert.equal(path,channel==='discussion'?`/sale/issues/${issueId}/message`:`/messaging/threads/${t.id}/messages`);
   if(options.timeout)throw Error('Unknown outcome');return {id:'reply-1',status:'VERIFYING'};
  }
  if(path.startsWith('/sale/issues?'))return {issues:options.discover?[{id:issueId,type:'DISPUTE',currentState:{status:'DISPUTE_ONGOING',chatActive:true},chat:{lastMessage:{createdAt:iso(now-700000)}}}]:[]};
  if(path.startsWith('/messaging/threads?'))return {threads:options.discover?[{id:t.id,type:channel==='problem'?'POST_PURCHASE_ISSUE':'COMMON',status:'OPEN',lastMessageDateTime:iso(now-700000)}]:[],nextPage:null};
  if(path===`/sale/issues/${issueId}`)return {id:issueId,type:options.claim?'CLAIM':'DISPUTE',currentState:{status:options.closed?'DISPUTE_CLOSED':options.unresolved?'DISPUTE_UNRESOLVED':'DISPUTE_ONGOING',chatActive:!options.closed}};
  if(path===`/messaging/threads/${t.id}`)return {id:t.id,type:options.common?'COMMON':'POST_PURCHASE_ISSUE',status:options.closed?'CLOSED':'OPEN'};
  const role=options.humanOnFinal&&++messageReads>1?'SELLER':options.role||'BUYER';
  const m={id:'buyer-1',createdAt:iso(options.old?now-7200000:now-700000),text:'PRIVATE CUSTOMER CONTENT',author:channel==='message'?{isInterlocutor:role==='BUYER'}:{role},type:options.system?'SYSTEM':options.messageType||'MESSAGE_CENTER',status:options.status||'DELIVERED'};
  return isIssue?{chat:[m]}:{messages:[m]};
 }};
 return {s,p,job,calls,enqueued,t,db,run:()=>processAutoresponder(db,s,p,now)};
}
for(const channel of ['message','problem','discussion']){
 const f=fixture(channel);await f.run();assert.equal(f.job.state,'sent');assert.equal(f.calls.filter(c=>c.init.method==='POST').length,1);
 for(const options of [{role:'SELLER'},{role:'ADMIN'},{role:'SYSTEM'},{old:true},{humanOnFinal:true},...(channel==='message'?[{system:true}]:channel==='discussion'?[{closed:true},{claim:true}]:[{closed:true},{common:true},{system:true}])]){
  const f=fixture(channel,options);await f.run();assert.equal(f.job.state,'skipped',`${channel}: ${JSON.stringify(options)}`);assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);
 }
 const discovering=fixture(channel,{discover:true});await discovering.run();assert.equal(discovering.enqueued.length,1);assert.equal(discovering.enqueued[0].p_channel,channel);assert.equal(discovering.enqueued[0].p_thread,discovering.t.key);assert.ok(!JSON.stringify(discovering.enqueued).includes('PRIVATE CUSTOMER CONTENT'));
 const timeout=fixture(channel,{timeout:true});await timeout.run();assert.equal(timeout.job.state,'uncertain');await timeout.run();assert.equal(timeout.calls.filter(c=>c.init.method==='POST').length,1);
}
const off=fixture('discussion');off.s.include_discussions=false;await off.run();assert.equal(off.job.state,'skipped');assert.equal(off.calls.filter(c=>c.path.startsWith('/sale/issues')).length,0);
for(const channel of ['message','problem'])for(const messageType of ['ASK_QUESTION','MAIL','MESSAGE_CENTER']){
 const discovered=fixture(channel,{discover:true,messageType});await discovered.run();assert.equal(discovered.enqueued.length,1,`${channel}: delivered ${messageType} buyer message is queued`);
 const message=(await readConversation(discovered.p,discovered.t))[0];assert.equal(message.actor,'buyer');assert.equal(message.eligible,true);assert.equal(message.messageType,messageType);assert.equal(message.deliveryStatus,'DELIVERED');
 const sending=fixture(channel,{messageType});await sending.run();assert.equal(sending.job.state,'sent',`${channel}: ${messageType} reaches text-only send`);
 for(const denied of [{role:'SELLER'},{role:'SYSTEM'},{system:true},{status:'VERIFYING'},{status:'DISMISSED'},{status:'UNKNOWN'}]){
  const blocked=fixture(channel,{messageType,...denied});await blocked.run();assert.equal(blocked.job.state,'skipped');assert.equal(blocked.calls.filter(c=>c.init.method==='POST').length,0);
 }
}
const unknownType=fixture('message',{discover:true,messageType:'NEW_UNVERIFIED_TYPE'});await unknownType.run();assert.equal(unknownType.enqueued.length,0,'Unknown message types remain ineligible');
const unresolved=fixture('discussion',{unresolved:true});await unresolved.run();assert.equal(unresolved.job.state,'sent','An unresolved dispute with active chat can still receive a text reply');
const reads=[];let page=0;
const paged={sellerId:'123',call:async(path,init)=>{reads.push(path);assert.equal(new Headers(init.headers).get('Accept'),beta);return {threads:[],nextPage:++page===1?'a+/==':null};}};
const first=await scanConversations(paged,base,'problem',now-3600000);assert.equal(first.cursor.problem_page,'a+/==');
await scanConversations(paged,{...base,problem_page:first.cursor.problem_page},'problem',now-3600000);assert.ok(reads[1].includes('page.id=a%2B%2F%3D%3D'));
const archiveReads=[];
const archiveProvider={sellerId:'123',call:async path=>{
 archiveReads.push(path);const offset=new URL('https://fixture.test'+path).searchParams.get('offset');
 return {threads:offset==='0'?[{id:'brand-new',lastMessageDateTime:iso(now-1000)}]:Array.from({length:20},(_,i)=>({id:`archive-${i}`,lastMessageDateTime:iso(now-7200000)}))};
}};
const archiveScan=await scanConversations(archiveProvider,{...base,scan_offset:600},'message',now-3600000);
assert.deepEqual(archiveScan.targets.map(t=>t.id),['brand-new'],'New first-page messages are discovered during archive traversal, without duplicates');
assert.equal(archiveScan.cursor.scan_offset,620,'Archive cursor still progresses');assert.equal(archiveReads.length,2,'At most two bounded pages per ordinary-message scan');
const headScan=await scanConversations(archiveProvider,{...base,scan_offset:0},'message',now-3600000);assert.equal(archiveReads.length,3,'First page is fetched only once when cursor is zero');assert.deepEqual(headScan.targets.map(t=>t.id),['brand-new']);
const deep=fixture('message',{discover:true});deep.s.scan_offset=600;await deep.run();assert.equal(deep.enqueued.length,1,'Head/archive overlap only enqueues once');assert.ok(deep.calls.some(c=>c.path==='/messaging/threads?limit=20&offset=0'));
for(const key of ['../status','issue:bad-id','issue:00000000-0000-4000-8000-000000000001/status'])assert.throws(()=>target('discussion',key),/identyfikator/);
const malformed=fixture('discussion',{role:null});await assert.rejects(readConversation({sellerId:'123',call:async(path)=>path.endsWith('/chat?limit=20&offset=0')?{chat:[{id:'m',createdAt:iso(now),author:{}}]}:{id:issueId,type:'DISPUTE',currentState:{status:'DISPUTE_ONGOING',chatActive:true}}},malformed.t),/autora/);
console.log('Autoresponder channels: ordinary messages, open purchase problems and active disputes, strict REGULAR/text-only sends, closed/claim/admin/own/history guards, explicit channel opt-in, pagination and uncertain-send suppression passed.');
