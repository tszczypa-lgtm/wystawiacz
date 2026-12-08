export function newSessionName(id: string, now = new Date()) {
  return `Sesja ${now.toLocaleString('pl-PL', { hour12: false })} ${id.slice(0, 8)}`;
}
export type PhotoMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type Photo = { id: string; name: string; mime: PhotoMime; size: number; sha256: string; uri: string; inGallery: boolean };
export type Part = { id: string; comment: string; photos: Photo[]; audio?: { id: string; mime: string; size: number; sha256: string } };
export type Capture = { id: string; name: string; parts: Part[]; currentPartId: string };
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export const photoName = (partId: string, id: string, mime: PhotoMime = 'image/jpeg') => `WYST_${partId}_${id}.${({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[mime]}`;
export async function preparePhoto(copy: () => Promise<void>, file: { readonly size: number; readonly uri: string; digest(algorithm: 'SHA-256'): Promise<string> }, partId: string, id: string, mime: PhotoMime = 'image/jpeg'): Promise<Photo> {
  // Native file copies are asynchronous; metadata is valid only after completion.
  await copy();
  const size = file.size;
  if (!Number.isInteger(size) || size < 1) throw Error(`Kopia zdjecia jest pusta lub nieczytelna (rozmiar: ${size}).`);
  if (size > 20 * 1024 * 1024) throw Error('Zdjecie przekracza 20 MB. Kopia pozostala w aplikacji.');
  const sha256 = await file.digest('SHA-256');
  if (!/^[a-f\d]{64}$/.test(sha256)) throw Error('Nieprawidlowa suma kontrolna kopii zdjecia.');
  return { id, name: photoName(partId, id, mime), mime, size, sha256, uri: file.uri, inGallery: false };
}

export function newCapture(id: string, partId: string): Capture {
  return { id, name: newSessionName(id), parts: [{ id: partId, comment: '', photos: [] }], currentPartId: partId };
}

export function manifest(capture: Capture) {
  return { format: 'wystawiacz-mobile-capture-v1' as const, id:capture.id, name:capture.name, parts:capture.parts.map(part=>({id:part.id,comment:part.comment,photos:part.photos.map(photo=>({id:photo.id,name:photo.name,mime:photo.mime,size:photo.size,sha256:photo.sha256})),...(part.audio?{audio:{id:part.audio.id,mime:part.audio.mime,size:part.audio.size,sha256:part.audio.sha256}}:{})})),currentPartId:capture.currentPartId };
}

export function readCapture(value: unknown): Capture {
  const capture = value as Capture;
  if (!capture || !uuid.test(capture.id) || typeof capture.name !== 'string' || !capture.name.trim() || capture.name.length > 120 || !Array.isArray(capture.parts) || !capture.parts.length || capture.parts.length > 200) throw Error('Nieprawidlowa sesja lokalna.');
  const ids = new Set<string>(); let count = 0;
  for (const part of capture.parts) {
    if (!uuid.test(part.id) || ids.has(part.id) || typeof part.comment !== 'string' || part.comment.length > 6000 || !Array.isArray(part.photos) || part.photos.length > 40) throw Error('Nieprawidlowa czesc.');
    ids.add(part.id); count += part.photos.length;
    for (const photo of part.photos) {
      if (!uuid.test(photo.id) || ids.has(photo.id) || !['image/jpeg','image/png','image/webp'].includes(photo.mime) || photo.name !== photoName(part.id, photo.id, photo.mime) || !Number.isInteger(photo.size) || photo.size < 1 || photo.size > 20 * 1024 * 1024 || !/^[a-f\d]{64}$/.test(photo.sha256) || typeof photo.uri !== 'string' || (photo.uri !== '' && !photo.uri.startsWith('file://')) || typeof photo.inGallery !== 'boolean') throw Error('Nieprawidlowy zapis zdjecia.');
      ids.add(photo.id);
    }
    if(part.audio){const audio=part.audio;if(!uuid.test(audio.id)||ids.has(audio.id)||!['audio/webm','audio/mp4','audio/ogg','audio/wav'].includes(audio.mime)||!Number.isInteger(audio.size)||audio.size<1||audio.size>8*1024*1024||!/^[a-f\d]{64}$/.test(audio.sha256))throw Error('Nieprawidlowe starsze nagranie.');ids.add(audio.id);}
  }
  if (count > 2000 || !capture.parts.some(part => part.id === capture.currentPartId)) throw Error('Nieprawidlowy zakres sesji.');
  return capture;
}
