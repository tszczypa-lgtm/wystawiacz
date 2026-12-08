import type {accountContext} from "./account-api";
import {handleAllegroApi} from "./allegro-api";
import {bulkOvokoPart} from "./ovoko-bulk";
import type {OvokoPublishEnv} from "./ovoko-publish";
import {OvokoError} from "./ovoko-read";
import {ovokoSourcePreview} from "./ovoko-preparation";
import {workspaceVehicleId} from "./workspace-vehicles";
import {validateWheelInput} from "./ovoko-wheel-fields";

export async function workspaceListingOvoko(request:Request,env:OvokoPublishEnv,context:Awaited<ReturnType<typeof accountContext>>,input:Record<string,unknown>){
 const {wheel,...rest}=input;input=rest;validateWheelInput(wheel);
 if(Object.keys(input).some(key=>!["operation","offerId","vehicleId","price","stockMode","binding","notes","expectedSource","prepared","categoryId"].includes(key))||!["prepare","item"].includes(String(input.operation))||typeof input.offerId!=="string"||!/^\d{1,30}$/.test(input.offerId)||input.vehicleId!==undefined&&input.vehicleId!==""&&!workspaceVehicleId(input.vehicleId)||typeof input.notes!=="string"||input.notes.length>40000||typeof input.price!=="string"||!/^\d{1,7}(\.\d{1,2})?$/.test(input.price)||Number(input.price)<=0||input.categoryId!==undefined&&(typeof input.categoryId!=="string"||input.categoryId!==""&&!/^[1-9]\d{0,11}$/.test(input.categoryId)))throw new OvokoError(400,"Sprawdz dane wystawienia Ovoko.");
 let expected=input.expectedSource;
 let allegroStatus:string|undefined;
 if(input.operation==="prepare"){
  const response=await handleAllegroApi(new Request(`${new URL(request.url).origin}/api/allegro/ovoko-source/${input.offerId}`,{headers:{Authorization:request.headers.get("Authorization")||""}}),env);
  const body=await response.json() as Record<string,unknown>;
  if(!response.ok){
   if(body.code==="allegro_offer_unavailable")return {activationPending:true,sourceUnavailable:true,allegroStatus:"UNKNOWN",retryAfter:3,message:String(body.message)};
   throw new OvokoError(response.status,String(body.message||"Nie odczytano wystawionej oferty Allegro."),typeof body.code==="string"?body.code:undefined);
  }
  const source=ovokoSourcePreview(body.offer,input.offerId,()=>input.notes as string);
  allegroStatus=source.status;
  if(["ACTIVATING","INACTIVE"].includes(source.status)){
   const offer=body.offer as Record<string,any>;
   const errors=Array.isArray(offer?.validation?.errors)?offer.validation.errors:[];
   const details=errors.map((error:Record<string,unknown>)=>String(error.userMessage||error.message||"")).filter(Boolean).join("; ").slice(0,800);
   if(details)throw new OvokoError(409,`Allegro nie potwierdzilo aktywacji: ${details}. Popraw istniejaca oferte Allegro; nie wystawiaj jej ponownie.`);
   return {activationPending:true,allegroStatus:source.status,retryAfter:3,message:"Allegro jeszcze nie potwierdzilo aktywacji istniejacej oferty. Czekam z wysylka do Ovoko."};
  }
  expected={title:source.title,price:source.price,currency:source.currency,stock:source.stock,status:source.status,condition:source.condition,images:source.images,...(source.stockUnit?{stockUnit:source.stockUnit}:{})};
 }
 const result=await bulkOvokoPart(request,env,context,{operation:input.operation,offerId:input.offerId,...(input.vehicleId?{workspaceVehicleId:input.vehicleId}:{}),allowTechnicalModel:true,adjustment:{mode:"fixed",value:input.price},binding:input.binding,notes:input.notes,expectedSource:expected,...(input.operation==="item"?{prepared:input.prepared}:{}),stockMode:input.stockMode,...(input.categoryId?{overrides:{categoryId:input.categoryId}}:{}),...(wheel?{wheel}:{})});
 return {...result,expectedSource:expected,...(allegroStatus?{allegroStatus}:{})};
}
