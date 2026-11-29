"use client";
import {useState} from "react";
import {createSupabaseBrowserClient} from "@/lib/supabase";
let loading:Promise<void>|undefined;
type EditorWindow=Window&{PublishedOfferEditor?:{open:(options:Record<string,unknown>)=>Promise<void>}};
export function PublishedEditButton({offerId,partIds,label,disabled=false,onSaved}:{offerId?:string;partIds:string[];label:string;disabled?:boolean;onSaved?:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 return <><button className="max-w-full truncate text-left hover:text-orange-300 disabled:opacity-40" disabled={disabled||busy} onClick={async()=>{
  setBusy(true);setError("");try{
   if(!(window as EditorWindow).PublishedOfferEditor)await (loading||=new Promise<void>((resolve,reject)=>{const script=document.createElement("script");script.src="/wystawiacz/published-offer-editor.js?v=1";script.onload=()=>resolve();script.onerror=()=>{loading=undefined;reject(Error("Nie wczytano edycji."));};document.head.appendChild(script);}));
   await (window as EditorWindow).PublishedOfferEditor!.open({offerId,partIds,notify:setError,onSaved,request:async(path:string,body:unknown)=>{
    const {data}=await createSupabaseBrowserClient().auth.getSession();
    const response=await fetch(path,{method:"POST",cache:"no-store",headers:{Authorization:`Bearer ${data.session?.access_token||""}`,"Content-Type":"application/json"},body:JSON.stringify(body)}),value=await response.json() as Record<string,unknown>;
    if(!response.ok)throw Error(typeof value.message==="string"?value.message:"Nie potwierdzono edycji.");return value;
   }});
  }catch(error){setError((error as Error).message);}finally{setBusy(false);}
 }}>{label}</button>{error&&<span role="alert" className="block text-xs text-amber-200">{error}</span>}</>;
}
