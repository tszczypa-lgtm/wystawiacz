import { manifest, readCapture, type Capture } from './capture';
import type { Withdrawal } from './withdrawal';
import { validateCapture } from './capture-wire';
export type Draft = { owner: string; capture: Capture; serverRevision: number; localRevision: number; dirty: boolean; updatedAt: number; claimedBy?: string };
export type Settings = { cameraMode: 'auto' | 'landscape'; speech: 'ask' | 'system' | 'local'; autoSync: boolean; flash?: 'off'|'on'|'auto'; grid?: boolean };
export const defaultSettings: Settings = { cameraMode: 'auto', speech: 'ask', autoSync: true };
export type Disk = { read(key: string): string | null; write(key: string, text: string): void; keys(): string[] };
export function pairStore(disk: Disk) {
  function read<T>(key: string, validate: (value: any) => T): T | null {
    const records: { revision: number; value: T }[] = []; let exists = false;
    for (const slot of [0, 1]) {
      const raw = disk.read(`${key}-${slot}.json`); if (raw === null) continue; exists = true;
      try { const data = JSON.parse(raw); if (Number.isSafeInteger(data.revision) && data.revision > 0) records.push({ revision: data.revision, value: validate(data.value) }); } catch { /* The other slot is an independent recovery copy. */ }
    }
    if (!records.length && exists) throw Error(`Nie odczytano lokalnego zapisu ${key}. Niczego nie nadpisano.`);
    return records.sort((a,b) => b.revision-a.revision)[0]?.value || null;
  }
  function write<T>(key: string, value: T, validate: (value: any) => T) {
    read(key, validate);
    let revision = 0;
    for (const slot of [0,1]) try { const data = JSON.parse(disk.read(`${key}-${slot}.json`) || 'null'); if (Number.isSafeInteger(data?.revision) && data.revision > 0) { validate(data.value); revision = Math.max(revision, data.revision); } } catch {}
    const next = revision + 1;
    disk.write(`${key}-${next % 2}.json`, JSON.stringify({ revision: next, value: validate(value) }));
  }
  return { read, write };
}
export function createRepository(owner: string, disk: Disk) {
  if (owner !== 'local' && !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(owner)) throw Error('Nieprawidlowy wlasciciel sesji.');
  const pair = pairStore(disk);
  const validate = (value: Draft): Draft => {
    if (!value || value.owner !== owner || !Number.isSafeInteger(value.serverRevision) || value.serverRevision < 0 || !Number.isSafeInteger(value.localRevision) || value.localRevision < 1 || typeof value.dirty !== 'boolean') throw Error('Nieprawidlowy zapis konta.');
    readCapture(value.capture); return value;
  };
  const get = (id: string) => pair.read(`session-${id}`, validate);
  const save = (draft: Draft) => { validate(draft); pair.write(`session-${draft.capture.id}`, draft, validate); return draft; };
  function update(id: string, change: (draft: Draft) => Draft) { const old = get(id); if (!old) throw Error('Brak lokalnej sesji.'); return save(change(old)); }
  function put(capture: Capture) {
    const old = get(capture.id);
    const changed = !old || JSON.stringify(manifest(old.capture)) !== JSON.stringify(manifest(capture));
    return save({ owner, capture, serverRevision: old?.serverRevision || 0, localRevision: (old?.localRevision || 0)+1, dirty: Boolean(old?.dirty || changed), updatedAt: Date.now(), ...(old?.claimedBy ? { claimedBy: old.claimedBy } : {}) });
  }
  const list = (claimOwner?:string) => [...new Set(disk.keys().map(key=>key.match(/^session-([a-f\d-]{36})-[01]\.json$/i)?.[1]).filter((id): id is string=>!!id))].map(id=>get(id)!).filter(value=>value && (!value.claimedBy || value.claimedBy===claimOwner)).sort((a,b)=>b.updatedAt-a.updatedAt);
  return { owner, get, save, update, put, list,
    jobs() { return pair.read('operations', validateJobs)?.items || []; },
    saveJobs(items: Withdrawal[]) { pair.write('operations', { owner, items }, validateJobs); },
    settings() { return pair.read('settings', value => {
      if (!['auto','landscape'].includes(value?.cameraMode) || !['ask','system','local'].includes(value?.speech) || typeof value.autoSync !== 'boolean') throw Error('Nieprawidlowe ustawienia.');
      if(value.flash!==undefined&&!['off','on','auto'].includes(value.flash)||value.grid!==undefined&&typeof value.grid!=='boolean')throw Error('Nieprawidlowe ustawienia aparatu.');
      return value as Settings;
    }) || { ...defaultSettings }; },
    saveSettings(value: Settings) { pair.write('settings', value, value=>value); },
  };
  function validateJobs(value: {owner:string;items:Withdrawal[]}) {
    if(value?.owner!==owner||!Array.isArray(value.items)||value.items.length>2000||value.items.some(item=>!item||!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(item.id)||!['new','preparing','prepared','executing','checked'].includes(item.phase)||!Array.isArray(item.targets)||item.targets.some(target=>!['allegro','ovoko'].includes(target))))throw Error('Nieprawidlowa historia operacji. Nie zostala nadpisana.');
    return value;
  }
}
export type Repository = ReturnType<typeof createRepository>;
export function claimDraft(source:Repository,target:Repository,id:string){
  if(source.owner!=='local'||target.owner==='local')throw Error('Nieprawidlowe przypisanie sesji.');
  const draft=source.get(id);if(!draft)throw Error('Brak starej sesji.');
  if(draft.claimedBy&&draft.claimedBy!==target.owner)throw Error('Ta sesja zostala juz przypisana do innego konta.');
  const existing=target.get(id);
  if(existing&&JSON.stringify(manifest(existing.capture))!==JSON.stringify(manifest(draft.capture)))throw Error('To konto ma juz inna wersje tej sesji. Niczego nie nadpisano.');
  source.save({...draft,claimedBy:target.owner});
  return existing || target.save({...draft,owner:target.owner,serverRevision:0,dirty:true,claimedBy:undefined,updatedAt:Date.now()});
}
export async function syncDraft(repo: Repository, id: string, request: (path: string, options?: RequestInit) => Promise<any>) {
  if (repo.owner === 'local') throw Error('Zaloguj sie, aby zapisac sesje na komputerze.');
  const draft = repo.get(id); if (!draft) throw Error('Brak sesji.');
  const payload = manifest(draft.capture), encoded = JSON.stringify(payload);
  let saved: any;
  try { saved = await request(`/api/capture/session?id=${id}`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({revision:draft.serverRevision,payload}) }); }
  catch(error) {
    if ((error as {status?:number}).status !== 409) throw error;
    const remote = await request(`/api/capture/session?id=${id}`);
    if (JSON.stringify(validateCapture(remote.payload)) !== encoded) throw Error('Konflikt: te sesje zmieniono na innym urzadzeniu. Nie nadpisano serwera ani telefonu.');
    saved = remote;
  }
  if (!Number.isSafeInteger(saved.revision) || saved.revision < 1 || saved.owner !== repo.owner) throw Error('Nie potwierdzono wersji lub konta zapisu.');
  repo.update(id, latest=>({...latest,serverRevision:saved.revision,dirty:true}));
  const confirmed = await request(`/api/capture/session?id=${id}`);
  if (confirmed.owner !== repo.owner || confirmed.revision !== saved.revision || JSON.stringify(validateCapture(confirmed.payload)) !== encoded) throw Error('Serwer nie potwierdzil identycznej sesji. Kopia pozostala na telefonie.');
  return repo.update(id, latest=>({...latest,dirty:JSON.stringify(manifest(latest.capture)) !== encoded}));
}
