"use client";
import { useRef, useState } from "react";
import { inventoryOperation, operationState, type InventoryJob } from "@/lib/inventory-operations-client";
import { expandInventoryWithdrawal, isStockGroup, stockReservationError, type CombinedPart } from "@/lib/combined-inventory";
import { runInventoryBatch, inventoryJobConfirmed, type BatchProgress } from "@/lib/inventory-batch-client";

const button = "rounded border border-white/20 px-2 py-1 text-xs disabled:opacity-40";
type Item = { requestId: string; row: CombinedPart; partId?: string | null; targets?: string[] } & BatchProgress;
export function BulkInventoryActions({ rows, onFinished, withdrawOnly=false, enabled=true, reservationReady=true, onBusyChange }: { rows: CombinedPart[]; onFinished: () => void; withdrawOnly?:boolean; enabled?:boolean; reservationReady?:boolean; onBusyChange?:(busy:boolean)=>void }) {
  const [kind, setKind] = useState<"withdraw" | "reserve">(), [scope, setScope] = useState("both"), [items, setItems] = useState<Item[]>([]), [busy, setBusy] = useState(false), [started, setStarted] = useState(false);
  const [customer, setCustomer] = useState(""), [price, setPrice] = useState(""), [deposit, setDeposit] = useState("0"), [currency, setCurrency] = useState("PLN"), [until, setUntil] = useState(""), [comment, setComment] = useState("");
  const lock = useRef(false), stop = useRef(false);
  const groupId = useRef("");
  const [groups, setGroups] = useState<InventoryJob[]>([]), [reservationId, setReservationId] = useState(""), [groupsError, setGroupsError] = useState("");
  const [planError, setPlanError] = useState("");
  function open(value: "withdraw" | "reserve") {
    if(!enabled||withdrawOnly&&value!=="withdraw")return;
    if(value === "reserve" && !reservationReady)return;
    setPlanError("");
    if (value === "reserve" && rows.some(isStockGroup)) { setPlanError(stockReservationError); return; }
    setKind(value); setItems(rows.map(row => ({ row, requestId: crypto.randomUUID() }))); setStarted(false); stop.current = false; groupId.current = crypto.randomUUID(); setReservationId(""); setGroups([]); setGroupsError("");
    if (value === "reserve") void inventoryOperation<{ rows: InventoryJob[] }>({ operation: "list" }).then(data => {
      const seen = new Set<string>();
      setGroups(data.rows.filter(r => { const key = r.reservation?.groupId || r.id; if (!r.reservation || seen.has(key) || Date.parse(r.reservation.until) <= Date.now()) return false; seen.add(key); return true; }));
    }).catch(e => setGroupsError((e as Error).message));
  }
  const update = (id: string, patch: Partial<Item>) => setItems(values => values.map(value => value.requestId === id ? { ...value, ...patch } : value));
  async function run() {
    if (lock.current || started || !kind || !enabled) return;
    let planned: Item[];
    try {
      if (kind === "reserve" && rows.some(isStockGroup)) throw new Error(stockReservationError);
      planned = kind === "withdraw" ? expandInventoryWithdrawal(rows, scope).map(item => ({ ...item, requestId: crypto.randomUUID() })) : items;
      if (planned.some(item => item.targets && !item.targets.length)) throw new Error("Brak wybranego kanalu dla jednej z pozycji. Nie uruchomiono operacji.");
      if (kind === "reserve") {
        const deadline = new Date(until).getTime(), amount = /^\d{1,8}(\.\d{1,2})?$/;
        if (!customer.trim() || customer.length > 200 || !Number.isFinite(deadline) || deadline <= Date.now() || deadline > Date.now() + 366 * 86400000) throw new Error("Sprawdz klienta i przyszly termin rezerwacji (maks. rok). Nie uruchomiono zadnej czesci.");
        for (const item of planned) {
          const itemPrice = price || item.row.allegro?.price?.amount || "0";
          if (!amount.test(itemPrice) || !amount.test(deposit) || Number(deposit) > Number(itemPrice)) throw new Error(`Sprawdz cene i zaliczke: ${item.row.name}. Nie uruchomiono zadnej czesci.`);
          if (item.row.allegro && (item.row.allegro.status !== "ACTIVE" || item.row.allegro.stock !== 1)) throw new Error(`Rezerwujemy tylko aktywna pojedyncza sztuke: ${item.row.name}. Nie uruchomiono zadnej czesci.`);
        }
      }
    } catch (e) { setPlanError((e as Error).message); return; }
    setItems(planned); setPlanError("");
    lock.current = true; setBusy(true); setStarted(true);onBusyChange?.(true);
    try {
      await runInventoryBatch(planned, {
        stopped: () => stop.current || !navigator.onLine,
        update: (item, patch) => update(item.requestId, patch),
        wait: ms => new Promise(resolve => setTimeout(resolve, ms)),
        prepare: async item => {
          const { row } = item;
          const targets = item.targets || [...(row.allegro && (kind === "reserve" || scope !== "ovoko") ? ["allegro"] : []), ...(row.ovoko && (kind === "reserve" || scope !== "allegro") ? ["ovoko"] : [])];
          if (!targets.length) throw new Error("Brak wybranego kanalu dla tej pozycji.");
          if (kind === "reserve" && (!until || !Number.isFinite(new Date(until).getTime()))) throw new Error("Wpisz prawidlowy termin rezerwacji.");
          const job = await inventoryOperation({ operation: "prepare", requestId: item.requestId, kind, offerId: row.allegro?.id ?? null, partId: item.partId === undefined ? row.ovoko?.id ?? null : item.partId, targets,
            ...(kind === "reserve" ? { ...(reservationId ? { reservationId } : {}), reservation: { customer, price: price || row.allegro?.price?.amount || "0", deposit, currency, until: new Date(until).toISOString(), comment, groupId: groupId.current } } : {}) });
          return job;
        },
        execute: job => inventoryOperation({ operation: "execute", jobId: job.id, confirm: true }),
        status: job => inventoryOperation({ operation: "status", jobId: job.id })
      });
    } finally { lock.current = false; setBusy(false);onBusyChange?.(false); }
  }
  async function status(item: Item) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { const job = await inventoryOperation({ operation: "status", jobId: item.job?.id || item.requestId });update(item.requestId, { job, phase: inventoryJobConfirmed(job) ? "confirmed" : "stopped", error: inventoryJobConfirmed(job) ? undefined : "Wynik nadal niepotwierdzony. Nie ponowiono zapisu." }); }
    catch (e) { update(item.requestId, { error: (e as Error).message }); }
    finally { lock.current = false; setBusy(false); }
  }
  return <>
    <button className={button} disabled={!enabled || !rows.length || rows.length > 200} onClick={() => open("withdraw")}>Wycofaj zaznaczone</button>
    {!withdrawOnly&&<button className={button} title={!reservationReady ? "Najpierw dokoncz pelny odczyt czesci i powiazan bez bledow." : undefined} disabled={!enabled || !reservationReady || !rows.length || rows.length > 200} onClick={() => open("reserve")}>Zarezerwuj zaznaczone</button>}
    {planError && <p role="alert" className="text-xs text-amber-200">{planError}</p>}
    {kind && <dialog ref={e => { if (e && !e.open) e.showModal(); }} className="w-[calc(100%_-_2rem)] max-w-4xl space-y-3 rounded border border-white/20 bg-[#11161d] p-4 text-sm text-white backdrop:bg-black/75" aria-label={kind === "reserve" ? "Rezerwacja zaznaczonych czesci" : "Zbiorcze wycofanie"} onCancel={e => { if (busy) e.preventDefault(); else { setKind(undefined);if(started)onFinished(); } }}>
      <h2 className="font-bold">{kind === "reserve" ? "Rezerwacja" : "Wycofanie"}: {items.length} czesci</h2>
      {planError && <p role="alert" className="text-amber-200">{planError}</p>}
      <p className="text-xs text-white/65">Nie usuwamy rekordow ani zdjec. Kolejno, maks. 10 czesci/min. Przy bledzie lub niepotwierdzonym wyniku zatrzymujemy partie. Niepewnych zapisow nie ponawiamy.</p>
      {started && <p role="status">Potwierdzone: {items.filter(item => item.job && inventoryJobConfirmed(item.job)).length} / {items.length}. {busy ? "Operacja w toku." : "Zakonczono lub zatrzymano. Sprawdz wyniki ponizej przed zamknieciem."}</p>}
      {!started && (kind === "withdraw" ? <label className="block text-xs">Zakres <select aria-label="Kanaly wycofania zbiorczego" className="rounded border border-white/20 bg-[#0d1117] p-1" value={scope} onChange={e => setScope(e.target.value)}><option value="both">Wszystkie wskazane kanaly</option><option value="allegro">Tylko Allegro</option><option value="ovoko">Tylko Ovoko</option></select></label> : <div className="grid gap-2 text-xs sm:grid-cols-3">
        <label className="sm:col-span-3">Rezerwacja klienta<select aria-label="Dodaj do rezerwacji" className="w-full rounded bg-[#11161d] p-2" value={reservationId} onChange={e => {
          setReservationId(e.target.value); const r = groups.find(g => g.id === e.target.value)?.reservation;
          if (r) { setCustomer(r.customer); setCurrency(r.currency); setComment(r.comment); const d = new Date(r.until); setUntil(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0,16)); }
        }}><option value="">Nowa rezerwacja</option>{groups.map(g => <option key={g.id} value={g.id}>{g.reservation?.customer} — {g.reservation?.comment.slice(0,60)} — {new Date(g.reservation!.until).toLocaleDateString("pl-PL")}</option>)}</select></label>
        {groupsError && <p role="alert" className="sm:col-span-3 text-amber-200">Nie wczytano istniejacych rezerwacji: {groupsError}</p>}
        <label>Klient<input disabled={!!reservationId} aria-label="Klient rezerwacji" className="w-full rounded bg-white/5 p-2" value={customer} maxLength={200} onChange={e => setCustomer(e.target.value)} /></label>
        <label>Cena za kazda czesc<input aria-label="Cena rezerwacji" className="w-full rounded bg-white/5 p-2" value={price} placeholder="Puste = cena Allegro" onChange={e => setPrice(e.target.value.replace(",", "."))} /></label>
        <label>Zaliczka za kazda czesc<input aria-label="Zaliczka" className="w-full rounded bg-white/5 p-2" value={deposit} onChange={e => setDeposit(e.target.value.replace(",", "."))} /></label>
        <label>Waluta<select disabled={!!reservationId} aria-label="Waluta rezerwacji" className="w-full rounded bg-[#11161d] p-2" value={currency} onChange={e => setCurrency(e.target.value)}><option>PLN</option><option>EUR</option></select></label>
        <label>Do kiedy<input disabled={!!reservationId} aria-label="Termin rezerwacji" type="datetime-local" className="w-full rounded bg-white/5 p-2" value={until} onChange={e => setUntil(e.target.value)} /></label>
        <label>Komentarz<textarea disabled={!!reservationId} aria-label="Komentarz rezerwacji" className="w-full rounded bg-white/5 p-2" maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} /></label>
        <p className="sm:col-span-3 text-amber-200">Wstrzymamy wszystkie wskazane kanaly. Termin powoduje czerwone oznaczenie, nie automatyczne wznowienie.</p>
      </div>)}
      <div className="max-h-[45vh] overflow-auto">{items.map(item => <div key={item.requestId} className="border-t border-white/10 py-1 text-xs"><p className="truncate">{item.row.name}{item.partId && ` / Ovoko ${item.partId}`}</p>{item.job ? <p>Allegro: {operationState[item.job.allegro]} / Ovoko: {operationState[item.job.ovoko]}</p> : <p className="text-white/50">{item.phase === "preparing" ? "Sprawdzam i przygotowuje" : started && !busy ? "Nie uruchomiono" : "Oczekuje"}</p>}{item.error && <p role="alert" className="text-amber-200">{item.error}</p>}{started && (item.job || item.phase === "stopped") && <button className={button} disabled={busy} onClick={() => void status(item)}>Sprawdz wynik bez ponawiania</button>}</div>)}</div>
      <div className="flex flex-wrap gap-2">{!started && <button className={`${button} bg-orange-600`} disabled={!enabled || busy || kind === "reserve" && (!reservationReady || !customer.trim() || !until)} onClick={() => void run()}>Potwierdz {kind === "reserve" ? "rezerwacje" : "wycofanie"} zaznaczonych</button>}{busy && <button className={button} onClick={() => { stop.current = true; }}>Zatrzymaj po biezacej</button>}<button className={button} disabled={busy} onClick={() => { setKind(undefined);if(started)onFinished(); }}>{started ? "Zamknij i odswiez liste" : "Zamknij"}</button></div>
    </dialog>}
  </>;
}
