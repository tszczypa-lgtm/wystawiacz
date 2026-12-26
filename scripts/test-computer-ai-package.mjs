import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {detectModels,runComputer} from '../public/komputer-ai.mjs';
import {draftLoop} from '../public/local-draft-worker.mjs';
const config={server:'https://app.test',token:'test-only'},seen=[];
const models=await detectModels(config,async(url,options)=>{seen.push({url,options});return Response.json({data:[{id:url.includes(':1234')?'qwen3-vl-8b-gpu-1':'qwen3-4b-instruct-2507'}]});},{});
assert.equal(models.photo.slot,'gpu-1');assert.equal(models.text.endpoint,'http://127.0.0.1:1235');assert.equal(seen.every(r=>r.options.redirect==='error'),true);
await assert.rejects(()=>detectModels(config,async()=>Response.json({data:[{id:'qwen3-coder-30b'}]}),{}),/wizyjny/);
await assert.rejects(()=>detectModels({...config,workers:[{endpoint:'http://192.168.1.2:1234'},{endpoint:'http://127.0.0.1:1235'}]},async()=>Response.json({data:[]}),{}),/lokalny/);
const stop=new AbortController(),claims=[];
await runComputer(config,models,stop.signal,async(url,options)=>{assert.equal(options.headers.Authorization,'Bearer test-only');claims.push(url);if(claims.length===2)stop.abort();return Response.json({job:null});},async()=>{});
assert.equal(claims.some(url=>url.endsWith('/api/local-photo-ai/claim')),true);assert.equal(claims.some(url=>url.endsWith('/api/local-photo-ai/draft/claim')),true);
const waiting=new AbortController();let attempts=0;
await draftLoop(config,models.text.model,models.text.endpoint,waiting.signal,async()=>{attempts++;if(attempts===1)return new Response('{}',{status:403});waiting.abort();return Response.json({job:null});},async()=>{},'',true);
assert.equal(attempts,2,'Unified launcher waits for consent instead of stopping both lanes');
const zip=await readFile(new URL('../public/komputer-ai.zip',import.meta.url)),names=[];let at=0;
while(zip.readUInt32LE(at)===0x04034b50){const size=zip.readUInt32LE(at+18),len=zip.readUInt16LE(at+26);names.push(zip.subarray(at+30,at+30+len).toString());at+=30+len+size;}
assert.deepEqual(names,['START-KOMPUTER-AI.cmd','komputer-ai.mjs','local-photo-worker.mjs','local-draft-worker.mjs','KOMPUTER-AI-START.md']);assert.equal(names.includes('komputer-ai.json'),false);
console.log('Computer AI package: one launcher, two lanes, automatic model detection, loopback-only, no Coder selection, shared cancellation, archive without credentials passed.');
