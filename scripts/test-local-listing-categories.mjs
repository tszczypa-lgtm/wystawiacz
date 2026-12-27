import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const sandbox={};vm.runInNewContext(readFileSync(new URL('../public/wystawiacz-beta/local-listing-categories.js',import.meta.url),'utf8'),sandbox);
const api=sandbox.LocalListingCategories,calls=[];
const proposal={partName:'Gniazdo USB',title:'Gniazdo USB Jaguar JPLA-19E110-BB',partNumber:'JPLA-19E110-BB'};
assert.deepEqual(Array.from(api.queries(proposal)),['Gniazdo USB','Port USB samochodowy','Gniazdo USB Jaguar']);
const request=async route=>{
 calls.push(route);const url=new URL(route,'https://fixture');
 if(url.pathname==='/api/matching-categories')return {matchingCategories:url.searchParams.get('name')==='Gniazdo USB'?[{id:'99',name:'Komputery'}]:[{id:'123',name:'Gniazda USB'}]};
 return {categories:url.searchParams.get('id')==='99'?[{id:'99',name:'Komputery'}]:[{id:'3',name:'Motoryzacja'},{id:'4',name:'Części samochodowe'},{id:'123',name:'Gniazda USB'}]};
};
const found=await api.find(proposal,request);
assert.equal(found.categories[0].id,'123');assert.equal(found.queries.length,2,'Retry a normal synonym, not only a noisy full title');
const before=calls.length;assert.equal((await api.find(proposal,request)).categories[0].id,'123');
assert.equal(calls.length-before,2,'Successful synonym cached; do not cache unrelated first query');
assert.equal((await api.find({partName:'Zszywacz'},()=>{throw Error('must not query');})).categories.length,0);
assert.equal(api.compatibleOvoko('Sterownik systemu bezkluczykowego','Sterownik / Nastawnik turbiny'),false);
assert.equal(api.compatibleOvoko('Moduł kamery','Wzmacniacz / Moduł zapłonu'),false);
assert.equal(api.compatibleOvoko('Sterownik drzwi','Moduł sterowania drzwiami'),true);
assert.equal(api.compatibleOvoko('Sterownik poduszek','Sterownik airbag'),true);
await assert.rejects(()=>api.find({partName:'Kamera przedniej szyby'},async()=>{throw Error('HTTP 429');}),/HTTP 429/,'Preserve the actual failure, not a generic no-match');
const memorySandbox={window:{}};vm.runInNewContext(readFileSync(new URL('../public/wystawiacz-beta/beta-memory.js',import.meta.url),'utf8'),memorySandbox);
const products=[{id:'current',title:'Czesc 1'},
 {id:'bad',title:'Motor okna',descriptionText:'Zgodne z web-1.',betaAIApplied:{description:'Zgodne z web-1.'}},
 {id:'good',title:'STEROWNIK DRZWI',descriptionText:'**{{TYTUL}}**\n\nKrótki opis.',descriptionManuallyEdited:true}];
assert.deepEqual(Array.from(memorySandbox.window.BetaMemory.sessionExamples(products,'current',{trustedOnly:true}),item=>item.ordinal),[3],'Do not train the next local listing on unapproved generated garbage');
assert.ok(memorySandbox.window.BetaMemory.sessionExamples(products,'current').some(item=>item.ordinal===2),'Do not change existing OpenAI style selection');
console.log('Local categories: noun/synonym retries, automotive branch validation, success cache, real error details, approved-only local session style passed.');
