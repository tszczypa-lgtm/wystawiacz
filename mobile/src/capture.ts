export type Photo = { id: string; name: string; mime: 'image/jpeg'; size: number; sha256: string; uri: string; inGallery: boolean };
export type Part = { id: string; comment: string; photos: Photo[] };
export type Capture = { id: string; name: string; parts: Part[]; currentPartId: string };
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export function newCapture(id: string, partId: string): Capture {
  return { id, name: 'Zdjecia ' + new Date().toLocaleDateString('pl-PL'), parts: [{ id: partId, comment: '', photos: [] }], currentPartId: partId };
}

export function manifest(capture: Capture) {
  return { format: 'wystawiacz-mobile-capture-v1' as const, ...capture, parts: capture.parts.map(part => ({ ...part, photos: part.photos.map(({ uri: _uri, inGallery: _gallery, ...photo }) => photo) })) };
}

export function readCapture(value: unknown): Capture {
  const capture = value as Capture;
  if (!capture || !uuid.test(capture.id) || typeof capture.name !== 'string' || !capture.name.trim() || capture.name.length > 120 || !Array.isArray(capture.parts) || !capture.parts.length || capture.parts.length > 200) throw Error('Nieprawidlowa sesja lokalna.');
  const ids = new Set<string>(); let count = 0;
  for (const part of capture.parts) {
    if (!uuid.test(part.id) || ids.has(part.id) || typeof part.comment !== 'string' || part.comment.length > 6000 || !Array.isArray(part.photos) || part.photos.length > 40) throw Error('Nieprawidlowa czesc.');
    ids.add(part.id); count += part.photos.length;
    for (const photo of part.photos) {
      if (!uuid.test(photo.id) || ids.has(photo.id) || photo.name !== `WYST_${part.id}_${photo.id}.jpg` || photo.mime !== 'image/jpeg' || !Number.isInteger(photo.size) || photo.size < 1 || photo.size > 20 * 1024 * 1024 || !/^[a-f\d]{64}$/.test(photo.sha256) || typeof photo.uri !== 'string' || !photo.uri.startsWith('file://') || typeof photo.inGallery !== 'boolean') throw Error('Nieprawidlowy zapis zdjecia.');
      ids.add(photo.id);
    }
  }
  if (count > 2000 || !capture.parts.some(part => part.id === capture.currentPartId)) throw Error('Nieprawidlowy zakres sesji.');
  return capture;
}
