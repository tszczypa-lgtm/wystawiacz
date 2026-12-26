import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {validateConfig,localEndpoint,boundedJSON} from './local-photo-worker.mjs';

export async function draftRemote(config,path,body,signal,fetcher=fetch){
 if(!['claim','finish'].includes(path))throw Error('Niedozwolona operacja.');
 const response=await fetcher(`${config.server}/api/local-photo-ai/draft/${path}`,{method:'POST',redirect:'error',signal,headers:{Authorization:`Bearer ${config.token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!response.ok){await response.body?.cancel();throw Object.assign(Error(`Wystawiacz HTTP ${response.status}`),{status:response.status});}
 return boundedJSON(response,65536);
}
export async function analyzeDraft(job,model,endpoint,signal,fetcher=fetch,localToken=''){
 endpoint=localEndpoint(endpoint);
 if(typeof job.input!=='string'||job.input.length>48000||typeof job.instructions!=='string'||job.instructions.length>8000||!job.schema||job.image)throw Error('Nieprawidlowa proba tekstowa.');
 const response=await fetcher(`${endpoint}/v1/chat/completions`,{method:'POST',redirect:'error',signal,headers:{'Content-Type':'application/json',...(localToken?{Authorization:`Bearer ${localToken}`}:{})},body:JSON.stringify({model,temperature:0,stream:false,max_tokens:4096,messages:[{role:'system',content:job.instructions},{role:'user',content:job.input}],response_format:{type:'json_schema',json_schema:{name:'local_listing_trial',strict:true,schema:job.schema}}})});
 if(!response.ok){await response.body?.cancel();throw Error('Lokalny model tekstowy odrzucil probe.');}
 const data=await boundedJSON(response,65536);
 if(data.choices?.[0]?.finish_reason!=='stop'||typeof data.choices?.[0]?.message?.content!=='string')throw Error('Niekompletna odpowiedz modelu.');
 return JSON.parse(data.choices[0].message.content);
}
export async function draftLoop(config,model,endpoint,signal,fetcher=fetch,sleeper=sleep,localToken='',waitForConsent=false){
 while(!signal.aborted){
  try{
   const {job}=await draftRemote(config,'claim',{model},AbortSignal.any([signal,AbortSignal.timeout(20000)]),fetcher);
   if(!job){await sleeper(5000,null,{signal});continue;}
   let payload;
   try{const result=await analyzeDraft(job,model,endpoint,AbortSignal.any([signal,AbortSignal.timeout(7*60000)]),fetcher,localToken);payload={id:job.id,lease:job.lease,failed:false,result};}
   catch{if(signal.aborted)break;payload={id:job.id,lease:job.lease,failed:true};}
   for(let attempt=0;attempt<3;attempt++){
    try{await draftRemote(config,'finish',payload,AbortSignal.any([signal,AbortSignal.timeout(20000)]),fetcher);console.log(payload.failed?'Proba nieudana. Sprawdz model tekstowy.':'Odeslano pelna propozycje. Niczego nie wystawiono.');break;}
    catch(error){if([400,401,403,409].includes(error.status)||attempt===2)throw error;await sleeper(2000,null,{signal});}
   }
  }catch(error){
   if(signal.aborted)break;
   console.error(error.status===403&&waitForConsent?'Czekam na wybor Moj komputer i zgode w Opcjach AI.':error.status?`Polaczenie modelu opisow: HTTP ${error.status}.`:'Blad polaczenia modelu opisow. Bez wywolania OpenAI.');
   if(error.status===401||error.status===403&&!waitForConsent)break;
   await sleeper(15000,null,{signal}).catch(()=>{});
  }
 }
}
async function main(){
 const file=process.argv[2];if(!file)throw Error('Brak konfiguracji.');
 const config=validateConfig(JSON.parse(await readFile(file,'utf8'))),endpoint=localEndpoint(process.argv[3]||'http://127.0.0.1:1235');
 const localToken=process.env.LM_STUDIO_DRAFT_API_TOKEN||'';
 const response=await fetch(`${endpoint}/v1/models`,{redirect:'error',signal:AbortSignal.timeout(10000),headers:localToken?{Authorization:`Bearer ${localToken}`}:{}});
 if(!response.ok)throw Error('Brak serwera tekstowego.');
 const models=(await boundedJSON(response)).data?.filter(item=>typeof item.id==='string'&&!/embedding/i.test(item.id)).map(item=>item.id)||[];
 if(!models.length)throw Error('Brak modelu tekstowego.');
 models.forEach((model,index)=>console.log(`${index+1}. ${model}`));
 const terminal=createInterface({input:process.stdin,output:process.stdout});let model;
 try{model=models[Number(await terminal.question('Numer TEKSTOWEGO Qwen3-4B-Instruct-2507 (nie model do zdjec): '))-1];}finally{terminal.close();}
 if(!model)throw Error('Nie wybrano modelu.');
 console.log('Proba calej aukcji: oddzielny model tekstowy. Bez publikacji, bez OpenAI. Ctrl+C zatrzymuje probe, nie zmienia modeli.');
 const stop=new AbortController();process.once('SIGINT',()=>stop.abort());process.once('SIGTERM',()=>stop.abort());
 await draftLoop(config,model,endpoint,stop.signal,fetch,sleep,localToken);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Nie uruchomiono proby. Sprawdz komputer-ai.json, model tekstowy na 127.0.0.1:1235, zgode w panelu i migracje 036. Nie zmieniono OCR.');process.exitCode=1;});
