import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { validateConfig, analyze, remote, classifyLMFailure, safeFailureCode } from '../public/local-photo-worker.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), native = createRequire(import.meta.url), modules = new Map();
function load(file) {
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const source = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require','module','exports',source)(name => name.startsWith('.') ? load(path.resolve(path.dirname(file), name + '.ts')) : native(name), module, module.exports);
  return module.exports;
}
const { handleLocalPhotoAI, cleanupLocalPhotoAI } = load(path.join(root, 'lib/local-photo-ai.ts'));
const { localLabelSpec, localLabelResult } = load(path.join(root, 'lib/local-photo-label.ts'));
const { labelSchema, labelResult } = load(path.join(root, 'lib/label-ocr.ts'));
const owner = '00000000-0000-4000-8000-000000000001', job = '00000000-0000-4000-8000-000000000002', lease = '00000000-0000-4000-8000-000000000003';
const env = { LOCAL_PHOTO_AI_ENABLED:'true', SUPABASE_SERVICE_ROLE_KEY:'server-secret' };
const image = 'data:image/jpeg;base64,' + Buffer.from([255,216,255,1,2,3,4,5,6,7,8,9]).toString('base64');
const result = { lines:['OEM 1234567'],numbers:[{number:'1234567',lineIndex:0,kind:'oem',legibility:'clear'}],codes:[],warnings:[] };
const req = (route, method='GET', body, authorization='Bearer user', origin='https://app.test') => new Request(`https://app.test/api/local-photo-ai/${route}`, { method, headers:{Authorization:authorization,...(origin?{Origin:origin}:{}),'Content-Type':'application/json'}, ...(body?{body:JSON.stringify(body)}:{}) });
const original = fetch; let rpcArgs=[], dbResponse={}, suspended=false, entitled=true, authValid=true,parallelAvailable=false;
globalThis.fetch = async (input, options={}) => {
  const url = new URL(input);
  assert.equal(url.origin,'https://wgshalvkjfefavnbccil.supabase.co','No OpenAI/Allegro/Ovoko calls');
  if(url.pathname==='/auth/v1/user') return authValid ? Response.json({id:owner,email_confirmed_at:'today'}) : new Response('',{status:401});
  if(url.pathname.includes('customer_accounts')) return Response.json([{owner_id:owner,suspended,company:{},access_mode:entitled?'free':'standard'}]);
  if(url.pathname.includes('account_admins')) return Response.json([]);
  assert.ok(['/rest/v1/rpc/local_photo_queue','/rest/v1/rpc/local_photo_lanes'].includes(url.pathname));
  assert.equal(new Headers(options.headers).get('Authorization'),'Bearer server-secret');
  const args=JSON.parse(options.body); rpcArgs.push(args);
  if(url.pathname.endsWith('local_photo_lanes')&&!parallelAvailable)return Response.json({message:'missing optional function'},{status:404});
  return Response.json(typeof dbResponse==='function'?dbResponse(args):dbResponse);
};
try {
  assert.equal((await handleLocalPhotoAI(req('status'),{})).status,503); assert.equal(rpcArgs.length,0);
  authValid=false; assert.equal((await handleLocalPhotoAI(req('status'),env)).status,401); authValid=true;
  suspended=true; assert.equal((await handleLocalPhotoAI(req('status'),env)).status,403); suspended=false;
  entitled=false; assert.equal((await handleLocalPhotoAI(req('device','POST'),{...env,BILLING_ENFORCED:'true'})).status,403); entitled=true;
  assert.equal((await handleLocalPhotoAI(req('device','POST',null,'Bearer user','https://evil.test'),env)).status,403);
  dbResponse={id:job}; const registered=await(await handleLocalPhotoAI(req('device','POST'),env)).json();
  assert.match(registered.token,/^lpa_[0-9a-f-]{36}\.[0-9a-f]{64}$/); assert.equal(rpcArgs.at(-1).p_owner,owner);
  assert.equal(JSON.stringify(rpcArgs.at(-1)).includes(registered.token),false,'Only token digest stored');
  const auth=`Bearer ${registered.token}`;
  dbResponse={};
  assert.equal((await(await handleLocalPhotoAI(req('status'),env)).json()).parallel.ready,false,'Missing optional migration keeps legacy status working');
  assert.equal((await handleLocalPhotoAI(req('parallelism','POST',{parallelism:2}),env)).status,503,'Explicit parallel mode requires its migration');
  parallelAvailable=true;dbResponse={parallelism:2};
  assert.equal((await(await handleLocalPhotoAI(req('status'),env)).json()).parallel.parallelism,2);
  assert.equal((await handleLocalPhotoAI(req('parallelism','POST',{parallelism:2,p_owner:'victim'}),env)).status,200);
  assert.equal(rpcArgs.at(-1).p_owner,owner);assert.deepEqual(rpcArgs.at(-1).p_payload,{parallelism:2});
  assert.equal((await handleLocalPhotoAI(req('parallelism','POST',{parallelism:3}),env)).status,400);
  assert.equal((await handleLocalPhotoAI(req('parallelism','POST',{parallelism:2},'Bearer user','https://evil.test'),env)).status,403);
  assert.equal((await handleLocalPhotoAI(req('claim','POST',{model:'vision',slot:'gpu-3'},auth,null),env)).status,400);
  assert.equal((await handleLocalPhotoAI(req('claim','POST',{model:'vision'},auth),env)).status,403,'Browser cannot use worker token');
  assert.equal((await handleLocalPhotoAI(req('claim','POST',{model:'vision'},'Bearer user',null),env)).status,401);
  dbResponse={job:{id:job,lease,image}};
  await handleLocalPhotoAI(req('claim','POST',{model:'vision',slot:'gpu-2',p_owner:'victim'},auth,null),env);
  assert.equal(rpcArgs.at(-1).p_owner,undefined);assert.deepEqual(rpcArgs.at(-1).p_payload,{model:'vision',slot:'gpu-2'});
  const claimed=await(await handleLocalPhotoAI(req('claim','POST',{model:'vision',p_owner:'victim',url:'https://evil.test'},auth,null),env)).json();
  assert.equal(rpcArgs.at(-1).p_owner,undefined); assert.deepEqual(rpcArgs.at(-1).p_payload,{model:'vision'});
  assert.equal(claimed.job.image,image); assert.ok(claimed.job.instructions); assert.ok(claimed.job.schema);
  dbResponse={saved:true};
  assert.equal((await handleLocalPhotoAI(req('finish','POST',{id:job,lease,failed:false,result},auth,null),env)).status,200);
  assert.equal(rpcArgs.at(-1).p_payload.result.numbers[0].legibility,'clear','Preserve model readability instead of forcing uncertainty');
  await handleLocalPhotoAI(req('finish','POST',{id:job,lease,failed:false,result:{...result,numbers:result.numbers.map(item=>({...item,legibility:'uncertain'}))}},auth,null),env);
  assert.equal(rpcArgs.at(-1).p_payload.result.numbers[0].legibility,'uncertain','Ambiguous model output stays uncertain');
  assert.equal(rpcArgs.at(-1).p_payload.result.provider.startsWith('local:'),true);
  assert.equal((await handleLocalPhotoAI(req('finish','POST',{id:job,lease,failed:false,result:{numbers:'wrong'}},auth,null),env)).status,200);
  assert.equal(rpcArgs.at(-1).p_payload.failed,true);
  assert.equal(rpcArgs.at(-1).p_payload.result.failureCode,'lm_label_structure');
  const mixed={...result,numbers:[...result.numbers,{number:'',kind:'oem',legibility:'clear',lineIndex:0},{number:'VDO',kind:'supplier',legibility:'clear',lineIndex:0}]};
  assert.throws(()=>labelResult({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(mixed)}]}]}),/schema/,'Original cloud validator stays strict');
  assert.deepEqual(localLabelResult(mixed).numbers.map(item=>item.number),['1234567'],'Bad local candidates discarded, never repaired');
  assert.equal(localLabelResult({...result,numbers:mixed.numbers.slice(1)}).numbers.length,0,'No number is invented for placeholders');
  assert.equal(localLabelResult({...result,numbers:[{...result.numbers[0],number:'7654321'}]}).numbers.length,0,'Ungrounded local numbers still rejected');
  for(const [field,value,code] of [['lines',null,'lm_label_lines'],['warnings','text','lm_label_warnings'],['codes',['unknown'],'lm_label_codes']]) {
    await handleLocalPhotoAI(req('finish','POST',{id:job,lease,failed:false,result:{...result,[field]:value}},auth,null),env);
    assert.equal(rpcArgs.at(-1).p_payload.result.failureCode,code);
  }
  assert.equal(localLabelSpec(image,'vision').schema.properties.numbers.items.properties.number.maxLength,80);
  assert.equal(labelSchema.properties.numbers.items.properties.number.maxLength,undefined,'Local schema cannot mutate cloud schema');
  assert.equal((await handleLocalPhotoAI(req('finish','POST',{id:job,lease,failed:true,result:'server-secret'},auth,null),env)).status,200);
  assert.equal(JSON.stringify(rpcArgs.at(-1)).includes('server-secret'),false,'Never store echoed worker errors');
  assert.equal((await handleLocalPhotoAI(req('finish','POST',{id:job,lease,failed:true,failureCode:'lm_projector',message:'server-secret'},auth,null),env)).status,200);
  assert.equal(rpcArgs.at(-1).p_payload.result.failureCode,'lm_projector');
  assert.match(rpcArgs.at(-1).p_payload.result.message,/mmproj/);
  assert.equal(JSON.stringify(rpcArgs.at(-1)).includes('server-secret'),false);
  await handleLocalPhotoAI(req('finish','POST',{id:job,lease,failed:true,failureCode:'toString'},auth,null),env);
  assert.equal(rpcArgs.at(-1).p_payload.result.failureCode,'lm_unknown','Only explicit safe diagnostic codes accepted');
  dbResponse={id:job,state:'queued'};
  assert.equal((await handleLocalPhotoAI(req(`job?id=${job}`,'POST',{image}),env)).status,200);
  assert.equal(rpcArgs.at(-1).p_owner,owner); assert.match(rpcArgs.at(-1).p_payload.imageHash,/^[a-f0-9]{64}$/);
  assert.equal((await handleLocalPhotoAI(req(`job?id=${job}`,'POST',{image:'https://evil.test/photo'}),env)).status,400);
  for(const [error,status] of [['offline',503],['busy',429],['conflict',409],['unauthorized',401],['missing',404]]) {
    dbResponse={error}; assert.equal((await handleLocalPhotoAI(req('status'),env)).status,status);
  }
  dbResponse={}; await cleanupLocalPhotoAI({...env,LOCAL_PHOTO_AI_ENABLED:'false'}); assert.equal(rpcArgs.at(-1).p_action,'cleanup','Cleanup remains on after disabling feature');

  const config=validateConfig({server:'https://app.test',token:registered.token});
  for(const server of ['http://app.test','https://app.test/path','https://user:pass@app.test','https://app.test#token']) assert.throws(()=>validateConfig({...config,server}));
  let localCalls=[];
  const fetcher=async(url,options)=>{localCalls.push({url,options});return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(result)}}]});};
  assert.deepEqual(await analyze(claimed.job,'vision',AbortSignal.timeout(1000),fetcher,'local-secret'),result);
  const call=localCalls[0]; assert.equal(call.url,'http://127.0.0.1:1234/v1/chat/completions'); assert.equal(call.options.redirect,'error');
  assert.equal(call.options.headers.Authorization,'Bearer local-secret');
  const body=JSON.parse(call.options.body); assert.equal(body.tools,undefined); assert.equal(body.messages[1].content[1].image_url.url,image);
  await assert.rejects(()=>analyze({...claimed.job,image:'https://evil.test'},'vision',null,fetcher));
  await assert.rejects(()=>analyze(claimed.job,'vision',null,async()=>Response.json({choices:[{finish_reason:'length',message:{content:'{}'}}]})));
  const cases=[
    [401,'private local key','lm_auth'],[500,'CUDA out of memory private path','lm_memory'],
    [400,'missing mmproj file private path','lm_projector'],[400,'model does not support image inputs','lm_no_vision'],
    [400,'exceeds context length','lm_context'],[400,'image_url must be base64','lm_image_format'],[404,'private model','lm_model'],
    [400,'unknown private detail','lm_request'],[500,'unknown private detail','lm_server'],
  ];
  for(const [status,detail,code] of cases){
    assert.equal(classifyLMFailure(status,detail),code);
    await assert.rejects(()=>analyze(claimed.job,'vision',null,async()=>Response.json({error:{message:detail+' server-secret'}},{status})),error=>error.failureCode===code&&!error.message.includes('server-secret'));
  }
  assert.equal(safeFailureCode(new DOMException('secret','TimeoutError')),'lm_timeout');
  assert.equal(safeFailureCode(Error('server-secret')),'lm_unknown');
  await assert.rejects(()=>analyze(claimed.job,'vision',null,async()=>{throw Error('server-secret');}),error=>error.failureCode==='lm_connection'&&!error.message.includes('server-secret'));
  await assert.rejects(()=>analyze(claimed.job,'vision',null,async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'not JSON server-secret'}}]})),error=>error.failureCode==='lm_json'&&!error.message.includes('server-secret'));
  await assert.rejects(()=>remote(config,'allegro',{},null,fetcher));
  await remote(config,'finish',{id:job},null,async(url,options)=>{assert.equal(url,'https://app.test/api/local-photo-ai/finish');assert.equal(JSON.stringify(options).includes('local-secret'),false);return Response.json({saved:true});});

  // Browser adapter: local mode cannot silently send a failed photo to OpenAI.
  let apiCalls=[], mode='local', finished=false;
  const sandbox={AbortSignal,DOMException,crypto,setTimeout:(fn)=>setTimeout(fn,0),clearTimeout,
    window:{BetaStorage:{getItem:key=>key==='photo-ai-provider'?mode:null},getWystawiaczToken:async()=>'user'},
    fetch:async(url,options)=>{apiCalls.push({url,options});assert.match(url,/^\/api\/local-photo-ai\//);if(options.method==='POST')return Response.json({state:'queued'});if(options.method==='DELETE')return Response.json({cancelled:true});finished=true;return Response.json({state:'done',result});}};
  vm.runInNewContext(readFileSync(path.join(root,'public/wystawiacz-beta/local-photo-ai.js'),'utf8'),sandbox);
  const adapter=sandbox.window.LocalPhotoAI;
  assert.equal(adapter.selected(),'local');assert.equal(adapter.consentKey(),'local-photo-ai-consent');
  assert.deepEqual(JSON.parse(JSON.stringify(await adapter.read(image,new AbortController().signal))),result);assert.equal(finished,true);assert.equal(apiCalls.at(-1).options.method,'DELETE');
  sandbox.fetch=async()=>Response.json({message:'offline'},{status:503});await assert.rejects(()=>adapter.read(image,new AbortController().signal),/offline/);
  mode='cloud';assert.equal(adapter.selected(),'cloud');assert.equal(adapter.consentKey(),'label-ocr-all-consent');
  console.log('Local photo AI: auth, capability scope, disabled default, origin, image/result validation, no cloud fallback, LM request and browser polling passed. Providers mocked.');
} finally { globalThis.fetch=original; }
