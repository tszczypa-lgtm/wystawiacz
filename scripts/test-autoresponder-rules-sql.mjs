import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
const built=await build({entryPoints:['lib/allegro-autoresponder-rules.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {legacyAutoRules}=await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`);
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE).href),db=new PGlite(),owner=crypto.randomUUID(),other=crypto.randomUUID(),hash='a'.repeat(64),nextHash='b'.repeat(64);
const sql=await readFile(new URL('../supabase/033_autoresponder_rules.sql',import.meta.url),'utf8');
try{
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create table public.customer_accounts(owner_id uuid primary key,suspended boolean not null default false)');await db.query('insert into customer_accounts(owner_id) values($1),($2)',[owner,other]);
 for(const name of ['031_allegro_autoresponder.sql','032_autoresponder_channels.sql'])await db.exec(await readFile(new URL(`../supabase/${name}`,import.meta.url),'utf8'));
 await db.query("select autoresponder_configure_channels($1,'123',true,'KEEP ORIGINAL',10,true)",[owner]);
 const original=(await db.query('select * from allegro_autoresponder_settings')).rows[0];
 await db.query("insert into allegro_autoresponder_jobs(owner_id,seller_id,epoch,thread_id,source_message_id,due_at,body,state) values($1,'123',$2,'history','old-msg',now(),'KEEP HISTORY','sent')",[owner,original.epoch]);
 await db.exec(sql);await db.exec(sql);
 let saved=(await db.query('select * from allegro_autoresponder_settings')).rows[0];assert.equal(saved.epoch,original.epoch);assert.equal(saved.rules.discussion.firstText,'KEEP ORIGINAL');assert.equal(saved.rules.problem.enabled,true);assert.equal(saved.rules.claim.enabled,false);assert.equal((await db.query('select body from allegro_autoresponder_jobs')).rows[0].body,'KEEP HISTORY');
 const rules=legacyAutoRules(null);rules.message.enabled=true;rules.message.firstText='FIRST';rules.message.nextText='NEXT';rules.message.firstDelay=5;rules.message.nextDelay=15;rules.message.maxReplies=2;
 const configure=()=>db.query("select autoresponder_configure_rules($1,'123',true,$2)",[owner,rules]);
 await db.exec('set role service_role');await configure();
 saved=(await db.query('select * from allegro_autoresponder_settings')).rows[0];await db.exec('reset role');await db.exec(sql);await db.exec('set role service_role');assert.deepEqual((await db.query('select rules from allegro_autoresponder_settings')).rows[0].rules,saved.rules,'Rerun preserves customized rules');
 await db.query("update allegro_autoresponder_settings set armed_at=now()-interval '2 hours',lease=null,lease_until=null,next_check_at=now() where owner_id=$1",[owner]);
 let s=(await db.query('select * from autoresponder_claim_owner()')).rows[0];
 const queue=(source='m1',digest=hash,body='FIRST',thread='thread',channel='message',kind='buyer',who=owner,epoch=s.epoch)=>db.query("select autoresponder_enqueue_rule($1,$2,$3,$4,$5,$6,now()-interval '20 minutes',$7,$8,$9)",[who,epoch,s.lease,channel,thread,source,digest,kind,`Automatyczne potwierdzenie odbioru.\n${body}`]);
 const jobs=async(thread='thread')=>(await db.query('select * from allegro_autoresponder_jobs where thread_id=$1 order by created_at,id',[thread])).rows;
 await queue('m1',hash,'FIRST','thread','message','buyer',other);await queue('m1',hash,'FIRST','thread','message','buyer',owner,crypto.randomUUID());assert.equal((await jobs()).length,0);
 await queue();await queue();let j=(await jobs())[0];assert.equal((await jobs()).length,1);assert.equal(j.reply_number,1);assert.equal(j.content_hash,hash);assert.equal(new Date(j.due_at)-new Date(j.received_at),5*60000);
 assert.equal((await db.query('select * from autoresponder_claim_job($1,$2,$3,$4)',[owner,s.epoch,s.lease,j.id])).rows.length,1);
 await db.query("update allegro_autoresponder_jobs set state='sent' where id=$1",[j.id]);
 await queue('m2',hash,'NEXT');assert.equal((await jobs()).length,1,'Duplicate content suppressed');
 await queue('m2',nextHash,'NEXT');j=(await jobs()).find(j=>j.source_message_id==='m2');assert.equal(j.reply_number,2);assert.equal(new Date(j.due_at)-new Date(j.received_at),15*60000);
 await db.query("update allegro_autoresponder_jobs set state='sent' where id=$1",[j.id]);await queue('m3','c'.repeat(64),'NEXT');assert.equal((await jobs()).length,2,'Configured limit enforced transactionally');
 await assert.rejects(queue('admin1',hash,'FIRST','admin-thread','message','admin'),/Invalid actor/);
 await queue('c1',hash,'FIRST',`claim:${crypto.randomUUID()}`,'claim');assert.equal((await db.query("select * from allegro_autoresponder_jobs where channel='claim'")).rows.length,0,'Claims remain opt-in');
 for(const bad of [{...rules,message:{...rules.message,maxReplies:99}},{...rules,message:{...rules.message,schedule:{mode:'selected',week:rules.message.schedule.week.map(d=>({...d,enabled:false}))}}}])await assert.rejects(db.query("select autoresponder_configure_rules($1,'123',true,$2)",[owner,bad]));
 for(const role of ['anon','authenticated']){await db.exec(`reset role;set role ${role}`);await assert.rejects(configure(),/permission denied/);await assert.rejects(queue(),/permission denied/);await assert.rejects(db.query('select * from autoresponder_rule_context($1,$2,$3,$4,$5)',[owner,s.epoch,s.lease,'thread',hash]),/permission denied/);}
 console.log('Autoresponder rule SQL: rerunnable lossless migration, independent saved policies, configured delays/texts/limits, duplicate hashes, owner/epoch/lease isolation, claim opt-in, validation and denied client RPC access passed.');
}finally{await db.close();}
