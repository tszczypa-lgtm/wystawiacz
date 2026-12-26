import { accountContext, accountAccess, type AccountEnv } from "./account-api";
import { betaSuggest } from "./beta-ai";
import { labelImage, labelRequest, labelResult } from "./label-ocr";
import { numberCandidates, numberSelectionRequest, numberSelectionResult } from './part-number-selection';

export type BetaEnv = AccountEnv & { BETA_ENABLED?: string; LISTING_TOOLS_ENABLED?: string; BETA_AI_ENABLED?: string; BETA_AI_MODEL?:string; BETA_AI_REVIEW_MODEL?:string; BETA_OCR_MODEL?:string; BETA_OCR_REVIEW_MODEL?:string; OPENAI_API_KEY?: string };
const limits = new Map<string, number[]>();
async function providerFailure(response: Response, stage: string) {
  const budgetCodes=["insufficient_quota","billing_hard_limit_reached","billing_not_active","credit_balance_exhausted","organization_spend_limit_exceeded","organization_usage_limit_exceeded","api_key_spend_limit_exceeded"];
  const knownCodes = new Set([...budgetCodes,"invalid_api_key", "insufficient_permissions", "model_not_found", "rate_limit_exceeded", "slow_down", "invalid_json_schema", "unsupported_parameter", "unsupported_value","server_error","server_is_overloaded","invalid_prompt","context_length_exceeded"]);
  let code = "provider_error";
  try {
    const raw = await boundedBody(response, 16384);
    const data = JSON.parse(new TextDecoder().decode(raw));
    if (knownCodes.has(data?.error?.code)) code = data.error.code;
    else if (knownCodes.has(data?.error?.type)) code = data.error.type;
    else if(typeof data?.error?.message==='string'&&/you have no credits remaining|credit balance.*exhausted/i.test(data.error.message))code='credit_balance_exhausted';
  } catch { /* Never expose raw provider responses or echoed credentials. */ }
  let message: string;
  if (budgetCodes.includes(code)) message = "OpenAI: brak srodkow lub dostepnego budzetu API. Uzupelnij srodki albo sprawdz limit w OpenAI Settings > Billing. Kolejka AI zostala wstrzymana; odczyty zdjec sa zachowane.";
  else if (response.status === 401 || code === "invalid_api_key") message = "OpenAI odrzucilo klucz API. Sprawdz sekret OPENAI_API_KEY w Cloudflare i czy klucz jest aktywny.";
  else if (code === "model_not_found") message = "OpenAI: model nie istnieje lub projekt nie ma do niego dostepu. Sprawdz dostep projektu do modelu.";
  else if (response.status === 403 || code === "insufficient_permissions") message = "OpenAI: brak uprawnien. Sprawdz uprawnienia klucza i projektu do tej operacji.";
  else if (response.status === 429) message = "OpenAI: przekroczono limit zapytan. Odczekaj chwile przed kolejna proba.";
  else if (response.status === 400 || response.status === 422) message = "OpenAI odrzucilo format zapytania. To blad integracji do sprawdzenia, nie tresci aukcji.";
  else if (response.status >= 500) message = "OpenAI jest chwilowo niedostepne. Sprobuj pozniej.";
  else message = "OpenAI odrzucilo przetwarzanie komentarza. Potrzebny jest ponizszy kod diagnostyczny.";
  const rawId = response.headers.get("x-request-id") || "";
  const requestId = /^[a-zA-Z0-9_-]{1,160}$/.test(rawId) ? rawId : undefined;
  console.warn("beta_ai_provider_error", { stage, providerStatus: response.status, code, requestId });
  const stopQueue=budgetCodes.includes(code)||["invalid_api_key","insufficient_permissions","model_not_found","invalid_json_schema","unsupported_parameter","unsupported_value"].includes(code);
  return { message: `${message} [${stage}; HTTP ${response.status}; ${code}${requestId ? `; ${requestId}` : ""}] Dane aukcji i nagranie pozostaly bez zmian.`, errorCode: code, providerStatus: response.status, stopQueue, ...(requestId ? { requestId } : {}) };
}
async function boundedBody(request: Pick<Request, "headers" | "body">, limit: number) {
  if (Number(request.headers.get("Content-Length")) > limit) throw new Error("size");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("body");
  const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > limit) { await reader.cancel(); throw new Error("size"); } chunks.push(value); } }
  finally { reader.releaseLock(); }
  const body = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  return body;
}
export async function handleBetaApi(request: Request, env: BetaEnv) {
  const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const context = await accountContext(request, env);
    const url = new URL(request.url), released = url.pathname.startsWith("/api/listing-tools/");
    if (context.account.suspended || (released ? env.LISTING_TOOLS_ENABLED === "false" : !context.isAdmin || env.BETA_ENABLED === "false")) return reply({ message: released ? "Nowe tryby wystawiania sa niedostepne na tym koncie lub zostaly wylaczone." : "Beta jest dostepna tylko dla administratora i moze byc wylaczona." }, 403);
    const path = url.pathname.slice((released ? "/api/listing-tools" : "/api/beta").length);
    const access = accountAccess(context.account, env.BILLING_ENFORCED === "true", context.isAdmin);
    const enabled = env.BETA_AI_ENABLED === "true" && Boolean(env.OPENAI_API_KEY);
    if (path === "/status" && request.method === "GET") return reply({ allowed: true, owner: context.user.id, aiEnabled: enabled && (!released || access.allowed), publishing: released && access.allowed, model: env.BETA_AI_MODEL||"gpt-6.2-sol", reviewModel:env.BETA_AI_REVIEW_MODEL||"gpt-6.2-astra", ocrModel: env.BETA_OCR_MODEL||"gpt-4.1-mini", ocrReviewModel:env.BETA_OCR_REVIEW_MODEL||"gpt-4.1" });
    if (!["/suggest", "/transcribe", "/ocr", "/select-number"].includes(path)) return reply({ message: "Nieznana operacja bety." }, 404);
    if (request.method !== "POST") return reply({ message: "Nieprawidlowa metoda." }, 405);
    if (request.headers.get("Origin") !== url.origin || (env.APP_ORIGIN && env.APP_ORIGIN !== url.origin)) return reply({ message: "Nieprawidlowe zrodlo." }, 403);
    if (released && !access.allowed) return reply({ message: access.reason }, 403);
    if (!enabled) return reply({ message: "AI bety nie jest wlaczone. Administrator musi ustawic BETA_AI_ENABLED=true i serwerowy OPENAI_API_KEY. Zdjecia i nagrania mozna przygotowywac bez AI." }, 503);
    if(path==="/suggest"&&!request.headers.get("Content-Type")?.startsWith("application/json"))return reply({message:"Wyslij komentarz i kontekst jako JSON."},400);
    const suggestInput=path==="/suggest"?JSON.parse(new TextDecoder().decode(await boundedBody(request,262144))):undefined;
    const polling=Boolean(suggestInput?.job),ocr=path==="/ocr",selection=path==='/select-number',limitKey=context.user.id+(polling?":poll":ocr?":ocr":selection?':number':""),now = Date.now(), recent = (limits.get(limitKey) || []).filter(time => now - time < 60000);
    if (recent.length >= (polling?30:ocr?60:selection?30:6)) return reply({ message: polling?"Poczekaj przed kolejnym odczytem AI.":ocr?"Limit 60 odczytow zdjec na minute. Poczekaj chwile.":selection?'Limit 30 wyborow numeru na minute.':"Limit 6 zadan AI na minute. Poczekaj chwile." }, 429);
    if (limits.size > 100) limits.delete(limits.keys().next().value!);
    limits.set(limitKey, [...recent, now]);
    if(selection){
      if(!request.headers.get('Content-Type')?.startsWith('application/json'))return reply({message:'Wymagany JSON.'},400);
      const candidates=numberCandidates(JSON.parse(new TextDecoder().decode(await boundedBody(request,65536))));
      const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',redirect:'manual',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify(numberSelectionRequest(candidates,env.BETA_OCR_MODEL||'gpt-4.1-mini')),signal:AbortSignal.timeout(20000)});
      if(!response.ok)return reply(await providerFailure(response,'wybor numeru'),response.status===429?429:502);
      return reply(numberSelectionResult(JSON.parse(new TextDecoder().decode(await boundedBody(response,16384))),candidates));
    }
    if (path === "/ocr") {
      if (!request.headers.get("Content-Type")?.startsWith("application/json")) return reply({ message: "Wyslij jedno zdjecie jako JSON." }, 400);
      const raw=JSON.parse(new TextDecoder().decode(await boundedBody(request, 4 * 1024 * 1024 + 128)));
      const image = labelImage(raw),review=raw.review===true;
      const model = review ? env.BETA_OCR_REVIEW_MODEL||"gpt-4.1" : env.BETA_OCR_MODEL||"gpt-4.1-mini";
      const response = await fetch("https://api.openai.com/v1/responses", { method: "POST", redirect: "manual", headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(labelRequest(image, model)), signal: AbortSignal.timeout(60000) });
      if (!response.ok) return reply(await providerFailure(response, "odczyt etykiety"), response.status === 429 ? 429 : 502);
      const data = JSON.parse(new TextDecoder().decode(await boundedBody(response, 32768)));
      return reply({ ...labelResult(data), model, tier:review?"review":"first" });
    }
    if(path==="/suggest"){
      const result=await betaSuggest(env,context.user.id,suggestInput,(response,stage)=>providerFailure(response,stage));
      return reply(result.data,result.status);
    }
    let body: BodyInit, endpoint: string;
    if (path === "/transcribe") {
      if (!request.headers.get("Content-Type")?.startsWith("multipart/form-data;")) return reply({ message: "Wyslij plik audio." }, 400);
      const raw = await boundedBody(request, 8 * 1024 * 1024 + 16384);
      const form = await new Response(raw, { headers: { "Content-Type": request.headers.get("Content-Type")! } }).formData();
      const file = form.get("audio");
      if (!file || typeof file === "string" || !file.size || file.size > 8 * 1024 * 1024 || !["audio/webm", "audio/mp4", "audio/ogg", "audio/wav"].includes(file.type.split(";")[0])) return reply({ message: "Nagranie musi miec format WebM, MP4, Ogg lub WAV i maksymalnie 8 MB." }, 400);
      const upload = new FormData(); upload.set("file", file, `komentarz.${file.type.includes("mp4") ? "mp4" : file.type.includes("ogg") ? "ogg" : file.type.includes("wav") ? "wav" : "webm"}`);
      upload.set("model", "gpt-4o-mini-transcribe"); upload.set("language", "pl"); upload.set("response_format", "json");
      body = upload; endpoint = "audio/transcriptions";
    } else return reply({message:"Nieznana operacja."},404);
    const response = await fetch(`https://api.openai.com/v1/${endpoint}`, { method: "POST", headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, body, signal: AbortSignal.timeout(60000) });
    if (!response.ok) return reply(await providerFailure(response, path === "/transcribe" ? "transkrypcja" : "pola"), response.status === 429 ? 429 : 502);
    if (path === "/transcribe") {
      const result = await response.json() as { text?: unknown };
      if (typeof result.text !== "string" || result.text.length > 6000) return reply({ message: "Nieprawidlowa lub zbyt dluga transkrypcja. Nagranie zostalo lokalnie." }, 502);
      return reply({ text: result.text });
    }
    return reply({message:"Nie uzyskano wyniku."},502);
  } catch (error) {
    if(error instanceof Error&&error.message==="image")return reply({message:"Nieprawidlowe zdjecie. Uzyj jednej fotografii JPEG, PNG lub WebP do 3 MB."},400);
    if(error instanceof Error&&error.message==="input")return reply({message:"Nieprawidlowy komentarz lub kontekst. Komentarz: 1-6000 znakow; maksymalnie 100 aut."},400);
    if(error instanceof Error&&error.message==="job")return reply({message:"Zadanie AI wygaslo albo dane zmienily sie od rozpoczecia analizy. Nie uruchomiono nowego platnego zadania.",errorCode:"invalid_job"},409);
    if(error instanceof Error&&["schema","vehicle","category","incomplete","refusal","response"].includes(error.message)){
      const reasons:Record<string,string>={schema:"Odpowiedz AI nie zawiera poprawnej struktury danych.",incomplete:"AI zakonczylo zadanie bez kompletnej odpowiedzi.",refusal:"AI odmowilo przygotowania odpowiedzi.",response:"Nie odczytano kompletnej odpowiedzi API.",vehicle:"AI zwrocilo auto spoza listy.",category:"AI zwrocilo kategorie spoza listy."};
      return reply({message:`${reasons[error.message]} [${error.message}] Zachowano dotychczasowe pola i odczyt zdjec. Mozesz ponowic analize bez ponownego odczytu zdjec.`,errorCode:"invalid_ai_result",validationStage:error.message},502);
    }
    if (error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name)) return reply({ message: "Przekroczono czas oczekiwania na AI. Komentarz, nagranie i pola zostaly bez zmian. Sprobuj pozniej.", errorCode: "provider_timeout" }, 504);
    if (error instanceof Error && "status" in error && error.status === 401) return reply({ message: "Zaloguj sie ponownie." }, 401);
    if (error instanceof Error && error.message === "size") return reply({ message: "Przekroczono limit rozmiaru komentarza lub nagrania." }, 413);
    if (error instanceof SyntaxError) return reply({ message: "Nieprawidlowe dane. Niczego nie zmieniono." }, 400);
    return reply({ message: "Nie udalo sie obsluzyc bety. Dane stabilnego Wystawiacza pozostaly bez zmian." }, 503);
  }
}
