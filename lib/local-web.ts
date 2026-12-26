import type {CatalogSource} from './local-catalog';
import {sourceIsSoftware,sourcePartName} from './local-catalog';

export type WebResearch={status:'not_requested'|'not_configured'|'ready'|'empty'|'unavailable';sources:CatalogSource[];reason?:'authentication'|'quota'|'provider'};
type Row=Record<string,unknown>;
const row=(value:unknown):Row=>value&&typeof value==='object'&&!Array.isArray(value)?value as Row:{};
const compact=(value:string)=>value.toUpperCase().replace(/[^A-Z0-9]/g,'');
const cache=new Map<string,{until:number;result:WebResearch}>(),limits=new Map<string,number[]>();
export function exactNumber(text:string,number:string){
 return new RegExp('(?:^|[^A-Z0-9])'+compact(number).split('').join('[ .\\/-]*')+'(?:$|[^A-Z0-9])','i').test(text);
}
function publicSource(value:unknown){
 try{const url=new URL(String(value));if(url.protocol!=='https:'||url.username||url.password||url.port||!url.hostname.includes('.')||/^[\d.]+$/.test(url.hostname)||url.hostname.includes(':')||/(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(url.hostname))return null;url.hash='';return url.href;}catch{return null;}
}
async function boundedJSON(response:Response){
 const reader=response.body?.getReader();if(!reader)throw Error('empty');let size=0;const chunks:Uint8Array[]=[];
 try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>256000){await reader.cancel();throw Error('size');}chunks.push(next.value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
export async function researchLocalWeb(owner:string,numbers:string[],key:string|undefined,fetcher:typeof fetch=fetch):Promise<WebResearch>{
 if(!key)return {status:'not_configured',sources:[]};
 const queries=[...new Set(numbers.map(compact).filter(n=>/^[A-Z0-9]{6,32}$/.test(n)&&/\d/.test(n)))].slice(0,2);
 if(!queries.length)return {status:'empty',sources:[]};
 const now=Date.now(),cacheKey=owner+':'+queries.join(','),cached=cache.get(cacheKey);if(cached&&cached.until>now)return cached.result;
 const recent=(limits.get(owner)||[]).filter(time=>now-time<60000);if(recent.length>=6)return {status:'unavailable',sources:[]};
 if(limits.size>=200)limits.delete(limits.keys().next().value!);limits.set(owner,[...recent,now]);
 const sources:CatalogSource[]=[];let failed=false,reason:WebResearch['reason'];
 for(const number of queries){
  try{
   const url=new URL('https://api.search.brave.com/res/v1/web/search');url.search=new URLSearchParams({q:'"'+number+'"',count:'5',result_filter:'web',text_decorations:'false',spellcheck:'false'}).toString();
   const response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(7000),headers:{Accept:'application/json','X-Subscription-Token':key}});
   if(!response.ok){await response.body?.cancel();reason=response.status===401||response.status===403?'authentication':response.status===429?'quota':'provider';throw Error('search');}
   const data=row(await boundedJSON(response)),results=row(data.web).results;
   for(const value of Array.isArray(results)?results.slice(0,5):[]){
    const item=row(value),link=publicSource(item.url),title=typeof item.title==='string'?item.title.replace(/<[^>]*>/g,'').slice(0,250):'',excerpt=typeof item.description==='string'?item.description.replace(/<[^>]*>/g,'').slice(0,700):'';
    if(!link||!title||!exactNumber(title+' '+excerpt,number)||sources.some(source=>source.url===link))continue;
    sources.push({id:'web-'+(sources.length+1),url:link,number,title,excerpt,provider:'web'});
   }
  }catch{failed=true;}
  if(sources.length>=4)break;
 }
 const score=(source:CatalogSource)=>sourceIsSoftware(source.title)?-1:sourcePartName(source)?1:0;
 sources.sort((a,b)=>score(b)-score(a));
 const result:WebResearch={status:sources.length?'ready':failed?'unavailable':'empty',sources:sources.slice(0,4),...(!sources.length&&failed?{reason:reason||'provider'}:{})};
 if(cache.size>=200)cache.delete(cache.keys().next().value!);cache.set(cacheKey,{until:now+(failed?15000:300000),result});return result;
}
