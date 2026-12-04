import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AIR_PM25, airLevelFromPm25 } from "@/lib/alert-types";
import { avaliarSensor } from "@/lib/sensor-qualidade";
import { sensorDesconsiderado } from "@/lib/sensor-defeito";
import { ancoraMunicipal } from "@/lib/sensor-ancora";
import { pointInRing } from "@/lib/geo";
import { MUNICIPALITIES } from "@/lib/municipalities";
import type {
  AirNetwork,
  AirQualityMunicipio,
  AirQualityPayload,
  AirQualitySensor,
} from "@/lib/types";

const SELVA_SITE = "https://appselva.com.br";
const SELVA_API = "https://selva.uea.edu.br/api/purpleair/geojson";
const PURPLEAIR_API = "https://api.purpleair.com/v1/sensors";
const UA = "CEMOA-CentroOperacoes/1.0 (Defesa Civil do Amazonas)";
const TTL_MS = 60_000;
const FRESH_MS = 2 * 60 * 60 * 1000;
const MAX_AGE_SEC = 2 * 3600;
const MAX_KM = 55;
const ANOMALOUS_UG = 500;
const AM_BBOX = { west: -73.9, south: -11.2, east: -56.0, north: 2.4 };
const MESH_PATH = join(process.cwd(), "public/geo/amazonas-municipios.json");

const SOURCE_PURPLEAIR =
  "PurpleAir · MP2,5 em tempo real (10 min / atual / 1 h), pior sensor do município (US AQI) — não usa 24 h. Header x-api-key. Horários em America/Manaus (UTC-4)";
const SOURCE_SELVA =
  "App SELVA · pior sensor em tempo real (pm2.5). A média municipal não define a faixa.";

type Memo = { at: number; data: AirQualityPayload };
let memo: Memo | null = null;
let inflight: Promise<AirQualityPayload> | null = null;
let mesh: Array<{ id: string; nome: string; rings: number[][][] }> | null = null;

type SelvaPacket = {
  fields?: string[];
  data?: unknown[];
  time_stamp?: number;
  data_time_stamp?: number;
};

function networkOf(name: string): AirNetwork {
  const n = name.toUpperCase();
  if (n.includes("SEMA_DCAM") || n.startsWith("SEMA_") || n.includes("SEMA/DC")) {
    return "SEMA_DCAM";
  }
  if (n.includes("EDUCAIR") || n.includes("UEA_")) return "UEA_EDUCAIR";
  return "OUTRO";
}

function kmBetween(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function mean(nums: number[]): number | null {
  const valid = nums.filter((n) => Number.isFinite(n) && n >= 0);
  if (!valid.length) return null;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
}

function maxPm(nums: number[]): number | null {
  const valid = nums.filter((n) => Number.isFinite(n) && n >= 0);
  if (!valid.length) return null;
  return Math.round(Math.max(...valid) * 10) / 10;
}

function numField(row: unknown[], fields: string[], names: string[]): number | null {
  for (const name of names) {
    const i = fields.indexOf(name);
    if (i < 0) continue;
    if (row[i] == null || row[i] === "") continue;
    const n = Number(row[i]);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

function statsNumber(stats: unknown, names: string[]): number | null {
  if (!stats) return null;
  let rec: unknown = stats;
  if (typeof rec === "string") {
    try {
      rec = JSON.parse(rec);
    } catch {
      return null;
    }
  }
  if (!rec || typeof rec !== "object") return null;
  const obj = rec as Record<string, unknown>;
  for (const name of names) {
    const n = Number(obj[name]);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

function purpleAirKey(): string | null {
  const key =
    process.env.PURPLEAIR_API_KEY?.trim() || process.env.PURPLEAIR_READ_KEY?.trim() || "";
  return key || null;
}

function purpleHeaders(key: string): Record<string, string> {
  return {
    Accept: "application/json",
    "User-Agent": UA,
    "X-API-Key": key,
  };
}

/** CF=1 (referência). Não usa como valor principal. */
function pm25Cf1FromRow(row: unknown[], fields: string[]): number | null {
  const iStats = fields.indexOf("stats");
  return (
    numField(row, fields, ["pm2.5_cf_1"]) ??
    statsNumber(iStats >= 0 ? row[iStats] : null, ["pm2.5_cf_1"])
  );
}

function pm25AtmFromRow(row: unknown[], fields: string[]): number | null {
  const iStats = fields.indexOf("stats");
  return (
    numField(row, fields, ["pm2.5_atm"]) ??
    statsNumber(iStats >= 0 ? row[iStats] : null, ["pm2.5_atm"])
  );
}

function pm25HourFromRow(row: unknown[], fields: string[]): number | null {
  const iStats = fields.indexOf("stats");
  return (
    numField(row, fields, ["pm2.5_60minute"]) ??
    statsNumber(iStats >= 0 ? row[iStats] : null, ["pm2.5_60minute", "pm2.5hour"])
  );
}

/** Leitura atual / 10 min — usada quando não há média de 1 h. */
function pm25NowFromRow(row: unknown[], fields: string[]): number | null {
  const iStats = fields.indexOf("stats");
  return (
    numField(row, fields, ["pm2.5_10minute", "pm2.5_30minute", "pm2.5", "pm2.5_alt"]) ??
    statsNumber(iStats >= 0 ? row[iStats] : null, ["pm2.5_10minute", "pm2.5_30minute", "pm2.5"])
  );
}

/** Campo chave: MP2,5 em tempo real (10 min, senão atual). */
function pm25DayFromRow(row: unknown[], fields: string[]): number | null {
  const iStats = fields.indexOf("stats");
  return (
    numField(row, fields, ["pm2.5_24hour"]) ??
    statsNumber(iStats >= 0 ? row[iStats] : null, ["pm2.5_24hour"])
  );
}

const AREA_FIELDS =
  "sensor_index,name,pm2.5,pm2.5_10minute,pm2.5_60minute,pm2.5_6hour,pm2.5_24hour,pm2.5_1week,pm2.5_a,pm2.5_b,confidence,channel_state,channel_flags,channel_flags_manual,latitude,longitude,last_seen";
const ONE_FIELDS = "name,pm2.5,pm2.5_10minute,pm2.5_60minute,pm2.5_24hour,latitude,longitude";

async function fetchPurpleAirPacket(key: string): Promise<SelvaPacket> {
  const params = new URLSearchParams({
    fields: AREA_FIELDS,
    location_type: "0",
    max_age: String(MAX_AGE_SEC),
    nwlng: String(AM_BBOX.west),
    nwlat: String(AM_BBOX.north),
    selng: String(AM_BBOX.east),
    selat: String(AM_BBOX.south),
  });
  const res = await fetch(`${PURPLEAIR_API}?${params}`, {
    headers: purpleHeaders(key),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`PurpleAir HTTP ${res.status}`);
  return parseJsonBody(await res.text());
}

function packetFromSingleSensor(json: Record<string, unknown>): SelvaPacket {
  const sensor = (json.sensor ?? json) as Record<string, unknown>;
  const fields = [
    "sensor_index",
    "name",
    "pm2.5",
    "pm2.5_10minute",
    "pm2.5_60minute",
    "pm2.5_24hour",
    "latitude",
    "longitude",
    "last_seen",
    "stats",
  ];
  return {
    fields,
    time_stamp: typeof json.time_stamp === "number" ? json.time_stamp : undefined,
    data: [
      [
        sensor.sensor_index,
        sensor.name,
        sensor["pm2.5"],
        sensor["pm2.5_10minute"],
        sensor["pm2.5_60minute"],
        sensor["pm2.5_24hour"],
        sensor.latitude,
        sensor.longitude,
        sensor.last_seen,
        sensor.stats,
      ],
    ],
  };
}

/** Um sensor: GET /v1/sensors/{sensor_index} — mais barato em pontos de API. */
export async function fetchPurpleAirSensor(
  key: string,
  sensorIndex: number,
): Promise<SelvaPacket> {
  const params = new URLSearchParams({ fields: ONE_FIELDS });
  const res = await fetch(`${PURPLEAIR_API}/${sensorIndex}?${params}`, {
    headers: purpleHeaders(key),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`PurpleAir HTTP ${res.status}`);
  return packetFromSingleSensor(parseJsonBody(await res.text()) as Record<string, unknown>);
}

function fahrenheitToC(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const c = ((n - 32) * 5) / 9;
  if (c < -10 || c > 55) return null;
  return Math.round(c * 10) / 10;
}

function parseJsonBody(text: string): SelvaPacket {
  try {
    return JSON.parse(text) as SelvaPacket;
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(text.slice(start, end + 1)) as SelvaPacket;
    }
    throw new Error("SELVA retornou um formato inesperado.");
  }
}

/** Resposta GeoJSON da API nova do SELVA (selva.uea.edu.br), que substituiu o api.php antigo. */
type SelvaGeoJson = {
  features?: Array<{
    geometry?: { coordinates?: [number, number] };
    properties?: {
      id?: number;
      name?: string;
      pm2_5?: number | null;
      temperature?: number | null;
      last_seen?: number | null;
    };
  }>;
};

/** Converte o GeoJSON do SELVA no formato de pacote usado pelo restante do módulo. */
export function packetFromSelvaGeoJson(geo: SelvaGeoJson): SelvaPacket {
  const fields = [
    "sensor_index",
    "name",
    "latitude",
    "longitude",
    "pm2.5",
    "temperature",
    "last_seen",
  ];
  const data: unknown[] = [];
  let newest = 0;
  for (const f of geo.features ?? []) {
    const p = f.properties;
    const c = f.geometry?.coordinates;
    if (!p || !c || p.pm2_5 == null || !Number.isFinite(Number(p.pm2_5))) continue;
    const seen = Number(p.last_seen) || 0;
    if (seen > newest) newest = seen;
    // O SELVA envia °C; o restante do módulo espera °F (PurpleAir).
    const tempF = p.temperature == null ? null : (Number(p.temperature) * 9) / 5 + 32;
    data.push([p.id ?? 0, p.name ?? `sensor ${p.id ?? ""}`, c[1], c[0], p.pm2_5, tempF, seen]);
  }
  return { fields, data, time_stamp: newest || Math.floor(Date.now() / 1000) };
}

async function fetchSelvaPacket(): Promise<SelvaPacket> {
  const res = await fetch(SELVA_API, {
    headers: { Accept: "application/json", "User-Agent": UA, Origin: SELVA_SITE },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`SELVA HTTP ${res.status}`);
  return packetFromSelvaGeoJson((await res.json()) as SelvaGeoJson);
}

/** Campos do PurpleAir que o SELVA não envia: médias de 6 h, 24 h e 1 semana e os de qualidade do sensor. */
const CAMPOS_PURPLEAIR = [
  "pm2.5_6hour",
  "pm2.5_24hour",
  "pm2.5_1week",
  "pm2.5_a",
  "pm2.5_b",
  "confidence",
  "channel_state",
  "channel_flags",
  "channel_flags_manual",
] as const;

/**
 * Junta ao pacote do SELVA os campos acima, pelo id do sensor. Só acrescenta colunas; a leitura atual
 * continua sendo a do SELVA. Sensor que o PurpleAir não devolve fica com valores nulos.
 */
export function mesclarPurpleAir(selva: SelvaPacket, purple: SelvaPacket): SelvaPacket {
  const fields = selva.fields ?? [];
  const iId = fields.indexOf("sensor_index");
  const pf = purple.fields ?? [];
  const pId = pf.indexOf("sensor_index");
  const presentes = CAMPOS_PURPLEAIR.filter((c) => pf.includes(c));
  if (iId < 0 || pId < 0 || !presentes.length) return selva;
  const porSensor = new Map<number, unknown[]>();
  for (const row of purple.data ?? []) if (Array.isArray(row)) porSensor.set(Number(row[pId]), row);
  return {
    ...selva,
    fields: [...fields, ...presentes],
    data: (selva.data ?? []).map((row) => {
      if (!Array.isArray(row)) return row;
      const origem = porSensor.get(Number(row[iId]));
      return [
        ...row,
        ...presentes.map((c) => {
          const v = origem?.[pf.indexOf(c)];
          return v == null ? null : v;
        }),
      ];
    }),
  };
}

let zonasManaus: Array<{ nome: string; rings: number[][][] }> | null = null;
let bairrosManaus: Array<{ nome: string; rings: number[][][] }> | null = null;
const MANAUS = "1302603";

function carregarMalha(arquivo: string) {
  const raw = JSON.parse(readFileSync(join(process.cwd(), "public/geo", arquivo), "utf8")) as {
    features?: Array<{ properties?: { nome?: string }; geometry?: { type: string; coordinates: unknown } }>;
  };
  const out: Array<{ nome: string; rings: number[][][] }> = [];
  for (const f of raw.features ?? []) {
    const g = f.geometry;
    if (!g || !f.properties?.nome) continue;
    const polys = g.type === "MultiPolygon" ? (g.coordinates as number[][][][]) : ([g.coordinates] as number[][][][]);
    out.push({ nome: f.properties.nome, rings: polys.map((p) => p[0]).filter(Boolean) });
  }
  return out;
}

/** Zona e bairro de um ponto em Manaus (malhas do IBGE/prefeitura em public/geo). */
export function zonaBairroManaus(lat: number, lon: number): { zona: string | null; bairro: string | null } {
  try {
    zonasManaus ??= carregarMalha("zonas-manaus.geojson");
    bairrosManaus ??= carregarMalha("bairros-manaus.geojson");
  } catch {
    return { zona: null, bairro: null };
  }
  const achar = (lista: Array<{ nome: string; rings: number[][][] }>) =>
    lista.find((f) => f.rings.some((r) => pointInRing(lon, lat, r)))?.nome ?? null;
  return { zona: achar(zonasManaus), bairro: achar(bairrosManaus) };
}

function municipalMesh() {
  if (mesh) return mesh;
  const raw = JSON.parse(readFileSync(MESH_PATH, "utf8")) as {
    features?: Array<{
      properties?: { id?: string; nome?: string };
      geometry?: { type: string; coordinates: unknown };
    }>;
  };
  mesh = [];
  for (const feature of raw.features ?? []) {
    const id = String(feature.properties?.id ?? "");
    const nome = String(feature.properties?.nome ?? "");
    const geom = feature.geometry;
    if (!id || !nome || !geom) continue;
    const polys =
      geom.type === "MultiPolygon"
        ? (geom.coordinates as number[][][][])
        : ([geom.coordinates] as number[][][][]);
    mesh.push({ id, nome, rings: polys.map((poly) => poly[0]).filter(Boolean) });
  }
  return mesh;
}

function nearestMunicipio(lat: number, lon: number) {
  let best: { id: string; nome: string; km: number } | null = null;
  for (const m of MUNICIPALITIES) {
    const km = kmBetween(lat, lon, m.lat, m.lon);
    if (!best || km < best.km) best = { id: m.id, nome: m.nome, km };
  }
  if (!best || best.km > MAX_KM) return null;
  return best;
}

function municipioOf(lat: number, lon: number) {
  const sede = new Map(MUNICIPALITIES.map((m) => [m.id, m]));
  for (const feat of municipalMesh()) {
    if (feat.rings.some((ring) => pointInRing(lon, lat, ring))) {
      const seat = sede.get(feat.id);
      const km = seat ? Math.round(kmBetween(lat, lon, seat.lat, seat.lon) * 10) / 10 : 0;
      return { id: feat.id, nome: feat.nome, km };
    }
  }
  return nearestMunicipio(lat, lon);
}

function emptyPayload(error: string | null, source = SOURCE_PURPLEAIR): AirQualityPayload {
  return {
    generatedAt: Date.now(),
    source,
    cache: "MISS",
    error,
    coverage: {
      municipiosCemoa: MUNICIPALITIES.length,
      sensores: 0,
      comSensor: 0,
      comLeitura: 0,
      anomolos: 0,
      semaDcam: 0,
      ueaEducair: 0,
      atencao: 0,
      ruim: 0,
      pessima: 0,
      pico: null,
    },
    byId: {},
    byNome: {},
    sensors: [],
  };
}

function fieldIndex(fields: string[], names: string[]) {
  for (const name of names) {
    const i = fields.indexOf(name);
    if (i >= 0) return i;
  }
  return -1;
}

function buildFromPacket(
  packet: SelvaPacket,
  error: string | null,
  source: string,
): AirQualityPayload {
  const fields = Array.isArray(packet.fields) ? packet.fields : [];
  const rows = Array.isArray(packet.data) ? packet.data : [];
  const iIndex = fieldIndex(fields, ["sensor_index"]);
  const iSeen = fieldIndex(fields, ["last_seen"]);
  const iName = fieldIndex(fields, ["name"]);
  const iLat = fieldIndex(fields, ["latitude"]);
  const iLon = fieldIndex(fields, ["longitude"]);
  const iTemp = fieldIndex(fields, ["temperature"]);
  const iLoc = fieldIndex(fields, ["location_type"]);
  const hasPm =
    fieldIndex(fields, ["pm2.5_60minute", "pm2.5_24hour", "pm2.5_cf_1", "pm2.5_atm", "pm2.5", "stats"]) >=
    0;
  if (iLat < 0 || iLon < 0 || !hasPm || iName < 0) {
    return emptyPayload("A API não enviou os campos de MP2,5 esperados.", source);
  }

  const nowSec = Number(packet.time_stamp) || Math.floor(Date.now() / 1000);
  const nowMs = nowSec * 1000;
  const freshAfter = nowMs - FRESH_MS;
  const sensors: AirQualitySensor[] = [];

  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const lat = Number(row[iLat]);
    const lon = Number(row[iLon]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < AM_BBOX.south || lat > AM_BBOX.north || lon < AM_BBOX.west || lon > AM_BBOX.east) {
      continue;
    }
    const name = String(row[iName] ?? `sensor ${iIndex >= 0 ? row[iIndex] : ""}`);
    const ancora = ancoraMunicipal(name);
    const indoor = iLoc >= 0 && Number(row[iLoc]) === 1;
    if (indoor && !ancora) continue;
    const lastSeenSec = iSeen >= 0 ? Number(row[iSeen]) : NaN;
    const lastSeen = Number.isFinite(lastSeenSec) && lastSeenSec > 0 ? lastSeenSec * 1000 : nowMs;
    if (iSeen >= 0 && lastSeen < freshAfter) continue;
    const pm25Day = pm25DayFromRow(row, fields);
    const pm25Hour = pm25HourFromRow(row, fields);
    const pm25Now = pm25NowFromRow(row, fields);
    const pm25Cf1 = pm25Cf1FromRow(row, fields);
    const pm25Atm = pm25AtmFromRow(row, fields);
    const pm25 = pm25Now ?? pm25Hour;
    if (pm25 == null) continue;
    const canalA = numField(row, fields, ["pm2.5_a"]);
    const canalB = numField(row, fields, ["pm2.5_b"]);
    const confianca = numField(row, fields, ["confidence"]);
    const avaliacao = avaliarSensor({
      channelState: numField(row, fields, ["channel_state"]),
      channelFlags: numField(row, fields, ["channel_flags"]),
      channelFlagsManual: numField(row, fields, ["channel_flags_manual"]),
      confidence: confianca,
      a: canalA,
      b: canalB,
      idadeMs: iSeen >= 0 ? Math.max(0, nowMs - lastSeen) : null,
    });
    const hit = ancora
      ? (() => {
          const muni = MUNICIPALITIES.find((item) => item.id === ancora.municipioId);
          return muni ? { id: muni.id, nome: muni.nome, km: null as number | null } : null;
        })()
      : municipioOf(lat, lon);
    if (!hit) continue;
    sensors.push({
      sensorIndex: iIndex >= 0 ? Number(row[iIndex]) || 0 : 0,
      name,
      lat,
      lon,
      pm25,
      pm25Hour,
      pm25Day,
      pm25Cf1,
      pm25Atm,
      temperatureC: iTemp >= 0 ? fahrenheitToC(row[iTemp]) : null,
      lastSeen,
      municipioId: hit.id,
      municipioNome: hit.nome,
      kmSede: hit.km == null ? null : Math.round(hit.km * 10) / 10,
      anomalous: pm25 > ANOMALOUS_UG || sensorDesconsiderado(name),
      indoor: false,
      network: networkOf(name),
      pm25Hour6: numField(row, fields, ["pm2.5_6hour"]),
      pm25Week: numField(row, fields, ["pm2.5_1week"]),
      qualidade: avaliacao.status,
      motivos: avaliacao.motivos,
      confianca,
      canalA,
      canalB,
      ...(hit.id === MANAUS ? zonaBairroManaus(lat, lon) : {}),
    });
  }

  const grouped = new Map<string, AirQualitySensor[]>();
  for (const s of sensors) {
    if (!s.municipioId) continue;
    const list = grouped.get(s.municipioId) ?? [];
    list.push(s);
    grouped.set(s.municipioId, list);
  }

  const byId: Record<string, AirQualityMunicipio> = {};
  const byNome: Record<string, AirQualityMunicipio> = {};
  let comLeitura = 0;
  let atencao = 0;
  let ruim = 0;
  let pessima = 0;
  let pico: { nome: string; pm25: number } | null = null;

  for (const m of MUNICIPALITIES) {
    const list = grouped.get(m.id);
    if (!list?.length) continue;
    const valid = list.filter((s) => !s.anomalous);
    const pm25Day = mean(valid.map((s) => s.pm25Day).filter((n): n is number => n != null));
    const pm25Hour = mean(valid.map((s) => s.pm25Hour).filter((n): n is number => n != null));
    const pm25Cf1 = mean(valid.map((s) => s.pm25Cf1).filter((n): n is number => n != null));
    const pm25Atm = mean(valid.map((s) => s.pm25Atm).filter((n): n is number => n != null));
    const instantaneos = valid
      .map((s) => s.pm25Hour ?? s.pm25)
      .filter((n): n is number => n != null && Number.isFinite(n));
    const pm25 = instantaneos.length ? Math.max(...instantaneos) : pm25Day;
    const level = pm25 == null ? null : airLevelFromPm25(pm25);
    const observados = valid.length ? valid : list;
    const observedAt = Math.max(...observados.map((s) => s.lastSeen));
    const rec: AirQualityMunicipio = {
      id: m.id,
      nome: m.nome,
      bacia: m.bacia,
      pm25,
      pm25Hour,
      pm25Day,
      pm25Cf1,
      pm25Atm,
      level,
      sensors: list.sort((a, b) => b.pm25 - a.pm25),
      observedAt,
    };
    byId[m.id] = rec;
    byNome[m.nome] = rec;
    if (pm25 != null) {
      comLeitura += 1;
      if (pm25 >= AIR_PM25.moderadoMin) atencao += 1;
      if (pm25 >= AIR_PM25.ruimMin) ruim += 1;
      if (pm25 >= AIR_PM25.pessimaMin) pessima += 1;
      if (!pico || pm25 > pico.pm25) pico = { nome: m.nome, pm25 };
    }
  }

  return {
    generatedAt: Date.now(),
    source,
    cache: "MISS",
    error,
    coverage: {
      municipiosCemoa: MUNICIPALITIES.length,
      sensores: sensors.length,
      comSensor: Object.keys(byId).length,
      comLeitura,
      anomolos: sensors.filter((s) => s.anomalous).length,
      semaDcam: sensors.filter((s) => s.network === "SEMA_DCAM").length,
      ueaEducair: sensors.filter((s) => s.network === "UEA_EDUCAIR").length,
      atencao,
      ruim,
      pessima,
      pico,
    },
    byId,
    byNome,
    sensors,
  };
}

export function peekAirCache(): {
  generatedAt: number;
  error: string | null;
  sensores: number;
  at: number;
  registros: number;
  erro: string | null;
} | null {
  if (!memo) return null;
  return {
    generatedAt: memo.data.generatedAt,
    error: memo.data.error,
    sensores: memo.data.coverage.sensores,
    at: memo.at,
    registros: memo.data.coverage.sensores,
    erro: memo.data.error,
  };
}

export async function getAirQualityPayload(): Promise<AirQualityPayload> {
  if (memo && Date.now() - memo.at < TTL_MS) {
    return { ...memo.data, cache: "HIT" };
  }
  if (!inflight) {
    inflight = (async () => {
      try {
        try {
          let packet = await fetchSelvaPacket();
          const chave = purpleAirKey();
          let nota24h: string | null = null;
          if (chave) {
            try {
              packet = mesclarPurpleAir(packet, await fetchPurpleAirPacket(chave));
            } catch (err) {
              /* sem os campos do PurpleAir: segue só com a leitura atual do SELVA */
              nota24h = `Média de 24 h indisponível: o PurpleAir não respondeu (${err instanceof Error ? err.message : "erro"}).`;
            }
          } else {
            nota24h =
              "Média de 24 h indisponível: falta a chave do PurpleAir no servidor (variável PURPLEAIR_API_KEY).";
          }
          const data = { ...buildFromPacket(packet, null, SOURCE_SELVA), nota24h };
          for (const rec of Object.values(data.byId)) rec.nota24h = nota24h;
          if (!data.sensors.length) {
            throw new Error(data.error ?? "App SELVA sem leitura no Amazonas.");
          }
          memo = { at: Date.now(), data };
          return data;
        } catch (selvaErr) {
          const selvaMessage = selvaErr instanceof Error ? selvaErr.message : "Falha no App SELVA.";
          const key = purpleAirKey();
          if (!key) {
            if (memo) {
              return { ...memo.data, cache: "HIT" as const, error: `Usando última leitura: ${selvaMessage}` };
            }
            return emptyPayload(selvaMessage);
          }
          try {
            const packet = await fetchPurpleAirPacket(key);
            const data = buildFromPacket(
              packet,
              `${selvaMessage}. Usando PurpleAir (MP2,5 ao vivo).`,
              SOURCE_PURPLEAIR,
            );
            memo = { at: Date.now(), data };
            return data;
          } catch (err) {
            const purpleError = err instanceof Error ? err.message : "Falha no PurpleAir.";
            const combined = `${selvaMessage} · ${purpleError}`;
            if (memo) {
              return { ...memo.data, cache: "HIT" as const, error: `Usando última leitura: ${combined}` };
            }
            return emptyPayload(combined);
          }
        }
      } finally {
        inflight = null;
      }
    })();
  }
  return inflight;
}
