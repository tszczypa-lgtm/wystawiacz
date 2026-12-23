export function inventoryWait(ms: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}
const budgets = new Map<string, { times: number[]; tail: Promise<void> }>();
export function inventoryRequestBudget(key: string, signal?: AbortSignal): Promise<void> {
  let state = budgets.get(key);
  if (!state) { state = { times: [], tail: Promise.resolve() }; budgets.set(key, state); }
  const bucket = state;
  const next = bucket.tail.then(async () => {
    signal?.throwIfAborted();
    while (true) {
      const cutoff = Date.now() - 61000;
      while (bucket.times.length && bucket.times[0] <= cutoff) bucket.times.shift();
      if (bucket.times.length < 25) break;
      await inventoryWait(Math.max(1, bucket.times[0] + 61000 - Date.now()), signal);
    }
    signal?.throwIfAborted();bucket.times.push(Date.now());
  });
  bucket.tail = next.catch(() => {});
  return next;
}
