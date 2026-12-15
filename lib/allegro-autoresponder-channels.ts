import {AutoError} from './allegro-autoresponder-connection';
export type AutoChannel='message'|'problem'|'discussion';
export type AutoProvider={sellerId:string;sealed?:string;call:(path:string,init?:RequestInit)=>Promise<Record<string,unknown>>};
export type AutoMessage={id:string;createdAt:string;buyer:boolean;eligible:boolean};
export type AutoTarget={channel:AutoChannel;id:string;key:string};
export const identifier=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(id);
export const uuid=(id:unknown)=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const beta='application/vnd.allegro.beta.v1+json';
export const betaRead={headers:{Accept:beta}};
const activeDispute=(value:unknown)=>{
 const state=value as {status?:string;chatActive?:boolean}|undefined;
 return state?.chatActive===true&&(state.status==='DISPUTE_ONGOING'||state.status==='DISPUTE_UNRESOLVED');
};
export function target(channel:AutoChannel,key:string):AutoTarget{
 const id=channel==='message'?key:key.slice(channel==='problem'?8:6);
 if(!identifier(id)||(channel==='discussion'&&!uuid(id))||(channel==='problem'&&id.length>180)||(channel==='problem'&&key!==`problem:${id}`)||(channel==='discussion'&&key!==`issue:${id}`))throw new AutoError(503,'Nieprawidlowy kanal lub identyfikator rozmowy.');
 return {channel,id,key};
}
function normalized(value:unknown,channel:AutoChannel):AutoMessage[]{
 if(!Array.isArray(value)||value.length>20)throw new AutoError(502,'Nieprawidlowa lista wiadomosci.');
 return value.map(m=>{
  if(!m||!identifier(m.id)||typeof m.createdAt!=='string'||!Number.isFinite(Date.parse(m.createdAt)))throw new AutoError(502,'Nieprawidlowa wiadomosc.');
  const author=m.author;
  if(channel==='message'){
   if(typeof author?.isInterlocutor!=='boolean'||typeof m.type!=='string'||typeof m.status!=='string')throw new AutoError(502,'Nie potwierdzono autora wiadomosci.');
   return {id:m.id,createdAt:m.createdAt,buyer:author.isInterlocutor,eligible:m.type==='MESSAGE_CENTER'&&m.status==='DELIVERED'};
  }
  if(typeof author?.role!=='string')throw new AutoError(502,'Nie potwierdzono autora wiadomosci.');
  return {id:m.id,createdAt:m.createdAt,buyer:author.role==='BUYER',eligible:channel==='discussion'||m.type==='MESSAGE_CENTER'&&m.status==='DELIVERED'};
 }).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
}
export async function readConversation(p:AutoProvider,t:AutoTarget):Promise<AutoMessage[]>{
 if(t.channel==='message')return normalized((await p.call(`/messaging/threads/${t.id}/messages?limit=20&offset=0`)).messages,t.channel);
 if(t.channel==='discussion'){
  const details=await p.call(`/sale/issues/${t.id}`,betaRead);
  if(details.id!==t.id||details.type!=='DISPUTE'||!activeDispute(details.currentState))return [];
  return normalized((await p.call(`/sale/issues/${t.id}/chat?limit=20&offset=0`,betaRead)).chat,t.channel);
 }
 const details=await p.call(`/messaging/threads/${t.id}`,betaRead);
 if(details.id!==t.id||details.type!=='POST_PURCHASE_ISSUE'||details.status!=='OPEN')return [];
 return normalized((await p.call(`/messaging/threads/${t.id}/messages?limit=20`,betaRead)).messages,t.channel);
}
export const candidate=(messages:AutoMessage[],armed:number,now:number)=>{
 const m=messages[0];return m?.buyer&&m.eligible&&Date.parse(m.createdAt)>=armed&&Date.parse(m.createdAt)<=now&&!messages.some(other=>!other.buyer&&Date.parse(other.createdAt)>=Date.parse(m.createdAt))?m:null;
};
export function sendReply(p:AutoProvider,t:AutoTarget,text:string){
 return p.call(t.channel==='discussion'?`/sale/issues/${t.id}/message`:`/messaging/threads/${t.id}/messages`,{method:'POST',headers:{Accept:t.channel==='message'?'application/vnd.allegro.public.v1+json':beta,'Content-Type':t.channel==='message'?'application/vnd.allegro.public.v1+json':beta},body:JSON.stringify(t.channel==='discussion'?{text,type:'REGULAR',attachments:[]}:{text})});
}
export async function scanConversations(p:AutoProvider,s:{scan_offset:number;issue_offset:number;problem_page:string|null},channel:AutoChannel,armed:number){
 const result:AutoTarget[]=[];
 if(channel==='problem'){
  const page=s.problem_page?`&page.id=${encodeURIComponent(s.problem_page)}`:'';
  const data=await p.call(`/messaging/threads?type=POST_PURCHASE_ISSUE&status=OPEN${page}`,betaRead);
  if(!Array.isArray(data.threads)||data.threads.length>20)throw new AutoError(502,'Nieprawidlowa lista Problemow z zakupem.');
  for(const item of data.threads){
   if(!item||!identifier(item.id)||!Number.isFinite(Date.parse(item.lastMessageDateTime)))throw new AutoError(502,'Nieprawidlowy Problem z zakupem.');
   if(item.type==='POST_PURCHASE_ISSUE'&&item.status==='OPEN'&&Date.parse(item.lastMessageDateTime)>=armed)result.push(target(channel,`problem:${item.id}`));
  }
  const next=typeof data.nextPage==='string'?data.nextPage:(data.nextPage as {id?:unknown}|undefined)?.id;
  if(data.nextPage!==undefined&&data.nextPage!==null&&next===undefined)throw new AutoError(502,'Nieprawidlowa kolejna strona rozmow.');
  if(next!==undefined&&(typeof next!=='string'||!next||next.length>2000||next===s.problem_page))throw new AutoError(502,'Nieprawidlowa kolejna strona rozmow.');
  return {targets:result,cursor:{problem_page:typeof next==='string'?next:null}};
 }
 const offset=channel==='message'?s.scan_offset:s.issue_offset;
 if(!Number.isSafeInteger(offset)||offset<0)throw new AutoError(503,'Nieprawidlowy kursor rozmow.');
 const data=await p.call(channel==='message'?`/messaging/threads?limit=20&offset=${offset}`:`/sale/issues?limit=20&offset=${offset}`,channel==='message'?{}:betaRead);
 const rows=channel==='message'?data.threads:data.issues;
 if(!Array.isArray(rows)||rows.length>20)throw new AutoError(502,'Nieprawidlowa lista rozmow Allegro.');
 for(const item of rows){
  const date=channel==='message'?item?.lastMessageDateTime:item?.chat?.lastMessage?.createdAt;
  if(!item||!identifier(item.id))throw new AutoError(502,'Nieprawidlowa rozmowa Allegro.');
  if(channel==='discussion'&&(item.type!=='DISPUTE'||!activeDispute(item.currentState)))continue;
  if(!Number.isFinite(Date.parse(date)))throw new AutoError(502,'Nie potwierdzono daty ostatniej wiadomosci.');
  if(Date.parse(date)>=armed)result.push(target(channel,channel==='message'?item.id:`issue:${item.id}`));
 }
 return {targets:result,cursor:channel==='message'?{scan_offset:rows.length===20?offset+20:0}:{issue_offset:rows.length===20?offset+20:0}};
}
