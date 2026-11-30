"use client";
import {useEffect,useState} from "react";
import {captureFileKey,captureRead} from "@/lib/mobile-capture-client";
import type {CaptureFile} from "@/lib/mobile-capture";

export function SavePhoto({db,session,part,photo,onError,compact=false,disabled=false}:{db:IDBDatabase;session:string;part:string;photo:CaptureFile;onError:(message:string)=>void;compact?:boolean;disabled?:boolean}){
 const [file,setFile]=useState<File>(),[url,setUrl]=useState("");
 useEffect(()=>{let active=true,url="";setFile(undefined);setUrl("");void captureRead<Blob>(db,"files",captureFileKey(session,part,photo.id)).then(blob=>{if(blob&&active){setFile(new File([blob],photo.name,{type:blob.type}));url=URL.createObjectURL(blob);setUrl(url);}}).catch(()=>onError("Nie odczytano zdjecia."));return()=>{active=false;if(url)URL.revokeObjectURL(url);};},[db,session,part,photo.id,photo.name]);
 const supported=!!file&&!!navigator.canShare?.({files:[file]});
 const style="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-cyan-800 p-2 font-bold disabled:opacity-40";
 return <div className={compact?"rounded-xl bg-black/80 p-2":""}>{compact&&<p className="mb-1 text-center text-xs text-white/80">Zdjecie jest w pamieci aplikacji</p>}<div className="flex shrink-0 gap-2 text-sm">{!file?<button className={style} disabled>Przygotowuje zapis...</button>:supported?<button className={style} disabled={disabled} title="W menu telefonu wybierz Zapisz obraz / Zapisz w Zdjeciach, jesli dostepne." onClick={()=>{void navigator.share({files:[file]}).catch(error=>{if(error.name!=="AbortError")onError("Nie otwarto zapisu. Otworz galerie aplikacji i uzyj Pobierz zdjecie.");});}}>{compact?"Zapisz zdjecie w telefonie":"Zapisz / udostepnij zdjecie"}</button>:null}{file&&(!compact||!supported)&&<a className={`${style} ${disabled?"pointer-events-none opacity-40":""}`} aria-disabled={disabled} tabIndex={disabled?-1:undefined} href={url} download={photo.name}>{compact?"Zapisz zdjecie w telefonie":"Pobierz zdjecie"}</a>}</div>{compact&&<p className="mt-1 text-center text-xs text-white/80">{supported?"W menu wybierz Zapisz obraz / Zdjecia":"Pobieranie zapisuje plik; folder wybiera telefon"}</p>}</div>;
}
