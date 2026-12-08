import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
const db=new Map(),queries=[];
const ownerA=crypto.randomUUID(),ownerB=crypto.randomUUID(),id=crypto.randomUUID();
const source=ts.transpileModule(await readFile(new URL('../lib/workspace-api.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const module={exports:{}};
class OvokoError extends Error{}
new Function('require','module','exports',source)(name=>{
  if(name==='./ovoko-read')return {OvokoError};
  if(name!=='./account-api')return {};
  return {accountContext:async request=>{
    const owner=request.headers.get('Authorization')?.slice(7);if(!owner)throw Object.assign(Error(),{status:401});
    return {user:{id:owner},account:{suspended:false},db:async(path,options)=>{
      queries.push(path);
      if(path==='rpc/save_workspace_session'){
        const input=JSON.parse(options.body),key=`${input.p_owner}:${input.p_id}`,old=db.get(key);
        if((old?.revision||0)!==input.p_revision)return {conflict:true};
        const row={payload:input.p_payload,revision:(old?.revision||0)+1};db.set(key,row);return {revision:row.revision};
      }
      assert.ok(path.includes(`owner_id=eq.${owner}`),'Every read restricted to authenticated owner');
      const match=path.match(/&id=eq\.([a-f\d-]+)/);return match?(db.has(`${owner}:${match[1]}`)?[db.get(`${owner}:${match[1]}`)]:[]):[];
    }};
  }};
},module,module.exports);
const handle=module.exports.handleWorkspaceApi;
const payload={format:'wystawiacz-beta-session',products:[{id:crypto.randomUUID(),title:'BSI',photoNames:['one.jpg'],image:'not-uploaded',betaAIProposal:{partNumber:'9819855580'}}]};
const req=(path,owner=ownerA,method='GET',body,origin='https://fixture.test')=>new Request(`https://fixture.test/api/workspace${path}`,{method,headers:{...(owner?{Authorization:`Bearer ${owner}`} : {}),Origin:origin,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
assert.equal((await handle(req('/tool-session',ownerA,'PUT',{id,revision:0,payload}),{})).status,200);
assert.equal((await handle(req(`/tool-session?id=${id}`),{})).status,200);
assert.equal((await handle(req(`/tool-session?id=${id}`,ownerB),{})).status,404,'Other accounts cannot access shared listings');
assert.equal((await handle(req(`/tool-session?id=${id}`,null),{})).status,401);
assert.equal((await handle(req('/tool-session',ownerA,'PUT',{id,revision:0,payload}),{})).status,409,'Stale write rejected');
assert.equal((await handle(req('/tool-session',ownerA,'PUT',{id,revision:1,payload},'https://evil.test'),{})).status,403);
assert.equal((await handle(req('/session',ownerA,'PUT',{id,revision:1,payload}),{})).status,400,'Beta payload cannot enter standard write route');
assert.equal((await handle(req('/tool-session',ownerA,'PUT',{id,revision:1,payload:{...payload,format:'wystawiacz-allegro-session'}}),{})).status,400);
assert.equal(db.get(`${ownerA}:${id}`).payload.products[0].image,undefined);
assert.equal(db.get(`${ownerA}:${id}`).payload.products[0].betaAIProposal.partNumber,'9819855580');
await handle(req('/sessions?kind=tools'),{});assert.ok(queries.at(-1).includes('payload->>format=eq.wystawiacz-beta-session'));
await handle(req('/sessions'),{});assert.ok(queries.at(-1).includes('payload->>format=eq.wystawiacz-allegro-session'));
console.log('PASS: shared-session API auth, owner isolation, Origin, validation, revisions, separate session lists and AI preservation.');
