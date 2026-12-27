export type LocalVehicle={id:string;manufacturer:string;short:string;full?:string};
export type VehicleLookup={state:'selected'|'matched'|'ambiguous'|'none';application:string;ids:string[];source:'selected'|'comment'|'current'|'label'|'catalog'|null;detail:string};
type Signals={selectedId:string;comment:string;title:string;lines:string[];catalog?:{id:string;title:string;excerpt?:string}[]};
const fold=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ł/g,'l')
 .replace(/[^a-z0-9]+/g,' ').replace(/\bvw\b/g,'volkswagen').replace(/\bmercedes benz\b/g,'mercedes').trim().replace(/\s+/g,' ');
export function vehicleModel(vehicle:LocalVehicle){
 const make=vehicle.manufacturer.trim(),short=vehicle.short.trim().split(/\s+(?:(?:19|20)\d{2}\b|\d[.,]\d\b|RHD\b|LHD\b|PHASE\b|diesel\b|HDI\b|DCI\b|TDI\b)/i)[0].trim();
 if(!make||!short||fold(make)===fold(short)||/^(?:oe|inne|unknown)$/i.test(make))return '';
 const value=fold(short).startsWith(fold(make)+' ')?short:make+' '+short;
 return value.length<=70&&!/\b[A-HJ-NPR-Z0-9]{17}\b/i.test(value)?value:'';
}
export function prioritizeLocalVehicles<T extends LocalVehicle>(vehicles:T[],lookup:VehicleLookup){
 return [...vehicles.filter(vehicle=>lookup.ids.includes(vehicle.id)),...vehicles.filter(vehicle=>!lookup.ids.includes(vehicle.id))].slice(0,12).map(vehicle=>({...vehicle,full:''}));
}
function mentioned(application:string,text:string,make=''){
 const phrase=fold(application),normalized=fold(text);
 let index=(' '+normalized+' ').indexOf(' '+phrase+' ');
 // Match a named chassis independently of display order, never digits inside an OEM.
 if(index<0&&make){
  const chassis=phrase.match(/\b(?:[wxcvr]\d{3}|l\d{3}|[efg]\d{2})\b/g)||[];
  const brand=fold(make),brandAt=(' '+normalized+' ').indexOf(' '+brand+' '),rangeAt=brand==='land rover'?(' '+normalized+' ').indexOf(' range rover '):-1;
  if(brandAt>=0||rangeAt>=0)for(const code of chassis){const at=(' '+normalized+' ').indexOf(' '+code+' ');if(at>=0){index=Math.min(at,brandAt>=0?brandAt:rangeAt);break;}}
  if(index<0&&(brandAt>=0||rangeAt>=0)){
   const model=phrase.startsWith(brand+' ')?phrase.slice(brand.length+1):phrase;
   const tokens=model.split(' ');
   if(tokens.length>=2&&tokens.every(token=>(' '+normalized+' ').includes(' '+token+' ')))index=brandAt>=0?brandAt:rangeAt;
  }
 }
 if(index<0)return false;
 const prefix=normalized.slice(0,index).trim();
 return !/(?:nie pasuje(?: do)?|nie do|not for|incompatible with)\s*$/.test(prefix);
}
export function lookupLocalVehicle(vehicles:LocalVehicle[],signals:Signals):VehicleLookup{
 const empty:VehicleLookup={state:'none',application:'',ids:[],source:null,detail:''};
 const selected=vehicles.find(vehicle=>vehicle.id===signals.selectedId);
 if(selected){const application=vehicleModel(selected);if(application)return {state:'selected',application,ids:[selected.id],source:'selected',detail:selected.id};}
 const groups:[VehicleLookup['source'],string,string][]=[['comment',signals.comment,signals.comment],['current',signals.title,signals.title],['label',signals.lines.join('\n'),'Odczyt etykiety'],
  ...(signals.catalog||[]).map(source=>['catalog',source.title+' '+(source.excerpt||''),source.id] as [VehicleLookup['source'],string,string])];
 const catalogHits:{application:string;id:string;detail:string}[]=[];
 for(const [source,text,detail]of groups){
  const found=vehicles.flatMap(vehicle=>{
   const alternate=vehicle.full&&fold(vehicle.full).startsWith(fold(vehicle.manufacturer)+' ')?vehicleModel({...vehicle,short:vehicle.full}):'';
   for(const application of [...new Set([vehicleModel(vehicle),alternate])].filter(Boolean)){
    if(mentioned(application,text,vehicle.manufacturer))return [{application,id:vehicle.id,detail}];
    const shorter=application.replace(/\s+(?:LIFT|FACELIFT|FL)\b/gi,'').trim();
    if(mentioned(shorter,text,vehicle.manufacturer))return [{application:shorter,id:vehicle.id,detail}];
   }
   return [];
  });
  if(source==='catalog'){catalogHits.push(...found);continue;}
  if(found.length)return resolve(found,source,empty);
 }
 return catalogHits.length?resolve(catalogHits,'catalog',empty):empty;
}
const libraryCache=new Map<string,{until:number;vehicles:LocalVehicle[]}>();
export async function readLocalVehicleLibrary(context:{user:{id:string};db:(path:string)=>Promise<unknown>},session:LocalVehicle[]){
 const vehicles=new Map(session.map(vehicle=>[vehicle.id,vehicle])),warnings:string[]=[];
 const cached=libraryCache.get(context.user.id);
 if(cached&&cached.until>Date.now()){
  for(const vehicle of cached.vehicles)if(!vehicles.has(vehicle.id))vehicles.set(vehicle.id,vehicle);
  return {vehicles:[...vehicles.values()],warnings};
 }
 const saved=new Map<string,LocalVehicle>();
 const add=(id:unknown,value:unknown)=>{
  if(typeof id!=='string'||!value||typeof value!=='object')return;
  const row=value as Record<string,unknown>;
  if(typeof row.manufacturer!=='string'||typeof row.short!=='string')return;
  const vehicle={id:id.slice(0,100),manufacturer:row.manufacturer.slice(0,100),short:row.short.slice(0,200),full:''};
  if(typeof row.full==='string'&&fold(row.full).startsWith(fold(vehicle.manufacturer)+' '))vehicle.full=vehicleModel({...vehicle,short:row.full.slice(0,500)});
  if(vehicleModel(vehicle)&&!saved.has(vehicle.id))saved.set(vehicle.id,vehicle);
 };
 try{
  for(const table of ['workspace_vehicles','workspace_sessions']){
   let complete=false;
   for(let offset=0;offset<1000;offset+=100){
    const select=table==='workspace_vehicles'?'id,payload':'vehicles:payload->vehicles';
    const rows=await context.db(`${table}?owner_id=eq.${context.user.id}&select=${select}&order=updated_at.desc,id&limit=100&offset=${offset}`);
    if(!Array.isArray(rows))throw Error('library');
    for(const row of rows){
     if(table==='workspace_vehicles')add(row.id,row.payload);
     else for(const car of Array.isArray(row.vehicles)?row.vehicles:[])add(car?.libraryId||car?.id,car);
    }
    if(rows.length<100){complete=true;break;}
   }
   if(!complete)warnings.push('Lista samochodow: osiagnieto limit historii; nie sprawdzono najstarszych wpisow.');
  }
 }catch{warnings.push('Nie odczytano calej biblioteki samochodow konta. Sprawdzono tylko dostepne wpisy i auta sesji.');}
 if(!warnings.length){if(libraryCache.size>=200)libraryCache.delete(libraryCache.keys().next().value!);libraryCache.set(context.user.id,{until:Date.now()+60000,vehicles:[...saved.values()]});}
 for(const vehicle of saved.values())if(!vehicles.has(vehicle.id))vehicles.set(vehicle.id,vehicle);
 return {vehicles:[...vehicles.values()],warnings};
}
function resolve(found:{application:string;id:string;detail:string}[],source:VehicleLookup['source'],empty:VehicleLookup):VehicleLookup{
 const specific=found.filter(row=>!found.some(other=>fold(other.application).startsWith(fold(row.application)+' ')));
 const models=[...new Set(specific.map(row=>fold(row.application).split(' ').sort().join(' ')))];
 if(models.length!==1)return {...empty,state:'ambiguous',source,detail:'Kilka roznych modeli z listy pasuje do danych.'};
 return {state:'matched',application:specific[0].application,ids:[...new Set(specific.map(row=>row.id))],source,detail:specific[0].detail.slice(0,500)};
}
