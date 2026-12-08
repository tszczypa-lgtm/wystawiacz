import type { CombinedPart } from "./combined-inventory";

export type PricePortal = "allegro" | "ovoko";
export type PriceInput = Record<PricePortal, { price: string; currency: string }>;
export type PriceTarget = { portal: PricePortal; id: string; name: string; price: string; currency: string };
export type PricePreview = PriceTarget & { before?: string; beforeCurrency?: string; revision?: string; state: "ready" | "skipped" | "done" | "uncertain"; message?: string };
export type PriceRequest = (path: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>;
export const pricePath = (portal: PricePortal) => portal === "allegro" ? "/api/allegro/edit-offer" : "/api/ovoko/editor";
export const priceCurrencies = { allegro: ["PLN", "EUR", "CZK", "HUF"], ovoko: ["PLN", "EUR"] };

export function priceTargets(rows: CombinedPart[], input: PriceInput): PriceTarget[] {
  const targets = new Map<string, PriceTarget>();
  for (const portal of ["allegro", "ovoko"] as const) {
    const price = input[portal].price.trim().replace(",", "."), currency = input[portal].currency;
    if (!price) continue;
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(price) || Number(price) <= 0 || !priceCurrencies[portal].includes(currency)) throw Error("Podaj dodatnia cene (do 2 miejsc) i wybierz walute kazdego edytowanego portalu.");
    for (const row of rows) {
      if (row.conflict) continue;
      const ids = portal === "allegro" ? row.allegro ? [row.allegro.id] : [] : [...(row.ovokoUnits || []).map(unit => unit.id), ...(row.ovoko ? [row.ovoko.id] : [])];
      for (const id of ids) {
        if (!(portal === "allegro" ? /^\d{1,30}$/ : /^[1-9]\d{0,11}$/).test(id)) throw Error("Nieprawidlowe ID czesci.");
        targets.set(`${portal}:${id}`, { portal, id, name: row.name, price, currency });
      }
    }
  }
  if (!targets.size || targets.size > 200) throw Error("Wybierz od 1 do 200 rekordow portali (po rozwinieciu jednostek Ovoko).");
  return [...targets.values()];
}

// One serial pacer spans preview and save, including failed requests.
export function createPricePacer(wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)), now = Date.now) {
  let nextOvoko = 0;
  return async (portal: PricePortal, write: boolean) => {
    if (portal !== "ovoko") return;
    await wait(Math.max(0, nextOvoko - now()));
    nextOvoko = now() + (write ? 6250 : 2100);
  };
}
type Pacer = ReturnType<typeof createPricePacer>;
const message = (error: unknown) => error instanceof Error ? error.message : "Nie potwierdzono operacji.";

export async function previewPrices(targets: PriceTarget[], request: PriceRequest, pace: Pacer, progress: (items: PricePreview[]) => void = () => {}, signal?: AbortSignal) {
  if (!targets.length || targets.length > 200) throw Error("Limit 200 rekordow.");
  const items: PricePreview[] = [];
  for (const target of targets) {
    try {
      if (signal?.aborted) throw Error("Zatrzymano przed odczytem.");
      await pace(target.portal, false);
      if (signal?.aborted) throw Error("Zatrzymano przed odczytem.");
      const data = await request(pricePath(target.portal), { operation: "read", id: target.id });
      const values = data.values as Record<string, unknown> | undefined;
      if (data.id !== target.id || typeof data.revision !== "string" || !/^[a-f0-9]{64}$/.test(data.revision) || !values || typeof values.price !== "string" || !/^\d+(\.\d{1,2})?$/.test(values.price) || typeof values.currency !== "string") throw Error("Nie potwierdzono ceny i wersji rekordu.");
      const knownCurrency = priceCurrencies[target.portal].includes(values.currency);
      if ((target.portal === "allegro" || knownCurrency) && values.currency !== target.currency) throw Error(`Inna lub niepotwierdzona waluta: ${values.currency || "brak"}. Bez przewalutowania.`);
      items.push({ ...target, before: values.price, beforeCurrency: values.currency, revision: data.revision, state: "ready" });
    } catch (error) { items.push({ ...target, state: "skipped", message: message(error) }); }
    progress([...items]);
  }
  return items;
}

export async function savePrices(items: PricePreview[], request: PriceRequest, pace: Pacer, progress: (items: PricePreview[]) => void = () => {}, signal?: AbortSignal) {
  if (!items.length || items.length > 200) throw Error("Limit 200 rekordow.");
  const result = items.map(item => ({ ...item }));
  for (const item of result) {
    if (item.state !== "ready" || !item.revision) continue;
    if (!signal?.aborted) await pace(item.portal, true);
    if (signal?.aborted) {
      item.state = "skipped"; item.message = "Zatrzymano przed zapisem. Nie wyslano zmiany.";
      progress(result.map(value => ({ ...value })));
      continue;
    }
    try {
      const data = await request(pricePath(item.portal), { operation: "save", id: item.id, expected: item.revision, changes: { price: item.price, ...(item.portal === "ovoko" ? { currency: item.currency } : {}) } });
      item.state = data.state === "done" ? "done" : "uncertain";
      item.message = typeof data.message === "string" ? data.message : "Nie potwierdzono zapisu. Sprawdz portal; nie ponawiaj w ciemno.";
    } catch (error) {
      item.state = (error as { status?: number }).status === 409 ? "skipped" : "uncertain";
      item.message = message(error);
    }
    progress(result.map(value => ({ ...value })));
  }
  return result;
}
