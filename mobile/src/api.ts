export const APP_ORIGIN = 'https://wystawiacz.tszczypa.workers.dev';
const AUTH_ORIGIN = 'https://wgshalvkjfefavnbccil.supabase.co';
const PUBLIC_KEY = 'sb_publishable_Tc8J1YDoJoslkenvJJ8e5w_eMa9GEet';
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
export type Identity = { id: string; email: string };
export type Vault = { read(): Promise<{ refresh: string; identity: Identity } | null>; write(value: { refresh: string; identity: Identity } | null): Promise<void> };
export class ApiError extends Error { constructor(message: string, public status = 0, public code = '') { super(message); } }
function apiFailure(url: string, status: number, data: any) {
  if (url.startsWith(`${AUTH_ORIGIN}/auth/v1/token?`)) {
    let code = typeof data?.error_code === 'string' ? data.error_code : typeof data?.code === 'string' ? data.code : '';
    const description = String(data?.error_description || data?.msg || data?.message || '');
    if (!code && /invalid login credentials/i.test(description)) code = 'invalid_credentials';
    if (!code && /email not confirmed/i.test(description)) code = 'email_not_confirmed';
    const messages: Record<string, string> = {
      invalid_credentials: 'Nieprawidlowy e-mail lub haslo konta Wystawiacza. Uzyj tych samych danych co na stronie, nie hasla Allegro lub Ovoko.',
      email_not_confirmed: 'Potwierdz adres e-mail konta Wystawiacza linkiem z wiadomosci rejestracyjnej.',
      user_banned: 'Logowanie tego konta zostalo zablokowane. Skontaktuj sie z administratorem Wystawiacza.',
      captcha_failed: 'Serwer logowania wymaga weryfikacji CAPTCHA. Nie omijamy jej; sprawdz logowanie w przegladarce.',
      over_request_rate_limit: 'Za duzo prob logowania. Odczekaj przed kolejna proba; nie usuwaj danych aplikacji.',
      refresh_token_not_found: 'Zapisane logowanie wygaslo. Zaloguj sie ponownie na to samo konto Wystawiacza.',
      refresh_token_already_used: 'Zapisane logowanie nie jest juz wazne. Zaloguj sie ponownie na to samo konto Wystawiacza.',
      session_not_found: 'Zapisane logowanie nie jest juz wazne. Zaloguj sie ponownie na to samo konto Wystawiacza.',
    };
    const safeCode = /^[a-z0-9_]{1,80}$/i.test(code) ? code : '';
    return new ApiError(messages[safeCode] || `Serwer logowania odrzucil zadanie (HTTP ${status}${safeCode ? `, kod ${safeCode}` : ''}). Sesje i zdjecia pozostaja na telefonie.`, status, safeCode);
  }
  return new ApiError(typeof data?.message === 'string' ? data.message.slice(0, 1000) : `Nie potwierdzono operacji (HTTP ${status}).`, status);
}

export async function fetchJson(url: string, options: RequestInit = {}, fetcher: typeof fetch = fetch) {
  const controller = new AbortController(), abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) controller.abort();
  const timer = setTimeout(abort, 40000);
  try {
    const response = await fetcher(url, { ...options, signal: controller.signal, redirect: 'error' });
    const text = await response.text();
    if (text.length > 4 * 1024 * 1024) throw new ApiError('Odpowiedz serwera jest zbyt duza.', response.status);
    let data: any;
    try { data = JSON.parse(text); } catch { throw new ApiError(`Serwer nie zwrocil JSON (HTTP ${response.status}). Sprawdz wynik zamiast ponawiac operacje.`, response.status); }
    if (!response.ok) throw apiFailure(url, response.status, data);
    return data;
  } finally { clearTimeout(timer); options.signal?.removeEventListener('abort', abort); }
}

export function createAuth(vault: Vault, fetcher: typeof fetch = fetch) {
  let identity: Identity | null = null, refresh = '', token = '', expires = 0, generation = 0;
  let refreshing: Promise<void> | null = null, writes = Promise.resolve();
  const store = (value: Parameters<Vault['write']>[0]) => { writes = writes.catch(() => {}).then(() => vault.write(value)); return writes; };
  async function exchange(body: object, grant: 'password' | 'refresh_token', version: number) {
    let data: any;
    try {
      data = await fetchJson(`${AUTH_ORIGIN}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: PUBLIC_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, fetcher);
    } catch (error) {
      if (grant === 'refresh_token' && error instanceof ApiError && [400, 401].includes(error.status)) {
        // Keep the owner and local data; only explicit sign-in may replace credentials.
        throw new ApiError('Nie odnowiono logowania w APK. Wroc > Zarzadzaj kontem > Wyloguj / zmien konto, potem zaloguj sie ponownie na TO SAMO konto Wystawiacza. Sesje i zdjecia pozostaja na telefonie.', error.status, 'reauth_required');
      }
      throw error;
    }
    if (!data.user || !uuid.test(data.user.id) || typeof data.access_token !== 'string' || typeof data.refresh_token !== 'string' || !Number.isFinite(data.expires_in) || data.expires_in < 1) throw Error('Nieprawidlowa odpowiedz logowania.');
    if (version !== generation || grant === 'refresh_token' && identity?.id !== data.user.id) throw Error('Konto zmienilo sie. Nie przeslano danych.');
    const next = { id: data.user.id, email: String(data.user.email || data.user.id) };
    await store({ refresh: data.refresh_token, identity: next });
    if (version !== generation) throw Error('Zmieniono konto.');
    identity = next; refresh = data.refresh_token; token = data.access_token; expires = Date.now() + data.expires_in * 1000;
  }
  async function renew() {
    if (!identity || !refresh) throw Error('Zaloguj sie na konto Wystawiacza.');
    if (!refreshing) { const version = generation; refreshing = exchange({ refresh_token: refresh }, 'refresh_token', version).finally(() => { refreshing = null; }); }
    await refreshing;
  }
  return {
    identity: () => identity,
    async restore() {
      const saved = await vault.read();
      if (!saved || !uuid.test(saved.identity?.id) || typeof saved.identity?.email !== 'string' || typeof saved.refresh !== 'string' || !saved.refresh) return null;
      identity = saved.identity; refresh = saved.refresh;
      // Restore local work immediately; the first server request refreshes credentials.
      return identity;
    },
    async login(email: string, password: string) {
      if (!email.trim() || !password) throw Error('Podaj e-mail i haslo do Wystawiacza, nie do Allegro.');
      const version = ++generation;
      await exchange({ email: email.trim(), password }, 'password', version);
      return identity!;
    },
    async logout() { generation++; identity = null; token = ''; refresh = ''; expires = 0; await store(null); },
    async getToken(owner: string) {
      if (identity?.id !== owner) throw Error('Zmieniono konto. Operacja zostala zablokowana.');
      if (!token || expires < Date.now() + 60000) await renew();
      if (identity?.id !== owner) throw Error('Zmieniono konto podczas logowania.');
      return token;
    },
  };
}
export type Auth = ReturnType<typeof createAuth>;
export function createApi(auth: Pick<Auth, 'getToken' | 'identity'>, owner: string, fetcher: typeof fetch = fetch) {
  return async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
    const workspaceRead = /^\/api\/workspace\/(?:unified-sessions|session|tool-session)(?:\?[^#]*)?$/.test(path) && (options.method || 'GET').toUpperCase() === 'GET' && options.body == null;
    const pathname = path.split('?')[0];
    if ((!/^\/api\/(?:capture|account|allegro|ovoko)\//.test(path) && !workspaceRead) || path.includes('://') || path.includes('\\') || /[\r\n#]/.test(path) || /\/(?:\.|\.\.)(?:\/|$)|%(?:2e|2f|5c)/i.test(pathname)) throw Error('Niedozwolony adres API.');
    const token = await auth.getToken(owner);
    const data = await fetchJson(APP_ORIGIN + path, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}`, Origin: APP_ORIGIN } }, fetcher);
    if (auth.identity()?.id !== owner || data.owner && data.owner !== owner) throw Error('Konto zmienilo sie. Wynik nie zostal przypisany do innego konta.');
    return data as T;
  };
}
export type Api = ReturnType<typeof createApi>;
