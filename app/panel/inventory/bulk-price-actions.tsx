"use client";

import { useEffect, useRef, useState } from "react";
import type { CombinedPart } from "@/lib/combined-inventory";
import { createSupabaseBrowserClient } from "@/lib/supabase";
import { createPricePacer, previewPrices, priceCurrencies, priceTargets, savePrices, type PriceInput, type PricePreview, type PriceRequest } from "@/lib/bulk-price-edit";

const button = "rounded border border-white/15 px-2 py-1 text-xs hover:bg-white/10 disabled:opacity-40";
const states = { ready: "Gotowe", skipped: "Pominieto", done: "Zapisano", uncertain: "Wynik niepewny - sprawdz portal, bez ponawiania" };
export function BulkPriceActions({ rows, onFinished }: { rows: CombinedPart[]; onFinished: () => void }) {
  const [selection, setSelection] = useState<CombinedPart[] | null>(null);
  const [input, setInput] = useState<PriceInput>({ allegro: { price: "", currency: "" }, ovoko: { price: "", currency: "" } });
  const [items, setItems] = useState<PricePreview[]>([]), [phase, setPhase] = useState<"input" | "preview" | "finished">("input");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const locked = useRef(false), owner = useRef("");
  const mounted = useRef(true), controller = useRef<AbortController | null>(null), dialog = useRef<HTMLDialogElement>(null);
  const [stopping, setStopping] = useState(false);
  const pacer = useRef(createPricePacer());
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);
  useEffect(() => {
    if (selection && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [selection]);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  function close() { dialog.current?.close(); setSelection(null); if (phase === "finished") onFinished(); }
  function stop() { controller.current?.abort(); setStopping(true); }
  const request: PriceRequest = async (path, body) => {
    const { data } = await createSupabaseBrowserClient().auth.getSession();
    const session = data.session;
    if (!mounted.current || controller.current?.signal.aborted) throw Error("Zatrzymano przed wyslaniem zadania.");
    if (!session || !session.user.id || owner.current && owner.current !== session.user.id) throw Error("Zmieniono konto lub sesja wygasla. Zamknij edycje.");
    owner.current = session.user.id;
    const response = await fetch(path, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(60000), headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const value = await response.json() as Record<string, unknown>;
    if (!response.ok) throw Object.assign(Error(typeof value.message === "string" ? value.message : "Nie potwierdzono operacji."), { status: response.status });
    return value;
  };
  async function run(write: boolean) {
    if (locked.current || !selection) return;
    locked.current = true; setBusy(true); setError(""); setStopping(false);
    controller.current = new AbortController();
    const progress = (value: PricePreview[]) => { if (mounted.current) setItems(value); };
    try {
      if (write) {
        // Consume confirmation before the first request; an uncertain result cannot be resubmitted.
        setPhase("finished");
        const result = await savePrices(items, request, pacer.current, progress, controller.current.signal);
        if (mounted.current) setItems(result);
      } else {
        const targets = priceTargets(selection, input);
        setItems([]);
        const result = await previewPrices(targets, request, pacer.current, progress, controller.current.signal);
        if (mounted.current) { setItems(result); setPhase("preview"); }
      }
    } catch (error) { if (mounted.current) setError((error as Error).message); }
    finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  return <div className="text-xs">
    <button className={button} disabled={!rows.length || !!selection} onClick={() => {
      setSelection([...rows]); setItems([]); setPhase("input"); setError(""); owner.current = "";
      setInput({ allegro: { price: "", currency: "" }, ovoko: { price: "", currency: "" } });
    }}>Edytuj ceny zaznaczonych</button>
    {selection && <dialog ref={dialog} onCancel={event => { event.preventDefault(); if (busy) stop(); else close(); }} aria-label="Zbiorcza edycja cen" aria-busy={busy} className="m-auto max-h-[90vh] w-full max-w-2xl space-y-3 overflow-auto rounded border border-white/20 bg-[#11161d] p-4 text-white backdrop:bg-black/75">
      <h2 className="font-semibold">Ceny zaznaczonych czesci ({selection.length})</h2>
      <p>Puste pole ceny = bez zmian na tym portalu. Maks. 200 rekordow po rozwinieciu wszystkich jednostek Ovoko. Niejednoznaczne powiazania sa pomijane. Bez publikacji, zmiany stanow i przewalutowania.</p>
      <p>Wybierz jawnie PLN lub EUR (Allegro takze CZK/HUF). Inna znana waluta = pominiecie, bez przeliczenia. Ovoko bez potwierdzonej waluty API: wybrana waluta jest Twoim potwierdzeniem.</p>
      <div className="grid grid-cols-2 gap-3">{(["allegro", "ovoko"] as const).map(portal => <fieldset key={portal} disabled={busy || phase !== "input"} className="space-y-1"><legend className="capitalize">{portal}</legend>
        <label className="block">Cena {portal}<input aria-label={`Cena ${portal}`} inputMode="decimal" maxLength={10} className="w-full rounded border border-white/15 bg-white/5 p-1" value={input[portal].price} onChange={event => setInput(value => ({ ...value, [portal]: { ...value[portal], price: event.target.value } }))} /></label>
        <label className="block">Waluta {portal}<select aria-label={`Waluta ${portal}`} className="w-full rounded border border-white/15 bg-[#11161d] p-1" value={input[portal].currency} onChange={event => setInput(value => ({ ...value, [portal]: { ...value[portal], currency: event.target.value } }))}><option value="">Wybierz walute</option>{priceCurrencies[portal].map(currency => <option key={currency}>{currency}</option>)}</select></label>
      </fieldset>)}</div>
      {error && <p role="alert" className="text-amber-200">{error}</p>}
      <div role="status">{busy ? "Operacja w toku. Odczyty Ovoko co min. 2,1 s, zapisy co min. 6,25 s." : phase === "preview" ? `Podglad: ${items.filter(item => item.state === "ready").length} gotowych do zapisu, ${items.filter(item => item.state === "skipped").length} pominietych.` : phase === "finished" ? `Wyniki czesciowe: zapisano ${items.filter(item => item.state === "done").length}, pominieto ${items.filter(item => item.state === "skipped").length}, niepewne ${items.filter(item => item.state === "uncertain").length}. Portale zapisuja niezaleznie; brak wycofywania zmian i automatycznych ponowien.` : "Najpierw pobierz aktualne ceny i sprawdz podglad."}</div>
      {!!items.length && <div className="max-h-64 overflow-auto"><table className="w-full text-left"><thead><tr><th>Portal / ID / czesc</th><th>Bylo</th><th>Bedzie</th><th>Wynik</th></tr></thead><tbody>{items.map(item => <tr key={`${item.portal}:${item.id}`} className="border-t border-white/10"><td className="max-w-48 truncate p-1" title={item.name}>{item.portal} {item.id}<br />{item.name}</td><td>{item.before ?? "?"} {item.beforeCurrency || "waluta niepotwierdzona"}</td><td>{item.price} {item.currency}</td><td className="p-1">{states[item.state]}{item.message && <p className="text-amber-200">{item.message}</p>}</td></tr>)}</tbody></table></div>}
      <div className="flex gap-2">
        {busy && <button className={button} disabled={stopping} onClick={stop}>{stopping ? "Zatrzymywanie..." : "Zatrzymaj po biezacym rekordzie"}</button>}
        {phase === "input" && <button className={button} disabled={busy} onClick={() => void run(false)}>Pobierz podglad cen</button>}
        {phase === "preview" && <button className={button} disabled={busy || !items.some(item => item.state === "ready")} onClick={() => void run(true)}>Potwierdz zapis cen ({items.filter(item => item.state === "ready").length})</button>}
        <button className={button} disabled={busy} onClick={close}>Zamknij</button>
      </div>
    </dialog>}
  </div>;
}
