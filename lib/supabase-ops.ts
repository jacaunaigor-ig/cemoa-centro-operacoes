import { nodeJsonRequest } from "@/lib/node-json-request";
import { syncOverridesFromRemote } from "@/lib/overrides";
import { syncStainsFromRemote, type AlertStain } from "@/lib/stains";
import { parseAlertType } from "@/lib/alert-types";
import { syncHydroOverridesFromRemote, type HydroPatch } from "@/lib/hydro-overrides";

type Json = Record<string, unknown>;

const CANONICAL_SUPABASE_URL = "https://xdxmmdwlincochbmwkri.supabase.co";

function cleanedEnvUrl() {
  const raw =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim() ||
    "";
  return raw.replace(/^["']|["']$/g, "").replace(/\/$/, "");
}

export function supabaseUrl() {
  const env = cleanedEnvUrl();
  if (!env) return "";
  // Host antigo que não resolve DNS; o projeto do centro é este.
  if (env.toLowerCase().includes("nwjirzgygfnkfwlywpdd")) return CANONICAL_SUPABASE_URL;
  return env;
}

export function supabaseKey() {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    ""
  );
}

export function supabaseAnonKey() {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    supabaseKey()
  );
}

export function supabaseConfigured() {
  return Boolean(supabaseUrl() && supabaseKey());
}

async function rest<T>(path: string, init?: RequestInit): Promise<T | null> {
  const url = supabaseUrl();
  const key = supabaseKey();
  if (!url || !key) return null;
  try {
    const method = (init?.method ?? "GET").toUpperCase();
    const extra = (init?.headers ?? {}) as Record<string, string>;
    const res = await nodeJsonRequest({
      url: `${url}/rest/v1/${path}`,
      method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: method !== "GET" ? "return=minimal" : "return=representation",
        ...extra,
      },
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    if (!res.ok) return null;
    if (res.status === 204 || !res.text) return [] as T;
    return res.json as T;
  } catch {
    return null;
  }
}

/** `rest` devolve null em falha; as gravações traduzem isso em falso para a rota avisar o operador. */
async function gravou(pedido: Promise<unknown>): Promise<boolean> {
  return (await pedido) !== null;
}

export type RemoteAlertOverride = {
  tipo: string;
  municipio_id: string;
  level: string;
  issued_at: string;
  issued_by?: string | null;
  previous_level?: string | null;
  ttl_ms?: number | null;
};

export type RemoteHydroOverride = {
  station_id: string;
  patch: Json;
};

export async function fetchRemoteAlertOverrides(): Promise<RemoteAlertOverride[] | null> {
  return rest<RemoteAlertOverride[]>(
    "alert_overrides?select=tipo,municipio_id,level,issued_at,issued_by,previous_level,ttl_ms",
  );
}

export async function upsertRemoteAlertOverrides(
  tipo: string,
  updates: Record<string, string>,
  issuedAt = Date.now(),
  meta?: { issuedBy?: string; issuedById?: string; ttlMs?: number },
  previous: Record<string, string | undefined> = {},
): Promise<boolean> {
  if (!supabaseConfigured() || !Object.keys(updates).length) return true;
  const rows = Object.entries(updates).map(([municipio_id, level]) => ({
    tipo,
    municipio_id,
    level,
    issued_at: new Date(issuedAt).toISOString(),
    updated_at: new Date().toISOString(),
    issued_by: meta?.issuedBy ?? null,
    issued_by_id: meta?.issuedById ?? null,
    previous_level: previous[municipio_id] ?? null,
    ttl_ms: meta?.ttlMs ?? null,
  }));
  return gravou(rest("alert_overrides", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  }));
}

export type RemoteClassificationAudit = {
  at: string;
  tipo: string;
  municipio_id: string;
  previous_level: string | null;
  level: string;
  issued_by: string | null;
  source: string;
};

export async function fetchRecentClassificationAudit(
  limit = 12,
): Promise<RemoteClassificationAudit[] | null> {
  const cap = Math.min(30, Math.max(1, limit));
  return rest<RemoteClassificationAudit[]>(
    `classification_audit?select=at,tipo,municipio_id,previous_level,level,issued_by,source&order=at.desc&limit=${cap}`,
  );
}

export async function fetchClassificationAudit(
  municipioId: string,
  tipo: string,
  limit = 12,
): Promise<RemoteClassificationAudit[] | null> {
  const id = encodeURIComponent(municipioId);
  const produto = encodeURIComponent(tipo);
  const cap = Math.min(30, Math.max(1, limit));
  return rest<RemoteClassificationAudit[]>(
    `classification_audit?municipio_id=eq.${id}&tipo=eq.${produto}&select=at,tipo,municipio_id,previous_level,level,issued_by,source&order=at.desc&limit=${cap}`,
  );
}

export type ClassificationAuditRow = {
  at: string;
  tipo: string;
  municipio_id: string;
  municipio?: string | null;
  previous_level?: string | null;
  level: string;
  issued_by?: string | null;
  source?: string | null;
};

export async function appendClassificationAudit(
  rows: Array<{
    tipo: string;
    municipio_id: string;
    municipio?: string;
    previous_level?: string | null;
    level: string;
    issued_by?: string;
    source?: string;
  }>,
) {
  if (!supabaseConfigured() || !rows.length) return;
  await rest("classification_audit", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(rows),
  });
}

export async function deleteRemoteAlertOverrideIds(tipo: string, ids: string[]): Promise<boolean> {
  if (!supabaseConfigured() || !ids.length) return true;
  const list = ids.map((id) => `"${id.replace(/"/g, "")}"`).join(",");
  return gravou(rest(`alert_overrides?tipo=eq.${encodeURIComponent(tipo)}&municipio_id=in.(${encodeURIComponent(list)})`, {
    method: "DELETE",
  }));
}

export async function deleteRemoteAlertOverrides(tipo?: string): Promise<boolean> {
  if (!supabaseConfigured()) return true;
  const filter = tipo ? `tipo=eq.${encodeURIComponent(tipo)}` : "tipo=not.is.null";
  return gravou(rest(`alert_overrides?${filter}`, { method: "DELETE" }));
}

export type RemoteAlertStain = {
  id: string;
  tipo: string;
  level: string;
  ring: unknown;
  geometry: unknown;
  municipios?: unknown;
  issued_at: string;
  issued_by?: string | null;
  issued_by_id?: string | null;
  ttl_ms?: number | null;
};

export async function fetchRemoteAlertStains(): Promise<RemoteAlertStain[] | null> {
  return rest<RemoteAlertStain[]>(
    "alert_stains?select=id,tipo,level,ring,geometry,municipios,issued_at,issued_by,issued_by_id,ttl_ms",
  );
}

export async function upsertRemoteAlertStain(stain: AlertStain): Promise<boolean> {
  if (!supabaseConfigured()) return true;
  return gravou(rest("alert_stains", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: stain.id,
      tipo: stain.tipo,
      level: stain.level,
      ring: stain.ring,
      geometry: stain.geometry,
      municipios: stain.municipios,
      issued_at: new Date(stain.issuedAt).toISOString(),
      issued_by: stain.issuedBy ?? null,
      issued_by_id: stain.issuedById ?? null,
      ttl_ms: stain.ttlMs ?? null,
    }),
  }));
}

export async function deleteRemoteAlertStain(id: string): Promise<boolean> {
  if (!supabaseConfigured() || !id) return true;
  return gravou(rest(`alert_stains?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }));
}

export async function deleteRemoteAlertStains(tipo?: string): Promise<boolean> {
  if (!supabaseConfigured()) return true;
  const filter = tipo ? `tipo=eq.${encodeURIComponent(tipo)}` : "id=not.is.null";
  return gravou(rest(`alert_stains?${filter}`, { method: "DELETE" }));
}

export async function fetchRemoteHydroOverrides(): Promise<RemoteHydroOverride[] | null> {
  return rest<RemoteHydroOverride[]>("hydro_overrides?select=station_id,patch");
}

export async function upsertRemoteHydroOverrides(
  updates: Record<string, HydroPatch>,
  meta?: { issuedBy?: string; issuedById?: string },
): Promise<boolean> {
  if (!supabaseConfigured() || !Object.keys(updates).length) return true;
  const rows = Object.entries(updates).map(([station_id, patch]) => ({
    station_id,
    patch,
    updated_at: new Date().toISOString(),
    issued_by: meta?.issuedBy ?? null,
  }));
  return gravou(rest("hydro_overrides", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  }));
}

export async function upsertRemoteProfile(row: {
  id: string;
  name: string;
  login: string;
  role: string;
}) {
  if (!supabaseConfigured()) return;
  await rest("profiles", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: row.id,
      name: row.name,
      login: row.login,
      role: row.role,
    }),
  });
}

export async function deleteRemoteHydroOverrideIds(ids: string[]): Promise<boolean> {
  if (!supabaseConfigured() || !ids.length) return true;
  const list = ids.map((id) => `"${id.replace(/"/g, "")}"`).join(",");
  return gravou(rest(`hydro_overrides?station_id=in.(${encodeURIComponent(list)})`, { method: "DELETE" }));
}

export async function deleteRemoteHydroOverrides(): Promise<boolean> {
  if (!supabaseConfigured()) return true;
  return gravou(rest("hydro_overrides?station_id=not.is.null", { method: "DELETE" }));
}

let lastAlertHydrate = 0;
let lastHydroHydrate = 0;
let lastStainHydrate = 0;

export async function hydrateAlertOverridesFromRemote() {
  if (!supabaseConfigured()) return;
  if (Date.now() - lastAlertHydrate < 5000) return;
  const inicio = Date.now();
  lastAlertHydrate = inicio;
  const rows = await fetchRemoteAlertOverrides();
  // null = Supabase não respondeu, fica o que há. Lista vazia = alguém limpou, e isso também vale aqui.
  if (!rows) return;
  const raw: Record<string, unknown> = {};
  for (const row of rows) {
    raw[`${parseAlertType(row.tipo)}:${row.municipio_id}`] = {
      level: row.level,
      issuedAt: Date.parse(row.issued_at) || Date.now(),
      issuedBy: row.issued_by ?? undefined,
      previousLevel: row.previous_level ?? undefined,
      ttlMs: typeof row.ttl_ms === "number" && row.ttl_ms > 0 ? row.ttl_ms : undefined,
    };
  }
  syncOverridesFromRemote(raw, inicio);
}

export async function hydrateAlertStainsFromRemote() {
  if (!supabaseConfigured()) return;
  const inicio = Date.now();
  if (inicio - lastStainHydrate < 5000) return;
  lastStainHydrate = inicio;
  const rows = await fetchRemoteAlertStains();
  if (!rows) return;
  syncStainsFromRemote(
    rows.map((row) => ({
      id: row.id,
      tipo: row.tipo,
      level: row.level,
      ring: row.ring,
      geometry: row.geometry,
      municipios: row.municipios,
      issuedAt: Date.parse(row.issued_at) || Date.now(),
      issuedBy: row.issued_by ?? undefined,
      issuedById: row.issued_by_id ?? undefined,
      ttlMs: typeof row.ttl_ms === "number" && row.ttl_ms > 0 ? row.ttl_ms : undefined,
    })),
    inicio,
  );
}

export async function fetchRemoteMeteoAviso(): Promise<Record<string, unknown> | null> {
  const rows = await rest<Record<string, unknown>[]>(
    "meteo_avisos?select=id,issued_at,issued_by,note&order=issued_at.desc&limit=1",
  );
  return rows?.[0] ?? null;
}

export async function upsertRemoteMeteoAviso(aviso: {
  id: string;
  issuedAt: number;
  issuedBy: string;
  note: string | null;
}) {
  if (!supabaseConfigured()) return;
  await rest("meteo_avisos", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      id: aviso.id,
      issued_at: new Date(aviso.issuedAt).toISOString(),
      issued_by: aviso.issuedBy,
      note: aviso.note,
    }),
  });
}

export async function hydrateHydroOverridesFromRemote() {
  if (!supabaseConfigured()) return;
  if (Date.now() - lastHydroHydrate < 5000) return;
  const inicio = Date.now();
  lastHydroHydrate = inicio;
  const rows = await fetchRemoteHydroOverrides();
  if (!rows) return;
  const updates: Record<string, HydroPatch> = {};
  for (const row of rows) {
    if (row.patch && typeof row.patch === "object") updates[row.station_id] = row.patch as HydroPatch;
  }
  syncHydroOverridesFromRemote(updates, inicio);
}

type RemoteOperatorSeat = {
  user_id: string;
  login: string;
  name: string;
  role_label?: string | null;
  session_id: string;
  last_seen: string;
};

export async function fetchRemoteOperatorSeats(): Promise<Array<{
  userId: string;
  login: string;
  name: string;
  roleLabel: string;
  sessionId: string;
  lastSeen: number;
}> | null> {
  if (!supabaseConfigured()) return null;
  const rows = await rest<RemoteOperatorSeat[]>(
    "operator_seats?select=user_id,login,name,role_label,session_id,last_seen",
  );
  if (!rows) return null;
  return rows
    .filter((row) => row && typeof row.user_id === "string" && typeof row.session_id === "string")
    .map((row) => ({
      userId: row.user_id,
      login: row.login,
      name: row.name,
      roleLabel: row.role_label ?? "",
      sessionId: row.session_id,
      lastSeen: Date.parse(row.last_seen) || 0,
    }));
}

export async function syncRemoteOperatorSeats(
  seats: Array<{
    userId: string;
    login: string;
    name: string;
    roleLabel: string;
    sessionId: string;
    lastSeen: number;
  }>,
) {
  if (!supabaseConfigured()) return;
  if (!seats.length) {
    await rest("operator_seats?user_id=not.is.null", { method: "DELETE" });
    return;
  }
  await rest("operator_seats", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(
      seats.map((row) => ({
        user_id: row.userId,
        login: row.login,
        name: row.name,
        role_label: row.roleLabel,
        session_id: row.sessionId,
        last_seen: new Date(row.lastSeen).toISOString(),
      })),
    ),
  });
  const keep = seats.map((row) => `"${row.userId.replace(/"/g, "")}"`).join(",");
  await rest(`operator_seats?user_id=not.in.(${keep})`, { method: "DELETE" });
}
