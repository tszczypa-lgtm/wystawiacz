import assert from "node:assert/strict";
import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
import ts from "typescript";
const root=fileURLToPath(new URL("../",import.meta.url)),native=createRequire(import.meta.url),cache=new Map();
function load(file){if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);const source=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;new Function("require","module","exports",source)(name=>name.startsWith(".")?load(path.resolve(path.dirname(file),name+".ts")):native(name),module,module.exports);return module.exports;}
const {handleCaptureApi}=load(path.join(root,"lib/mobile-capture-api.ts")),model=load(path.join(root,"lib/mobile-capture.ts")),{captureZip,capturePhotoBatches}=load(path.join(root,"lib/mobile-capture-client.ts"));
const original=globalThis.fetch,rows=new Map(),storage=new Map(),calls=[];let user=1,suspended=false,databaseFailure="";
const owner=()=>`00000000-0000-0000-0000-${String(user).padStart(12,"0")}`;
const env={SUPABASE_SERVICE_ROLE_KEY:"server-only"};
const req=(path,method="GET",body,origin=true,mime="application/json")=>new Request("https://capture.test/api/capture/"+path,{method,headers:{Authorization:"Bearer session",...(origin?{Origin:"https://capture.test"}:{}),"Content-Type":mime},body});
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);if(url.pathname==="/auth/v1/user")return Response.json({id:owner(),email_confirmed_at:new Date().toISOString()});
 if(url.pathname.includes("customer_accounts"))return Response.json([{owner_id:owner(),suspended,company:{},access_mode:"standard"}]);
 if(url.pathname.includes("account_admins"))return Response.json([]);
 calls.push({url,options});
 if(url.pathname.includes("rpc/save_mobile_capture_session")){const data=JSON.parse(options.body);assert.equal(data.p_owner,owner());const key=owner()+":"+data.p_id,old=rows.get(key);if((old?.revision||0)!==data.p_revision)return Response.json({conflict:true});const value={payload:data.p_payload,revision:(old?.revision||0)+1};rows.set(key,value);return Response.json({revision:value.revision});}
 if(databaseFailure&&url.pathname.endsWith("/mobile_capture_sessions"))return Response.json({code:databaseFailure,message:"private database detail must not leak"},{status:404});
 if(url.pathname.endsWith("/mobile_capture_sessions")){assert.equal(url.searchParams.get("owner_id"),`eq.${owner()}`);const id=url.searchParams.get("id")?.slice(3);return Response.json(id?(rows.has(owner()+":"+id)?[rows.get(owner()+":"+id)]:[]):[...rows.entries()].filter(([key])=>key.startsWith(owner()+":")).map(([,value])=>({id:value.payload.id,name:value.payload.name,revision:value.revision})));}
 assert.equal(url.hostname,"wgshalvkjfefavnbccil.supabase.co");assert.ok(url.pathname.startsWith("/storage/v1/object/"));assert.equal(new Headers(options.headers).get("Authorization"),"Bearer server-only");
 const key=url.pathname.replace("/authenticated/","/");assert.ok(key.includes(`/mobile-capture-audio/${owner()}/`));
 if(options.method==="POST"){storage.set(key,options.body);return Response.json({});}
 return storage.has(key)?new Response(storage.get(key),{headers:{"Content-Type":"audio/mp4"}}):Response.json({message:"missing"},{status:404});
};
try{
 assert.equal((await handleCaptureApi(new Request("https://capture.test/api/capture/sessions"),env)).status,401);
 const session=model.newCaptureSession(),part=session.parts[0],voice=new Blob(["voice"],{type:"audio/mp4"});part.comment="Modul, uchwyt uszkodzony";part.audio={id:crypto.randomUUID(),mime:"audio/mp4",size:voice.size,sha256:await model.captureHash(voice)};
 const put=()=>req(`session?id=${session.id}`,"PUT",JSON.stringify({revision:0,payload:session}));
 assert.equal((await handleCaptureApi(req(`session?id=${session.id}`,"PUT",JSON.stringify({revision:0,payload:session}),false),env)).status,403);
 assert.equal((await handleCaptureApi(put(),env)).status,200);assert.equal((await handleCaptureApi(put(),env)).status,409);
 const audioPath=`audio?id=${session.id}&partId=${part.id}&audioId=${part.audio.id}`;
 assert.equal((await handleCaptureApi(req(audioPath,"POST",new Blob(["bad!!"]),true,"audio/mp4"),env)).status,400);
 assert.equal((await handleCaptureApi(req(audioPath,"POST",voice,true,"audio/mp4"),env)).status,200);
 assert.equal((await handleCaptureApi(req(audioPath,"POST",voice,true,"audio/mp4"),env)).status,200,"Identical retries are idempotent");
 const downloaded=await handleCaptureApi(req(audioPath),env);assert.equal(downloaded.status,200);assert.equal(await downloaded.text(),"voice");assert.match(downloaded.headers.get("Cache-Control"),/no-store/);
 const before=storage.size;user=2;assert.equal((await handleCaptureApi(req(audioPath),env)).status,404);assert.equal(storage.size,before);user=1;
 suspended=true;assert.equal((await handleCaptureApi(req("sessions"),env)).status,403);suspended=false;
 const bad=structuredClone(session);bad.parts.push(bad.parts[0]);assert.throws(()=>model.validateCapture(bad));
 assert.equal((await handleCaptureApi(req(`session?id=${session.id}`,"PUT","x".repeat(1048577)),env)).status,413);
 const list=await(await handleCaptureApi(req("sessions"),env)).json();assert.equal(list.owner,owner());assert.equal(list.sessions.length,1);
 assert.ok(calls.every(call=>!call.url.hostname.includes("allegro")&&!call.url.hostname.includes("openai")),"Capture cannot publish or trigger AI");
 databaseFailure="42P01";const missing=await(await handleCaptureApi(req("sessions"),env)).json();assert.equal(missing.code,"42P01");assert.match(missing.message,/030_mobile_capture.sql/);assert.equal(JSON.stringify(missing).includes("private database detail"),false);databaseFailure="";
 const zip=await captureZip([{name:"test.txt",blob:new Blob(["123456789"])}]),bytes=new Uint8Array(await zip.arrayBuffer()),view=new DataView(bytes.buffer);
 assert.equal(view.getUint32(0,true),0x04034b50);assert.equal(view.getUint32(14,true),0xcbf43926);assert.equal(view.getUint32(bytes.length-22,true),0x06054b50);assert.equal(capturePhotoBatches(session).length,0);
 await assert.rejects(captureZip([{name:"../escape",blob:voice}]));
 mkdirSync(path.join(root,"outputs/mobile-capture"),{recursive:true});writeFileSync(path.join(root,"outputs/mobile-capture/format-test.zip"),bytes);
 console.log("Capture API: tenant isolation, CSRF, suspension, revisions/conflicts, bounded input, audio integrity/private download, idempotent upload and ZIP CRC passed. Database/Storage mocked.");
}finally{globalThis.fetch=original;}
