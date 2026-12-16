import {openConnection,sealConnection} from './allegro-api';
import {ovokoConnectionKey} from './ovoko-connection';
import type {AccountEnv} from './account-api';
import {AutoError} from './allegro-autoresponder-errors';
export {AutoError} from './allegro-autoresponder-errors';
export type AutoDb=(path:string,init?:RequestInit)=>Promise<unknown>;
export type AutoEnv=AccountEnv&{ALLEGRO_ENCRYPTION_KEY?:string;ALLEGRO_CLIENT_ID?:string;ALLEGRO_CLIENT_SECRET?:string;ALLEGRO_AUTORESPONDER_ENABLED?:string};
export const autoRows=<T>(value:unknown):T[]=>{if(!Array.isArray(value))throw new AutoError(503,'Nieprawidlowy rejestr autorespondera. Sprawdz migracje 031/032.');return value as T[];};
type Connection={clientId:string;accessToken:string;refreshToken?:string;expiresAt:number;sellerId?:string};
export async function autoresponderConnection(db:AutoDb,owner:string,env:AutoEnv){
 const rows=autoRows<{sealed:string}>(await db(`allegro_connections?owner_id=eq.${owner}&select=sealed`));
 if(rows.length!==1)throw new AutoError(409,'Najpierw polacz konto Allegro.');
 let sealed=rows[0].sealed;
 const key=await ovokoConnectionKey({ALLEGRO_ENCRYPTION_KEY:env.ALLEGRO_ENCRYPTION_KEY});
 let connection=await openConnection<Connection>(sealed,key,owner);
 if(!connection.clientId||connection.clientId!==env.ALLEGRO_CLIENT_ID)throw new AutoError(409,'Odnow polaczenie aplikacji Allegro.');
 if(!Number.isFinite(connection.expiresAt)||connection.expiresAt<=Date.now()+30000){
  if(!connection.refreshToken||!env.ALLEGRO_CLIENT_SECRET)throw new AutoError(409,'Odnow zgode Allegro na wiadomosci.');
  const response=await fetch('https://allegro.pl/auth/oauth/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:`Basic ${btoa(`${connection.clientId}:${env.ALLEGRO_CLIENT_SECRET}`)}`,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:connection.refreshToken})});
  const token=await response.json() as {access_token?:string;refresh_token?:string;expires_in?:number};
  if(!response.ok||typeof token.access_token!=='string'||!token.access_token||typeof token.refresh_token!=='string'||!token.refresh_token||typeof token.expires_in!=='number'||!Number.isFinite(token.expires_in)||token.expires_in<=60)throw new AutoError(409,'Allegro odrzucilo odnowienie tokenu. Polacz konto ponownie.');
  connection={...connection,accessToken:token.access_token,refreshToken:token.refresh_token,expiresAt:Date.now()+(Number(token.expires_in)-60)*1000};
  const next=await sealConnection(connection,key,owner);
  const saved=autoRows(await db(`allegro_connections?owner_id=eq.${owner}&sealed=eq.${encodeURIComponent(sealed)}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({sealed:next,updated_at:new Date().toISOString()})}));
  if(saved.length!==1)throw new AutoError(409,'Polaczenie zmienilo sie podczas odnowienia. Ponow odczyt.');
  sealed=next;
 }
 if(typeof connection.accessToken!=='string'||!connection.accessToken)throw new AutoError(409,'Brak tokenu Allegro.');
 const call=async(path:string,init:RequestInit={})=>{
  if(!path.startsWith('/')||path.startsWith('//')||/[\\\r\n#]/.test(path))throw new AutoError(400,'Nieprawidlowa sciezka.');
  const url=new URL(`https://api.allegro.pl${path}`),method=init.method||'GET';
  const issue=/^\/sale\/issues\/[0-9a-f-]{36}\/message$/i.test(url.pathname);
  const message=/^\/messaging\/threads\/[A-Za-z0-9_-]{1,200}\/messages$/.test(url.pathname);
  const readable=url.pathname==='/me'||/^\/messaging\/threads(?:\/[A-Za-z0-9_-]{1,200}(?:\/messages)?)?$/.test(url.pathname)||/^\/sale\/issues(?:\/[0-9a-f-]{36}(?:\/chat)?)?$/i.test(url.pathname);
  if(method==='POST'){
   let body;try{body=typeof init.body==='string'?JSON.parse(init.body):null;}catch{throw new AutoError(400,'Nieprawidlowa odpowiedz.');}
   const keys=body&&Object.keys(body).sort().join(',');
   if(url.search||!body||typeof body.text!=='string'||!body.text.trim()||body.text.length>2000||(!issue&&!message)||issue&&(keys!=='attachments,text,type'||body.type!=='REGULAR'||!Array.isArray(body.attachments)||body.attachments.length!==0)||message&&keys!=='text')throw new AutoError(400,'Autoresponder moze jedynie wyslac zwykla odpowiedz tekstowa.');
  }else if(method!=='GET'||!readable)throw new AutoError(400,'Ta operacja nie jest dozwolona w autoresponderze.');
  const headers=new Headers(init.headers);headers.set('Authorization',`Bearer ${connection.accessToken}`);if(!headers.has('Accept'))headers.set('Accept','application/vnd.allegro.public.v1+json');
  const response=await fetch(url.href,{...init,redirect:'manual',signal:AbortSignal.timeout(15000),headers});
  if(!response.ok){await response.body?.cancel();throw new AutoError(response.status===403?409:502,`Allegro HTTP ${response.status}. ${response.status===403?'Odnow zgode na wiadomosci i Dyskusje.':'Sprawdz historie; nie ponawiamy niepewnej wysylki.'}`);}
  return await response.json() as Record<string,unknown>;
 };
 const seller=await call('/me');
 if(typeof seller.id!=='string'||!/^\d{1,30}$/.test(seller.id)||connection.sellerId&&connection.sellerId!==seller.id)throw new AutoError(409,'Nie potwierdzono konta sprzedawcy.');
 return {sellerId:seller.id,sellerLogin:typeof seller.login==='string'?seller.login:null,call,sealed};
}
