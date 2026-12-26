import { accountContext, accountAccess, type AccountEnv } from './account-api';
import { labelImage } from './label-ocr';
import { localLabelSpec, localLabelResult, LocalLabelError } from './local-photo-label';
import { handleLocalDraftAI,cleanupLocalDraftAI } from './local-draft-ai';

export type LocalPhotoEnv = AccountEnv & { LOCAL_PHOTO_AI_ENABLED?: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const fail = (status: number, message: string): never => { throw Object.assign(Error(message), { status }); };
const failures: Record<string, string> = {
  lm_auth: 'LM Studio wymaga autoryzacji lub odrzucilo token. Ustaw lokalny LM_STUDIO_API_TOKEN dla programu komputera AI; nie wysylaj go na czat.',
  lm_memory: 'LM Studio zabraklo RAM lub pamieci GPU. Nie zmieniaj dzialajacego Codera; sprawdz pamiec i ustawienia modelu VL na komputerze AI.',
  lm_projector: 'LM Studio zglosilo blad modulu wizyjnego (mmproj / encoder). Sprawdz, czy pobrano i zaladowano komplet modelu VL z modulem do zdjec.',
  lm_no_vision: 'Wybrany model lub jego zaladowana konfiguracja nie obsluguje zdjec. Wybierz model VL, nie Codera, i sprawdz modul wizyjny.',
  lm_context: 'Zdjecie i instrukcja przekroczyly kontekst modelu w LM Studio. Sprawdz limit kontekstu dla zaladowanego modelu VL.',
  lm_image_format: 'LM Studio odrzucilo format obrazu w API. Potrzebny jest blad z logow LM Studio; nie jest to blad podzialu sesji.',
  lm_model: 'LM Studio nie znalazlo wybranego modelu. Zaladuj pobrany model VL i wybierz go ponownie przy uruchomieniu programu komputera AI.',
  lm_request: 'LM Studio odrzucilo zapytanie (HTTP 400/422). Sprawdz log tej proby w LM Studio; mozliwa niezgodnosc API lub formatu JSON.',
  lm_server: 'Lokalny serwer LM Studio zglosil blad. Sprawdz czerwony wpis w logach LM Studio na komputerze AI.',
  lm_connection: 'Program komputera AI nie moze polaczyc sie z lokalnym serwerem modelu. Sprawdz 127.0.0.1:1234, a w trybie dwoch kart rowniez drugi port z konfiguracji.',
  lm_timeout: 'LM Studio nie zakonczylo odczytu w 4 minuty. Sprawdz szybkosc modelu VL i obciazenie komputera; nie uruchamiaj calej listy.',
  lm_output_limit: 'Model wykorzystal limit odpowiedzi przed zakonczeniem JSON. Nie zastosowano urwanego wyniku.',
  lm_incomplete: 'LM Studio zwrocilo niekompletna odpowiedz zamiast zakonczonego odczytu. Sprawdz log tej proby.',
  lm_json: 'Model nie zwrocil poprawnego JSON w wymaganym formacie. Sprawdz obsluge structured output w LM Studio dla tego modelu.',
  lm_schema: 'Wynik modelu nie przeszedl walidacji oznaczen ze zdjecia. Pola pozostaly bez zmian.',
  lm_label_structure: 'Model zwrocil nieprawidlowa strukture wyniku lub liste numerow. Nie zastosowano danych. Wymagany obiekt z listami lines, numbers, warnings i codes.',
  lm_label_lines: 'Model zwrocil nieprawidlowa liste wierszy etykiety (lines). Nie mozna potwierdzic numerow w zrodle; nie zastosowano danych.',
  lm_label_warnings: 'Model zwrocil nieprawidlowa liste ostrzezen (warnings), zamiast maksymalnie 8 krotkich tekstow. Nie zastosowano danych.',
  lm_label_codes: 'Model zwrocil nieprawidlowa liste typow kodow (codes). Dozwolone sa barcode, qr lub data_matrix. Nie zastosowano danych.',
};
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
async function rpc(env: LocalPhotoEnv, args: Record<string, unknown>, name = 'local_photo_queue') {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) fail(503, 'Brak konfiguracji bazy.');
  const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL || 'https://wgshalvkjfefavnbccil.supabase.co'}/rest/v1/rpc/${name}`, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  });
  if (!response.ok) { await response.body?.cancel(); fail(503, name === 'local_photo_lanes' ? 'Tryb dwoch wykonawcow niedostepny. Sprawdz migracje 035_local_photo_parallel.sql.' : 'Kolejka AI niedostepna. Sprawdz migracje 034_local_photo_ai.sql.'); }
  const data = await bounded(response, 5 * 1024 * 1024);
  const errors: Record<string, [number, string]> = {
    unauthorized: [401, 'Klucz komputera wygasl lub zostal uniewazniony.'], offline: [503, 'Komputer AI jest offline. Nie wyslano zdjec do OpenAI.'],
    busy: [429, args.p_action === 'configure' ? 'Zakoncz lub anuluj aktywne zadania AI przed zmiana liczby wykonawcow.' : 'Kolejka komputera AI jest pelna. Poczekaj.'], conflict: [409, 'Zadanie jest nieaktualne.'], missing: [404, 'Zadanie wygaslo lub zostalo anulowane.'],
  };
  if (data.error) { const [status, message] = errors[data.error] || [400, 'Nieprawidlowa operacja.']; fail(status, message); }
  return data;
}
export async function cleanupLocalPhotoAI(env: LocalPhotoEnv) {
  if (env.LOCAL_PHOTO_AI_ENABLED === undefined) return;
  try { await rpc(env, { p_action: 'cleanup' }); } catch { console.warn('local_photo_ai_cleanup_unavailable'); }
  await cleanupLocalDraftAI(env);
}
export async function handleLocalPhotoAI(request: Request, env: LocalPhotoEnv) {
  if(new URL(request.url).pathname.startsWith('/api/local-photo-ai/draft/'))return handleLocalDraftAI(request,env);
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
        if (input.slot !== undefined && !['gpu-1','gpu-2'].includes(input.slot)) fail(400, 'Nieprawidlowy wykonawca.');
        // Never allow a worker to provide prompts, URLs, credentials or tools.
        const data = await rpc(env, { p_action: 'claim', p_device: token[2], p_hash: await hash(token[1]), p_payload: { model: input.model, ...(input.slot ? {slot:input.slot} : {}) } }, input.slot ? 'local_photo_lanes' : 'local_photo_queue');
        if (data.job) { const spec = localLabelSpec(data.job.image, input.model); data.job.instructions = spec.instructions; data.job.schema = spec.schema; }
        return reply(data);
      }
      if (!uuid.test(input.id) || !uuid.test(input.lease) || typeof input.failed !== 'boolean') fail(400, 'Nieprawidlowe zadanie.');
      if (input.failed) {
        const code = typeof input.failureCode === 'string' && Object.hasOwn(failures,input.failureCode) ? input.failureCode : 'lm_unknown';
        payload = { lease: input.lease, failed: true, result: { failureCode: code, message: code === 'lm_unknown' ? 'LM Studio nie odczytalo zdjecia. Pobierz aktualny program komputera AI, aby zobaczyc konkretny kod bledu, i sprawdz log LM Studio.' : `${failures[code]} [${code}]` } };
      }
      else {
        try {
          const result = localLabelResult(input.result);
          // Readability is not catalog verification; keep the validated model assessment.
          payload = { lease: input.lease, failed: false, result: { ...result, model: 'wlasny-komputer', provider: `local:${token[2]}`, tier: 'review' } };
        } catch (error) {
          if (!(error instanceof LocalLabelError)) throw error;
          payload = { lease: input.lease, failed: true, result: { failureCode: error.code, message: `${failures[error.code]} [${error.code}]` } };
        }
      }
      return reply(await rpc(env, { p_action: 'finish', p_device: token[2], p_hash: await hash(token[1]), p_job: input.id, p_payload: payload }));
    }
    const context = await accountContext(request, env);
    const access = accountAccess(context.account, env.BILLING_ENFORCED === 'true', context.isAdmin);
    if (!access.allowed) return reply({ message: access.reason }, 403);
    if ((request.method !== 'GET' && request.headers.get('Origin') !== url.origin) || (env.APP_ORIGIN && env.APP_ORIGIN !== url.origin)) return reply({ message: 'Nieprawidlowe zrodlo.' }, 403);
    const base = { p_owner: context.user.id };
    if (path === '/status' && request.method === 'GET') {
      const data = await rpc(env, { ...base, p_action: 'status' });
      let parallel = { ready: false, parallelism: 1 };
      try { const lanes = await rpc(env, { ...base, p_action: 'status' }, 'local_photo_lanes'); parallel = { ready: true, parallelism: lanes.parallelism === 2 ? 2 : 1 }; }
      catch { /* Missing optional migration must not disable the existing worker. */ }
      return reply({ ...data, parallel });
    }
    if (path === '/parallelism' && request.method === 'POST') {
      const input = await bounded(request, 256);
      if (!input || ![1,2].includes(input.parallelism)) fail(400, 'Wybierz jednego lub dwoch wykonawcow.');
      return reply(await rpc(env, { ...base, p_action: 'configure', p_payload: { parallelism: input.parallelism } }, 'local_photo_lanes'));
    }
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
