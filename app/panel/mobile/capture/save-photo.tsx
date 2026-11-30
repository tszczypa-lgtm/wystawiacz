"use client";
import {useEffect,useState} from "react";
import {captureFileKey,captureRead} from "@/lib/mobile-capture-client";
import type {CaptureFile} from "@/lib/mobile-capture";

export function SavePhoto({db,session,part,photo,onError}:{db:IDBDatabase;session:string;part:string;photo:CaptureFile;onError:(message:string)=>void}){
 const [file,setFile]=useState<File>(),[url,setUrl]=useState("");
 useEffect(()=>{let active=true,url="";setFile(undefined);setUrl("");void captureRead<Blob>(db,"files",captureFileKey(session,part,photo.id)).then(blob=>{if(blob&&active){setFile(new File([blob],photo.name,{type:blob.type}));url=URL.createObjectURL(blob);setUrl(url);}}).catch(()=>onError("Nie odczytano zdjecia."));return()=>{active=false;if(url)URL.revokeObjectURL(url);};},[db,session,part,photo.id,photo.name]);
 const supported=!!file&&!!navigator.canShare?.({files:[file]});
 return <div className="flex shrink-0 gap-2 text-sm">{supported?<button className="min-h-11 flex-1 rounded-lg bg-cyan-900 p-2" disabled={!file} onClick={()=>{if(file)void navigator.share({files:[file]}).catch(error=>{if(error.name!=="AbortError")onError("Nie otwarto zapisu. Uzyj Pobierz zdjecie.");});}}>Zapisz / udostepnij zdjecie</button>:null}<a className="flex min-h-11 flex-1 items-center justify-center rounded-lg border border-white/25 p-2" href={url||undefined} download={photo.name}>Pobierz zdjecie</a></div>;
}
