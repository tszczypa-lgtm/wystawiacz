import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function moduleAt(name,dependencies={}){
 const module={exports:{}};
 const code=ts.transpileModule(readFileSync(new URL('../lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','exports','module',code)(path=>{if(!(path in dependencies))throw Error('Unexpected dependency '+path);return dependencies[path];},module.exports,module);
 return module.exports;
}
const preparation=moduleAt('ovoko-preparation');
class OvokoError extends Error{constructor(status,message,code){super(message);this.status=status;this.code=code;}}
let status='ACTIVATING',validation=[],bulkCalls=0,reads=0,remoteStatus=200,remoteCode;
const {workspaceListingOvoko}=moduleAt('workspace-listing-ovoko',{
 './allegro-api':{handleAllegroApi:async request=>{reads++;assert.ok(request.url.endsWith('/ovoko-source/555'));return Response.json(remoteStatus===200?{offer:{id:'555',name:'Sterownik 1234567',publication:{status},validation:{errors:validation},stock:{available:1},images:['https://a.allegroimg.com/photo.jpg'],sellingMode:{price:{amount:'100',currency:'PLN'}},productSet:[{quantity:{value:1}}]}}:{message:'Blad odczytu Allegro',code:remoteCode},{status:remoteStatus});}},
 './ovoko-bulk':{bulkOvokoPart:async(request,env,context,input,native,allowDraft)=>{bulkCalls++;assert.equal(native,undefined);assert.equal(allowDraft,true,'Only the dual-portal editor opts into readable drafts');return {prepared:{statusId:'1'}};}},
 './ovoko-read':{OvokoError},'./ovoko-preparation':preparation,
 './workspace-vehicles':{workspaceVehicleId:()=>true},'./ovoko-wheel-fields':{validateWheelInput:()=>{}},
});
const request=new Request('https://fixture.test/api/ovoko/workspace-listing',{headers:{Authorization:'Bearer fixture'}});
const input={operation:'prepare',offerId:'555',price:'100',stockMode:'shared',notes:'Opis'};
for(const next of ['ACTIVATING','INACTIVE']){
 status=next;const result=await workspaceListingOvoko(request,{}, {},input);
 assert.equal(result.activationPending,undefined);assert.equal(result.allegroStatus,next);assert.equal(bulkCalls,next==='ACTIVATING'?1:2,'Drafts are prepared immediately without waiting for activation');
}
validation=[{userMessage:'Brak wymaganego parametru'}];
const draftWithAllegroErrors=await workspaceListingOvoko(request,{}, {},input);assert.equal(draftWithAllegroErrors.activationPending,undefined);assert.equal(bulkCalls,3,'Allegro-specific validation does not prevent an otherwise valid Ovoko listing');
validation=[];status='ACTIVE';
const active=await workspaceListingOvoko(request,{}, {},input);assert.equal(active.allegroStatus,'ACTIVE');assert.equal(active.expectedSource.status,'ACTIVE');assert.equal(bulkCalls,4);
status='ENDED';await assert.rejects(workspaceListingOvoko(request,{}, {},input),/zakonczona/);
remoteStatus=503;await assert.rejects(workspaceListingOvoko(request,{}, {},input),/Blad odczytu/);
assert.equal(reads,6);assert.equal(bulkCalls,4);
remoteStatus=409;remoteCode='allegro_offer_unavailable';const waiting=await workspaceListingOvoko(request,{}, {},input);assert.equal(waiting.activationPending,true);assert.equal(waiting.sourceUnavailable,true);assert.equal(waiting.allegroStatus,'UNKNOWN');assert.equal(bulkCalls,4,'Missing source data still cannot be invented');
remoteStatus=403;remoteCode='allegro_offer_access_denied';await assert.rejects(workspaceListingOvoko(request,{}, {},input),error=>error.status===403&&error.code===remoteCode);assert.equal(bulkCalls,4,'Access denial remains enforced');
console.log('Workspace publication: drafts and activating offers proceed immediately; stock, data access, ended-offer and seller guards remain enforced. APIs mocked.');
