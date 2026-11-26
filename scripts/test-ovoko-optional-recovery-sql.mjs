import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE).href),db=new PGlite();
const owner='00000000-0000-4000-8000-000000000001',account='a'.repeat(64),hash='b'.repeat(64);
try{
 await db.exec("create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;create table allegro_connections(owner_id uuid,sealed text);create table ovoko_connections(owner_id uuid,sealed text)");
 await db.query("insert into auth.users values($1)",[owner]);await db.query("insert into allegro_connections values($1,'a')",[owner]);await db.query("insert into ovoko_connections values($1,'o')",[owner]);
 for(const file of ['012_ovoko_single_publications.sql','013_ovoko_vehicle_creations.sql','025_independent_vehicle_recovery.sql','029_optional_recovery_dependencies.sql','029_optional_recovery_dependencies.sql'])await db.exec(await readFile(new URL('../supabase/'+file,import.meta.url),'utf8'));
 await db.exec('grant usage on schema public to service_role;grant select on allegro_connections,ovoko_connections to service_role;grant delete on ovoko_single_publications to service_role');
 const snapshot=async()=> (await db.query('select to_jsonb(j) as row from ovoko_single_publications j')).rows[0]?.row;
 const seed=async()=>{await db.query("insert into ovoko_single_publications(owner_id,ovoko_account,allegro_seller_id,allegro_offer_id,request_hash,state,updated_at) values($1,$2,'555','10',$3,'uncertain',now()-interval '1 hour')",[owner,account,hash]);return snapshot();};
 const release=(row,id=crypto.randomUUID(),sealed='a')=>db.query("select * from release_stale_ovoko_attempt($1,$2,'part',$3,'555','10',null,null,$4,null,'Potwierdzono brak w Ovoko',$5,'o')",[owner,id,account,row,sealed]);
 let row=await seed();
 await assert.rejects(release(row,crypto.randomUUID(),'changed'),/connection changed/);
 await assert.rejects(release({...row,request_hash:'changed'}),/operation changed/);
 await db.exec('set role service_role');const id=crypto.randomUUID();assert.equal((await release(row,id)).rows[0].action,'released');assert.equal((await release(row,id)).rows[0].id,id);await db.exec('reset role');
 assert.equal(await snapshot(),undefined,'Core-only schema releases absent part without optional tables');
 row=await seed();await db.exec("create table sales_sync(owner_id uuid,seller_id text,ovoko_account text,lease_until timestamptz);insert into sales_sync values(gen_random_uuid(),'555','"+account+"',now()+interval '1 minute')");
 await assert.rejects(release(row),/synchronization check in progress/);await db.exec('drop table sales_sync');
 await db.exec("create table inventory_link_recovery(offer_id text,seller_id text,ovoko_account text,state text,expires_at timestamptz);insert into inventory_link_recovery values('10','555','"+account+"','prepared',now()+interval '1 minute')");
 await assert.rejects(release(row),/link recovery pending/);await db.exec('drop table inventory_link_recovery');
 await db.exec("create table sales_sync_actions(seller_id text,offer_id text,state text);insert into sales_sync_actions values('555','10','uncertain')");await assert.rejects(release(row),/pending sale action/);await db.exec("update sales_sync_actions set offer_id='11'");
 await db.query("update ovoko_single_publications set updated_at=now()");row=await snapshot();await assert.rejects(release(row),/operation too recent/);
 await db.query("update ovoko_single_publications set updated_at=now()-interval '1 hour'");row=await snapshot();
 for(const role of ['anon','authenticated']){await db.exec(`set role ${role}`);await assert.rejects(release(row),/permission denied/);await db.exec('reset role');}
 await db.exec("create table inventory_operations(offer_id text,seller_id text,ovoko_account text,state text,expires_at timestamptz,kind text,closed boolean);insert into inventory_operations values('10','555','"+account+"','settled',now()-interval '1 hour','reserve',false)");
 await assert.rejects(release(row),/pending sale action/,'An expired but unclosed reservation cannot be republished');
 await db.exec("update inventory_operations set closed=true");
 await db.exec("create table ovoko_stock_groups(offer_id text,seller_id text,ovoko_account text);insert into ovoko_stock_groups values('10','555','"+account+"')");await assert.rejects(release(row),/pending sale action/,'The single-part release must not alter a stock group');await db.exec('drop table ovoko_stock_groups');
 await release(row);assert.equal((await db.query('select * from ovoko_manual_overrides')).rows.length,2);
 console.log('Optional recovery SQL passed: missing modules, rerun, role isolation, stale CAS, freshness, idempotence, active lease, pending recovery and pending sale guards. Local database only.');
}finally{await db.close();}
