import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const module={exports:{}};
const catalogModule={exports:{}};
const referenceModule={exports:{}};
new Function('module','exports',ts.transpileModule(readFileSync(new URL('../lib/oem-reference.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(referenceModule,referenceModule.exports);
new Function('require','module','exports',ts.transpileModule(readFileSync(new URL('../lib/local-catalog.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert.equal(name,'./oem-reference');return referenceModule.exports;},catalogModule,catalogModule.exports);
new Function('require','module','exports',ts.transpileModule(readFileSync(new URL('../lib/local-web.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert.equal(name,'./local-catalog');return catalogModule.exports;},module,module.exports);
const {researchLocalWeb,exactNumber}=module.exports;
assert.equal(exactNumber('OEM: 98 234 570 80','9823457080'),true);
assert.equal(exactNumber('98234570801','9823457080'),false);
let calls=0;
const fetcher=async(url,options)=>{
 calls++;url=new URL(url);assert.equal(url.origin,'https://api.search.brave.com');assert.equal(url.searchParams.get('q'),'"9823457080"');assert.equal(options.headers['X-Subscription-Token'],'server-only');assert.equal(options.redirect,'manual');
 return Response.json({web:{results:[
  {title:'Panel 9823457080',url:'https://parts.example/panel',description:'Peugeot centralny panel nawiewu 9823457080'},
  {title:'Wrong 98234570801',url:'https://parts.example/wrong'},
  {title:'Private 9823457080',url:'http://127.0.0.1/private'},
  {title:'Private 9823457080',url:'https://192.168.0.1/private'},
  {title:'Private 9823457080',url:'https://user:pass@parts.example/private'},
  {title:'Other product',url:'https://parts.example/unrelated'},
 ]}});
};
assert.equal((await researchLocalWeb('none',['9823457080'],undefined,fetcher)).status,'not_configured');assert.equal(calls,0);
const found=await researchLocalWeb('found',['9823457080'],'server-only',fetcher);
assert.equal(found.status,'ready');assert.equal(found.sources.length,1);assert.equal(found.sources[0].provider,'web');assert.match(found.sources[0].excerpt,/Peugeot/);
assert.equal((await researchLocalWeb('found',['9823457080'],'server-only',()=>{throw Error('cache miss');})).status,'ready');
assert.equal((await researchLocalWeb('failed',['9823457080'],'server-only',async()=>new Response('quota',{status:429}))).status,'unavailable');
assert.equal((await researchLocalWeb('failed',['9823457080'],'server-only',fetcher)).reason,'quota');
assert.equal((await researchLocalWeb('auth',['9823457080'],'server-only',async()=>new Response('secret must not be forwarded',{status:401}))).reason,'authentication');
assert.equal((await researchLocalWeb('redirect',['9823457080'],'server-only',async()=>new Response(null,{status:302,headers:{Location:'http://localhost'}}))).status,'unavailable');
assert.equal((await researchLocalWeb('huge',['9823457080'],'server-only',async()=>new Response('x'.repeat(256001)))).status,'unavailable');
assert.equal((await researchLocalWeb('empty',['9823457080'],'server-only',async()=>Response.json({web:{results:[]}}))).status,'empty');
assert.equal((await researchLocalWeb('found',['9823457080'],undefined,fetcher)).status,'not_configured','Removing configuration must not serve old search data as active access');
assert.equal(JSON.stringify(found).includes('server-only'),false);
const ranked=await researchLocalWeb('physical',['52143167'],'server-only',async()=>Response.json({web:{results:[
 ...[1,2,3,4].map(n=>({title:'Tuning file 52143167 '+n,url:'https://files.example/'+n})),
 {title:'Sterownik silnika 52143167 MJD 9DF.X3',url:'https://parts.example/physical'},
]}}));
assert.equal(ranked.sources.length,4);assert.equal(ranked.sources[0].url,'https://parts.example/physical','Do not discard fifth physical result behind four file downloads');
console.log('Local web: exact-number matching, server-only key, bounded results, no arbitrary fetch/redirect/private URL, cache and provider failures passed.');
