import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import net from 'node:net';
const root=fileURLToPath(new URL('../',import.meta.url));
const bin=process.env.POSTGRES_BIN || path.resolve(root,'../work/database-tools/postgresql-17/pgsql/bin');
const dir=await mkdtemp(path.join(os.tmpdir(),'wystawiacz-local-ai-db-'));
const exe=name=>path.join(bin,name+(process.platform==='win32'?'.exe':''));
function run(name,args){const result=spawnSync(exe(name),args,{encoding:'utf8',windowsHide:true,timeout:60000});if(result.status!==0)throw Error(`${name}: ${result.stderr||result.stdout||result.error}`);return result.stdout;}
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
let started=false;
try {
  run('initdb',['-D',dir,'--no-locale','--encoding=UTF8','--auth=trust','--username=postgres']);
  run('pg_ctl',['-D',dir,'-l',path.join(dir,'server.log'),'-o',`-h 127.0.0.1 -p ${port} -F`,'-w','start']);started=true;
  const args=['-X','-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'];
  run('psql',[...args,'-c','create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key); create table public.customer_accounts(owner_id uuid primary key references auth.users(id), suspended boolean not null default false);']);
  run('psql',[...args,'-f',path.join(root,'supabase/034_local_photo_ai.sql')]);
  run('psql',[...args,'-f',path.join(root,'supabase/034_local_photo_ai.sql')]);
  console.log(run('psql',[...args,'-f',path.join(root,'scripts/test-local-photo-ai-sql.sql')]));
  run('psql',[...args,'-f',path.join(root,'supabase/035_local_photo_parallel.sql')]);
  run('psql',[...args,'-f',path.join(root,'supabase/035_local_photo_parallel.sql')]);
  console.log(run('psql',[...args,'-f',path.join(root,'scripts/test-local-photo-parallel-sql.sql')]));
  run('psql',[...args,'-f',path.join(root,'supabase/036_local_listing_trial.sql')]);
  run('psql',[...args,'-f',path.join(root,'supabase/036_local_listing_trial.sql')]);
  console.log(run('psql',[...args,'-f',path.join(root,'scripts/test-local-listing-trial-sql.sql')]));
} finally { if(started)run('pg_ctl',['-D',dir,'-m','immediate','-w','stop']); }
