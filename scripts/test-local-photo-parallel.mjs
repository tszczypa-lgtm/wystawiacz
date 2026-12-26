import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {validateConfig,localEndpoint,runLane} from '../public/local-photo-worker.mjs';

const token='lpa_00000000-0000-4000-8000-000000000001.'+'a'.repeat(64);
const raw={server:'https://app.test',token,workers:[{endpoint:'http://127.0.0.1:1234',model:'vision-nvidia'},{endpoint:'http://127.0.0.1:1235',model:'vision-amd'}]};
const config=validateConfig(raw);
assert.deepEqual(config.workers.map(worker=>worker.slot),['gpu-1','gpu-2']);
assert.equal(validateConfig({server:raw.server,token}).workers,undefined,'Existing config remains single-worker');
for(const endpoint of ['https://evil.test','http://192.168.1.1:1234','http://localhost:1234','http://127.0.0.1:1235/path','http://user:pass@127.0.0.1:1235','http://127.0.0.1:80','http://127.0.0.1:1235?key=x'])assert.throws(()=>localEndpoint(endpoint));
assert.throws(()=>validateConfig({...raw,workers:[raw.workers[0],raw.workers[0]]}));
assert.throws(()=>validateConfig({...raw,workers:[{...raw.workers[0],model:'qwen-coder'},raw.workers[1]]}));

const stop=new AbortController(),claims=[],finished=[],localCalls=[],gates=[];
let active=0,peak=0;
const image='data:image/jpeg;base64,/9j/AAAA';
const jobs=config.workers.map((worker,index)=>({id:`job-${index}`,lease:`lease-${index}`,image,instructions:'Read only this image',schema:{type:'object'}}));
const fetcher=async(url,options)=>{
  const body=JSON.parse(options.body);
  if(url.endsWith('/claim')){
    claims.push(body);const index=body.slot==='gpu-1'?0:1;
    const job=jobs[index]||null;jobs[index]=null;
    return Response.json({parallelism:2,job});
  }
  if(url.endsWith('/finish')){
    finished.push(body);if(finished.length===2)stop.abort();return Response.json({saved:true});
  }
  assert.ok(url==='http://127.0.0.1:1234/v1/chat/completions'||url==='http://127.0.0.1:1235/v1/chat/completions');
  assert.equal(options.headers.Authorization,undefined,'Remote capability never sent to local inference');
  localCalls.push({url,model:body.model,image:body.messages[1].content[1].image_url.url});active++;peak=Math.max(peak,active);
  await new Promise(resolve=>{gates.push(resolve);if(gates.length===2)gates.reverse().forEach(release=>release());});active--;
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({number:body.model})}}]});
};
await Promise.all(config.workers.map(worker=>runLane(config,worker,stop.signal,fetcher,async()=>{})));
assert.equal(peak,2,'Both endpoints infer concurrently');
assert.deepEqual(localCalls.map(call=>call.model),['vision-nvidia','vision-amd']);
assert.deepEqual(finished.map(item=>[item.id,item.lease,item.result.number]).sort(),[['job-0','lease-0','vision-nvidia'],['job-1','lease-1','vision-amd']]);
assert.ok(claims.every(item=>Object.keys(item).sort().join(',')==='model,slot'),'Only model and lane leave the PC');

const sandbox={AbortController,AbortSignal,window:{},setTimeout,clearTimeout};
vm.runInNewContext(await readFile(new URL('../public/wystawiacz-beta/local-photo-ai.js',import.meta.url),'utf8'),sandbox);
const {mapPhotos}=sandbox.window.LocalPhotoAI;
let running=0,maxRunning=0;
const results=await mapPhotos([0,1,2,3],2,async(value)=>{
  running++;maxRunning=Math.max(maxRunning,running);await new Promise(resolve=>setTimeout(resolve,value===0?25:1));running--;return value;
},new AbortController().signal);
assert.equal(maxRunning,2);assert.deepEqual(Array.from(results),[0,1,2,3],'Out-of-order completion preserves original photo order');
let siblingStopped=false;
await assert.rejects(()=>mapPhotos([0,1,2],2,async(value,index,signal)=>{
  if(index===0){await new Promise(resolve=>setTimeout(resolve,5));throw Error('offline');}
  await new Promise(resolve=>signal.addEventListener('abort',()=>{siblingStopped=true;resolve();},{once:true}));signal.throwIfAborted();
},new AbortController().signal),/offline/);
assert.equal(siblingStopped,true,'Fatal error aborts siblings and waits for cleanup');
console.log('Parallel local AI: loopback-only configs, two endpoints concurrently, exact job/lease attribution, ordered browser results and sibling cancellation passed. No live model calls.');
