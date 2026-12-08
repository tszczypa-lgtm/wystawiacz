import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
function load(name,deps={}){const module={exports:{}};const code=ts.transpileModule(readFileSync(new URL(`../lib/${name}.ts`,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function("require","module","exports",code)(key=>deps[key]||{},module,module.exports);return module.exports;}
const read=load("ovoko-read"),suggestions=load("ovoko-suggestions");
let reads=0,connections=0,fail=false,credentials={username:"one",password:"password",user_token:"token"};
const {workspaceOvokoCategory}=load("workspace-native-ovoko",{
  "./ovoko-read":read,"./ovoko-suggestions":suggestions,
  "./ovoko-connection":{ovokoConnectionKey:async()=>"key",loadOvokoConnection:async()=>{connections++;return credentials;}},
  "./ovoko-write-client":{ovokoWriteDigest:async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].join(""),ovokoWriteClient:()=>async path=>{
    assert.equal(path,"/get/categories");reads++;if(fail)throw Error("Offline");
    return {status_code:"R200",list:[{id:1,level:1,parent_id:0,pl:"Elektronika"},{id:2,level:3,parent_id:1,pl:"Sterownik silnika ECU"},{id:3,level:3,parent_id:1,pl:"Modul komfortu BSI"},...Array.from({length:20},(_,i)=>({id:10+i,level:3,parent_id:1,pl:`Czujnik ${i}`}))]};
  }}
});
const context={user:{id:"owner-one"}},other={user:{id:"owner-two"}};
const initial=await workspaceOvokoCategory({},context,{title:"ECU BOSCH 0281010038"});assert.equal(initial.category.id,"2");assert.ok(initial.category.path.includes("Elektronika / "));
const manual=await workspaceOvokoCategory({},context,{title:"ECU",query:"komfort"});assert.equal(manual.suggestions[0].id,"3");assert.equal(reads,1,"Typing reuses a short-lived supplier dictionary instead of downloading it per keystroke");
const many=await workspaceOvokoCategory({},context,{title:"",query:"czujnik"});assert.equal(many.suggestions.length,12);assert.ok(many.suggestions.every(row=>row.id!=="1"));
await workspaceOvokoCategory({},other,{title:"ECU"});assert.equal(reads,2,"Dictionary caches are account-scoped");
credentials={...credentials,password:"changed"};await workspaceOvokoCategory({},context,{title:"ECU"});assert.equal(reads,3,"Changing the connection invalidates its dictionary cache");
assert.equal(connections,5,"Every request still checks its active server connection");
await assert.rejects(workspaceOvokoCategory({},context,{title:"",query:"x".repeat(121)}));
await assert.rejects(workspaceOvokoCategory({},context,{title:"",query:3}));
await assert.rejects(workspaceOvokoCategory({},context,{title:"",owner_id:"other"}));
credentials={...credentials,user_token:"offline"};fail=true;await assert.rejects(workspaceOvokoCategory({},context,{title:"ECU"}),/Offline/);fail=false;
await workspaceOvokoCategory({},context,{title:"ECU"});assert.equal(reads,5,"Failed dictionary requests can be retried, not cached as empty success");
console.log("Ovoko categories: ranked auto choice, bounded leaf/path search, owner/credential-scoped dictionary caching, validation and retry passed. No AI or writes.");
