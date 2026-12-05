import {OvokoError} from "./ovoko-read";
import {ovokoWriteClient,ovokoWriteDigest} from "./ovoko-write-client";

type Data=Record<string,any>;
type Remote=(path:string,options?:RequestInit)=>Promise<Data>;
function input(value:Data,keys:string[]){
 if(Object.keys(value).some(key=>!["operation","id","expected","changes"].includes(key))||!["read","save"].includes(value.operation)||typeof value.id!=="string"||!/^\d{1,30}$/.test(value.id))throw new OvokoError(400,"Nieprawidlowa edycja oferty.");
 if(value.operation==="save"){
  if(typeof value.expected!=="string"||!/^[a-f0-9]{64}$/.test(value.expected)||!value.changes||typeof value.changes!=="object"||Array.isArray(value.changes)||!Object.keys(value.changes).length||Object.keys(value.changes).some(key=>!keys.includes(key)))throw new OvokoError(400,"Nieprawidlowe pola edycji.");
  for(const [key,text] of Object.entries(value.changes)){
   if(typeof text!=="string"||text.includes("\0")||text.length>(key==="description"?40000:key==="title"?75:255)||key==="title"&&!text.trim()||key==="price"&&(!/^\d{1,7}(\.\d{1,2})?$/.test(text)||Number(text)<=0))throw new OvokoError(400,"Sprawdz tytul, opis, numer i cene.");
  }
 }
}
const escape=(text:string)=>text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function formattedDescription(text:string){
 let list=false,html="";
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim();if(!line){if(list)html+="</ul>";list=false;continue;}
  const bold=(value:string)=>escape(value).replace(/\*\*([^*]+)\*\*/g,"<b>$1</b>");
  if(line.startsWith("- ")){if(!list)html+="<ul>";list=true;html+=`<li>${bold(line.slice(2))}</li>`;}
  else{if(list)html+="</ul>";list=false;html+=`<p>${bold(line)}</p>`;}
 }
 return html+(list?"</ul>":"");
}
async function preview(id:string,values:Data,raw:unknown){return{id,values,revision:await ovokoWriteDigest(JSON.stringify(raw))};}
async function verify(read:()=>Promise<Data>,matches:(value:Data)=>boolean){
 let after=await read();
 for(let attempt=0;attempt<2&&!matches(after);attempt++){await new Promise(resolve=>setTimeout(resolve,750));after=await read();}
 return{after,confirmed:matches(after)};
}
export async function editAllegroOffer(remote:Remote,value:Data,owner:string){
 input(value,["title","description","price","descriptionFormat"]);
 if(value.operation==="save"&&value.changes.descriptionFormat!==undefined&&(value.changes.descriptionFormat!=="markdown"||value.changes.description===undefined))throw new OvokoError(400,"Nieprawidlowy format opisu.");
 const read=async()=>{
  const owned=await remote(`/sale/offers?offer.id=${value.id}&limit=1`,{signal:AbortSignal.timeout(10000)});
  if(!Array.isArray(owned.offers)||owned.offers.length!==1||String(owned.offers[0].id)!==value.id)throw new OvokoError(404,"Oferta nie nalezy do polaczonego konta Allegro.");
  const seller=await remote("/me",{signal:AbortSignal.timeout(10000)});if(!/^\d{1,30}$/.test(String(seller.id)))throw new OvokoError(409,"Nie potwierdzono konta Allegro.");
  const row=await remote(`/sale/product-offers/${value.id}`,{signal:AbortSignal.timeout(10000)});
  const values={title:String(row.name||""),description:(row.description?.sections||[]).flatMap((section:Data)=>(section.items||[]).filter((item:Data)=>item.type==="TEXT").map((item:Data)=>String(item.content||""))).join("\n"),descriptionFormat:"html",price:String(row.sellingMode?.price?.amount||""),currency:String(row.sellingMode?.price?.currency||"")};
  return{row,...await preview(value.id,values,{owner,seller:seller.id,name:row.name,description:row.description,price:row.sellingMode?.price})};
 };
 const current=await read();
 if(value.operation==="read")return{id:current.id,values:current.values,revision:current.revision};
 if(value.expected!==current.revision)throw new OvokoError(409,"Oferta Allegro zmienila sie od otwarcia edycji. Otworz ja ponownie; niczego nie zapisano.");
 const patch:Data={};
 if(value.changes.title!==undefined)patch.name=value.changes.title.trim();
 if(value.changes.price!==undefined){if(!["PLN","EUR","CZK","HUF"].includes(current.values.currency))throw new OvokoError(409,"Nie potwierdzono waluty Allegro.");patch.sellingMode={price:{amount:value.changes.price,currency:current.values.currency}};}
 if(value.changes.description!==undefined){
  const images=(current.row.description?.sections||[]).map((section:Data)=>({items:(section.items||[]).filter((item:Data)=>item.type==="IMAGE")})).filter((section:Data)=>section.items.length);
  patch.description={sections:[{items:[{type:"TEXT",content:value.changes.descriptionFormat==="markdown"?formattedDescription(value.changes.description):`<p>${escape(value.changes.description).replace(/\r?\n/g,"<br>")}</p>`}]},...images]};
 }
 try{
  await remote(`/sale/product-offers/${value.id}`,{method:"PATCH",signal:AbortSignal.timeout(20000),headers:{"Content-Type":"application/vnd.allegro.public.v1+json"},body:JSON.stringify(patch)});
  const {after,confirmed}=await verify(read,after=>Object.entries(value.changes).every(([key,text])=>key==="descriptionFormat"|| (key==="description"?JSON.stringify(after.row.description)===JSON.stringify(patch.description):key==="price"?Number(after.values[key])===Number(text):String(after.values[key]).trim()===String(text).trim())));
  return{state:confirmed?"done":"uncertain",...after,row:undefined,message:confirmed?"Zapisano zmiany Allegro.":"Wyslano edycje Allegro, ale nie potwierdzono wszystkich zmian. Sprawdz oferte; nie ponawiamy automatycznie."};
 }catch{return{state:"uncertain",message:"Nie potwierdzono wyniku edycji Allegro. Sprawdz oferte; nie ponawiamy automatycznie."};}
}
export async function editOvokoOffer(credentials:Parameters<typeof ovokoWriteClient>[0],value:Data,owner:string){
 input(value,["description","price","number","currency"]);
 if(value.operation==="save"&&value.changes.currency!==undefined&&(!["PLN","EUR"].includes(value.changes.currency)||value.changes.price===undefined))throw new OvokoError(400,"Potwierdz walute przy zmianie ceny Ovoko.");
 if(!/^[1-9]\d{0,11}$/.test(value.id))throw new OvokoError(400,"Nieprawidlowe ID Ovoko.");
 const remote=ovokoWriteClient(credentials);
 const read=async()=>{
  const response=await remote(`/get/part/${value.id}`),rows=Array.isArray(response.list)?response.list.flat(1):[];
  if(rows.length!==1||String(rows[0]?.id)!==value.id)throw new OvokoError(404,"Nie potwierdzono czesci na polaczonym koncie Ovoko.");
  const row=rows[0],values={description:String(row.notes||""),price:String(row.price||""),number:String(row.manufacturer_code||""),currency:String(row.original_currency||"")};
  return preview(value.id,values,{owner,account:credentials.username.trim().toLowerCase(),values});
 };
 const current=await read();if(value.operation==="read")return current;
 if(current.revision!==value.expected)throw new OvokoError(409,"Czesc Ovoko zmienila sie od otwarcia edycji. Otworz ja ponownie.");
 const form=new URLSearchParams({part_id:value.id});
 for(const [key,text] of Object.entries(value.changes))if(key!=="currency")form.set(({description:"notes",price:"price",number:"manufacturer_code"} as Data)[key],String(text));
 if(value.changes.price!==undefined){
  const known=["PLN","EUR"].includes(current.values.currency),currency=known?current.values.currency:value.changes.currency;
  if(!["PLN","EUR"].includes(currency)||known&&value.changes.currency!==undefined&&value.changes.currency!==currency)throw new OvokoError(409,"Nie potwierdzono waluty Ovoko. Wybierz walute ceny w edytorze.");
  form.set("original_currency",currency);
 }
 try{
  await remote("/crm/updatePart",form);
  const {after,confirmed}=await verify(read,after=>Object.entries(value.changes).every(([key,text])=>key==="currency"?!after.values.currency||after.values.currency===text:key==="price"?Number(after.values[key])===Number(text):after.values[key]===text));
  return{state:confirmed?"done":"uncertain",...after,message:confirmed?value.changes.currency&&!after.values.currency?"Zapisano zmiany Ovoko. Waluta zgodnie z Twoim wyborem; API nie zwraca jej w odczycie.":"Zapisano zmiany Ovoko.":"Nie potwierdzono wszystkich zmian Ovoko. Sprawdz czesc; nie ponawiamy automatycznie."};
 }catch{return{state:"uncertain",message:"Nie potwierdzono wyniku edycji Ovoko. Sprawdz czesc; nie ponawiamy automatycznie."};}
}
