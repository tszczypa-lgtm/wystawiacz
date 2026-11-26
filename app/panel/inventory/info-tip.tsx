"use client";
import {useId,useState} from "react";

export function InfoTip({text}:{text:string}){
 const id=useId(),[position,setPosition]=useState<{left:number;top:number}|null>(null);
 function show(element:HTMLElement){const rect=element.getBoundingClientRect();setPosition({left:Math.max(8,Math.min(window.innerWidth-296,rect.left)),top:Math.max(8,Math.min(window.innerHeight-190,rect.bottom+6))});}
 return <span className="inline-flex align-middle text-xs font-normal" onMouseEnter={event=>show(event.currentTarget)} onMouseLeave={()=>setPosition(null)}>
  <button type="button" aria-label="Informacja" aria-describedby={position?id:undefined} aria-expanded={!!position} className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/40 text-[10px] text-white/80" onFocus={event=>show(event.currentTarget)} onBlur={()=>setPosition(null)} onClick={event=>{event.preventDefault();event.stopPropagation();show(event.currentTarget);}} onKeyDown={event=>{if(event.key==="Escape")setPosition(null);}}>i</button>
  {position&&<span id={id} role="tooltip" className="fixed z-[100] w-72 max-w-[calc(100vw-16px)] rounded border border-white/30 bg-[#14223a] p-3 text-left text-xs leading-5 text-white shadow-xl" style={position}>{text}</span>}
 </span>;
}
