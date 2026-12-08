import type { accountContext } from "./account-api";

type Context = Awaited<ReturnType<typeof accountContext>>;
type Metadata = { id: string; name: string | null; updated_at: string; revision: number; format?: string | null; phoneSessionId?: string | null; legacy_session_id?: string | null };
type WorkspaceReference = { workspaceId: string; format: string | null; revision: number; phoneSessionId?: string };
export type UnifiedSession = {
  id: string; name: string; updated_at: string;
  captureId?: string; captureRevision?: number;
  workspaceId?: string; format?: string | null; revision?: number;
  legacyWorkspaceId?: string;
  workspaces: WorkspaceReference[];
};

export class UnifiedSessionsError extends Error {
  constructor(public status: number, public source?: string) {
    super(source ? `Nie udalo sie odczytac katalogu sesji: ${source}.` : "Nieprawidlowa strona katalogu sesji.");
  }
}

export async function phoneWorkspaceId(rawId: string) {
  return deterministicId(`wystawiacz-tools-phone-v1:${rawId}`);
}

export async function unifiedLegacyId(legacyId: string) {
  return deterministicId(`wystawiacz-unified-legacy-v1:${legacyId}`);
}

async function deterministicId(value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  digest[6] = (digest[6] & 15) | 80;
  digest[8] = (digest[8] & 63) | 128;
  const hex = Array.from(digest.subarray(0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function pageNumber(params: URLSearchParams, key: string, fallback: number, max: number) {
  const values = params.getAll(key);
  if (!values.length) return fallback;
  if (values.length !== 1 || !/^\d{1,10}$/.test(values[0])) throw new UnifiedSessionsError(400);
  const value = Number(values[0]);
  if (!Number.isSafeInteger(value) || value > max || (key === "limit" && value < 1)) throw new UnifiedSessionsError(400);
  return value;
}

async function metadata(context: Context, table: string, projection: string): Promise<Metadata[]> {
  try {
    const rows = new Map<string, Metadata>();
    // Read every metadata page before merging: paired rows may be on unrelated pages.
    // Immutable ID ordering avoids timestamp updates shifting the source pages.
    for (let offset = 0; ; offset += 100) {
      const page: unknown = await context.db(`${table}?owner_id=eq.${context.user.id}&select=id,name,revision,updated_at${projection}&order=id.asc&limit=100&offset=${offset}`);
      if (!Array.isArray(page) || page.length > 100) throw new Error("Invalid metadata page");
      for (const row of page) {
        if (!row || typeof row.id !== "string" || typeof row.updated_at !== "string" || !Number.isFinite(Date.parse(row.updated_at))) throw new Error("Invalid session metadata");
        const previous = rows.get(row.id);
        if (!previous || Date.parse(row.updated_at) >= Date.parse(previous.updated_at)) rows.set(row.id, row);
      }
      if (page.length < 100) return [...rows.values()];
    }
  } catch { throw new UnifiedSessionsError(503, table); }
}

export async function unifiedSessions(context: Context, params: URLSearchParams) {
  const limit = pageNumber(params, "limit", 100, 100);
  const offset = pageNumber(params, "offset", 0, 2147483647);
  const [captures, workspaces] = await Promise.all([
    metadata(context, "mobile_capture_sessions", ""),
    metadata(context, "workspace_sessions", ",format:payload->>format,phoneSessionId:payload->>phoneSessionId,legacy_session_id:payload->>legacySessionId"),
  ]);
  // Blank newer snapshots advance updated_at, but must not mask a prior rename.
  const nameTimestamps = new Map<UnifiedSession, number>();
  function preferName(entry: UnifiedSession, source: Metadata) {
    if (source.name?.trim() && Date.parse(source.updated_at) > (nameTimestamps.get(entry) ?? -Infinity)) {
      entry.name = source.name;
      nameTimestamps.set(entry, Date.parse(source.updated_at));
    }
  }
  const captureEntries = new Map<string, UnifiedSession>();
  const derived = new Map<string, string>();
  for (const capture of captures) {
    const entry: UnifiedSession = { id: capture.id, name: "Sesja z telefonu", updated_at: capture.updated_at, captureId: capture.id, captureRevision: capture.revision, workspaces: [] };
    preferName(entry, capture);
    captureEntries.set(capture.id, entry);
    derived.set(await phoneWorkspaceId(capture.id), capture.id);
  }
  const sessions = [...captureEntries.values()];
  const stableEntries = new Map<string, UnifiedSession>();
  const preferredAliases = new Map<string, Metadata>();
  const preferredPhoneSnapshots = new Map<string, Metadata>();
  for (const workspace of workspaces) {
    if (workspace.format !== "wystawiacz-allegro-session") continue;
    const reference = { workspaceId: workspace.id, format: workspace.format, revision: workspace.revision };
    const entry = { id: workspace.id, name: "Sesja", updated_at: workspace.updated_at, ...reference, workspaces: [reference] };
    preferName(entry, workspace);
    stableEntries.set(workspace.id, entry);
    sessions.push(entry);
  }
  for (const workspace of workspaces) {
    if (workspace.format === "wystawiacz-allegro-session") continue;
    const captureId = workspace.format === "wystawiacz-beta-session"
      ? (workspace.phoneSessionId || derived.get(workspace.id)) : undefined;
    const linked = captureId ? captureEntries.get(captureId) : undefined;
    const reference = { workspaceId: workspace.id, format: workspace.format ?? null, revision: workspace.revision, ...(workspace.phoneSessionId ? { phoneSessionId: workspace.phoneSessionId } : {}) };
    if (linked) {
      linked.workspaces.push(reference);
      preferName(linked, workspace);
      if (Date.parse(workspace.updated_at) > Date.parse(linked.updated_at)) linked.updated_at = workspace.updated_at;
      const preferred = preferredPhoneSnapshots.get(linked.id);
      if (!preferred || Date.parse(workspace.updated_at) > Date.parse(preferred.updated_at)) {
        preferredPhoneSnapshots.set(linked.id, workspace);
        Object.assign(linked, reference);
      }
    } else if (workspace.format === "wystawiacz-beta-session" && workspace.legacy_session_id && stableEntries.has(workspace.legacy_session_id)) {
      const legacy = stableEntries.get(workspace.legacy_session_id)!;
      legacy.workspaces.push(reference);
      preferName(legacy, workspace);
      legacy.legacyWorkspaceId = workspace.legacy_session_id;
      if (Date.parse(workspace.updated_at) > Date.parse(legacy.updated_at)) legacy.updated_at = workspace.updated_at;
      const preferred = preferredAliases.get(legacy.id);
      if (!preferred || Date.parse(workspace.updated_at) > Date.parse(preferred.updated_at)) {
        preferredAliases.set(legacy.id, workspace);
        Object.assign(legacy, reference);
      }
    } else {
      sessions.push({ id: workspace.id, name: workspace.name || "Sesja", updated_at: workspace.updated_at, ...reference, workspaces: [reference] });
    }
  }
  sessions.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at) || a.id.localeCompare(b.id) || (a.captureId ? -1 : 1));
  return { sessions: sessions.slice(offset, offset + limit), total: sessions.length, limit, offset,
    nextOffset: offset + limit < sessions.length ? offset + limit : null,
    sources: { mobile_capture_sessions: { count: captures.length }, workspace_sessions: { count: workspaces.length } },
    complete: true,
  };
}
