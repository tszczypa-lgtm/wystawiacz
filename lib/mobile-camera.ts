export type CameraMode="auto"|"landscape";
export function cameraCrop(width:number,height:number,mode:CameraMode){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<2||height<2)throw Error("Podglad aparatu nie jest jeszcze gotowy.");
 let sw=width,sh=height;
 if(mode==="landscape"){if(width/height>4/3)sw=height*4/3;else sh=width*3/4;}
 return{sx:(width-sw)/2,sy:(height-sh)/2,sw,sh,width:Math.round(sw),height:Math.round(sh)};
}
export function fitCameraFrame(width:number,height:number,aspect:number){if(width<=0||height<=0||aspect<=0)return{width:0,height:0};const w=Math.min(width,height*aspect);return{width:w,height:w/aspect};}
function canvasPhoto(source:CanvasImageSource,width:number,height:number,mode:CameraMode):Promise<Blob>{
 const crop=cameraCrop(width,height,mode),canvas=document.createElement("canvas");canvas.width=crop.width;canvas.height=crop.height;
 const context=canvas.getContext("2d");if(!context)throw Error("Nie uruchomiono zapisu zdjecia.");
 context.drawImage(source,crop.sx,crop.sy,crop.sw,crop.sh,0,0,crop.width,crop.height);
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Nie zapisano klatki aparatu.")),"image/jpeg",0.94));
}
export async function takeCameraPhoto(video:HTMLVideoElement,mode:CameraMode){
 if(video.readyState<2)throw Error("Poczekaj na podglad aparatu.");
 const track=(video.srcObject as MediaStream|null)?.getVideoTracks()[0];
 const Capture=(window as unknown as {ImageCapture?:new(track:MediaStreamTrack)=>{takePhoto:()=>Promise<Blob>}}).ImageCapture;
 if(!track||!Capture)throw Error("Ten telefon nie udostepnia zdjec HD z podgladu. W ustawieniach wybierz Aparat telefonu - nie zapisano slabszej klatki video.");
 const blob=await new Capture(track).takePhoto();
 return normalizeCapturePhoto(blob,mode);
}
export async function normalizeCapturePhoto(blob:Blob,mode:CameraMode="auto"){
 if(mode==="auto"&&["image/jpeg","image/png","image/webp"].includes(blob.type))return blob;
 const image=new Image(),url=URL.createObjectURL(blob);
 try{image.src=url;await image.decode();if(image.naturalWidth*image.naturalHeight>30000000)throw Error("Zdjecie jest za duze do przetworzenia na telefonie.");return await canvasPhoto(image,image.naturalWidth,image.naturalHeight,mode);}
 finally{URL.revokeObjectURL(url);}
}
