import {AutoError} from './allegro-autoresponder-errors';
import type {AutoChannel,AutoMessage} from './allegro-autoresponder-channels';
export const autoChannels:AutoChannel[]=['message','discussion','problem','claim'];
export type AutoHours={enabled:boolean;from:string;to:string};
export type AutoRule={enabled:boolean;firstText:string;nextText:string;firstDelay:number;nextDelay:number;maxAge:number;maxReplies:number;skipSeller:boolean;ignoreDuplicates:boolean;replyAdmin:boolean;schedule:{mode:'always'|'outside'|'selected';week:AutoHours[]}};
export type AutoRules=Record<AutoChannel,AutoRule>;
export const defaultAutoText='Dziekujemy za wiadomosc. Otrzymalismy ja. Sprzedawca odpowie na Twoje pytanie oddzielnie.';
export function newAutoRule():AutoRule{return {enabled:false,firstText:defaultAutoText,nextText:'',firstDelay:10,nextDelay:15,maxAge:120,maxReplies:5,skipSeller:true,ignoreDuplicates:true,replyAdmin:false,schedule:{mode:'always',week:Array.from({length:7},(_,i)=>({enabled:i<5,from:'08:00',to:'16:00'}))}};}
export function legacyAutoRules(s?:{enabled?:boolean;template?:string;delay_minutes?:number;include_discussions?:boolean}|null):AutoRules{
 return Object.fromEntries(autoChannels.map(channel=>{
  const rule=newAutoRule();if(s){rule.firstText=s.template||defaultAutoText;rule.nextText=rule.firstText;rule.firstDelay=s.delay_minutes||10;rule.nextDelay=rule.firstDelay;rule.maxAge=480;rule.ignoreDuplicates=false;rule.enabled=channel==='message'?true:channel!=='claim'&&s.include_discussions===true;}
  return [channel,rule];
 })) as AutoRules;
}
const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
export function parseAutoRules(input:unknown):AutoRules{
 const invalid=()=>new AutoError(400,'Sprawdz ustawienia: tresc do 1800 znakow, opoznienia 1-480 min, wiek do 480 min i limit 1-20.');
 if(!object(input)||Object.keys(input).sort().join(',')!==[...autoChannels].sort().join(','))throw invalid();
 const result={} as AutoRules;
 for(const channel of autoChannels){
  try{
  const r=input[channel];if(!object(r))throw invalid();
  if(['enabled','skipSeller','ignoreDuplicates','replyAdmin'].some(key=>typeof r[key]!=='boolean'))throw invalid();
  if(typeof r.firstText!=='string'||typeof r.nextText!=='string'||r.firstText.trim().length<1||r.firstText.trim().length>1800||r.nextText.trim().length>1800)throw invalid();
  for(const key of ['firstDelay','nextDelay','maxAge','maxReplies'])if(!Number.isInteger(r[key])||Number(r[key])<1||Number(r[key])>(key==='maxReplies'?20:480))throw invalid();
  if(Number(r.maxAge)<Math.max(Number(r.firstDelay),Number(r.nextDelay)))throw new AutoError(400,'Wiek wiadomosci nie moze byc krotszy niz opoznienie odpowiedzi.');
  if((channel==='message'||channel==='problem')&&r.replyAdmin)throw new AutoError(400,'Odpowiedz pracownikowi Allegro jest dostepna tylko w Dyskusjach i Reklamacjach.');
  const schedule=r.schedule;if(!object(schedule)||!['always','outside','selected'].includes(String(schedule.mode))||!Array.isArray(schedule.week)||schedule.week.length!==7)throw invalid();
  const week=schedule.week.map(d=>{
   if(!object(d)||typeof d.enabled!=='boolean'||typeof d.from!=='string'||typeof d.to!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.from)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.to)||d.from===d.to)throw new AutoError(400,'Sprawdz dni i godziny harmonogramu.');
   return {enabled:d.enabled,from:d.from,to:d.to};
  });
  if(schedule.mode==='selected'&&!week.some(d=>d.enabled))throw new AutoError(400,'Wybierz przynajmniej jeden dzien dzialania.');
  result[channel]={enabled:r.enabled as boolean,firstText:r.firstText.trim(),nextText:r.nextText.trim(),firstDelay:Number(r.firstDelay),nextDelay:Number(r.nextDelay),maxAge:Number(r.maxAge),maxReplies:Number(r.maxReplies),skipSeller:r.skipSeller as boolean,ignoreDuplicates:r.ignoreDuplicates as boolean,replyAdmin:r.replyAdmin as boolean,schedule:{mode:schedule.mode as AutoRule['schedule']['mode'],week}};
  }catch(error){if(error instanceof AutoError)throw new AutoError(error.status,`${{message:'Wiadomosci',discussion:'Dyskusje',problem:'Problemy z zakupem',claim:'Reklamacje'}[channel]}: ${error.message}`);throw error;}
 }
 return result;
}
const warsaw=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Warsaw',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const minute=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3));
export function scheduleAllows(rule:AutoRule,now:number){
 if(rule.schedule.mode==='always')return true;
 const parts=Object.fromEntries(warsaw.formatToParts(now).map(p=>[p.type,p.value])),day=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(parts.weekday),time=Number(parts.hour)*60+Number(parts.minute);
 if(day<0)return false;
 const current=rule.schedule.week[day],previous=rule.schedule.week[(day+6)%7];
 const inside=current.enabled&&(minute(current.from)<minute(current.to)?time>=minute(current.from)&&time<minute(current.to):time>=minute(current.from))||previous.enabled&&minute(previous.from)>minute(previous.to)&&time<minute(previous.to);
 return rule.schedule.mode==='outside'?!inside:inside;
}
export function explainAutoSelection(messages:AutoMessage[],rule:AutoRule,channel:AutoChannel,armed:number,now:number):{reason:string;source?:AutoMessage}{
 if(!rule.enabled)return {reason:'channel_disabled'};
 const source=messages.find(m=>m.eligible&&(m.buyer||rule.replyAdmin&&m.actor==='admin'));
 if(!source)return {reason:'no_eligible_buyer_message'};
 if(Date.parse(source.createdAt)<armed)return {reason:'before_enabled',source};
 if(Date.parse(source.createdAt)>now)return {reason:'future_message',source};
 if(now-Date.parse(source.createdAt)>rule.maxAge*60000)return {reason:'message_expired',source};
 for(const m of messages){
  if(Date.parse(m.createdAt)<Date.parse(source.createdAt))continue;
  if(rule.skipSeller&&m.actor==='seller')return {reason:'seller_replied',source};
  if(m.actor==='admin'&&!rule.replyAdmin&&channel!=='problem')return {reason:'admin_message',source};
  if(m.actor==='system'&&channel!=='problem')return {reason:'system_message',source};
 }
 return {reason:'eligible',source};
}
export function selectAutoMessage(messages:AutoMessage[],rule:AutoRule,channel:AutoChannel,armed:number,now:number){
 const result=explainAutoSelection(messages,rule,channel,armed,now);
 return result.reason==='eligible'?result.source!:null;
}
export async function autoContentHash(message:AutoMessage){
 const text=message.text?.trim().replace(/\s+/g,' ').toLocaleLowerCase('pl-PL')||'';
 if(!text)return null;
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
