import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
const source=await readFile(new URL("../lib/allegro-api.ts",import.meta.url),"utf8");
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {handleAllegroApi,sealConnection}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const raw=crypto.getRandomValues(new Uint8Array(32)),key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]),owner="00000000-0000-0000-0000-000000000001";
const sealed=await sealConnection({clientId:"app",clientSecret:"secret",accessToken:"token",refreshToken:"refresh",expiresAt:Date.now()+3600000},key,owner);
const env={SUPABASE_SERVICE_ROLE_KEY:"key",ALLEGRO_ENCRYPTION_KEY:Buffer.from(raw).toString("base64")};
const original=globalThis.fetch,calls=[];let owned=true,status="ACTIVE",missing=false,mismatch=false;
const request=(path="555",method="GET")=>new Request(`https://fixture.test/api/allegro/publication-status/${path}`,{method,headers:{Authorization:"Bearer session",Origin:"https://fixture.test"}});
globalThis.fetch=async(input,options={})=>{
  const url=new URL(input);
  if(url.pathname==="/auth/v1/user")return Response.json({id:owner});
  if(url.pathname.includes("/account_admins"))return Response.json([]);
  if(url.pathname.includes("/allegro_connections")){assert.equal(url.searchParams.get("owner_id"),`eq.${owner}`);return Response.json([{sealed}]);}
  assert.equal(url.origin,"https://api.allegro.pl");assert.equal(options.method||"GET","GET");calls.push(url.pathname);
  if(url.pathname==="/sale/offers")throw Error("Must not use an eventually consistent assortment index to assert ownership");
  if(url.pathname==="/me")return Response.json({id:"123"});
  assert.equal(url.pathname,"/sale/product-offers/555");
  if(!owned)return Response.json({errors:[{userMessage:"Forbidden"}]},{status:403});
  if(missing)return Response.json({},{status:404});
  return Response.json({id:mismatch?"999":"555",publication:{status},validation:{errors:[{userMessage:"Brak kategorii"}]},images:["private-image"],privateData:"omit"});
};
try{
  const result=await(await handleAllegroApi(request(),env)).json();assert.deepEqual(result,{id:"555",status:"ACTIVE",errors:["Brak kategorii"]});
  assert.ok(!JSON.stringify(result).includes("private"));
  status="INACTIVE";assert.equal((await(await handleAllegroApi(request(),env)).json()).status,"INACTIVE");
  const source=await handleAllegroApi(new Request('https://fixture.test/api/allegro/ovoko-source/555',{headers:{Authorization:'Bearer session'}}),env);assert.equal(source.status,200);assert.equal((await source.json()).sellerId,"123","Fresh offers readable before they appear in the assortment index");
  owned=false;const before=calls.length;const denied=await handleAllegroApi(request(),env);assert.equal(denied.status,403);assert.equal((await denied.json()).code,"allegro_offer_access_denied");assert.equal(calls.length,before+1,"Private Allegro authorization still blocks another seller's offer");
  owned=true;missing=true;const unavailable=await handleAllegroApi(request(),env);assert.equal(unavailable.status,409);assert.equal((await unavailable.json()).code,"allegro_offer_unavailable","Missing details must not be called a foreign account");missing=false;
  mismatch=true;assert.equal((await handleAllegroApi(request(),env)).status,502);mismatch=false;
  assert.equal((await handleAllegroApi(request("bad"),env)).status,400);
  assert.equal((await handleAllegroApi(request("555?bad=1"),env)).status,400);
  assert.equal((await handleAllegroApi(request("555","POST"),env)).status,404,"GET-only routing rejects mutations before the status handler");
  assert.equal((await handleAllegroApi(new Request("https://fixture.test/api/allegro/publication-status/555"),env)).status,401);
  console.log("Publication status API: owned offers only, minimal status/validation response, read-only methods, invalid IDs and authentication passed. Allegro mocked.");
}finally{globalThis.fetch=original;}
