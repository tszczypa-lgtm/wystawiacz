import { accountContext, accountAccess, type AccountEnv } from './account-api';
import { labelImage, labelRequest, labelResult } from './label-ocr';

export type LocalPhotoEnv = AccountEnv & { LOCAL_PHOTO_AI_ENABLED?: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const fail = (status: number, message: string): never => { throw Object.assign(Error(message), { status }); };
async function bounded(request: Request | Response, limit: number) {
  if (Number(request.headers.get('Content-Length')) > limit) fail(413, 'Za duzo danych.');
  const reader = request.body?.getReader(); if (!reader) fail(400, 'Brak JSON.');
  const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const next = await reader!.read(); if (next.done) break; size += next.value.length; if (size > limit) { await reader!.cancel(); fail(413, 'Za duzo danych.'); } chunks.push(next.value); } }
  finally { reader!.releaseLock(); }
  const all = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(all));
}
async function hash(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), n => n.toString(16).padStart(2, '0')).join('');
}
async function rpc(env: LocalPhotoEnv, args: Record<string, unknown>) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) fail(503, 'Brak konfiguracji bazy.');
  const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL || 'https://wgshalvkjfefavnbccil.supabase.co'}/rest/v1/rpc/local_photo_queue`, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  });
  if (!response.ok) { await response.body?.cancel(); fail(503, 'Kolejka AI niedostepna. Sprawdz migracje 034_local_photo_ai.sql.'); }
  const data = await bounded(response, 5 * 1024 * 1024);
  const errors: Record<string, [number, string]> = {
    unauthorized: [401, 'Klucz komputera wygasl lub zostal uniewazniony.'], offline: [503, 'Komputer AI jest offline. Nie wyslano zdjec do OpenAI.'],
    busy: [429, 'Kolejka komputera AI jest pelna. Poczekaj.'], conflict: [409, 'Zadanie jest nieaktualne.'], missing: [404, 'Zadanie wygaslo lub zostalo anulowane.'],
  };
  if (data.error) { const [status, message] = errors[data.error] || [400, 'Nieprawidlowa operacja.']; fail(status, message); }
  return data;
}
export async function cleanupLocalPhotoAI(env: LocalPhotoEnv) {
  if (env.LOCAL_PHOTO_AI_ENABLED === undefined) return;
  try { await rpc(env, { p_action: 'cleanup' }); } catch { console.warn('local_photo_ai_cleanup_unavailable'); }
}
export async function handleLocalPhotoAI(request: Request, env: LocalPhotoEnv) {
  try {
    if (env.LOCAL_PHOTO_AI_ENABLED !== 'true') return reply({ message: 'Wlasny komputer AI nie jest jeszcze wlaczony na serwerze.' }, 503);
    const url = new URL(request.url), path = url.pathname.slice('/api/local-photo-ai'.length);
    const worker = ['/claim', '/finish'].includes(path);
    if (worker) {
      if (request.method !== 'POST') return reply({ message: 'Wymagany POST.' }, 405);
      if (request.headers.has('Origin')) return reply({ message: 'To polaczenie jest tylko dla programu komputera AI.' }, 403);
      const token = request.headers.get('Authorization')?.match(/^Bearer (lpa_([0-9a-f-]{36})\.[0-9a-f]{64})$/);
      if (!token || !uuid.test(token[2])) return reply({ message: 'Nieprawidlowy klucz komputera.' }, 401);
      const input = await bounded(request, 32768);
      if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'Nieprawidlowy JSON.');
      let payload;
      if (path === '/claim') {
        if (typeof input.model !== 'string' || !input.model || input.model.length > 160) fail(400, 'Nieprawidlowy model.');
        // Never allow a worker to provide prompts, URLs, credentials or tools.
        const data = await rpc(env, { p_action: 'claim', p_device: token[2], p_hash: await hash(token[1]), p_payload: { model: input.model } });
        if (data.job) { const spec = labelRequest(data.job.image, input.model); data.job.instructions = spec.instructions; data.job.schema = spec.text.format.schema; }
        return reply(data);
      }
      if (!uuid.test(input.id) || !uuid.test(input.lease) || typeof input.failed !== 'boolean') fail(400, 'Nieprawidlowe zadanie.');
      if (input.failed) payload = { lease: input.lease, failed: true, result: { message: 'LM Studio nie odczytalo zdjecia. Sprawdz model wizyjny i jego lokalny serwer.' } };
      else {
        const result = labelResult({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(input.result) }] }] });
        // Local OCR always requires the seller to verify numbers; no automatic OEM fill.
        result.numbers = result.numbers.map(item => ({ ...item, legibility: 'uncertain' }));
        payload = { lease: input.lease, failed: false, result: { ...result, model: 'wlasny-komputer', provider: `local:${token[2]}`, tier: 'review' } };
      }
      return reply(await rpc(env, { p_action: 'finish', p_device: token[2], p_hash: await hash(token[1]), p_job: input.id, p_payload: payload }));
    }
    const context = await accountContext(request, env);
    const access = accountAccess(context.account, env.BILLING_ENFORCED === 'true', context.isAdmin);
    if (!access.allowed) return reply({ message: access.reason }, 403);
    if ((request.method !== 'GET' && request.headers.get('Origin') !== url.origin) || (env.APP_ORIGIN && env.APP_ORIGIN !== url.origin)) return reply({ message: 'Nieprawidlowe zrodlo.' }, 403);
    const base = { p_owner: context.user.id };
    if (path === '/status' && request.method === 'GET') return reply(await rpc(env, { ...base, p_action: 'status' }));
    if (path === '/device' && request.method === 'POST') {
      const id = crypto.randomUUID();
      const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('');
      const token = `lpa_${id}.${secret}`;
      return reply({ ...await rpc(env, { ...base, p_action: 'register', p_device: id, p_hash: await hash(token) }), token });
    }
    if (path === '/device' && request.method === 'DELETE') return reply(await rpc(env, { ...base, p_action: 'revoke' }));
    const id = url.searchParams.get('id') || '';
    if (!uuid.test(id)) return reply({ message: 'Nieprawidlowe ID zadania.' }, 400);
    if (path === '/job' && request.method === 'POST') {
      if (!request.headers.get('Content-Type')?.startsWith('application/json')) fail(400, 'Wymagany JSON.');
      const image = labelImage(await bounded(request, 4 * 1024 * 1024 + 128));
      return reply(await rpc(env, { ...base, p_action: 'enqueue', p_job: id, p_payload: { image, imageHash: await hash(image) } }));
    }
    if (path === '/job' && request.method === 'GET') return reply(await rpc(env, { ...base, p_action: 'read', p_job: id }));
    if (path === '/job' && request.method === 'DELETE') return reply(await rpc(env, { ...base, p_action: 'cancel', p_job: id }));
    return reply({ message: 'Nieznana operacja.' }, 404);
  } catch (error) {
    const status = Number((error as { status?: number })?.status) || (error instanceof SyntaxError || error instanceof Error && ['image','schema'].includes(error.message) ? 400 : 503);
    return reply({ message: status === 400 ? 'Nieprawidlowe zdjecie lub wynik analizy.' : status === 503 ? 'Nie uzyskano odczytu z komputera AI. Sprawdz polaczenie i migracje 034. Nie uzyto platnego AI.' : error instanceof Error ? error.message : 'Blad komputera AI.' }, status);
  }
}
