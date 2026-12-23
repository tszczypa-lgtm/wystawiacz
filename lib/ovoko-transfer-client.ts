import { createSupabaseBrowserClient } from "./supabase";
import { inventoryRequestBudget, inventoryWait } from "./inventory-request-budget";
export type OvokoTransfer = { state: "not_transferred" | "transferred" | "sending" | "uncertain"; partId?: string; partIds?: string[]; totalUnits?: number; completedUnits?: number; stockMode?: "separate" | "shared" };
export async function ovokoTransferRequest<T>(payload: unknown, signal: AbortSignal): Promise<T> {
  const readOnly = !!payload && typeof payload === "object" && (payload as { operation?: unknown }).operation === "statuses";
  const initial = await createSupabaseBrowserClient().auth.getSession();
  for (let attempt = 0; ; attempt++) {
  if (readOnly) await inventoryRequestBudget("transfer-status", signal);
  const { data } = await createSupabaseBrowserClient().auth.getSession();
  if (!data.session) throw new Error("Zaloguj sie ponownie.");
  if (data.session.user?.id !== initial.data.session?.user?.id) throw new Error("Konto zmienilo sie podczas odczytu. Odswiez liste.");
  const response = await fetch("/api/ovoko/transfer-inventory", { method: "POST", signal, cache: "no-store", headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const result = await response.json() as { message?: string };
  if (response.status === 429 && readOnly && attempt < 2) { await inventoryWait(61000, signal); continue; }
  if (!response.ok) throw new Error(result.message || "Nie odczytano przeniesien Ovoko.");
  return result as T;
  }
}
