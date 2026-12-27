export type CatalogSource={id:string;url:string;number:string;title:string;provider?:'allegro'|'web';excerpt?:string};
export const unrelatedListingSource=(title:string)=>/\b(?:zszywacz|stapler|leitz|drukarka|printer cartridge|toner|kosmetyk|perfumy|perfume|sukienka|buty sportowe|lego|playmobil)\b/i.test(title);
export function sourceIsSoftware(title:string){
 return /\b(?:tuning files?|files? tuning|calibration files?|firmware files?|ecu files?|file service|ori files?|original files?|download|dumps?)\b|\bplik(?:i|ow)? (?:kalibrac|tuning|oprogramowan)/i.test(title);
}
export function sourcePartName(source:Pick<CatalogSource,'title'>&Partial<Pick<CatalogSource,'excerpt'>>):string|null{
 if(sourceIsSoftware(source.title)||unrelatedListingSource(source.title))return null;
 const name=source.title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ł/g,'l');
 const types:[RegExp,string][]=[
  [/sterownik (?:silnika|silnikowy)|komputer (?:silnika|silnikowy)|engine (?:control (?:unit|module)|computer)|motorsteuergerat|centralina (?:motore|iniezione)/,'Sterownik silnika'],
  [/sterownik (?:poduszek|airbag)|airbag (?:control (?:unit|module)|ecu)|srs (?:control (?:unit|module)|ecu)/,'Sterownik poduszek'],
  [/sterownik abs|abs control (?:unit|module)/,'Sterownik ABS'],
  [/sterownik (?:skrzyni|automatycznej skrzyni)|transmission control (?:unit|module)/,'Sterownik skrzyni biegów'],
  [/sterownik (?:klapy|bagaznika)|modul (?:klapy|bagaznika)|(?:tailgate|boot|trunk) control (?:unit|module)|control (?:unit|module) for (?:tailgate|boot|trunk)|gesture (?:gate|tailgate) control/,'Sterownik klapy bagażnika'],
  [/pedal (?:gazu|przyspieszenia)|accelerator pedal|gaspedal/,'Pedał gazu'],
  [/modul oswietlenia (?:wnetrza|wewnetrznego)|interior lighting (?:unit|module)|interior light control/,'Moduł oświetlenia wnętrza'],
  [/panel (?:wielofunkcyjny|multifunkcyjny)|multifunction control panel|multi-function control panel/,'Panel wielofunkcyjny'],
  [/modul (?:kolumny kierowniczej|kierownicy)|steering column (?:control|electronics)|lenks[aä]ulensteuergerat/,'Moduł kolumny kierownicy'],
  [/zwijak (?:airbag|tasmy)|tasma (?:airbag|kierownicy)|clock spring|airbag slip ring|wickelfeder/,'Zwijak taśmy kierownicy'],
  [/panel (?:klimatyzacji|nawiewu)|climate control panel|heater control panel|airco bedieningspaneel|kachel bedieningspaneel|klimabedienteil|commande (?:de )?climatisation|panel (?:de )?climatizacion|aireador central|dash cent(?:er|re) air vent/,'Panel klimatyzacji'],
  [/sterownik (?:drzwi|drzwiami)|modul (?:sterowania |sterujacy )?drzwi|door control (?:unit|module)|door (?:ecu|module)|tursteuergerat|centralina (?:porta|portiera)/,'Sterownik drzwi'],
  [/sterownik (?:parkowania|pdc)|modul (?:sterowania |sterujacy )?parkowani|parking (?:assist |aid |sensor )?(?:control |ecu|module)|parktronic|parkeerhulp/,'Sterownik parkowania'],
  [/blind spot|martwego pola|totwinkel/,'Czujnik martwego pola'],
  [/keyless (?:control|entry)|systemu bezklucz|sterownik klucza bezklucz/,'Sterownik systemu bezkluczykowego'],
  [/silnik (?:podnosnika |podnoszenia |regulacji )?szyb|window (?:regulator )?motor|fensterhebermotor|motor (?:okna|regulacji szyby)/,'Silnik podnośnika szyby'],
  [/gniazdo (?:port )?usb|usb (?:port|socket|hub|interface)/,'Gniazdo USB'],
  [/gniazdo aux|aux terminal/,'Gniazdo AUX'],
  [/przelacznik (?:regulacji )?fotel|seat (?:adjustment |control )?switch/,'Przełącznik regulacji fotela'],
  [/sterownik (?:swiec|podgrzewania swiec)|glow plug (?:control|relay)|glow control/,'Sterownik świec żarowych'],
  [/zestaw wskaznikow|licznik (?:zegary|cyfrowy)|instrument cluster|speedometer/,'Licznik zegary'],
  [/ekran (?:nawigacji|multimedialny)|wyswietlacz (?:nawigacji|multimedialny)|navigation (?:screen|display)|pantalla.*(?:gps|navi)/,'Ekran nawigacji'],
  [/sterownik (?:multimediow|multimediowy)|multimedia control|infotainment control/,'Sterownik multimediów'],
  [/sterownik (?:pompy paliwa|pompowania paliwa)|fuel pump control/,'Sterownik pompy paliwa'],
  [/wzmacniacz (?:audio|dzwieku)|audio amplifier|amplifikator/,'Wzmacniacz audio'],
  [/(?:sterownik|modul sterujacy|przekaznik) (?:wentylator\w*|ventilator\w*)|fan (?:speed )?(?:control (?:unit|module)|controller|relay|module)|(?:control |relay )module.*\bfan\b|(?:boitier|module|relais|commande).*\bventilat\w*|kuhlerlufter|luftersteuergerat/,'Sterownik wentylatora'],
  [/joystick|sterownik ekranu|display control (?:unit|module)|mmi control/,'Sterownik multimediów'],
 ];
 const matches=[...new Set(types.filter(([pattern])=>pattern.test(name)).map(([,value])=>value))];
 if(matches.length)return matches.length===1?matches[0]:null;
 if(source.excerpt){const fromExcerpt=sourcePartName({title:source.excerpt});if(fromExcerpt)return fromExcerpt;}
 if(/\b(?:relay|relais|przekaznik)\b/.test(name))return 'Przekaźnik';
 if(/\b(?:cent(?:er|re) console|console centrale|konsola srodkowa)\b/.test(name))return 'Konsola środkowa';
 return null;
}
export function sourcePartIdentity(sources:(Pick<CatalogSource,'title'>&Partial<Pick<CatalogSource,'excerpt'>>)[]):string|null{
 const names=[...new Set(sources.map(sourcePartName).filter((name):name is string=>Boolean(name)))];
 // Broad marketplace labels do not contradict a more precise description of the same assembly.
 const specific=names.filter(name=>!(name==='Konsola środkowa'&&names.includes('Panel klimatyzacji'))&&!(name==='Przekaźnik'&&names.includes('Sterownik wentylatora')));
 return specific.length===1?specific[0]:null;
}
export type CatalogResearch={status:'not_requested'|'ready'|'empty'|'unavailable';sources:CatalogSource[]};
type Row=Record<string,unknown>;
const row=(value:unknown):Row=>value&&typeof value==='object'&&!Array.isArray(value)?value as Row:{};
const list=(value:unknown)=>Array.isArray(value)?value:[];
const compact=(value:string)=>value.toUpperCase().replace(/[^A-Z0-9]/g,'');
const manufacturerReference=/^(?:\d{9}R|A\d{10}|(?:96|98)\d{8}(?:[A-Z]{2})?|98\d{6}[A-Z]{2}|(?:46|51|52|55|13)\d{6}|\d{5}[A-Z]{2}\d{3}|\d{5}(?:[A-Z]\d{4}|\d{2}[A-Z]\d{2})|(?=[A-Z0-9]{0,2}[A-Z])[A-Z0-9]{3}\d{6}[A-Z]{0,2}|\d{9}[A-Z]{1,2}|[A-Z0-9]{4}\d{2}[A-Z]\d{3}[A-Z]{2})$/;
export function numberFragment(number:string,numbers:string[]){
 const value=compact(number);
 if(manufacturerReference.test(value))return false;
 return value.length>=3&&numbers.some(other=>{const whole=compact(other);return whole.length>=value.length+2&&(whole.startsWith(value)||whole.endsWith(value));});
}
export function localResearchNumbers(entered:string,labels:{number:string;kind:string;legibility:string}[]){
 const usable=(value:string)=>!/^(?:\d{1,2}[./-]\d{1,2}[./-](?:\d{2}|\d{4})|(?:19|20)\d{2}[./-]\d{1,2}[./-]\d{1,2})$/.test(value.trim())&&!/^(?:E\d+\b|\d+\s*R(?:AI)?[- /]|(?:HW|SW|SN|Diagnostic)\b)/i.test(value.trim())&&compact(value).length>=6;
 const score=(item:typeof labels[number])=>{
  const number=compact(item.number);
  const manufacturer=manufacturerReference.test(number);
  return (item.kind==='supplier'?-10:0)+(manufacturer?4:0)+(item.kind==='oem'?1:0)-(number.length>18?30:0);
 };
 const numbers=labels.filter(item=>item.legibility==='clear').map(item=>item.number);
 const candidates=[...(entered?[{number:entered,kind:'unknown',legibility:'clear'}]:[]),...labels.filter(item=>item.legibility==='clear')];
 return [...new Set(candidates.filter(item=>usable(item.number)&&!numberFragment(item.number,numbers)).sort((a,b)=>score(b)-score(a)).map(item=>item.number))];
}
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const cache=new Map<string,{until:number;result:CatalogResearch}>(),limits=new Map<string,number[]>();
export async function researchLocalCatalog(owner:string,numbers:string[],read:(path:string)=>Promise<unknown>):Promise<CatalogResearch>{
 const queries=[...new Set(numbers.map(compact).filter(n=>/^[A-Z0-9]{6,32}$/.test(n)&&/\d/.test(n)&&!/^\d{2,3}R\d/.test(n)))].slice(0,2);
 if(!queries.length)return {status:'empty',sources:[]};
 const key=owner+':'+queries.join(','),now=Date.now(),cached=cache.get(key);if(cached&&cached.until>now)return cached.result;
 const recent=(limits.get(owner)||[]).filter(time=>now-time<60000);if(recent.length>=6)return {status:'unavailable',sources:[]};
 if(limits.size>=200)limits.delete(limits.keys().next().value!);limits.set(owner,[...recent,now]);
 const sources:CatalogSource[]=[];let failed=false;
 for(const number of queries){
  try{
   const data=row(await read('/api/catalog-products?number='+encodeURIComponent(number)));
   for(const value of list(data.products).slice(0,10)){
    const product=row(value),id=String(product.id||''),title=typeof product.name==='string'?product.name.replace(/<[^>]*>/g,'').slice(0,400):'';
    if(!uuid.test(id)||!title)continue;
    const titleMatch=new RegExp('(?:^|[^A-Z0-9])'+number.split('').join('[ .\\/-]*')+'(?:$|[^A-Z0-9])','i').test(title);
    const parameterMatch=list(product.parameters).some(value=>{
     const p=row(value);return typeof p.name==='string'&&/numer.*(?:katalog|cz[eę][sś]ci)|\bmpn\b|\boem\b/i.test(p.name)&&list(p.values).some(v=>typeof v==='string'&&compact(v)===number);
    });
    if(!titleMatch&&!parameterMatch)continue;
    if(!sources.some(s=>s.id===id))sources.push({id,url:'https://api.allegro.pl/sale/products/'+id,number,title});
    if(sources.length>=4)break;
   }
  }catch{failed=true;}
  if(sources.length>=4)break;
 }
 const result:CatalogResearch={status:sources.length?'ready':failed?'unavailable':'empty',sources};
 if(cache.size>=200)cache.delete(cache.keys().next().value!);cache.set(key,{until:now+(failed?15000:300000),result});return result;
}
