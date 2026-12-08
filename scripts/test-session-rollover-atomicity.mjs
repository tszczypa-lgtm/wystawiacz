import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const workflowFile = new URL("../public/wystawiacz-beta/beta-workflow.js", import.meta.url);
const source = ts.createSourceFile("workflow.js", readFileSync(workflowFile, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
function extract(name, property = false) {
  let result;
  function visit(node) {
    if (!property && ts.isFunctionDeclaration(node) && node.name?.text === name) result = node.getText(source);
    if (property && ts.isPropertyAssignment(node) && node.name.getText(source) === name) result = node.initializer.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source); assert.ok(result, `Missing production function ${name}`); return result;
}
const clone = value => JSON.parse(JSON.stringify(value));
const owner = crypto.randomUUID(), oldId = crypto.randomUUID(), rootName = `wystawiacz-tools-v1-${owner}`;

async function fixture(options = {}) {
  const photo = new File(["original photo bytes"], "old.jpg", { type: "image/jpeg" });
  const storage = new Map([["shared-manual-session-id", oldId]]);
  const stores = { session: new Map(), photos: new Map([[photo.name, { name: photo.name, file: photo }]]), audio: new Map() };
  const cloudWrites = [], phases = [], notices = [];
  let failStorage = options.storageFailure, failDisk = false, poisonRollback = false;
  const context = {
    crypto, Date, Symbol, Map, Set, console, AbortSignal, URL,
    clearTimeout() {}, setTimeout() { return 1; }, setInterval() {},
    ready: true, rolling: false, rollPhase: "", rolloverSaveToken: Symbol("internal-save"),
    dirty: false, saving: false, recording: false, pending: false, batch: null, batchPublishing: false,
    sessionRecordKey: "current", sharedPhotoCache: false, lastId: "", timer: null,
    categoryLoads: new Set(), publishingProducts: new Set(), backgroundPumping: false, backgroundJob: null,
    activeProductId: "p0", sessionName: "Full source", form: { id: "p0", title: "Old part 0", stock: 1, photoNames: [photo.name] },
    state: { products: Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, title: `Old part ${i}`, stock: 1, photoNames: [photo.name] })), vehicles: [], localPhotosByName: new Map([[photo.name, { name: photo.name, file: photo }]]) },
    persistedPhotos: new Map([[photo.name, photo]]), recordings: new Map(), persistedAudio: new Map(),
    qrControl: { busy: false, restore() {} }, sync() {}, renderPhotos() {}, renderProducts() {}, reorderPhotos() {},
    storageStatus: (...args) => notices.push(args), el: () => ({ hidden: false }),
  };
  function snapshot() {
    return { format: "wystawiacz-beta-session", name: context.sessionName, products: clone(context.state.products), vehicles: [], draft: context.form ? { ...clone(context.form), id: context.activeProductId || "draft" } : null, activeProductId: context.activeProductId, betaPhotoOrder: [photo.name], ...(context.window.BetaActiveSession ? { unifiedSession: clone(context.window.BetaActiveSession) } : {}) };
  }
  function apply(payload) {
    context.state.products = clone(payload.products); context.sessionName = payload.name;
    context.form = clone(payload.draft); context.activeProductId = payload.activeProductId;
  }
  context.originalRestore = async payload => { if (poisonRollback) throw Error("Rollback failed"); apply(payload); };
  context.originalEdit = id => { context.form = clone(context.state.products.find(product => product.id === id)); context.activeProductId = id; };
  const db = {
    name: rootName,
    transaction() {
      const operations = [];
      const tx = { objectStore: name => ({
        put(value, key) { operations.push(() => stores[name].set(key, value.payload ? clone(value) : value)); },
        delete(key) { operations.push(() => stores[name].delete(key)); },
      }) };
      queueMicrotask(() => {
        if (failDisk) { tx.error = Error("Disk full"); tx.onabort?.(); return; }
        operations.forEach(operation => operation());
        options.onTransaction?.(context);
        tx.oncomplete?.();
      });
      return tx;
    },
  };
  context.db = db;
  context.indexedDB = { open(name) { const request = { result: name === rootName ? db : { name } }; queueMicrotask(() => request.onsuccess?.()); return request; } };
  context.window = {
    BetaRelease: true, BetaOwner: owner, BetaDatabasePrefix: "wystawiacz-tools", BetaPhoneWorkspace: "",
    BetaStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem(key, value) {
        if (key === failStorage) { failStorage = null; throw Error("Storage quota"); }
        storage.set(key, value);
      },
      removeItem(key) { if (options.rollbackStorageFailure) throw Error("Storage recovery denied"); storage.delete(key); },
    },
    addEventListener() {},
    SharedListingSessions: { create({ notify }) { return { async save(payload) {
      phases.push(context.rollPhase); cloudWrites.push(clone(payload));
      assert.ok(!context.rolling || ["old", "new"].includes(context.rollPhase), "Cloud cannot see partial restore");
      notify(options.cloudFailure ? "Offline" : "Saved", Boolean(options.cloudFailure));
    } }; } },
    BetaWorkflow: {},
  };
  const element = () => ({ after() {}, setAttribute() {}, querySelector: element, querySelectorAll: () => [{}, {}] });
  context.document = { createElement: element, querySelector: element, getElementById() {}, addEventListener() {} };
  vm.createContext(context);
  vm.runInContext(["continueSession", "save", "openDb"].map(name => extract(name)).join("\n"), context);
  vm.runInContext(`window.BetaWorkflow.cloudReady = ${extract("cloudReady", true)}; window.BetaWorkflow.save = save;`, context);
  vm.runInContext(readFileSync(new URL("../public/wystawiacz/session-series.js", import.meta.url), "utf8"), context);
  vm.runInContext(readFileSync(new URL("../public/wystawiacz-beta/cloud-sessions.js", import.meta.url), "utf8"), context);
  context.window.CloudSessions.mount({ snapshot, restore: async payload => {
    apply(payload);
    context.state.localPhotosByName.get("old.jpg").file = new File(["transitional rotation bytes"], "old.jpg");
    assert.equal(await context.window.BetaWorkflow.save(), false, "Timer save is blocked during partial restore");
    assert.equal(context.window.BetaWorkflow.cloudReady(), false);
    assert.equal(await context.window.BetaShared.flush(), false, "Online flush is blocked during partial restore");
    if (options.restoreFailure) { poisonRollback = Boolean(options.rollbackFailure); throw Error("Injected restore failed"); }
  }, status() {} });
  const original = snapshot(); stores.session.set("current", { savedAt: 1, payload: clone(original) });
  if (!options.disconnected) {
    context.ready = false; await context.window.BetaShared.connect(); context.ready = true;
  }
  if (options.cloudMissing) delete context.window.BetaShared;
  return { context, storage, stores, original, photo, cloudWrites, phases, notices, snapshot,
    run: () => vm.runInContext("continueSession()", context),
    failDisk: () => { failDisk = true; },
  };
}

async function assertSource(fixture) {
  assert.deepEqual(fixture.stores.session.get("current").payload, fixture.original);
  assert.equal(fixture.stores.photos.size, 1);
  assert.equal(await fixture.stores.photos.get("old.jpg").file.text(), "original photo bytes");
}

for (const options of [{ cloudFailure: true }, { cloudMissing: true }, { disconnected: true }, { restoreFailure: true }, { storageFailure: "active-phone-workspace" }]) {
  const f = await fixture(options), beforeStorage = [...f.storage];
  assert.equal(await f.run(), false, JSON.stringify(options));
  await assertSource(f);
  assert.deepEqual([...f.storage], beforeStorage, "All storage pointers are rolled back");
  assert.deepEqual(f.snapshot(), f.original, "Old UI and canonical identity are restored");
  assert.equal(f.context.sessionRecordKey, "current");
  assert.equal(f.context.window.BetaActiveSession, undefined);
  assert.equal([...f.stores.session.keys()].filter(key => key.startsWith("current:")).length, 0, "Failed candidate is removed, never the source");
  assert.equal(f.context.ready, true);
}
for (const options of [{ restoreFailure: true, rollbackFailure: true }, { storageFailure: "active-phone-workspace", rollbackStorageFailure: true }]) {
  const f = await fixture(options);
  assert.equal(await f.run(), false); await assertSource(f);
  assert.equal(f.context.ready, false, "Failed recovery must disable writes");
  assert.equal(await f.context.window.BetaWorkflow.save(), false);
  assert.equal(f.context.window.BetaWorkflow.cloudReady(), false);
}

const success = await fixture();
assert.equal(await success.run(), true); await assertSource(success);
assert.equal(success.storage.get(`session-cache:${oldId}`), rootName, "Old manual root mapping is retained");
const next = success.context.window.BetaActiveSession;
assert.ok(next && next.id !== oldId); assert.equal(success.context.state.products.length, 0);
assert.equal(success.stores.session.get(`current:${next.id}`).payload.products.length, 0);
assert.deepEqual(success.phases, ["old", "new"]);
assert.equal(success.cloudWrites[0].products.length, 100); assert.equal(success.cloudWrites[1].products.length, 0);
success.context.window.BetaActiveSession = { id: oldId, workspaceId: oldId };
success.context.sessionRecordKey = "current";
assert.equal((await vm.runInContext("openDb()", success.context)).name, rootName);
await assertSource(success);

const saveChecks = await fixture();
assert.equal(await saveChecks.context.window.BetaShared.flush(), true);
saveChecks.context.pending = true;
assert.equal(await saveChecks.context.window.BetaShared.flush(), false, "Previous success cannot acknowledge a skipped save");
saveChecks.context.pending = false;
saveChecks.context.publishingProducts.add("p0");
assert.equal(saveChecks.context.window.BetaWorkflow.cloudReady(), false);
assert.equal(await saveChecks.context.window.BetaWorkflow.save(), true, "Publication does not block durable LOCAL saves");
for (const field of ["saving", "recording", "rolling"]) {
  saveChecks.context[field] = true;
  assert.equal(await saveChecks.context.window.BetaWorkflow.save(), false, field);
  saveChecks.context[field] = false;
}
saveChecks.context.ready = false; assert.equal(await saveChecks.context.window.BetaWorkflow.save(), false); saveChecks.context.ready = true;
const db = saveChecks.context.db; saveChecks.context.db = null;
assert.equal(await saveChecks.context.window.BetaWorkflow.save(), false); saveChecks.context.db = db;
saveChecks.failDisk(); assert.equal(await saveChecks.context.window.BetaWorkflow.save(), false);
const editedDuringWrite = await fixture({ onTransaction: context => { context.dirty = true; } });
assert.equal(await editedDuringWrite.context.window.BetaWorkflow.save(), false, "A newer dirty edit is not acknowledged as durable");
console.log("PASS: atomic rollover restore/storage/cloud failures, blocked recovery, transitional save/flush guards, source 100/photos/keys preserved, successful old-root reopen, confirmed stable old/new cloud saves, and durable-local-save boolean contract. Actual production functions; all storage/network in memory.");
