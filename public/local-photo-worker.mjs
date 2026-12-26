import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const LOCAL = 'http://127.0.0.1:1234';
export function localEndpoint(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || Number(url.port)<1024 || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw Error('Serwer modelu musi byc lokalny: http://127.0.0.1:PORT.');
  return url.origin;
}
const failure = (code, status) => Object.assign(Error(`LM Studio: ${code}${status ? ` (HTTP ${status})` : ''}`), { failureCode: code });
export function classifyLMFailure(status, detail = '') {
  if ([401,403].includes(status)) return 'lm_auth';
  if (/out of memory|insufficient.{0,30}memory|not enough.{0,30}memory|failed.{0,30}alloc|cuda.{0,30}alloc|vk_error_out_of_device_memory/i.test(detail)) return 'lm_memory';
  if (/mmproj|projector|vision encoder|image encoder/i.test(detail)) return 'lm_projector';
  if (/does not support.{0,20}(image|vision)|not.{0,15}(vision|multimodal)|image.{0,15}not supported|text.only/i.test(detail)) return 'lm_no_vision';
  if (/context.{0,20}(length|window)|exceed.{0,30}context|too many tokens|n_ctx/i.test(detail)) return 'lm_context';
  if (/base64|data.?uri|image_url|decode.{0,20}image/i.test(detail)) return 'lm_image_format';
  if (status === 404 || /model.{0,20}not (found|loaded)/i.test(detail)) return 'lm_model';
  return [400,422].includes(status) ? 'lm_request' : 'lm_server';
}
export function safeFailureCode(error) {
  if (error?.name === 'TimeoutError') return 'lm_timeout';
  return new Set(['lm_auth','lm_memory','lm_projector','lm_no_vision','lm_context','lm_image_format','lm_model','lm_request','lm_server','lm_connection','lm_timeout','lm_output_limit','lm_incomplete','lm_json','lm_schema']).has(error?.failureCode) ? error.failureCode : 'lm_unknown';
}
export function validateConfig(raw) {
  const url = new URL(raw.server);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || url.port) throw Error('Adres serwera musi byc originem HTTPS, bez sciezki i hasla.');
  if (!/^lpa_[0-9a-f-]{36}\.[0-9a-f]{64}$/.test(raw.token)) throw Error('Nieprawidlowy klucz komputera AI.');
  if (raw.workers !== undefined) {
    if (!Array.isArray(raw.workers) || raw.workers.length !== 2) throw Error('Tryb rownolegly wymaga dwoch wykonawcow.');
    const workers=raw.workers.map((worker,index)=>{
      if (!worker || typeof worker !== 'object') throw Error('Nieprawidlowy wykonawca.');
      const endpoint=localEndpoint(worker.endpoint);
      if (worker.model !== undefined && (typeof worker.model !== 'string' || !worker.model || worker.model.length>160 || /coder|embedding/i.test(worker.model))) throw Error('Wymagany model wizyjny, nie Coder.');
      return {endpoint,slot:`gpu-${index+1}`,...(worker.model?{model:worker.model}:{})};
    });
    if (workers[0].endpoint===workers[1].endpoint) throw Error('Dwie karty wymagaja dwoch osobnych lokalnych serwerow.');
    return { server: url.origin, token: raw.token, workers };
  }
  return { server: url.origin, token: raw.token };
}
export async function boundedJSON(response, max = 32768) {
  const reader = response.body?.getReader(); if (!reader) throw Error('Brak odpowiedzi.');
  const chunks = []; let size = 0;
  try { while (true) { const next = await reader.read(); if (next.done) break; size += next.value.length; if (size > max) { await reader.cancel(); throw Error('Odpowiedz za duza.'); } chunks.push(next.value); } }
  finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function remote(config, path, body, signal, fetcher = fetch) {
  if (!['claim', 'finish'].includes(path)) throw Error('Niedozwolona operacja komputera AI.');
  const response = await fetcher(`${config.server}/api/local-photo-ai/${path}`, { method: 'POST', redirect: 'error', signal,
    headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) { await response.body?.cancel(); throw Object.assign(Error(`Serwer Wystawiacza: HTTP ${response.status}`), { status: response.status }); }
  return boundedJSON(response, path === 'claim' ? 5 * 1024 * 1024 : 32768);
}
export async function analyze(job, model, signal, fetcher = fetch, localToken = '', endpoint = LOCAL) {
  endpoint=localEndpoint(endpoint);
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(job.image) || job.image.length > 4194304 || typeof job.instructions !== 'string' || job.instructions.length > 8000 || !job.schema) throw Error('Nieprawidlowe zadanie.');
  let response;
  try { response = await fetcher(`${endpoint}/v1/chat/completions`, { method: 'POST', redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', ...(localToken ? { Authorization: `Bearer ${localToken}` } : {}) },
    body: JSON.stringify({ model, temperature: 0, stream: false, max_tokens: 1800,
      messages: [{ role: 'system', content: job.instructions }, { role: 'user', content: [
        { type: 'text', text: 'Odczytaj widoczne oznaczenia z jednej fotografii. Nie zgaduj. Zwroc tylko JSON.' },
        { type: 'image_url', image_url: { url: job.image } },
      ] }], response_format: { type: 'json_schema', json_schema: { name: 'part_label', strict: true, schema: job.schema } } }),
  }); } catch (error) { if (signal?.aborted) throw error; throw failure('lm_connection'); }
  if (!response.ok) {
    let detail = '';
    try { detail = JSON.stringify(await boundedJSON(response,16384)); } catch { /* Never return raw LM errors, paths, prompts or image data. */ }
    throw failure(classifyLMFailure(response.status,detail),response.status);
  }
  let data;
  try { data = await boundedJSON(response); } catch { if (signal?.aborted) throw signal.reason; throw failure('lm_json'); }
  if (data.choices?.[0]?.finish_reason === 'length') throw failure('lm_output_limit');
  if (data.choices?.[0]?.finish_reason !== 'stop' || typeof data.choices?.[0]?.message?.content !== 'string') throw failure('lm_incomplete');
  try { return JSON.parse(data.choices[0].message.content); } catch { throw failure('lm_json'); }
}
export async function runLane(config, worker, signal, fetcher = fetch, sleeper = sleep) {
  const {model,endpoint,slot,localToken=''}=worker;
  while (!signal.aborted) {
    try {
      const { job,parallelism } = await remote(config, 'claim', { model, ...(slot?{slot}:{}) }, AbortSignal.any([signal, AbortSignal.timeout(20000)]),fetcher);
      if (slot==='gpu-2' && parallelism!==2) { console.error('gpu-2: wlacz 2 wykonawcow w panelu Komputer AI.'); return; }
      if (job) {
        console.log(`${slot||'gpu-1'}: odczytuje jedno zdjecie...`);
        let payload;
        try { payload = { id: job.id, lease: job.lease, failed: false, result: await analyze(job, model, AbortSignal.any([signal, AbortSignal.timeout(240000)]), fetcher, localToken,endpoint) }; }
        catch (error) {
          if (signal.aborted) break;
          const failureCode = safeFailureCode(error);
          console.error(`Odczyt nieudany: ${failureCode}. Szczegoly i wskazowka beda widoczne w Wystawiaczu.`);
          payload = { id: job.id, lease: job.lease, failed: true, failureCode };
        }
        // A lost acknowledgement only retries the result; it never repeats inference.
        for (let attempt = 0; attempt < 3; attempt++) {
          try { await remote(config, 'finish', payload, AbortSignal.any([signal, AbortSignal.timeout(15000)]),fetcher); console.log(`${slot||'gpu-1'}: ${payload.failed ? 'Odczyt nieudany. Sprawdz model VL.' : 'Wynik odeslany.'}`); break; }
          catch (error) {
            if (error.status === 400 && !payload.failed) {
              await remote(config, 'finish', { id: job.id, lease: job.lease, failed: true, failureCode: 'lm_schema' }, AbortSignal.any([signal, AbortSignal.timeout(15000)]),fetcher);
              console.log('Wynik modelu nie przeszedl walidacji. Pola pozostaly bez zmian.'); break;
            }
            if ([400,401,403,409].includes(error.status) || attempt === 2) throw error;
            await sleeper(2000, null, { signal });
          }
        }
      } else await sleeper(5000, null, { signal });
    } catch (error) {
      if (signal.aborted) break;
      console.error(error.status ? `Blad polaczenia: HTTP ${error.status}.` : 'Brak polaczenia lub nieprawidlowy wynik. Ponowie za 15 s.');
      if ([401,403].includes(error.status)) break;
      await sleeper(15000, null, { signal }).catch(() => {});
    }
  }
}
async function main() {
  const file = process.argv[2];
  if (!file) throw Error('Uruchom: node local-photo-worker.mjs komputer-ai.json');
  const config = validateConfig(JSON.parse(await readFile(file, 'utf8')));
  const stop = new AbortController(); process.once('SIGINT', () => stop.abort()); process.once('SIGTERM', () => stop.abort());
  const configured=config.workers||[{endpoint:LOCAL}];
  const workers=process.argv.includes('--first-only')?configured.slice(0,1):configured;
  const terminal=createInterface({input:process.stdin,output:process.stdout});
  try {
    for (const worker of workers) {
      worker.localToken=process.env[worker.slot==='gpu-2'?'LM_STUDIO_API_TOKEN_2':'LM_STUDIO_API_TOKEN']||'';
      const response=await fetch(`${worker.endpoint}/v1/models`,{redirect:'error',signal:AbortSignal.timeout(10000),headers:worker.localToken?{Authorization:`Bearer ${worker.localToken}`}:{}});
      if(!response.ok)throw Error('Nie odczytano modeli lokalnego serwera.');
      const models=(await boundedJSON(response)).data?.filter(item=>typeof item.id==='string').map(item=>item.id)||[];
      if(!models.length)throw Error('Zaladuj model VL na kazdym lokalnym serwerze.');
      console.log(`${worker.slot||'gpu-1'}: ${worker.endpoint}`);
      if(!worker.model){models.forEach((name,i)=>console.log(`${i+1}. ${name}`));worker.model=models[Number(await terminal.question('Numer modelu WIZYJNEGO (nie Coder): '))-1];}
      if(!models.includes(worker.model)||/coder|embedding/i.test(worker.model))throw Error('Nieprawidlowy model wizyjny.');
    }
  } finally {terminal.close();}
  console.log(`Komputer AI v3: ${workers.length} wykonawca/y. Tylko lokalne serwery; polaczenie wychodzace HTTPS. Ctrl+C zatrzymuje obydwu.`);
  await Promise.all(workers.map(worker=>runLane(config,worker,stop.signal)));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(() => { console.error('Nie uruchomiono komputera AI. Sprawdz konfiguracje i lokalne serwery modeli. Dwie karty wymagaja dwoch roznych adresow 127.0.0.1:PORT i migracji 035.'); process.exitCode = 1; });
