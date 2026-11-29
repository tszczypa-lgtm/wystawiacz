"use client";
import {useEffect,useRef,useState,type RefObject} from "react";
import {fitCameraFrame,type CameraMode} from "@/lib/mobile-camera";
type Props={videoRef:RefObject<HTMLVideoElement|null>;active:boolean;revision:number;mode:CameraMode;onReady:(value:boolean)=>void;onError:(message:string)=>void};
export function CameraPreview(props:Props){
 const stage=useRef<HTMLDivElement>(null),latest=useRef(props);latest.current=props;
 const [bounds,setBounds]=useState({width:0,height:0}),[aspect,setAspect]=useState(4/3);
 useEffect(()=>{if(!stage.current)return;const element=stage.current,measure=()=>setBounds({width:element.clientWidth,height:element.clientHeight}),observer=new ResizeObserver(measure);measure();observer.observe(element);return()=>observer.disconnect();},[]);
 useEffect(()=>{
  latest.current.onReady(false);if(!props.active)return;
  let cancelled=false,stream:MediaStream|undefined;
  const stop=()=>stream?.getTracks().forEach(track=>track.stop());
  void(async()=>{try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error("Podglad wymaga HTTPS i dostepu do aparatu.");
   stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:2560},height:{ideal:1920}}});
   if(cancelled){stop();return;}const video=latest.current.videoRef.current;if(!video){stop();return;}
   video.srcObject=stream;video.muted=true;await video.play();if(cancelled){stop();return;}
   if(video.videoWidth&&video.videoHeight)setAspect(video.videoWidth/video.videoHeight);
   latest.current.onReady(true);
   for(const track of stream.getVideoTracks())track.addEventListener("ended",()=>{if(!cancelled){latest.current.onReady(false);latest.current.onError("Aparat zostal zatrzymany. Wlacz podglad ponownie.");}});
  }catch(error){stop();if(!cancelled){latest.current.onReady(false);latest.current.onError((error as Error).name==="NotAllowedError"?"Zezwol tej stronie na dostep do aparatu.":"Nie uruchomiono aparatu. Sprawdz uprawnienia lub uzyj aparatu systemowego w ustawieniach.");}}})();
  return()=>{cancelled=true;stop();const video=latest.current.videoRef.current;if(video)video.srcObject=null;};
 },[props.active,props.revision]);
 const frame=fitCameraFrame(bounds.width,bounds.height,props.mode==="landscape"?4/3:aspect);
 return <div ref={stage} className="relative h-full min-h-0 w-full overflow-hidden bg-black" aria-label="Podglad aparatu"><div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-lg ring-1 ring-inset ring-white/15" style={{width:frame.width||"100%",height:frame.height||"100%"}}><video ref={props.videoRef} autoPlay muted playsInline className="h-full w-full" style={{objectFit:props.mode==="landscape"?"cover":"contain"}} onLoadedMetadata={event=>{const video=event.currentTarget;if(video.videoWidth&&video.videoHeight)setAspect(video.videoWidth/video.videoHeight);}} onResize={event=>{const video=event.currentTarget;if(video.videoWidth&&video.videoHeight)setAspect(video.videoWidth/video.videoHeight);}}/>{props.mode==="landscape"&&<span className="absolute bottom-2 right-2 rounded bg-black/60 px-2 py-1 text-xs text-white/80">4:3</span>}</div></div>;
}
