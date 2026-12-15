import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE).href),db=new PGlite(),owner=crypto.randomUUID(),other=crypto.randomUUID();
try{
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create table public.customer_accounts(owner_id uuid primary key,suspended boolean not null default false)');
 await db.query('insert into customer_accounts(owner_id) values($1),($2)',[owner,other]);
 await db.exec(await readFile(new URL('../supabase/031_allegro_autoresponder.sql',import.meta.url),'utf8'));
 await db.query("select autoresponder_configure($1,'123',true,'Original template',10)",[owner]);
 const original=(await db.query('select * from allegro_autoresponder_settings')).rows[0];
 await db.query("insert into allegro_autoresponder_jobs(owner_id,seller_id,epoch,thread_id,source_message_id,due_at,body,state) values($1,'123',$2,'old-thread','old-msg',now(),'Original reply','sent')",[owner,original.epoch]);
 const sql=await readFile(new URL('../supabase/032_autoresponder_channels.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 let s=(await db.query('select * from allegro_autoresponder_settings')).rows[0];assert.equal(s.template,'Original template');assert.equal(s.include_discussions,false);assert.equal(s.epoch,original.epoch);
 assert.equal((await db.query('select * from allegro_autoresponder_jobs')).rows[0].body,'Original reply');
 await db.exec('set role service_role');
 await db.query("select autoresponder_configure_channels($1,'123',true,'Acknowledgement',10,true)",[owner]);
 s=(await db.query('select * from autoresponder_claim_owner()')).rows[0];assert.equal(s.include_discussions,true);
 const enqueue=(thread='thread-1',source='buyer-1',channel='message',who=owner,epoch=s.epoch)=>db.query("select autoresponder_enqueue($1,$2,$3,$4,$5,$6,now()-interval '1 minute','Acknowledgement')",[who,epoch,s.lease,channel,thread,source]);
 const jobs=async(thread='thread-1')=>(await db.query('select * from allegro_autoresponder_jobs where thread_id=$1 order by created_at,id',[thread])).rows;
 await enqueue('thread-1','buyer-1','message',other);await enqueue('thread-1','buyer-1','message',owner,crypto.randomUUID());assert.equal((await jobs()).length,0);
 await enqueue();await enqueue();await enqueue('thread-1','buyer-2');assert.equal((await jobs()).length,1,'One pending reply per conversation');
 const job=(await jobs())[0],claim=()=>db.query('select * from autoresponder_claim_job($1,$2,$3,$4)',[owner,s.epoch,s.lease,job.id]);
 assert.equal((await claim()).rows.length,1);assert.equal((await claim()).rows.length,0);
 await enqueue('thread-1','buyer-2');assert.equal((await jobs()).length,1,'In-flight blocks subsequent sends');
 await db.query("update allegro_autoresponder_jobs set state='sent' where id=$1",[job.id]);
 await enqueue();assert.equal((await jobs()).length,1,'Same source never replayed');await enqueue('thread-1','buyer-2');assert.equal((await jobs()).length,2,'Later buyer question allowed');
 await db.query("update allegro_autoresponder_jobs set state='uncertain' where thread_id='thread-1' and state='pending'");await enqueue('thread-1','buyer-3');assert.equal((await jobs()).length,2,'Uncertain result blocks thread');
 await enqueue('problem:p1','buyer-p','problem');assert.equal((await jobs('problem:p1')).length,1);
 await enqueue(`issue:${crypto.randomUUID()}`,'buyer-d','discussion');
 await db.query('update allegro_autoresponder_settings set include_discussions=false where owner_id=$1',[owner]);
 const problem=(await jobs('problem:p1'))[0];assert.equal((await db.query('select * from autoresponder_claim_job($1,$2,$3,$4)',[owner,s.epoch,s.lease,problem.id])).rows.length,0);
 await enqueue('problem:p2','buyer-p2','problem');assert.equal((await jobs('problem:p2')).length,0);
 for(let i=0;i<5;i++){await enqueue('loop',`msg-${i}`);await db.query("update allegro_autoresponder_jobs set state='sent' where thread_id='loop' and state='pending'");}
 await enqueue('loop','msg-6');assert.equal((await jobs('loop')).length,5,'Bounded bot-to-bot loop');
 for(const role of ['anon','authenticated']){
  await db.exec(`reset role;set role ${role}`);
  await assert.rejects(enqueue(),/permission denied/);
  await assert.rejects(db.query("select autoresponder_configure_channels($1,'123',true,'Test',10,true)",[owner]),/permission denied/);
 }
 console.log('Autoresponder channel SQL: rerunnable non-destructive upgrade, opt-in defaults, owner/epoch/lease isolation, per-source deduplication, conversation locks, uncertain-send guard, five-reply loop cap and RPC access controls passed.');
}finally{await db.close();}
