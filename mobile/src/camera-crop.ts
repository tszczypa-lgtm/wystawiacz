export type CameraMode="auto"|"landscape";
export function cameraCrop(width:number,height:number,mode:CameraMode){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<2||height<2)throw Error("Podglad aparatu nie jest jeszcze gotowy.");
 let sw=width,sh=height;
 if(mode==="landscape"){if(width/height>4/3)sw=height*4/3;else sh=width*3/4;}
 return{sx:(width-sw)/2,sy:(height-sh)/2,sw,sh,width:Math.round(sw),height:Math.round(sh)};
}