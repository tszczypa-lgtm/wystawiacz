import { validateCapture } from './capture-wire';
import { readCapture, type Capture, type PhotoMime } from './capture';
export function remoteCapture(raw:unknown, previous?:Capture):Capture{
  const parsed=validateCapture(raw);
  return readCapture({id:parsed.id,name:parsed.name,currentPartId:parsed.currentPartId,parts:parsed.parts.map(part=>({id:part.id,comment:part.comment,...(part.audio?{audio:part.audio}:{}),photos:part.photos.map(file=>{
    const local=previous?.parts.flatMap(part=>part.photos).find(photo=>photo.id===file.id&&photo.sha256===file.sha256);
    return{...file,mime:file.mime as PhotoMime,uri:local?.uri||'',inGallery:local?.inGallery||false};
  })}))});
}
