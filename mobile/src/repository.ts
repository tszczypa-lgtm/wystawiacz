import { Directory, File, Paths } from 'expo-file-system';
import { createRepository, claimDraft, type Repository } from './store';
import { readCapture } from './capture';

export const photosDirectory = new Directory(Paths.document, 'capture');
export function openRepository(owner: string) {
  photosDirectory.create({ idempotent:true, intermediates:true });
  const dir = new Directory(photosDirectory, 'accounts', owner);
  dir.create({ idempotent:true, intermediates:true });
  return createRepository(owner, {
    read(key) { const file = new File(dir,key); return file.exists ? file.textSync() : null; },
    write(key,text) { const file = new File(dir,key); file.create({overwrite:true}); file.writeSync(text); },
    keys: () => dir.list().map(file=>file.name),
  });
}
export async function importLegacy() {
  const repo = openRepository('local');
  if (new File(photosDirectory,'native-v2-imported.json').exists) return;
  const saved: {revision:number;capture:ReturnType<typeof readCapture>}[] = []; let exists=false;
  for(const slot of [0,1]) {
    const file = new File(photosDirectory,`session-${slot}.json`); if(!file.exists)continue;exists=true;
    try { const data=JSON.parse(await file.text()); if(Number.isSafeInteger(data.revision)&&data.revision>0)saved.push({revision:data.revision,capture:readCapture(data.capture)}); }catch{}
  }
  if(exists&&!saved.length)throw Error('Nie odczytano sesji ze starej aplikacji. Nie usunieto jej ani zdjec.');
  const old=saved.sort((a,b)=>b.revision-a.revision)[0];
  if(old&&!repo.get(old.capture.id))repo.put(old.capture);
  const marker=new File(photosDirectory,'native-v2-imported.json');marker.create({overwrite:true});marker.writeSync('true');
}
export function claimLocal(target:Repository,id:string){
  return claimDraft(openRepository('local'),target,id);
}
