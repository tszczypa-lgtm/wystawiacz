import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Crypto from 'expo-crypto';
import * as Sharing from 'expo-sharing';
import { photoName, preparePhoto, manifest, type Capture, type PhotoMime } from './capture';
import { photosDirectory } from './repository';
import { cameraCrop, type CameraMode } from './camera-crop';
import { writeZip } from './zip';

export async function makePhoto(source:{uri:string;width:number;height:number;mime?:string},partId:string,mode:CameraMode='auto'){
  let uri=source.uri,mime:PhotoMime=['image/jpeg','image/png','image/webp'].includes(source.mime||'image/jpeg')?(source.mime||'image/jpeg') as PhotoMime:'image/jpeg';
  if(mode==='landscape'||!['image/jpeg','image/png','image/webp'].includes(source.mime||'image/jpeg')){
    if(source.width*source.height>30000000)throw Error('Zdjecie ma ponad 30 MP. Do przycinania lub konwersji wybierz mniejszy oryginal; nie zapisano slabszego zdjecia.');
    const context=ImageManipulator.manipulate(uri);
    try{
      if(mode==='landscape'){const crop=cameraCrop(source.width,source.height,mode);context.crop({originX:Math.floor(crop.sx),originY:Math.floor(crop.sy),width:Math.floor(crop.sw),height:Math.floor(crop.sh)});}
      const image=await context.renderAsync();
      try{uri=(await image.saveAsync({format:SaveFormat.JPEG,compress:1})).uri;mime='image/jpeg';}finally{image.release();}
    }finally{context.release();}
  }
  const id=Crypto.randomUUID(),file=new File(photosDirectory,photoName(partId,id,mime));
  return preparePhoto(()=>new File(uri).copy(file),file,partId,id,mime);
}
export function discardNewPhoto(photo:{uri:string;name:string}){
  const file=new File(photo.uri);
  if(!photo.uri.startsWith(photosDirectory.uri)||file.name!==photo.name||!/^WYST_[a-f\d-]{36}_[a-f\d-]{36}\.(jpg|png|webp)$/i.test(file.name))throw Error('Nie usunieto pliku spoza nowej kopii aplikacji.');
  if(file.exists)file.delete();
}
export function photoBatches(capture:Capture){
  const result:Capture['parts'][number]['photos'][]=[];let batch:Capture['parts'][number]['photos']=[],size=0;
  for(const photo of capture.parts.flatMap(part=>part.photos)){if(size+photo.size>60*1024*1024){result.push(batch);batch=[];size=0;}batch.push(photo);size+=photo.size;}
  if(batch.length)result.push(batch);return result;
}
export async function shareCapture(capture:Capture,batchIndex?:number){
  if(!await Sharing.isAvailableAsync())throw Error('Udostepnianie plikow jest niedostepne na tym telefonie. Zdjecia pozostaja w galerii.');
  const dir=new Directory(Paths.cache,'exports');dir.create({idempotent:true,intermediates:true});
  const manifestFile=new File(dir,`sesja-${capture.id}.json`);manifestFile.create({overwrite:true});manifestFile.writeSync(JSON.stringify(manifest(capture)));
  if(batchIndex===undefined){await Sharing.shareAsync(manifestFile.uri,{mimeType:'application/json',dialogTitle:'Kopia sesji - bez zdjec'});return;}
  const photos=photoBatches(capture)[batchIndex];if(!photos?.length)throw Error('Nie znaleziono paczki zdjec.');
  if(photos.some(photo=>!photo.uri||!new File(photo.uri).exists))throw Error('Brak lokalnych oryginalow. Zdjecia tej sesji moga byc na innym telefonie.');
  const output=new File(dir,`zdjecia-${capture.id}-${batchIndex+1}.zip`);output.create({overwrite:true});const handle=output.open(FileMode.WriteOnly);
  try{
    await writeZip([{name:'sesja-telefon.json',size:manifestFile.size,read:()=>manifestFile.bytes()},...photos.map(photo=>({name:photo.name,size:photo.size,read:async()=>{
      const file=new File(photo.uri);if(await file.digest('SHA-256')!==photo.sha256)throw Error('Oryginal zdjecia zmienil sie. Nie wyeksportowano zmienionych danych.');return file.bytes();
    }}))],bytes=>handle.writeBytes(bytes));
  }finally{handle.close();}
  await Sharing.shareAsync(output.uri,{mimeType:'application/zip',dialogTitle:'Zdjecia do Wystawiacza'});
}
