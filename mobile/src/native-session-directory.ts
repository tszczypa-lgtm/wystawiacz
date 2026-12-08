import type { Api } from './api';
import { manifest } from './capture';
import { remoteCapture } from './remote-capture';
import type { Draft, Repository } from './store';

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
export type SessionEntry = { id: string; name: string; updated_at?: string; captureId?: string; workspaceId?: string; format?: string | null; badge?: 'Offline' | 'Zapisana' };
function entries(raw: unknown): SessionEntry[] {
  if (!Array.isArray(raw)) throw Error('Nieprawidlowy katalog sesji. Zachowano kopie telefonu.');
  return raw.map(value => {
    if (!value || !uuid.test(value.id) || typeof value.name !== 'string' || value.captureId !== undefined && !uuid.test(value.captureId) || value.workspaceId !== undefined && !uuid.test(value.workspaceId) || !value.captureId && !value.workspaceId) throw Error('Nieprawidlowa pozycja katalogu sesji.');
    return value as SessionEntry;
  });
}
export function mergeSessions(remote: SessionEntry[], local: Draft[]): SessionEntry[] {
  const drafts = new Map(local.map(value => [value.capture.id, value]));
  const result = remote.map(value => {
    const draft = value.captureId ? drafts.get(value.captureId) : undefined;
    if (value.captureId) drafts.delete(value.captureId);
    return { ...value, ...(draft?.dirty ? { name: draft.capture.name } : {}), badge: draft?.dirty ? 'Offline' as const : 'Zapisana' as const };
  });
  for (const draft of drafts.values()) result.push({ id: draft.capture.id, captureId: draft.capture.id, name: draft.capture.name, updated_at: new Date(draft.updatedAt).toISOString(), badge: draft.dirty || !draft.serverRevision ? 'Offline' : 'Zapisana' });
  return result.sort((a,b) => (Date.parse(b.updated_at || '') || 0) - (Date.parse(a.updated_at || '') || 0));
}
export async function readSessionDirectory(api: Api): Promise<{ sessions: SessionEntry[]; notice: string }> {
  let first: any;
  try { first = await api('/api/workspace/unified-sessions'); }
  catch (error) {
    if ((error as {status?:number}).status !== 404) throw error;
    const legacy = await api('/api/capture/sessions');
    if (!Array.isArray(legacy?.sessions) || legacy.complete === false || legacy.errors?.length) throw Error('Niepelny starszy katalog sesji.');
    return { sessions: entries(legacy.sessions.map((value: any) => ({ ...value, captureId: value.id }))), notice: 'Starszy serwer: widoczne tylko sesje telefonu. Sesje komputerowe sa niedostepne.' };
  }
  const sessions: SessionEntry[] = [], offsets = new Set<number>([0]), identities = new Set<string>();
  let page = first;
  for (;;) {
    if (page?.complete === false || page?.errors?.length || page?.partial === true) throw Error('Niepelny katalog serwera. Nie ukryto bledu; kopie telefonu pozostaja dostepne.');
    if (first.total !== undefined && page.total !== first.total) throw Error('Katalog zmienil sie podczas odczytu. Odswiez liste; niczego nie nadpisano.');
    for (const entry of entries(page?.sessions)) {
      const key = entry.captureId ? 'capture:'+entry.captureId : 'workspace:'+entry.workspaceId;
      if (identities.has(key)) throw Error('Powtorzona pozycja katalogu. Odswiez liste; niczego nie nadpisano.');
      identities.add(key); sessions.push(entry);
    }
    if (page.nextOffset == null) break;
    if (!Number.isSafeInteger(page.nextOffset) || page.nextOffset < 1 || offsets.has(page.nextOffset)) throw Error('Nieprawidlowa paginacja katalogu sesji.');
    offsets.add(page.nextOffset);
    page = await api(`/api/workspace/unified-sessions?offset=${page.nextOffset}`);
  }
  if (first.total !== undefined && (!Number.isSafeInteger(first.total) || first.total !== sessions.length)) throw Error('Nie odczytano wszystkich sesji serwera.');
  return { sessions, notice: '' };
}

export async function readCaptureSession(repo: Repository, api: Api, id: string): Promise<{ draft: Draft; warning: string }> {
  if (!uuid.test(id)) throw Error('Nieprawidlowa sesja.');
  const remote = await api(`/api/capture/session?id=${id}`);
  const local = repo.get(id), value = remoteCapture(remote.payload, local?.capture);
  if (value.id !== id || remote.owner !== repo.owner || !Number.isSafeInteger(remote.revision) || remote.revision < 1) throw Error('Nieprawidlowa sesja lub konto serwera.');
  // Re-read after the request so edits made while the server was loading always win.
  if (local) {
    const differs = JSON.stringify(manifest(local.capture)) !== JSON.stringify(manifest(value));
    if (local.dirty || remote.revision < local.serverRevision || differs && remote.revision <= local.serverRevision) {
      return { draft: local, warning: differs ? 'Konflikt wersji: zachowano kopie telefonu i serwera bez nadpisywania.' : '' };
    }
  }
  return { draft: repo.save({ owner: repo.owner, capture: value, serverRevision: remote.revision, localRevision: (local?.localRevision || 0) + 1, dirty: false, updatedAt: Date.now() }), warning: '' };
}

const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).slice(0,6000) : '';
export type PreviewRow = { title: string; comment: string; price: string; status: string };
export function workspacePreview(raw: any): PreviewRow[] {
  if (!raw || !['wystawiacz-beta-session','wystawiacz-allegro-session'].includes(raw.format) || !Array.isArray(raw.products)) throw Error('Nieznany format podgladu. Niczego nie zmieniono.');
  return raw.products.map((product: any, index: number) => {
    if (!product || typeof product !== 'object') throw Error('Nieprawidlowa aukcja w podgladzie.');
    const price = typeof product.price === 'object' && product.price ? [text(product.price.amount),text(product.price.currency)].filter(Boolean).join(' ') : text(product.price);
    return { title: text(product.title) || `Aukcja ${index+1}`, comment: text(product.betaComment ?? product.comment), price, status: text(product.status || product.betaAIStatus || (product.allegroOfferId ? 'Allegro: '+text(product.allegroOfferId) : '')) };
  });
}
