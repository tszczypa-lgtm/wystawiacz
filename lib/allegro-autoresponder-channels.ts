import {AutoError} from './allegro-autoresponder-connection';
export type AutoChannel='message'|'problem'|'discussion'|'claim';
export type AutoProvider={sellerId:string;sealed?:string;call:(path:string,init?:RequestInit)=>Promise<Record<string,unknown>>};
export type AutoMessage={id:string;createdAt:string;buyer:boolean;eligible:boolean;actor:'buyer'|'seller'|'admin'|'system';text:string;messageType?:string;deliveryStatus?:string};
export type AutoTarget={channel:AutoChannel;id:string;key:string};
export const identifier=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(id);
export const uuid=(id:unknown)=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const beta='application/vnd.allegro.beta.v1+json';
// Message.type describes the transport, not whether its author is a system actor.
const humanMessageTypes=new Set(['MESSAGE_CENTER','ASK_QUESTION','MAIL']);
const diagnosticEnum=(value:unknown)=>typeof value==='string'&&/^[A-Z_]{1,64}$/.test(value)?value:'UNKNOWN';
export const betaRead={headers:{Accept:beta}};
const activeDispute=(value:unknown)=>{
 const state=value as {status?:string;chatActive?:boolean}|undefined;
 return state?.chatActive===true&&(state.status==='DISPUTE_ONGOING'||state.status==='DISPUTE_UNRESOLVED');
};
const activeClaim=(value:unknown)=>{const state=value as {status?:string;chatActive?:boolean}|undefined;return state?.chatActive===true&&state.status==='CLAIM_SUBMITTED';};
export function target(channel:AutoChannel,key:string):AutoTarget{
 const id=channel==='message'?key:key.slice(channel==='problem'?8:6);
 if(!identifier(id)||(['discussion','claim'].includes(channel)&&!uuid(id))||(channel==='problem'&&id.length>180)||(channel==='problem'&&key!==`problem:${id}`)||(channel==='discussion'&&key!==`issue:${id}`)||(channel==='claim'&&key!==`claim:${id}`))throw new AutoError(503,'Nieprawidlowy kanal lub identyfikator rozmowy.');
 return {channel,id,key};
}
function normalized(value:unknown,channel:AutoChannel):AutoMessage[]{
 if(!Array.isArray(value)||value.length>20)throw new AutoError(502,'Nieprawidlowa lista wiadomosci.');
 return value.map((m):AutoMessage=>{
  if(!m||!identifier(m.id)||typeof m.createdAt!=='string'||!Number.isFinite(Date.parse(m.createdAt)))throw new AutoError(502,'Nieprawidlowa wiadomosc.');
  const author=m.author;
  const metadata={messageType:diagnosticEnum(m.type),deliveryStatus:diagnosticEnum(m.status)};
  if(channel==='message'){
   if(typeof author?.isInterlocutor!=='boolean'||typeof m.type!=='string'||typeof m.status!=='string')throw new AutoError(502,'Nie potwierdzono autora wiadomosci.');
   const human=humanMessageTypes.has(m.type);
   return {id:m.id,createdAt:m.createdAt,buyer:author.isInterlocutor,actor:!human?'system':author.isInterlocutor?'buyer':'seller',text:typeof m.text==='string'?m.text:'',eligible:human&&m.status==='DELIVERED',...metadata};
  }
  if(typeof author?.role!=='string')throw new AutoError(502,'Nie potwierdzono autora wiadomosci.');
  const actor=author.role==='BUYER'?'buyer':author.role==='SELLER'?'seller':author.role==='ADMIN'?'admin':'system';
  return {id:m.id,createdAt:m.createdAt,buyer:actor==='buyer',actor,text:typeof m.text==='string'?m.text:'',eligible:['discussion','claim'].includes(channel)||humanMessageTypes.has(m.type)&&m.status==='DELIVERED',...metadata};
 }).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
}
export async function readConversation(p:AutoProvider,t:AutoTarget):Promise<AutoMessage[]>{
 if(t.channel==='message')return normalized((await p.call(`/messaging/threads/${t.id}/messages?limit=20&offset=0`)).messages,t.channel);
 if(t.channel==='discussion'||t.channel==='claim'){
  const details=await p.call(`/sale/issues/${t.id}`,betaRead);
  if(details.id!==t.id||(t.channel==='discussion'?(details.type!=='DISPUTE'||!activeDispute(details.currentState)):(details.type!=='CLAIM'||!activeClaim(details.currentState))))return [];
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
 const issue=t.channel==='discussion'||t.channel==='claim';
 return p.call(issue?`/sale/issues/${t.id}/message`:`/messaging/threads/${t.id}/messages`,{method:'POST',headers:{Accept:t.channel==='message'?'application/vnd.allegro.public.v1+json':beta,'Content-Type':t.channel==='message'?'application/vnd.allegro.public.v1+json':beta},body:JSON.stringify(issue?{text,type:'REGULAR',attachments:[]}:{text})});
}
export async function scanConversations(p:AutoProvider,s:{scan_offset:number;issue_offset:number;claim_offset?:number;problem_page:string|null},channel:AutoChannel,armed:number){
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
 const offset=channel==='message'?s.scan_offset:channel==='claim'?(s.claim_offset||0):s.issue_offset;
 if(!Number.isSafeInteger(offset)||offset<0)throw new AutoError(503,'Nieprawidlowy kursor rozmow.');
 const data=await p.call(channel==='message'?`/messaging/threads?limit=20&offset=${offset}`:`/sale/issues?limit=20&offset=${offset}`,channel==='message'?{}:betaRead);
 const rows=channel==='message'?data.threads:data.issues;
 if(!Array.isArray(rows)||rows.length>20)throw new AutoError(502,'Nieprawidlowa lista rozmow Allegro.');
 // Archive pagination must not hide a new message arriving on the first page.
 let recent:typeof rows=[];
 if(channel==='message'&&offset>0){
  const head=await p.call('/messaging/threads?limit=20&offset=0');
  if(!Array.isArray(head.threads)||head.threads.length>20)throw new AutoError(502,'Nieprawidlowa lista najnowszych rozmow Allegro.');
  recent=head.threads;
 }
 const seen=new Set<string>();
 for(const item of [...recent,...rows]){
  const date=channel==='message'?item?.lastMessageDateTime:item?.chat?.lastMessage?.createdAt;
  if(!item||!identifier(item.id))throw new AutoError(502,'Nieprawidlowa rozmowa Allegro.');
  if(channel==='discussion'&&(item.type!=='DISPUTE'||!activeDispute(item.currentState)))continue;
  if(channel==='claim'&&(item.type!=='CLAIM'||!activeClaim(item.currentState)))continue;
  if(!Number.isFinite(Date.parse(date)))throw new AutoError(502,'Nie potwierdzono daty ostatniej wiadomosci.');
  if(Date.parse(date)>=armed&&!seen.has(item.id)){
   seen.add(item.id);result.push(target(channel,channel==='message'?item.id:`${channel==='claim'?'claim':'issue'}:${item.id}`));
  }
 }
 return {targets:result,cursor:channel==='message'?{scan_offset:rows.length===20?offset+20:0}:channel==='claim'?{claim_offset:rows.length===20?offset+20:0}:{issue_offset:rows.length===20?offset+20:0}};
}
