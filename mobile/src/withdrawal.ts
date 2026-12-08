import { expandInventoryWithdrawal, type CombinedPart } from './combined-inventory';
import type { InventoryJob } from './portal-types';
import type { Api } from './api';
export type Withdrawal = {id:string;name:string;offerId:string|null;partId:string|null;targets:string[];phase:'new'|'preparing'|'prepared'|'executing'|'checked';job?:InventoryJob;error?:string};
export const withdrawalConfirmed = (item:Withdrawal) => !!item.job && item.job.state !== 'prepared' && ['done','not_requested'].includes(item.job.allegro) && ['done','not_requested'].includes(item.job.ovoko);
export function withdrawalPlan(rows:CombinedPart[],scope:string,uuid:()=>string,existing:Withdrawal[]):Withdrawal[]{
  if(!rows.length||rows.length>200)throw Error('Zaznacz od 1 do 200 czesci.');
  const plan=expandInventoryWithdrawal(rows,scope);
  if(plan.length>1000||plan.some(item=>!item.targets.length))throw Error('Niepelna grupa lub brak wybranego kanalu.');
  if(plan.some(item=>existing.some(old=>old.phase!=='new'&&!withdrawalConfirmed(old)&&((item.offerId&&item.offerId===old.offerId)||(item.partId&&item.partId===old.partId)))))throw Error('Te czesc ma juz operacje do sprawdzenia. Najpierw sprawdz jej wynik w Historii operacji.');
  return plan.map(item=>({id:uuid(),name:item.row.name,offerId:item.offerId,partId:item.partId,targets:item.targets,phase:'new'}));
}
function verifiedJob(value:InventoryJob,id:string){const legs=['pending','running','submitted','done','uncertain','not_requested'];if(!value||value.id!==id||value.kind!=='withdraw'||!['prepared','running','settled'].includes(value.state)||!legs.includes(value.allegro)||!legs.includes(value.ovoko)||typeof value.closed!=='boolean')throw Error('Nie potwierdzono identyfikatora lub stanu operacji.');return value;}
export async function executeWithdrawal(item:Withdrawal,api:Api,save:(item:Withdrawal)=>void,canContinue:()=>boolean){
  if(item.phase!=='new'&&item.phase!=='prepared')throw Error('Operacji nie ponawiamy. Sprawdz wynik.');
  let next={...item,error:undefined};
  const operation=(body:object)=>api<InventoryJob>('/api/ovoko/inventory-actions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  try{
    if(!canContinue())throw Error('Zatrzymano przed wysylka.');
    if(next.phase==='new'){
      next={...next,phase:'preparing'};save(next);
      const job=verifiedJob(await operation({operation:'prepare',requestId:next.id,kind:'withdraw',offerId:next.offerId,partId:next.partId,targets:next.targets}),next.id);
      if(job.state!=='prepared'){save({...next,phase:'checked',job});return;}
      next={...next,phase:'prepared',job};save(next);
    }else{
      const job=verifiedJob(await operation({operation:'status',jobId:next.id}),next.id);
      if(job.state!=='prepared'){save({...next,phase:'checked',job});return;}
    }
    if(!canContinue())return;
    next={...next,phase:'executing'};save(next);
    const job=verifiedJob(await operation({operation:'execute',jobId:next.id,confirm:true}),next.id);
    next={...next,phase:'checked',job};save(next);
  }catch(error){save({...next,error:(error as Error).message||'Nie potwierdzono wyniku. Sprawdz wynik bez ponawiania.'});}
}
export async function checkWithdrawal(item:Withdrawal,api:Api){
  const job=verifiedJob(await api<InventoryJob>('/api/ovoko/inventory-actions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'status',jobId:item.id})}),item.id);
  return {...item,job,error:undefined,phase:item.phase==='prepared'&&job.state==='prepared'?'prepared' as const:'checked' as const};
}
