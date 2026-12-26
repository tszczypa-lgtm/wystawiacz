import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {validateConfig,localEndpoint,boundedJSON,runLane} from './local-photo-worker.mjs';
import {draftLoop} from './local-draft-worker.mjs';

export async function detectModels(config,fetcher=fetch,env=process.env){
 const photoEndpoint=localEndpoint(config.workers?.[0]?.endpoint||'http://127.0.0.1:1234');
 const textEndpoint=localEndpoint(config.workers?.[1]?.endpoint||'http://127.0.0.1:1235');
 if(photoEndpoint===textEndpoint)throw Error('Zdjecia i opisy wymagaja osobnych serwerow modeli.');
 const read=async(endpoint,token,label)=>{
  let r;try{r=await fetcher(endpoint+'/v1/models',{redirect:'error',signal:AbortSignal.timeout(10000),headers:token?{Authorization:'Bearer '+token}:{}});}catch{throw Error(label+': serwer modelu nie dziala pod '+endpoint);}
  if(!r.ok){await r.body?.cancel();throw Error(label+': nie odczytano modelu, HTTP '+r.status);}
  const data=await boundedJSON(r);return (Array.isArray(data.data)?data.data:[]).filter(row=>typeof row.id==='string'&&row.id.length<=160).map(row=>row.id);
 };
 const photoToken=env.LM_STUDIO_API_TOKEN||'',textToken=env.LM_STUDIO_DRAFT_API_TOKEN||env.LM_STUDIO_API_TOKEN_2||'';
 const photos=await read(photoEndpoint,photoToken,'Zdjecia'),text=await read(textEndpoint,textToken,'Opisy');
 const vision=photos.filter(id=>/vl|vision|llava|pixtral|moondream|internvl/i.test(id)&&!/coder|embedding/i.test(id));
 const preferred=config.workers?.[0]?.model,photoModel=vision.includes(preferred)?preferred:vision.length===1?vision[0]:null;
 if(!photoModel)throw Error('Zdjecia: uruchom jeden model wizyjny na pierwszym serwerze. Nie zmieniono modeli.');
 const texts=text.filter(id=>/qwen3[-_. ]?4b[-_. ]?instruct[-_. ]?2507/i.test(id)&&!/coder|embedding|vision|\bvl\b/i.test(id));
 if(texts.length!==1)throw Error('Opisy: uruchom Qwen3-4B-Instruct-2507 na drugim serwerze. Nie zmieniono modelu zdjec.');
 return {photo:{model:photoModel,endpoint:photoEndpoint,slot:'gpu-1',localToken:photoToken},text:{model:texts[0],endpoint:textEndpoint,localToken:textToken}};
}
export async function runComputer(config,models,signal,fetcher=fetch,sleeper=sleep){
 const stop=new AbortController(),combined=AbortSignal.any([signal,stop.signal]);
 const lane=async task=>{try{await task();}finally{stop.abort();}};
 await Promise.all([lane(()=>runLane(config,models.photo,combined,fetcher,sleeper)),lane(()=>draftLoop(config,models.text.model,models.text.endpoint,combined,fetcher,sleeper,models.text.localToken,true))]);
}
async function main(){
 const config=validateConfig(JSON.parse(await readFile(process.argv[2]||'komputer-ai.json','utf8'))),models=await detectModels(config);
 console.log('Zdjecia: '+models.photo.model+'\nOpisy: '+models.text.model+'\nJedno okno obsluguje obydwa zadania. Bez OpenAI. Ctrl+C zatrzymuje program.');
 const stop=new AbortController();process.once('SIGINT',()=>stop.abort());process.once('SIGTERM',()=>stop.abort());await runComputer(config,models,stop.signal);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(error=>{console.error(error instanceof SyntaxError?'Nieprawidlowa konfiguracja komputer-ai.json.':error.message);process.exitCode=1;});
