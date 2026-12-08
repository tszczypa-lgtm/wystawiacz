import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
  : await import("playwright");
const root = new URL("../public/", import.meta.url);
const origin = "https://session-workflow.test";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const owner = id(99), format = "wystawiacz-beta-session";
const digest = value => createHash("sha256").update(value).digest("hex");
const derived = value => {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80; bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const product = (n, title) => ({
  id: id(n), title, enteredPartNumber: "", price: "150", stock: 1, stockUnit: "UNIT",
  categoryId: "", category: "", parameterValues: {}, photoNames: [],
  descriptionText: "Opis reczny", descriptionFullLayout: true, betaComment: "Komentarz reczny",
});
const payload = (name, products, active = products[0]?.id || "") => ({
  format, version: 1, name, products, vehicles: [], photoRotations: [],
  activeProductId: active, draft: products.find(product => product.id === active) || null,
});
const ref = { id: id(10), workspaceId: id(10), name: "Zapis serwerowy", format };
const serverPayload = payload(ref.name, [product(11, "Pierwsza oferta"), { ...product(12, "Aktywna oferta"), betaAIResult: "Zapisany wynik AI" }], id(12));
const captureId = id(20), captureWorkspace = derived(`wystawiacz-tools-phone-v1:${captureId}`);
const captureRef = { id: captureId, captureId, workspaceId: captureWorkspace, format, name: "Surowy telefon" };
const voice = Buffer.from("recording fixture"), photoName = `WYST_${id(21)}_${id(25)}.jpg`;
let captureRevision = 1;
let capture = {
  format: "wystawiacz-mobile-capture-v1", id: captureId, name: captureRef.name,
  parts: [
    { id: id(21), comment: "Pierwszy komentarz telefonu", photos: [{ name: photoName, sha256: "a".repeat(64) }], audio: { id: id(24), sha256: digest(voice) } },
    { id: id(22), comment: "Drugi komentarz telefonu", photos: [] },
  ],
};
const legacyId = id(30), legacyWorkspace = derived(`wystawiacz-unified-legacy-v1:${legacyId}`);
const legacyRef = { id: legacyWorkspace, workspaceId: legacyWorkspace, legacyWorkspaceId: legacyId, format, name: "Stabilna sesja" };
const legacyPayload = { ...payload(legacyRef.name, [product(31, "Oryginalna stabilna oferta")]), format: "wystawiacz-allegro-session" };
const legacyOriginal = structuredClone(legacyPayload);
const records = new Map([[ref.workspaceId, { revision: 3, payload: structuredClone(serverPayload) }]]);
const requests = [], writes = [], errors = [], loadedScripts = new Set();
let offline = false, holdBootstrap = true, holdCapture = true;
let releaseBootstrap, releaseCapture;
const bootstrapGate = new Promise(resolve => { releaseBootstrap = resolve; });
const captureGate = new Promise(resolve => { releaseCapture = resolve; });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome", headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", dialog => dialog.accept());
  // Every resource is fulfilled locally, including the real application scripts.
  await context.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (path === "/fixture") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Seed local databases</title>" });
    if (path.startsWith("/api/")) {
      const method = request.method(), body = request.postData() ? JSON.parse(request.postData()) : undefined;
      requests.push({ path, method, id: url.searchParams.get("id"), body, authorization: request.headers().authorization });
      if (path === "/api/workspace/tool-session") {
        if (method === "GET") {
          if (url.searchParams.get("id") === ref.workspaceId && holdBootstrap) { holdBootstrap = false; await bootstrapGate; }
          if (offline) return route.fulfill({ status: 503, json: { message: "Fixture offline" } });
          const row = records.get(url.searchParams.get("id"));
          return route.fulfill({ status: row ? 200 : 404, json: row ? { owner, ...row } : { message: "Not found" } });
        }
        assert.equal(method, "PUT");
        writes.push(structuredClone(body));
        const previous = records.get(body.id);
        if ((previous?.revision || 0) !== body.revision) return route.fulfill({ status: 409, json: { message: "Revision conflict" } });
        const row = { revision: body.revision + 1, payload: body.payload };
        records.set(body.id, structuredClone(row));
        return route.fulfill({ json: { owner, revision: row.revision } });
      }
      if (path === "/api/workspace/session") {
        assert.equal(method, "GET", "Legacy server records must never be written");
        return route.fulfill({ status: url.searchParams.get("id") === legacyId ? 200 : 404, json: { owner, revision: 4, payload: legacyPayload } });
      }
      if (path === "/api/capture/session") {
        assert.equal(url.searchParams.get("id"), captureId);
        if (holdCapture) { holdCapture = false; await captureGate; }
        return route.fulfill({ json: { owner, revision: captureRevision, payload: capture } });
      }
      if (path === "/api/capture/audio") return route.fulfill({ contentType: "audio/webm", body: voice });
      if (path === "/api/capture/sessions") return route.fulfill({ json: { owner, sessions: [{ id: captureId, name: capture.name }] } });
      if (path === "/api/workspace/unified-sessions") return route.fulfill({ json: { owner, sessions: [], total: 0, nextOffset: null, complete: true } });
      if (path === "/api/listing-tools/status") return route.fulfill({ json: { aiEnabled: true, publishing: true } });
      return route.fulfill({ json: { owner, connected: false, categories: [], parameters: [], sessions: [], vehicles: [], offers: [] } });
    }
    if (path.endsWith("/web-auth.js")) return route.fulfill({ contentType: "text/javascript", body: 'window.getWystawiaczToken=async()=>"integration-token";' });
    if (!/^\/(?:wystawiacz-beta|wystawiacz)\/[a-z\d./-]+$/i.test(path) || path.includes("..")) return route.fulfill({ status: 404, body: "Not found" });
    try {
      const body = await readFile(new URL(path.slice(1), root));
      if (path.endsWith(".js")) loadedScripts.add(path);
      return route.fulfill({ contentType: path.endsWith(".html") ? "text/html; charset=utf-8" : path.endsWith(".css") ? "text/css" : "text/javascript", body });
    } catch { return route.fulfill({ status: 404, body: "Not found" }); }
  });
  await page.goto(`${origin}/fixture`);
  const oldDatabaseNames = [`wystawiacz-beta-v1-${owner}`, `wystawiacz-tools-v1-${owner}`];
  await page.evaluate(async ({ owner, ref, names, oldPayload }) => {
    localStorage.setItem(`wystawiacz-tools-v1:${owner}:active-session-ref`, JSON.stringify(ref));
    localStorage.setItem(`wystawiacz-tools-v1:${owner}:shared-manual-session-id`, "old-manual-id");
    localStorage.setItem(`wystawiacz-beta-v1:${owner}:recovery-sentinel`, "do-not-touch");
    for (const name of names) {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => { for (const store of ["session", "photos", "audio"]) request.result.createObjectStore(store); };
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction(["session", "photos", "audio"], "readwrite");
        tx.objectStore("session").put({ savedAt: 12345, payload: oldPayload }, "current");
        tx.objectStore("photos").put({ name: "old.jpg", file: new File(["old photo bytes"], "old.jpg", { type: "image/jpeg" }) }, "old.jpg");
        tx.objectStore("audio").put({ id: "old-voice", blob: new Blob(["old voice bytes"], { type: "audio/webm" }) }, "old-voice");
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      });
      db.close();
    }
  }, { owner, ref, names: oldDatabaseNames, oldPayload: payload("Lokalna kopia awaryjna", [product(90, "Nie zmieniaj lokalnej kopii")]) });

  async function database(name) {
    return page.evaluate(async name => {
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const rows = await Promise.all(["session", "photos", "audio"].map(store => new Promise((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
      })));
      db.close();
      return { session: rows[0], photos: await Promise.all(rows[1].map(async row => ({ name: row.name, bytes: await row.file.text(), type: row.file.type, lastModified: row.file.lastModified }))), audio: await Promise.all(rows[2].map(async row => ({ id: row.id, bytes: await row.blob.text(), type: row.blob.type }))) };
    }, name);
  }
  const oldDatabases = await Promise.all(oldDatabaseNames.map(database));
  const appUrl = `${origin}/wystawiacz-beta/index.html#owner=${owner}&release=1`;
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.BetaWorkflow && window.BetaMobile);
  assert.equal(await page.evaluate(() => window.BetaWorkflow.cloudReady()), false, "Do not save an unbootstrapped explicit session");
  assert.equal(writes.length, 0);
  releaseBootstrap();
  await page.waitForFunction(() => window.BetaWorkflow.cloudReady() && state.products.length === 2);
  assert.equal(await page.locator("#sessionNameInput").inputValue(), ref.name);
  assert.equal(await page.evaluate(() => activeProductId), id(12));
  assert.equal(await page.locator("#titleInput").inputValue(), "Aktywna oferta");
  assert.equal(await page.evaluate(() => state.products[1].betaAIResult), "Zapisany wynik AI");
  for (const name of ["beta-workflow", "cloud-sessions", "shared-sessions", "beta-mobile-import"]) assert.ok(loadedScripts.has(`/wystawiacz-beta/${name}.js`));
  console.log("PASS explicit-ref startup uses real server bootstrap and restores active draft/AI");

  await page.evaluate(async () => {
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    editProduct(state.products[0].id);
    titleInput.value = "Lokalnie poprawiona oferta"; titleInput.dispatchEvent(new Event("input", { bubbles: true }));
    const file = new File(["local photo bytes"], "local.jpg", { type: "image/jpeg" });
    state.localPhotosByName.set(file.name, { name: file.name, file, url: URL.createObjectURL(file) });
    state.selectedPhotoNames = [file.name]; saveActiveProductDraft();
    await window.BetaWorkflow.save(); await window.BetaShared.flush();
  });
  const cacheName = `wystawiacz-tools-session-v1-${owner}-${ref.id}`;
  const cached = await database(cacheName);
  assert.equal(cached.photos[0].bytes, "local photo bytes");
  offline = true;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.BetaWorkflow?.cloudReady() && state.products[0]?.title === "Lokalnie poprawiona oferta");
  assert.equal(await page.evaluate(() => activeProductId), id(11));
  assert.equal(await page.evaluate(() => state.localPhotosByName.get("local.jpg")?.file.size), 17);
  assert.match(await page.locator("#betaStorageStatus").textContent(), /Przywrocono/);
  assert.equal(await page.evaluate(ref => window.BetaWorkflow.openSession(ref), ref), false, "Opening the active session does not reload or clear it");
  assert.equal(await page.evaluate(() => activeProductId), id(11));
  console.log("PASS same-session reload restores local DB and photos even with server reads failing");

  offline = false;
  async function switchSession(next) {
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      page.evaluate(next => window.BetaWorkflow.openSession(next), next),
    ]);
    await page.waitForFunction(() => Boolean(window.BetaWorkflow && window.BetaMobile));
  }
  const writesBeforeCapture = writes.length;
  await switchSession(captureRef);
  await page.waitForFunction(() => window.BetaWorkflow.cloudReady());
  assert.equal(writes.slice(writesBeforeCapture).filter(write => write.id === captureWorkspace).length, 0, "Raw capture must not upload an empty workspace while capture read is pending");
  releaseCapture();
  await page.waitForFunction(() => state.products.some(product => product.mobileCaptureSessionId) && state.products.length === 2 && document.getElementById("betaMobileCancel").disabled);
  await page.evaluate(() => window.BetaShared.flush());
  assert.deepEqual(await page.evaluate(() => state.products.map(product => product.id)), [id(21), id(22)]);
  assert.equal(await page.evaluate(() => state.products[0].betaComment), capture.parts[0].comment);
  assert.deepEqual(await page.evaluate(() => state.products[0].mobileExpectedPhotos), [photoName]);
  assert.ok(records.get(captureWorkspace)?.payload.products.length === 2);
  const phoneDatabase = `wystawiacz-tools-phone-v1-${owner}-${captureId}`;
  assert.equal((await database(phoneDatabase)).audio[0].bytes, voice.toString());
  console.log("PASS raw capture auto-imports comments, expected photos and audio without a click or empty PUT");

  await page.evaluate(() => {
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    editProduct(state.products[1].id);
    titleInput.value = "Moja aktywna oferta"; titleInput.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("betaComment").value = "Moj poprawiony komentarz";
    document.getElementById("betaComment").dispatchEvent(new Event("input", { bubbles: true }));
    titleInput.focus(); titleInput.setSelectionRange(3, 8);
  });
  captureRevision++;
  capture = { ...capture, parts: [{ ...capture.parts[0], comment: "Nowy komentarz telefonu" }, { ...capture.parts[1], comment: "Nie nadpisuj recznego" }, { id: id(23), comment: "Trzecia nowa czesc", photos: [] }] };
  await page.evaluate(() => window.BetaMobile.refreshActive(true));
  assert.equal(await page.evaluate(() => activeProductId), id(22), "Background import must preserve the selected offer");
  assert.equal(await page.locator("#titleInput").inputValue(), "Moja aktywna oferta");
  assert.equal(await page.locator("#betaComment").inputValue(), "Moj poprawiony komentarz");
  assert.deepEqual(await page.locator("#titleInput").evaluate(input => [input.selectionStart, input.selectionEnd]), [3, 8]);
  assert.equal(await page.evaluate(() => state.products.length), 3);
  assert.equal(await page.evaluate(() => state.products[0].betaComment), "Nowy komentarz telefonu");
  await page.evaluate(async () => { await window.BetaWorkflow.save(); await window.BetaShared.flush(); });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.BetaWorkflow?.cloudReady() && state.products.length === 3 && document.getElementById("betaMobileCancel")?.disabled);
  assert.equal(await page.evaluate(() => activeProductId), id(22));
  assert.equal(await page.locator("#titleInput").inputValue(), "Moja aktywna oferta");
  assert.equal((await database(phoneDatabase)).audio[0].bytes, voice.toString());
  console.log("PASS background refresh and cache reload preserve active offer, edited fields, caret and audio");

  await page.evaluate(() => {
    titleInput.value = "Zachowaj przed przelaczeniem";
    titleInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await switchSession(legacyRef);
  await page.waitForFunction(() => window.BetaWorkflow?.cloudReady() && state.products[0]?.id === "00000000-0000-4000-8000-000000000031");
  await page.evaluate(() => window.BetaShared.flush());
  assert.equal(records.get(legacyWorkspace)?.payload.legacySessionId, legacyId);
  assert.deepEqual(legacyPayload, legacyOriginal);
  assert.deepEqual(await Promise.all(oldDatabaseNames.map(database)), oldDatabases, "Old beta and released-manual recovery databases are byte-for-byte unchanged");
  assert.equal(await page.evaluate(owner => localStorage.getItem(`wystawiacz-beta-v1:${owner}:recovery-sentinel`), owner), "do-not-touch");
  assert.equal(await page.evaluate(owner => localStorage.getItem(`wystawiacz-tools-v1:${owner}:shared-manual-session-id`), owner), "old-manual-id");
  assert.ok((await database(cacheName)).session.some(row => row.payload?.products[0]?.title === "Lokalnie poprawiona oferta"));
  assert.ok((await database(phoneDatabase)).session.some(row => row.payload?.products.length === 3));
  assert.ok((await database(phoneDatabase)).session.some(row => row.payload?.products.find(product => product.id === id(22))?.title === "Zachowaj przed przelaczeniem"), "openSession saves the previous DB, including an unsaved active draft");
  assert.ok(writes.every(write => write.payload.products.length > 0), "No empty snapshot may overwrite the server");
  assert.ok(writes.every(write => [ref.workspaceId, captureWorkspace, legacyWorkspace].includes(write.id)));
  assert.ok(requests.filter(request => request.path.startsWith("/api/workspace/tool-session") || request.path.startsWith("/api/capture/")).every(request => request.authorization === "Bearer integration-token"));
  assert.equal(requests.some(request => /suggest|transcribe|publish/.test(request.path)), false, "Opening/importing never runs AI or publishes");
  assert.deepEqual(errors, []);
  console.log("PASS stable bootstrap uses separate workspace; original server and local recovery records remain untouched");
  console.log(`Unified session workflow integration passed (${requests.length} mocked API calls, ${writes.length} nonempty writes; real workflow/cloud/shared/mobile-import).`);
} finally {
  releaseBootstrap(); releaseCapture();
  await browser.close();
}
