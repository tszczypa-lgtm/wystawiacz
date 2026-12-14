import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

// No server or external network needed. Match the other browser scripts' runtime.
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
  : await import("playwright");
const source = await readFile(new URL("../public/wystawiacz-beta/unified-sessions.js", import.meta.url), "utf8");
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const owner = id(99), beta = "wystawiacz-beta-session", stable = "wystawiacz-allegro-session";
const derive = value => {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80; bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const session = (n, extra = {}) => ({ id: id(n), name: "Taka sama nazwa", updated_at: "2026-12-01T10:00:00Z", workspaces: [], ...extra });
const phone = session(1, { captureId: id(1) });
const legacy = session(1, { workspaceId: id(1), format: stable, workspaces: [{ workspaceId: id(1), format: stable }] });
const ordinary = session(3, { workspaceId: id(3), format: beta, name: "<img src=x onerror=alert(1)>" });
const paired = session(4, { captureId: id(4), workspaceId: id(5), format: beta, workspaces: [{ workspaceId: id(5), format: beta, phoneSessionId: id(4) }] });
const converted = session(6, { workspaceId: id(7), legacyWorkspaceId: id(6), format: beta });
const fixture = `<!doctype html><html><body>
  <button id="betaOpenSessions">Sesje</button><button id="betaModeAssistant">Z aplikacji</button>
  <small id="betaWorkspaceLabel">Lista reczna</small><small id="sharedListingBadge">Zapis</small>
  <dialog id="betaAIDialog"></dialog><dialog id="betaSessionsDialog"><div class="beta-dialog-content">
    <div id="sharedListingControls"><button>Stary zapis</button></div>
    <div class="beta-session-tabs"><button id="oldTab">Z telefonu</button></div>
    <section id="betaPhonePane"><button id="betaMobileFolder">Dodaj zdjecia z folderu</button><div id="oldPhone">Telefon</div></section>
    <section id="betaCurrentPane" hidden><label class="beta-session-name-label">Nazwa<input id="sessionNameInput"></label><button id="oldRestore">Odzyskaj</button></section>
  </div></dialog></body></html>`;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const requests = [], errors = [];
let mode = "ok";
try {
  const page = await browser.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.route("https://unified.test/**", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: fixture });
    requests.push({ method: request.method(), url, headers: request.headers() });
    if (url.pathname === "/api/workspace/versions") return route.fulfill({ json: { versions: [{ revision: 1, created_at: "2026-11-30T12:00:00Z" }] } });
    if (url.pathname === "/api/workspace/session") return route.fulfill({ json: {
      revision: url.searchParams.has("revision") ? 1 : 2,
      payload: { format: stable, name: "Zdjecia 30.11.2026", products: url.searchParams.has("revision") ? Array.from({ length: 11 }, (_, i) => ({ id: id(i + 10), title: `Zachowana aukcja ${i + 1}`, photoNames: [] })) : [] },
    } });
    if (url.pathname === "/api/capture/session") return route.fulfill({ json: { owner: mode === "wrongCopyOwner" ? id(98) : owner, payload: { name: "Telefon", parts: [{ id: id(10), comment: "Zachowany komentarz" }] } } });
    assert.equal(url.pathname, "/api/workspace/unified-sessions");
    assert.equal(url.searchParams.get("limit"), "100");
    if (mode === "503" || mode === "late503" && url.searchParams.get("offset") !== "0") {
      return route.fulfill({ status: 503, json: { message: "Source unavailable" } });
    }
    const first = url.searchParams.get("offset") === "0";
    if (mode === "empty") return route.fulfill({ json: { owner, sessions: [], complete: true, total: 0, nextOffset: null } });
    return route.fulfill({ json: {
      owner: mode === "wrongOwner" ? id(98) : owner,
      sessions: first ? [phone, legacy, ordinary] : [phone, paired, converted],
      complete: mode !== "incomplete", total: 5,
      nextOffset: mode === "loop" ? 0 : first ? 100 : null,
    } });
  });
  await page.goto("https://unified.test/");
  await page.evaluate(({ owner }) => {
    window.BetaOwner = owner; window.BetaRelease = false;
    window.getWystawiaczToken = async () => "fixture-token";
    window.opened = [];
    window.BetaWorkflow = { async openSession(ref) {
      if (window.busy) throw Error("Najpierw zakoncz biezaca operacje.");
      window.opened.push(ref); return false;
    } };
    window.oldNodes = [...document.querySelectorAll(".beta-dialog-content, .beta-dialog-content *")];
    document.getElementById("betaMobileFolder").onclick = () => { window.folderClicked = true; };
    window.folderHandler = document.getElementById("betaMobileFolder").onclick;
    document.getElementById("sessionNameInput").onchange = () => { window.nameChanged = true; };
    window.oldOpen = document.getElementById("betaOpenSessions").onclick = () => {};
    window.originalContent = document.querySelector(".beta-dialog-content").innerHTML;
    window.fetchOptions = [];
    const originalFetch = window.fetch;
    window.fetch = (url, options) => { window.fetchOptions.push({ cache: options.cache, signal: Boolean(options.signal) }); return originalFetch(url, options); };
  }, { owner });
  await page.evaluate(source);
  assert.equal(await page.evaluate(() => window.UnifiedSessions), undefined, "Old beta is untouched");
  assert.equal(await page.evaluate(() => document.querySelector(".beta-dialog-content").innerHTML === window.originalContent && document.getElementById("betaOpenSessions").onclick === window.oldOpen), true);
  await page.evaluate(() => { window.BetaRelease = true; });
  await page.evaluate(source);
  assert.equal(requests.length, 0, "Mount does not read or write server data");
  await page.evaluate(source);
  assert.equal(await page.locator("#unifiedSessionsPrimary").count(), 1, "Mount is idempotent");
  assert.equal(await page.evaluate(() => window.oldNodes.every(node => node.isConnected)), true);
  assert.equal(await page.locator("#unifiedSessionsRecovery").getAttribute("open"), null);
  assert.equal(await page.locator("#unifiedSessionsRecovery summary").textContent(), "Kopie awaryjne");
  assert.equal(await page.evaluate(() => document.getElementById("sharedListingBadge").parentNode === document.body), true);

  await page.evaluate(() => window.UnifiedSessions.open());
  assert.equal(requests.length, 2, "All pages are loaded");
  assert.equal(await page.locator("#unifiedSessionsList li").count(), 5, "Dedupe references, never names or colliding UUIDs");
  assert.equal(await page.locator("#unifiedSessionsPrimary img").count(), 0, "Names are plain text");
  assert.equal(await page.locator("#oldPhone").isVisible(), false);
  assert.equal(await page.locator("#oldTab").isVisible(), false);
  await page.locator("#unifiedSessionsRecovery > summary").click();
  assert.equal(await page.locator("#oldRestore").isVisible(), true, "Recovery controls are still accessible");
  assert.equal(await page.locator("#oldTab").isVisible(), false, "Old tabs never become prominent");
  await page.locator("#unifiedSessionsRecovery > summary").click();
  await page.locator("#betaMobileFolder").click();
  assert.equal(await page.evaluate(() => window.folderClicked && document.getElementById("betaMobileFolder").onclick === window.folderHandler), true);
  await page.locator("#sessionNameInput").fill("Nowa nazwa");
  await page.locator("#sessionNameInput").dispatchEvent("change");
  assert.equal(await page.evaluate(() => window.nameChanged), true);
  const rowButtons = page.locator("#unifiedSessionsList > li").getByRole("button", {name:/^Otw.rz$/});
  async function openRow(index) {
    await page.evaluate(() => window.UnifiedSessions.open());
    if(index===0)await page.locator('#unifiedSessionsList > li').nth(index).locator('.unified-session-name').click();
    else await rowButtons.nth(index).click();
    await page.waitForFunction(() => !document.getElementById("betaSessionsDialog").open);
    return page.evaluate(() => window.opened.at(-1));
  }
  const phoneRef = await openRow(0);
  assert.equal(phoneRef.workspaceId, derive(`wystawiacz-tools-phone-v1:${id(1)}`));
  assert.equal(phoneRef.captureId, id(1));
  const legacyRef = await openRow(1);
  assert.equal(legacyRef.workspaceId, derive(`wystawiacz-unified-legacy-v1:${id(1)}`));
  assert.equal(legacyRef.legacyWorkspaceId, id(1));
  assert.equal(legacyRef.format, beta);
  assert.notEqual(legacyRef.id, phoneRef.id, "Colliding source UUIDs must use separate local databases");
  assert.equal((await openRow(2)).workspaceId, id(3));
  assert.equal((await openRow(3)).workspaceId, id(5), "Keep existing paired workspace");
  const convertedRef = await openRow(4);
  assert.equal(convertedRef.workspaceId, id(7));
  assert.equal(convertedRef.legacyWorkspaceId, id(6));
  await page.evaluate(() => window.UnifiedSessions.open());
  const copyRow = page.locator("#unifiedSessionsList > li").nth(1);
  await copyRow.locator("summary").click();
  await page.waitForFunction(() => document.querySelector(".unified-session-copies").parentNode.parentNode.textContent.includes("Ostatnie zapisane wersje"));
  assert.match(await copyRow.textContent(), /Obecna wersja 2: Zdjecia 30.11.2026 - 0 aukcji/);
  await copyRow.getByRole("button", { name: /^Wersja 1 -/ }).click();
  await page.waitForFunction(() => document.getElementById("unifiedSessionsList").textContent.includes("11 aukcji"));
  assert.match(await copyRow.textContent(), /Zachowana aukcja 1/);
  assert.equal(await page.evaluate(() => window.opened.length), 5, "Inspection never opens or restores a session");
  const downloadEvent = page.waitForEvent("download");
  await copyRow.getByRole("button", { name: "Pobierz te kopie JSON", exact: true }).last().click();
  const download = await downloadEvent;
  const recovered = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(recovered.products.length, 11);
  assert.equal(recovered.products[0].title, "Zachowana aukcja 1");
  assert.equal(await page.evaluate(() => window.opened.length), 5, "Download never mutates the current workspace");
  await page.evaluate(() => window.UnifiedSessions.open());
  await page.locator("#unifiedSessionsList > li").first().locator("summary").click();
  await page.waitForFunction(() => document.getElementById("unifiedSessionsList").textContent.includes("1 czesci z telefonu"));
  mode = "wrongCopyOwner";
  await page.evaluate(() => window.UnifiedSessions.open());
  await page.locator("#unifiedSessionsList > li").first().locator("summary").click();
  await page.waitForFunction(() => document.getElementById("unifiedSessionsList").textContent.includes("Odpowiedz dotyczy innego konta"));
  assert.doesNotMatch(await page.locator("#unifiedSessionsList > li").first().textContent(), /Zachowany komentarz/);
  mode = "ok";
  await page.evaluate(() => window.UnifiedSessions.open());
  await page.locator("#unifiedSessionsNew").click();
  await page.waitForFunction(() => !document.getElementById("betaSessionsDialog").open);
  const newRef = await page.evaluate(() => window.opened.at(-1));
  assert.equal(newRef.new, true); assert.equal(newRef.id, newRef.workspaceId);
  assert.match(newRef.id, /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i);
  assert.match(newRef.name, /^Sesja /); assert.equal(newRef.format, beta);

  await page.evaluate(() => { window.busy = true; return window.UnifiedSessions.open(); });
  const openedCount = await page.evaluate(() => window.opened.length);
  await rowButtons.first().click();
  await page.waitForFunction(() => document.getElementById("unifiedSessionsStatus").textContent.includes("biezaca operacje"));
  assert.equal(await page.evaluate(() => document.getElementById("betaSessionsDialog").open), true);
  assert.equal(await page.evaluate(() => window.opened.length), openedCount);
  await page.evaluate(() => { window.busy = false; });
  mode = "empty";
  await page.locator("#unifiedSessionsRefresh").click();
  await page.waitForFunction(() => document.getElementById("unifiedSessionsStatus").textContent.includes("Nie masz jeszcze"));
  assert.equal(await page.locator("#unifiedSessionsList li").count(), 0);
  for (const [failure, pattern] of [["503", /HTTP 503/], ["late503", /HTTP 503/], ["wrongOwner", /innego konta/], ["incomplete", /Niepelny/], ["loop", /Niepelny/]]) {
    mode = failure;
    await page.evaluate(() => window.UnifiedSessions.open());
    assert.match(await page.locator("#unifiedSessionsStatus").textContent(), pattern);
    assert.equal(await page.locator("#unifiedSessionsList li").count(), 0, "Never present a partial directory as complete");
    assert.doesNotMatch(await page.locator("#unifiedSessionsStatus").textContent(), /Nie masz/);
  }
  mode = "ok";
  await page.evaluate(() => { window.BetaOwner = "different-owner"; return window.UnifiedSessions.open(); });
  assert.match(await page.locator("#unifiedSessionsStatus").textContent(), /Zmieniono konto/);
  await page.evaluate(owner => { window.BetaOwner = owner; document.getElementById("betaSessionsDialog").close(); }, owner);
  await page.locator("#betaModeAssistant").click();
  await page.waitForFunction(() => document.getElementById("unifiedSessionsStatus").textContent === "Sesje: 5");
  await page.evaluate(() => document.getElementById("betaSessionsDialog").close());
  await page.locator("#betaOpenSessions").click();
  await page.waitForFunction(() => document.getElementById("unifiedSessionsStatus").textContent === "Sesje: 5");
  await page.evaluate(() => { window.fetch = async () => { throw new DOMException("Timeout", "TimeoutError"); }; return window.UnifiedSessions.open(); });
  assert.match(await page.locator("#unifiedSessionsStatus").textContent(), /Przekroczono czas/);
  assert.equal(await page.evaluate(() => window.fetchOptions.every(options => options.cache === "no-store" && options.signal)), true);
  assert.ok(requests.every(request => request.method === "GET" && request.headers.authorization === "Bearer fixture-token"));
  assert.deepEqual(errors, []);
  assert.deepEqual(legacy, session(1, { workspaceId: id(1), format: stable, workspaces: [{ workspaceId: id(1), format: stable }] }));
  console.log("Unified sessions browser checks passed (release guard, preserved DOM, paging, identity, open/new, busy, owner, 503, incomplete, timeout, read-only).");
} finally { await browser.close(); }
