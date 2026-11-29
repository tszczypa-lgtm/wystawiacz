import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const source=await readFile(new URL("../lib/allegro-api.ts",import.meta.url),"utf8");
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {handleAllegroApi,sealConnection}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const raw=crypto.getRandomValues(new Uint8Array(32)),key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
const owner="00000000-0000-0000-0000-000000000001";
const sealed=await sealConnection({clientId:"app",clientSecret:"secret",accessToken:"allegro-token",refreshToken:"refresh",expiresAt:Date.now()+3600000},key,owner);
const env={SUPABASE_SERVICE_ROLE_KEY:"server-key",ALLEGRO_ENCRYPTION_KEY:Buffer.from(raw).toString("base64")};
const originalFetch=globalThis.fetch,calls=[];let wrongCategory=false;
const request=path=>new Request(`https://fixture.test/api/allegro${path}`,{headers:{Authorization:"Bearer user-session"}});
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input),headers=new Headers(options.headers);
 if(url.pathname==="/auth/v1/user")return Response.json({id:owner});
 if(url.pathname.includes("/account_admins"))return Response.json([]);
 if(url.pathname.includes("/allegro_connections")){assert.equal(url.searchParams.get("owner_id"),`eq.${owner}`);return Response.json([{sealed}]);}
 assert.equal(url.origin,"https://api.allegro.pl");assert.equal(options.method||"GET","GET");assert.equal(headers.get("Authorization"),"Bearer allegro-token");calls.push(url);
 if(url.pathname==="/sale/offers"){assert.equal(url.searchParams.get("category.id"),"123");assert.equal(url.searchParams.get("publication.status"),"ACTIVE");assert.equal(url.searchParams.get("limit"),"3");return Response.json({offers:[{id:"11"}]});}
 assert.equal(url.pathname,"/sale/product-offers/11");return Response.json({id:"11",name:"Owned example",category:{id:wrongCategory?"456":"123"},description:{sections:[]},images:["private-unused"],privateData:"private-unused"});
};
try{
 assert.equal((await handleAllegroApi(new Request("https://fixture.test/api/allegro/style-examples?categoryId=123"),env)).status,401);
 const examples=await(await handleAllegroApi(request("/style-examples?categoryId=123"),env)).json();assert.equal(examples.offers[0].category.id,"123");assert.ok(!JSON.stringify(examples).includes("private-unused"));
 wrongCategory=true;assert.deepEqual((await(await handleAllegroApi(request("/style-examples?categoryId=123"),env)).json()).offers,[]);
 const count=calls.length;
 for(const path of ["/style-examples?categoryId=bad","/style-examples?categoryId=123&offerId=999","/style-examples?categoryId=123&categoryId=456"])assert.equal((await handleAllegroApi(request(path),env)).status,400);
 assert.equal(calls.length,count,"Invalid requests never reach seller API");
 console.log("Category style API: owned assortment, exact category, bounded reads, no mutations, invalid input and minimized response passed. Allegro mocked.");
}finally{globalThis.fetch=originalFetch;}
