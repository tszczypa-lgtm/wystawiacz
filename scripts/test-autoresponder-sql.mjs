import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE).href),db=new PGlite();
const owner=crypto.randomUUID(),other=crypto.randomUUID();
try{
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create table public.customer_accounts(owner_id uuid primary key,suspended boolean not null default false)');
 await db.query('insert into customer_accounts(owner_id) values($1),($2)',[owner,other]);
 const sql=await readFile(new URL('../supabase/031_allegro_autoresponder.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 const configure=(enabled=true,id=owner,seller='123')=>db.query('select autoresponder_configure($1,$2,$3,$4,$5)',[id,seller,enabled,'Acknowledgement',10]);
 await db.exec('set role service_role');await configure();
 await assert.rejects(configure(true,other),/unique constraint/);
 const {rows:[s]}=await db.query('select * from autoresponder_claim_owner()');assert.equal(s.owner_id,owner);assert.ok(s.lease);
 assert.equal((await db.query('select * from autoresponder_claim_owner()')).rows.length,0,'Live lease prevents overlapping workers');
 const {rows:[job]}=await db.query("insert into allegro_autoresponder_jobs(owner_id,seller_id,epoch,thread_id,source_message_id,due_at,body) values($1,'123',$2,'thread1','msg1',now()-interval '1 minute','Acknowledgement') returning *",[owner,s.epoch]);
 const claim=(jobId=job.id,epoch=s.epoch,id=owner)=>db.query('select * from autoresponder_claim_job($1,$2,$3,$4)',[id,epoch,s.lease,jobId]);
 assert.equal((await claim(job.id,crypto.randomUUID())).rows.length,0);assert.equal((await claim(job.id,s.epoch,other)).rows.length,0);
 assert.equal((await claim()).rows.length,1);assert.equal((await claim()).rows.length,0,'Sending committed exactly once');
 await assert.rejects(db.query("insert into allegro_autoresponder_jobs(owner_id,seller_id,epoch,thread_id,source_message_id,due_at,body) values($1,'123',$2,'thread1','msg2',now(),'Acknowledgement')",[owner,s.epoch]),/unique constraint/);
 const {rows:[future]}=await db.query("insert into allegro_autoresponder_jobs(owner_id,seller_id,epoch,thread_id,source_message_id,due_at,body) values($1,'123',$2,'thread2','msg2',now()+interval '10 minutes','Acknowledgement') returning *",[owner,s.epoch]);
 assert.equal((await claim(future.id)).rows.length,0,'Not before delay');
 await configure(false);assert.equal((await claim(future.id)).rows.length,0);
 assert.equal((await db.query('select state from allegro_autoresponder_jobs where id=$1',[future.id])).rows[0].state,'skipped');
 await configure();const current=(await db.query('select * from allegro_autoresponder_settings')).rows[0];assert.notEqual(current.epoch,s.epoch);
 await db.exec('reset role');await db.query('update customer_accounts set suspended=true where owner_id=$1',[owner]);await db.exec('set role service_role');
 await configure(false);await assert.rejects(configure(),/Forbidden/);
 for(const role of ['anon','authenticated']){
  await db.exec(`reset role;set role ${role}`);
  await assert.rejects(db.query('select * from allegro_autoresponder_settings'),/permission denied/);
  await assert.rejects(db.query('select * from allegro_autoresponder_jobs'),/permission denied/);
  await assert.rejects(configure(),/permission denied/);
  await assert.rejects(db.query('select * from autoresponder_claim_owner()'),/permission denied/);
 }
 console.log('Autoresponder SQL: rerunnable migration, seller uniqueness, leases, due-time/epoch/owner checks, one-time send claim, disabling suspended account and denied direct browser access passed.');
}finally{await db.close();}
