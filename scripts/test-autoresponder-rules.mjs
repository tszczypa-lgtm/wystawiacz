import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({stdin:{contents:'export * from "./lib/allegro-autoresponder-rules";export * from "./lib/allegro-autoresponder";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm'});
const {legacyAutoRules,parseAutoRules,scheduleAllows,selectAutoMessage,autoContentHash,processAutoresponder,autoBody}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const now=Date.parse('2026-12-14T11:00:00Z'),iso=ms=>new Date(ms).toISOString(),rules=legacyAutoRules(null);rules.message.enabled=true;
rules.message.firstText='FIRST MESSAGE';rules.message.nextText='NEXT MESSAGE';rules.discussion.firstText='FIRST DISCUSSION';rules.discussion.nextText='NEXT DISCUSSION';
assert.equal(parseAutoRules(rules).discussion.firstText,'FIRST DISCUSSION');
for(const patch of [{firstDelay:0},{nextDelay:481},{maxAge:1},{maxReplies:21},{firstText:''},{replyAdmin:true}])assert.throws(()=>parseAutoRules({...rules,message:{...rules.message,...patch}}));
let r=structuredClone(rules.message);r.schedule.mode='selected';
assert.equal(scheduleAllows(r,Date.parse('2026-12-14T07:00Z')),true);assert.equal(scheduleAllows(r,Date.parse('2026-12-14T15:00Z')),false);
assert.equal(scheduleAllows(r,Date.parse('2026-06-15T06:00Z')),true);assert.equal(scheduleAllows(r,Date.parse('2026-06-15T14:00Z')),false);
r.schedule.mode='outside';assert.equal(scheduleAllows(r,Date.parse('2026-12-14T07:00Z')),false);assert.equal(scheduleAllows(r,Date.parse('2026-12-13T10:00Z')),true);
r.schedule.mode='selected';r.schedule.week=r.schedule.week.map((d,i)=>({...d,enabled:i===0,from:'22:00',to:'02:00'}));
assert.equal(scheduleAllows(r,Date.parse('2026-12-14T21:00Z')),true);assert.equal(scheduleAllows(r,Date.parse('2026-12-15T00:59Z')),true);assert.equal(scheduleAllows(r,Date.parse('2026-12-15T01:00Z')),false);
r.schedule.week=r.schedule.week.map((d,i)=>({...d,enabled:i===6,from:'01:00',to:'04:00'}));assert.equal(scheduleAllows(r,Date.parse('2026-03-29T00:30Z')),true);assert.equal(scheduleAllows(r,Date.parse('2026-03-29T01:30Z')),true);
const msg=(actor='buyer',age=20)=>({id:`msg-${actor}`,createdAt:iso(now-age*60000),buyer:actor==='buyer',actor,eligible:actor!=='system',text:'PRIVATE CUSTOMER CONTENT'});
const rule=rules.message,armed=now-3600000;
assert.equal(selectAutoMessage([msg('seller',1),msg()],rule,'message',armed,now),null);
assert.equal(selectAutoMessage([msg('seller',1),msg()],{...rule,skipSeller:false},'message',armed,now).actor,'buyer');
assert.equal(selectAutoMessage([msg('admin',1),msg()],rule,'discussion',armed,now),null);
assert.equal(selectAutoMessage([msg('admin',1),msg()],{...rule,replyAdmin:true},'discussion',armed,now).actor,'admin');
assert.equal(selectAutoMessage([msg('system',1),msg()],rule,'problem',armed,now).actor,'buyer');
assert.equal(selectAutoMessage([msg('buyer',121)],rule,'message',now-7200000,now),null);
assert.equal(await autoContentHash({...msg(),text:'  WITAM\n PANSTWA '}),await autoContentHash({...msg(),text:'Witam Panstwa'}));
assert.equal(await autoContentHash({...msg(),text:''}),null);
function fixture(channel='message',options={}){
 let reads=0;
 const prefs=structuredClone(rules);for(const key of Object.keys(prefs))prefs[key].enabled=key===channel;
 const id=channel==='claim'?crypto.randomUUID():'thread-1',thread=channel==='claim'?`claim:${id}`:id;
 prefs[channel].firstText=`FIRST ${channel}`;prefs[channel].nextText=`NEXT ${channel}`;prefs[channel].firstDelay=5;prefs[channel].nextDelay=15;
 if(options.quiet){prefs[channel].schedule.mode='selected';prefs[channel].schedule.week.forEach(d=>d.enabled=false);prefs[channel].schedule.week[0]={enabled:true,from:'22:00',to:'23:00'};}
 const s={owner_id:crypto.randomUUID(),seller_id:'123',enabled:true,template:'legacy',delay_minutes:10,epoch:crypto.randomUUID(),armed_at:iso(armed),lease:crypto.randomUUID(),lease_until:iso(Date.now()+120000),scan_offset:0,issue_offset:0,claim_offset:0,problem_page:null,scan_channel:channel==='claim'?3:0,include_discussions:channel==='claim',rules:prefs};
 const calls=[],enqueued=[],job=options.due?{id:crypto.randomUUID(),channel,thread_id:thread,source_message_id:'buyer-1',epoch:s.epoch,body:autoBody(`FIRST ${channel}`),state:'pending'}:null;
 const db=async(path,init={})=>{
  const b=init.body?JSON.parse(init.body):null;
  if(path==='rpc/autoresponder_rule_context')return [{attempts:options.repeat?1:0,recent_count:options.limit?20:options.repeat?1:0,duplicate:options.duplicate===true}];
  if(path==='rpc/autoresponder_enqueue_rule'){enqueued.push(b);return null;}
  if(path==='rpc/autoresponder_claim_job'){job.state='sending';return [job];}
  if(path.startsWith('allegro_autoresponder_settings?'))return init.method==='PATCH'?[]:[{owner_id:s.owner_id}];
  assert.ok(path.startsWith('allegro_autoresponder_jobs?'));if(init.method==='PATCH'){Object.assign(job,b);return [job];}return job?[job]:[];
 };
 const provider={sellerId:'123',call:async(path,init={})=>{
  calls.push({path,init});if(init.method==='POST'){if(channel==='claim')assert.deepEqual(JSON.parse(init.body),{text:autoBody('FIRST claim'),type:'REGULAR',attachments:[]});return {id:'reply-1'};}
  if(path.startsWith('/sale/issues?'))return {issues:[{id,type:'CLAIM',currentState:{status:'CLAIM_SUBMITTED',chatActive:true},chat:{lastMessage:{createdAt:iso(now-20*60000)}}}]};
  if(path.startsWith('/messaging/threads?'))return {threads:[{id,lastMessageDateTime:iso(now-20*60000)}]};
  if(path===`/sale/issues/${id}`)return {id,type:'CLAIM',currentState:{status:'CLAIM_SUBMITTED',chatActive:true}};
  if(++reads===2)options.onFinal?.();
  const m={id:'buyer-1',createdAt:iso(now-20*60000),text:'PRIVATE CUSTOMER CONTENT',author:channel==='claim'?{role:'BUYER'}:{isInterlocutor:true},status:'DELIVERED',type:'MESSAGE_CENTER'};
  return channel==='claim'?{chat:[m]}:{messages:[m]};
 }};
 return {s,job,calls,enqueued,run:()=>processAutoresponder(db,s,provider,now)};
}
for(const channel of ['message','claim'])for(const repeat of [false,true]){const f=fixture(channel,{repeat});await f.run();assert.equal(f.enqueued[0].p_body,autoBody(`${repeat?'NEXT':'FIRST'} ${channel}`));assert.match(f.enqueued[0].p_hash,/^[0-9a-f]{64}$/);assert.ok(!JSON.stringify(f.enqueued).includes('PRIVATE CUSTOMER CONTENT'));}
for(const options of [{duplicate:true},{limit:true}]){const f=fixture('message',{...options,due:true});await f.run();assert.equal(f.job.state,'skipped');assert.equal(f.calls.filter(c=>c.init.method==='POST').length,0);}
const quiet=fixture('message',{due:true,quiet:true});await quiet.run();assert.equal(quiet.job.state,'pending');assert.equal(quiet.job.reason,'outside_schedule');assert.equal(quiet.calls.filter(c=>c.init.method==='POST').length,0);
const realNow=Date.now,baseline=realNow();let elapsed=0;
try{Date.now=()=>baseline+elapsed;const closing=fixture('message',{due:true,onFinal:()=>{elapsed=120000;}});closing.s.rules.message.schedule.mode='selected';closing.s.rules.message.schedule.week[0]={enabled:true,from:'12:00',to:'12:01'};await closing.run();assert.equal(closing.job.state,'pending');assert.equal(closing.job.reason,'outside_schedule');assert.equal(closing.calls.filter(c=>c.init.method==='POST').length,0,'No send after a slow read crosses closing time');}finally{Date.now=realNow;}
const claim=fixture('claim',{due:true});await claim.run();assert.equal(claim.job.state,'sent');assert.equal(claim.calls.filter(c=>c.init.method==='POST').length,1);
console.log('Autoresponder rules: independent templates/delays, strict input validation, Warsaw winter/summer/DST/overnight schedules, seller/admin rules, duplicate hashing, stale-message/limit guards and text-only claim acknowledgements passed.');
