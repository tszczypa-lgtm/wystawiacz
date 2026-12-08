import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const native = createRequire(import.meta.url), cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} }; cache.set(file, module);
  const source = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", source)(name => name.startsWith(".") ? load(path.resolve(path.dirname(file), name + ".ts")) : native(name), module, module.exports);
  return module.exports;
}
const { handleWorkspaceApi } = load(path.join(root, "lib/workspace-api.ts"));
const { phoneWorkspaceId, unifiedLegacyId } = load(path.join(root, "lib/unified-sessions.ts"));
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function derived(raw, prefix = "wystawiacz-tools-phone-v1:") {
  const bytes = createHash("sha256").update(prefix + raw).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80; bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
const old = "2026-01-01T00:00:00Z", recent = "2026-12-01T00:00:00Z";
let owner = id(9000), suspended = false, failure = "", malformed = false;
let captures = [], workspaces = [];
const calls = [], original = globalThis.fetch;
const env = { SUPABASE_SERVICE_ROLE_KEY: "test-only" };
const row = (n, name = "Same name", extra = {}) => ({ id: id(n), owner_id: owner, name, revision: 3, updated_at: old, ...extra });
const tools = "wystawiacz-beta-session", stable = "wystawiacz-allegro-session";
const request = (query = "", method = "GET", auth = true) => handleWorkspaceApi(new Request(`https://test.example/api/workspace/unified-sessions${query}`, { method, headers: auth ? { Authorization: "Bearer test" } : {} }), env);
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  assert.equal(options.method || "GET", "GET", "Directory must never mutate account or session data");
  if (url.pathname === "/auth/v1/user") return Response.json({ id: owner, email_confirmed_at: old });
  if (url.pathname.endsWith("/customer_accounts")) return Response.json([{ owner_id: owner, suspended, company: {} }]);
  if (url.pathname.endsWith("/account_admins")) return Response.json([]);
  const table = url.pathname.split("/").at(-1);
  assert.ok(["mobile_capture_sessions", "workspace_sessions"].includes(table));
  calls.push(url);
  assert.equal(url.searchParams.get("owner_id"), `eq.${owner}`);
  assert.equal(url.searchParams.get("limit"), "100");
  assert.equal(url.searchParams.get("order"), "id.asc");
  assert.match(url.searchParams.get("offset"), /^\d+$/);
  assert.equal(url.searchParams.get("select"), "id,name,revision,updated_at" + (table === "workspace_sessions" ? ",format:payload->>format,phoneSessionId:payload->>phoneSessionId,legacy_session_id:payload->>legacySessionId" : ""));
  if (failure === table) return Response.json({ message: "private error" }, { status: 500 });
  if (malformed) return Response.json({ unexpected: true });
  const source = (table === "mobile_capture_sessions" ? captures : workspaces).filter(r => r.owner_id === owner).sort((a, b) => a.id.localeCompare(b.id));
  const offset = Number(url.searchParams.get("offset"));
  return Response.json(source.slice(offset, offset + 100).map(({ owner_id, ...metadata }) => metadata));
};
try {
  assert.equal((await request("", "GET", false)).status, 401);
  suspended = true; assert.equal((await request()).status, 403); assert.equal(calls.length, 0); suspended = false;
  assert.equal((await request("", "POST")).status, 404);
  for (const query of ["?limit=0", "?limit=101", "?offset=-1", "?offset=1e2", "?offset=2147483648", "?limit=1&limit=2", "?offset=", "?limit=1.5"]) assert.equal((await request(query)).status, 400, query);
  assert.equal(calls.length, 0);

  assert.equal(await phoneWorkspaceId(id(1)), derived(id(1)));
  assert.equal(await unifiedLegacyId(id(1)), derived(id(1), "wystawiacz-unified-legacy-v1:"));
  captures = [row(1, "Human raw name"), row(2), row(3), row(4, ""), row(20)];
  workspaces = [
    row(100, "Renamed phone session", { format: tools, phoneSessionId: id(1), updated_at: recent, revision: 8 }),
    row(101, "Other snapshot", { format: tools, phoneSessionId: id(1), revision: 9 }),
    row(102, "Same name", { format: stable }),
    row(103, "Orphan", { format: tools, phoneSessionId: id(999) }),
    row(104, "Legacy", { format: null }),
    row(105, "Unknown format", { format: "legacy-v0" }),
    row(106, "Not a phone snapshot", { format: stable, phoneSessionId: id(3) }),
    row(20, "UUID collision", { format: stable }),
    row(107, "Fallback name", { format: tools, phoneSessionId: id(4) }),
    row(108, "Explicit orphan wins", { format: tools, phoneSessionId: id(998) }),
    { ...row(109), id: derived(id(2)), format: tools },
  ];
  const before = JSON.stringify({ captures, workspaces });
  const response = await request(), result = await response.json();
  assert.equal(response.status, 200); assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(result.complete, true); assert.equal(result.sessions.length, 12);
  const paired = result.sessions.find(s => s.captureId === id(1));
  assert.equal(paired.id, id(1)); assert.equal(paired.name, "Renamed phone session"); assert.equal(paired.updated_at, recent);
  assert.equal(paired.captureRevision, 3); assert.equal(paired.workspaces.length, 2);
  assert.equal(paired.workspaceId, id(100)); assert.equal(paired.format, tools);
  assert.deepEqual(paired.workspaces.map(s => s.revision), [8, 9]);
  assert.equal(result.sessions.find(s => s.captureId === id(2)).workspaceId, derived(id(2)));
  assert.equal(result.sessions.find(s => s.captureId === id(4)).name, "Fallback name");
  for (const n of [102, 103, 104, 105, 106, 108]) assert.ok(result.sessions.some(s => s.workspaceId === id(n)), `Unpaired ${n} preserved`);
  assert.equal(result.sessions.filter(s => s.id === id(20)).length, 2, "UUID collision cannot overwrite an unrelated source");
  assert.equal(JSON.stringify({ captures, workspaces }), before);

  const aliasId = await unifiedLegacyId(id(102));
  workspaces.push({ ...row(110, "Converted name", { format: tools, legacy_session_id: id(102), updated_at: recent, revision: 12 }), id: aliasId });
  workspaces.push(row(111, "Orphan legacy alias", { format: tools, legacy_session_id: id(997) }));
  const aliased = (await (await request()).json()).sessions;
  const legacy = aliased.find(s => s.id === id(102));
  assert.equal(legacy.name, "Converted name"); assert.equal(legacy.workspaceId, aliasId);
  assert.equal(legacy.legacyWorkspaceId, id(102)); assert.equal(legacy.format, tools);
  assert.equal(legacy.revision, 12); assert.equal(legacy.updated_at, recent);
  assert.deepEqual(new Set(legacy.workspaces.map(s => s.workspaceId)), new Set([id(102), aliasId]));
  assert.equal(aliased.filter(s => s.workspaces.some(w => w.workspaceId === aliasId)).length, 1);
  assert.equal(aliased.find(s => s.workspaceId === id(106)).format, stable, "Standalone stable format stays visible");
  assert.ok(aliased.some(s => s.workspaceId === id(111)), "Orphan legacy alias stays visible");

  const originalCaptures = captures, originalWorkspaces = workspaces;
  const middle = "2026-06-01T00:00:00Z";
  for (const kind of ["phone", "legacy"]) {
    for (const scenario of [
      { baseName: "Base renamed most recently", baseTime: recent, snapshotName: "Older snapshot", snapshotTime: old, expected: "Base renamed most recently" },
      { baseName: "Original name", baseTime: old, snapshotName: "Renamed snapshot", snapshotTime: middle, expected: "Renamed snapshot" },
      { baseName: "  ", baseTime: recent, snapshotName: "Only nonempty name", snapshotTime: old, expected: "Only nonempty name" },
      { baseName: "Named base", baseTime: old, snapshotName: " \t ", snapshotTime: middle, expected: "Named base" },
    ]) {
      const base = row(200, scenario.baseName, { updated_at: scenario.baseTime });
      const link = kind === "phone" ? { phoneSessionId: base.id } : { legacy_session_id: base.id };
      captures = kind === "phone" ? [base] : [];
      workspaces = [
        ...(kind === "legacy" ? [{ ...base, format: stable }] : []),
        row(201, "  ", { format: tools, ...link, updated_at: recent }),
        row(202, scenario.snapshotName, { format: tools, ...link, updated_at: scenario.snapshotTime }),
      ];
      const renamed = (await (await request()).json()).sessions;
      assert.equal(renamed.length, 1, `${kind}: name changes preserve pairing`);
      assert.equal(renamed[0].id, base.id);
      assert.equal(renamed[0].name, scenario.expected, `${kind}: newest nonempty source name wins`);
      assert.equal(renamed[0].updated_at, recent, `${kind}: blank newest snapshot still advances timestamp`);
      assert.equal(renamed[0].workspaces.length, kind === "phone" ? 2 : 3, `${kind}: all workspace references survive`);
      assert.equal(renamed[0].workspaceId, id(201), `${kind}: preferred workspace remains independent of name source`);
    }
  }
  captures = originalCaptures; workspaces = originalWorkspaces;

  owner = id(9001); assert.equal((await (await request()).json()).sessions.length, 0); owner = id(9000);
  for (failure of ["mobile_capture_sessions", "workspace_sessions"]) {
    const failed = await request(); assert.equal(failed.status, 503);
    const body = await failed.json(); assert.equal(body.complete, false); assert.equal(body.errors[0].source, failure);
    assert.equal("sessions" in body, false); assert.equal(JSON.stringify(body).includes("private error"), false);
  }
  failure = ""; malformed = true; assert.equal((await request()).status, 503); malformed = false;

  captures = Array.from({ length: 205 }, (_, i) => row(i + 1));
  workspaces = Array.from({ length: 205 }, (_, i) => row(i + 1000, "Same name", { format: stable }));
  workspaces.push({ ...row(5000, "Late linked snapshot", { format: tools, phoneSessionId: id(1), updated_at: recent }) });
  workspaces.push({ ...row(5001), id: derived(id(205)), format: tools });
  const lateLegacyAlias = await unifiedLegacyId(id(1000));
  workspaces.push({ ...row(5002, "Late legacy alias", { format: tools, legacy_session_id: id(1000) }), id: lateLegacyAlias });
  calls.length = 0;
  const all = [];
  let next = 0;
  do {
    const page = await (await request(`?limit=37&offset=${next}`)).json();
    assert.ok(page.sessions.length <= 37); assert.equal(page.total, 410);
    all.push(...page.sessions); next = page.nextOffset;
  } while (next !== null);
  assert.equal(all.length, 410); assert.equal(new Set(all.map(s => `${s.captureId ? "capture" : "workspace"}:${s.id}`)).size, 410);
  assert.equal(all[0].id, id(1)); assert.equal(all[0].workspaceId, id(5000));
  assert.equal(all.find(s => s.captureId === id(205)).workspaceId, derived(id(205)));
  assert.equal(all.find(s => s.id === id(1000)).workspaceId, lateLegacyAlias);
  assert.equal(all.find(s => s.id === id(1000)).workspaces.length, 2);
  for (const table of ["mobile_capture_sessions", "workspace_sessions"]) assert.ok(calls.some(url => url.pathname.endsWith(table) && url.searchParams.get("offset") === "200"));
  assert.equal((await (await request("?offset=9999")).json()).sessions.length, 0);
  console.log("Unified sessions: owner isolation, suspension, metadata-only GETs, pairing, same-name separation, orphans/legacy, UUID collisions, source failures, validation and cross-page deduplication passed (database mocked).");
} finally { globalThis.fetch = original; }
