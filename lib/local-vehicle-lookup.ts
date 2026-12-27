export type LocalVehicle={id:string;manufacturer:string;short:string;full?:string};
export type VehicleLookup={state:'selected'|'matched'|'ambiguous'|'none';application:string;ids:string[];source:'selected'|'comment'|'current'|'label'|'catalog'|null;detail:string};
type Signals={selectedId:string;comment:string;title:string;lines:string[];catalog?:{id:string;title:string}[]};
const fold=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ł/g,'l')
 .replace(/[^a-z0-9]+/g,' ').replace(/\bvw\b/g,'volkswagen').replace(/\bmercedes benz\b/g,'mercedes').trim().replace(/\s+/g,' ');
export function vehicleModel(vehicle:LocalVehicle){
 const make=vehicle.manufacturer.trim(),short=vehicle.short.trim().split(/\s+(?:(?:19|20)\d{2}\b|\d[.,]\d\b|RHD\b|LHD\b|PHASE\b|diesel\b|HDI\b|DCI\b|TDI\b)/i)[0].trim();
 if(!make||!short||fold(make)===fold(short)||/^(?:oe|inne|unknown)$/i.test(make))return '';
 const value=fold(short).startsWith(fold(make)+' ')?short:make+' '+short;
 return value.length<=70&&!/\b[A-HJ-NPR-Z0-9]{17}\b/i.test(value)?value:'';
}
export function prioritizeLocalVehicles<T extends LocalVehicle>(vehicles:T[],lookup:VehicleLookup){
 return [...vehicles.filter(vehicle=>lookup.ids.includes(vehicle.id)),...vehicles.filter(vehicle=>!lookup.ids.includes(vehicle.id))].slice(0,12);
}
function mentioned(application:string,text:string){
 const phrase=fold(application),normalized=fold(text),index=(' '+normalized+' ').indexOf(' '+phrase+' ');
 if(index<0)return false;
 const prefix=normalized.slice(0,index).trim();
 return !/(?:nie pasuje(?: do)?|nie do|not for|incompatible with)\s*$/.test(prefix);
}
export function lookupLocalVehicle(vehicles:LocalVehicle[],signals:Signals):VehicleLookup{
 const empty:VehicleLookup={state:'none',application:'',ids:[],source:null,detail:''};
 const selected=vehicles.find(vehicle=>vehicle.id===signals.selectedId);
 if(selected){const application=vehicleModel(selected);if(application)return {state:'selected',application,ids:[selected.id],source:'selected',detail:selected.id};}
 const groups:[VehicleLookup['source'],string,string][]=[['comment',signals.comment,signals.comment],['current',signals.title,signals.title],['label',signals.lines.join('\n'),'Odczyt etykiety'],
  ...(signals.catalog||[]).map(source=>['catalog',source.title,source.id] as [VehicleLookup['source'],string,string])];
 const catalogHits:{application:string;id:string;detail:string}[]=[];
 for(const [source,text,detail]of groups){
  const found=vehicles.map(vehicle=>({application:vehicleModel(vehicle),id:vehicle.id,detail})).filter(row=>row.application&&mentioned(row.application,text));
  if(source==='catalog'){catalogHits.push(...found);continue;}
  if(found.length)return resolve(found,source,empty);
 }
 return catalogHits.length?resolve(catalogHits,'catalog',empty):empty;
}
function resolve(found:{application:string;id:string;detail:string}[],source:VehicleLookup['source'],empty:VehicleLookup):VehicleLookup{
 const specific=found.filter(row=>!found.some(other=>fold(other.application).startsWith(fold(row.application)+' ')));
 const models=[...new Set(specific.map(row=>fold(row.application)))];
 if(models.length!==1)return {...empty,state:'ambiguous',source,detail:'Kilka roznych modeli z listy pasuje do danych.'};
 return {state:'matched',application:specific[0].application,ids:[...new Set(specific.map(row=>row.id))],source,detail:specific[0].detail.slice(0,500)};
}
