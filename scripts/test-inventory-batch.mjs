import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
function load(name, deps = {}, globals = {}) {
  const source = ts.transpileModule(readFileSync(new URL(`../lib/${name}.ts`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };new Function("require", "module", "exports", ...Object.keys(globals), source)(name => { assert.ok(name in deps, name);return deps[name]; }, module, module.exports, ...Object.values(globals));return module.exports;
}
const {runInventoryBatch, inventoryJobConfirmed} = load("inventory-batch-client");
const job = (id, state = "done") => ({id,kind:"reserve",state:"settled",allegro:state,ovoko:"not_requested"});
for (const failure of ["prepare", "execute", "uncertain"]) {
  const prepared=[],executed=[],read=[],updates=new Map();
  await runInventoryBatch([1,2,3,4,5,6], {
    prepare: async id => {prepared.push(id);if(id===4&&failure==="prepare")throw new Error("limit / incomplete binding");return {...job(id),state:"prepared"};},
    execute: async value => {executed.push(value.id);if(value.id===4&&failure==="execute")throw new Error("timeout");return job(value.id,value.id===4&&failure==="uncertain"?"uncertain":"done");},
    status: async value => {read.push(value.id);return value;},
    update: (id,patch)=>updates.set(id,{...updates.get(id),...patch}), stopped:()=>false,wait:async()=>{}
  });
  assert.deepEqual(prepared,[1,2,3,4]);assert.deepEqual(executed,failure==="prepare"?[1,2,3]:[1,2,3,4]);assert.equal(updates.get(4).phase,"stopped");assert.equal(updates.has(5),false);
  assert.equal([...updates.values()].filter(row=>row.job&&inventoryJobConfirmed(row.job)).length,3);
  assert.equal(read.length,failure==="uncertain"?3:0);assert.equal(new Set(executed).size,executed.length,"No write retries");
}
let writes=0,reads=0,confirmed=0;
await runInventoryBatch([1,2],{prepare:async id=>({...job(id),state:"prepared"}),execute:async value=>{writes++;return job(value.id,"submitted");},status:async value=>{reads++;return job(value.id);},update:(_,patch)=>{if(patch.phase==="confirmed")confirmed++;},stopped:()=>false,wait:async()=>{}});
assert.equal(writes,2);assert.equal(reads,2);assert.equal(confirmed,2);
let clock=0,waits=[],cancelled=new Set(),timerId=0;
class FakeDate extends Date {static now(){return clock;}}
const budget=load("inventory-request-budget",{}, {Date:FakeDate,setTimeout:(fn,ms)=>{const id=++timerId;waits.push(ms);queueMicrotask(()=>{if(!cancelled.has(id)){clock+=ms;fn();}});return id;},clearTimeout:id=>cancelled.add(id)});
await Promise.all(Array.from({length:26},()=>budget.inventoryRequestBudget("operations")));assert.equal(waits.length,1);assert.equal(waits[0],61000);
const controller=new AbortController();controller.abort();await assert.rejects(budget.inventoryRequestBudget("operations",controller.signal));await budget.inventoryRequestBudget("operations");
let calls=0,delays=[],payload,owner="one";
const session={createSupabaseBrowserClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:"fixture",user:{id:owner}}}})}})};
const originalFetch=globalThis.fetch;
const transfer=load("ovoko-transfer-client",{"./supabase":session,"./inventory-request-budget":{inventoryRequestBudget:async()=>{},inventoryWait:async ms=>delays.push(ms)}});
try{
  globalThis.fetch=async(_,init)=>{payload=JSON.parse(init.body);return ++calls===1?Response.json({message:"rate"},{status:429}):Response.json({ok:true,statuses:{}});};
  await transfer.ovokoTransferRequest({operation:"statuses",offerIds:["1"]},new AbortController().signal);assert.equal(calls,2);assert.deepEqual(delays,[61000]);assert.equal(payload.operation,"statuses");
  calls=0;await assert.rejects(transfer.ovokoTransferRequest({operation:"prepare"},new AbortController().signal));assert.equal(calls,1,"Non-read operations are never replayed");
  const cancelled=new AbortController();globalThis.fetch=async()=>{cancelled.abort();return Response.json({message:"rate"},{status:429});};
  const transferAbort=load("ovoko-transfer-client",{"./supabase":session,"./inventory-request-budget":{inventoryRequestBudget:async()=>{},inventoryWait:async(_,signal)=>signal.throwIfAborted()}});
  await assert.rejects(transferAbort.ovokoTransferRequest({operation:"statuses"},cancelled.signal));
}finally{globalThis.fetch=originalFetch;}
console.log("Inventory batch: stop at first failure, no skipped writes, readback only, confirmed totals, serialized rate budget and cancellable read-only 429 recovery passed.");
