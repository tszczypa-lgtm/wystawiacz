import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const source = ts.transpileModule(readFileSync(new URL("../lib/bulk-price-edit.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { priceTargets, previewPrices, savePrices, createPricePacer } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
const row = { key: "a:1", name: "Pump OEM", conflict: false, allegro: { id: "1" }, ovoko: { id: "10" }, ovokoUnits: [{ id: "10" }, { id: "11" }, { id: "10" }] };
const input = { allegro: { price: "150,25", currency: "PLN" }, ovoko: { price: "40.00", currency: "EUR" } };
const targets = priceTargets([row, row, { ...row, conflict: true, allegro: { id: "99" } }], input);
assert.deepEqual(targets.map(t => [t.portal, t.id, t.price]), [["allegro", "1", "150.25"], ["ovoko", "10", "40.00"], ["ovoko", "11", "40.00"]]);
assert.equal(priceTargets([row], { ...input, allegro: { price: "", currency: "" } }).length, 2);
for (const price of ["0", "-1", "NaN", "1e3", "1.001", "10000000", "1,2,3"]) assert.throws(() => priceTargets([row], { ...input, allegro: { price, currency: "PLN" } }));
assert.throws(() => priceTargets([row], { ...input, ovoko: { price: "1", currency: "" } }));
assert.throws(() => priceTargets([{ ...row, ovokoUnits: Array.from({ length: 200 }, (_, i) => ({ id: String(100 + i) })) }], input), /200/);
assert.throws(() => priceTargets([{ ...row, conflict: true }], input));

let now = 0;
const waits = [], calls = [];
const pace = createPricePacer(async ms => { waits.push(ms); now += ms; }, () => now);
const revision = "a".repeat(64);
const request = async (path, body) => {
  calls.push({ path, body, time: now });
  assert.ok(["/api/allegro/edit-offer", "/api/ovoko/editor"].includes(path));
  if (body.operation === "read") return { id: body.id, revision, values: { price: "50.00", currency: path.includes("allegro") ? "PLN" : "" } };
  if (body.id === "10") throw Object.assign(Error("Conflict"), { status: 409 });
  return { state: "uncertain", message: "Check portal" };
};
const preview = await previewPrices(targets, request, pace);
assert.ok(preview.every(item => item.state === "ready"));
assert.ok(calls.every(call => call.body.operation === "read"), "Preview never writes");
assert.equal(calls[2].time - calls[1].time, 2100);
const saved = await savePrices(preview, request, pace);
assert.deepEqual(saved.map(item => item.state), ["uncertain", "skipped", "uncertain"]);
assert.equal(calls[5].time - calls[4].time, 6250, "Ovoko writes are paced even after conflict");
assert.deepEqual(calls[3].body, { operation: "save", id: "1", expected: revision, changes: { price: "150.25" } });
assert.deepEqual(calls[4].body.changes, { price: "40.00", currency: "EUR" });
const count = calls.length;
await savePrices(saved, request, pace);
assert.equal(calls.length, count, "Never retry conflict or uncertain results");

for (const response of [
  { id: "wrong", revision, values: { price: "1", currency: "PLN" } },
  { id: "1", revision: "bad", values: { price: "1", currency: "PLN" } },
  { id: "1", revision, values: { price: "bad", currency: "PLN" } },
  { id: "1", revision, values: { price: "1", currency: "EUR" } },
]) {
  const result = await previewPrices([targets[0]], async () => response, pace);
  assert.equal(result[0].state, "skipped");
  await savePrices(result, () => { throw Error("Must not write skipped record"); }, pace);
}
const mismatch = await previewPrices([targets[1]], async () => ({ id: "10", revision, values: { price: "1", currency: "PLN" } }), pace);
assert.equal(mismatch[0].state, "skipped", "Known currency mismatch is not converted");
const failedRead = await previewPrices(targets, async () => { throw Error("Read failed"); }, pace);
assert.ok(failedRead.every(item => item.state === "skipped"));
const lost = await savePrices(preview, async () => { throw Error("Lost ack"); }, pace);
assert.ok(lost.every(item => item.state === "uncertain"));
const done = await savePrices(preview, async () => ({ state: "done", message: "Saved" }), pace);
assert.ok(done.every(item => item.state === "done"));
const stopped = new AbortController(); let writes = 0;
const partial = await savePrices(preview, async () => { writes++; stopped.abort(); return { state: "uncertain" }; }, pace, undefined, stopped.signal);
assert.equal(writes, 1, "Stop/unmount finishes current task only");
assert.deepEqual(partial.map(item => item.state), ["uncertain", "skipped", "skipped"]);
const duringWait = new AbortController(); let sent = false;
await savePrices(preview, async () => { sent = true; }, async () => duringWait.abort(), undefined, duringWait.signal);
assert.equal(sent, false, "Cancellation during pacing cannot send the next request");
const stoppedRead = new AbortController(); let reads = 0;
const partialRead = await previewPrices(targets, async (_path, body) => { reads++; stoppedRead.abort(); return { id: body.id, revision, values: { price: "50", currency: "PLN" } }; }, pace, undefined, stoppedRead.signal);
assert.equal(reads, 1);
assert.deepEqual(partialRead.map(item => item.state), ["ready", "skipped", "skipped"]);
console.log("Bulk prices: optional portal prices, explicit currencies, all-unit dedup, conflicts, 200 cap, read validation, preview-only, revisions, pacing, partial results and no retries passed (mocked only).");
