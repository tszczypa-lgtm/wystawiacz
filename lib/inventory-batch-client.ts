import type { InventoryJob } from "./inventory-operations-client";
export const inventoryJobConfirmed = (job: InventoryJob) => job.state === "settled" && [job.allegro, job.ovoko].every(state => state === "done" || state === "not_requested");
export type BatchProgress = { job?: InventoryJob; attempted?: boolean; error?: string; phase?: "waiting" | "preparing" | "executing" | "checking" | "confirmed" | "stopped" };
export async function runInventoryBatch<T>(items: T[], steps: {
  prepare: (item: T) => Promise<InventoryJob>;
  execute: (job: InventoryJob) => Promise<InventoryJob>;
  status: (job: InventoryJob) => Promise<InventoryJob>;
  update: (item: T, patch: BatchProgress) => void;
  stopped: () => boolean;
  wait: (ms: number) => Promise<void>;
}): Promise<void> {
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (steps.stopped()) break;
    try {
      steps.update(item, { phase: "preparing" });
      let job = await steps.prepare(item);
      steps.update(item, { job });
      if (job.state === "prepared") {
        steps.update(item, { attempted: true, phase: "executing" });
        job = await steps.execute(job);
        steps.update(item, { job });
      }
      for (let check = 0; !inventoryJobConfirmed(job) && job.state !== "prepared" && check < 3; check++) {
        steps.update(item, { phase: "checking" });await steps.wait(2500);
        job = await steps.status(job);steps.update(item, { job });
      }
      if (!inventoryJobConfirmed(job)) throw new Error("Nie potwierdzono wykonania na wszystkich kanalach. Zatrzymano partie; sprawdz wynik tej czesci. Pozostalych nie uruchomiono.");
      steps.update(item, { phase: "confirmed", error: undefined });
    } catch (error) {
      steps.update(item, { phase: "stopped", error: error instanceof Error ? error.message : "Nie potwierdzono wyniku. Zatrzymano partie." });
      break;
    }
    if (index < items.length - 1 && !steps.stopped()) await steps.wait(6250);
  }
}
