import { corTemperatura } from "@/lib/inmet-temperatura";
import { formatMmShort, rainHeatColor } from "@/lib/rainfall-display";

export const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";
export const OPEN_METEO_ATRIBUICAO = "https://open-meteo.com/";
export const OPEN_METEO_SOURCE = "Open-Meteo · previsão horária";
export const PREVISAO_TTL_MS = 30 * 60_000;

const HORAS_6 = 6;
const HORAS_24 = 24;

export type PrevisaoMetrica = "precip6h" | "precip24h" | "precip7d" | "p90" | "temp" | "prob6h" | "prob24h";

export const PREVISAO_METRICAS: Array<{ id: PrevisaoMetrica; label: string }> = [
  { id: "precip24h", label: "Chuva mais provável" },
  { id: "precip7d", label: "Mais provável · 7 dias" },
  { id: "p90", label: "Acumulado máximo" },
  { id: "prob24h", label: "Chance de chuva" },
  { id: "temp", label: "Temperatura" },
];

export type ModeloChuva = {
  p50: number;
  p90: number;
  prob: number;
  tempMax: number | null;
  tempMin: number | null;
};

export type FontePrevisao = "combinado" | "ecmwf" | "icon";

export type CemoaDia = {
  data: string;
  rotulo: string;
  chuvaP50: number;
  chuvaP90: number;
  prob: number;
  tempMax: number | null;
  tempMin: number | null;
  categoria: string;
  periodo: string;
  consenso: string;
  consensoNivel: number;
  ecmwf?: ModeloChuva | null;
  icon?: ModeloChuva | null;
};

export type PrevisaoPonto = {
  id: string;
  nome: string;
  lat: number;
  lon: number;
  tempC: number | null;
  tempMaxC: number | null;
  tempMinC: number | null;
  precip6hMm: number | null;
  precip24hMm: number | null;
  prob6h: number | null;
  prob24h: number | null;
  chuvaP90?: number | null;
  categoria?: string | null;
  periodo?: string | null;
  consenso?: string | null;
  consensoNivel?: number | null;
  dias?: CemoaDia[];
};

export type PrevisaoLote = {
  generatedAt: number;
  source: string;
  timezone: "America/Manaus";
  cache: "HIT" | "MISS";
  error: string | null;
  municipios: PrevisaoPonto[];
  ciclo?: string | null;
  modelo?: string | null;
  diaOperacional?: string | null;
  diaRodada?: string | null;
  vigente?: boolean;
  horizonteAjustado?: boolean;
};

type Serie = {
  latitude: number;
  longitude: number;
  hourly: {
    time: string[];
    temperature_2m: Array<number | null>;
    precipitation: Array<number | null>;
    precipitation_probability: Array<number | null>;
  };
  daily: {
    time: string[];
    temperature_2m_max: Array<number | null>;
    temperature_2m_min: Array<number | null>;
  };
};

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function asStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === "string" ? item : ""));
}

function asNums(value: unknown): Array<number | null> {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === "number" && Number.isFinite(item) ? item : null));
}

export function chaveHoraManaus(now: number) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Manaus",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")}T${pick("hour")}`;
}

export function indiceHora(times: string[], chave: string) {
  const exato = times.findIndex((time) => time.startsWith(chave));
  if (exato >= 0) return exato;
  const alvo = `${chave}:00`;
  let ultimo = -1;
  for (let i = 0; i < times.length; i++) {
    if (times[i] && times[i] <= alvo) ultimo = i;
  }
  return ultimo >= 0 ? ultimo : 0;
}

function soma(values: Array<number | null>, inicio: number, horas: number) {
  let total = 0;
  let algum = false;
  const fim = Math.min(values.length, inicio + horas);
  for (let i = inicio; i < fim; i++) {
    const valor = values[i];
    if (valor == null) continue;
    total += valor;
    algum = true;
  }
  return algum ? round1(total) : null;
}

function maximo(values: Array<number | null>, inicio: number, horas: number) {
  let pico: number | null = null;
  const fim = Math.min(values.length, inicio + horas);
  for (let i = inicio; i < fim; i++) {
    const valor = values[i];
    if (valor == null) continue;
    pico = pico == null ? valor : Math.max(pico, valor);
  }
  return pico == null ? null : Math.round(pico);
}

function serieDe(raw: unknown): Serie | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const latitude = typeof row.latitude === "number" ? row.latitude : null;
  const longitude = typeof row.longitude === "number" ? row.longitude : null;
  if (latitude == null || longitude == null) return null;
  const hourly = (row.hourly ?? {}) as Record<string, unknown>;
  const daily = (row.daily ?? {}) as Record<string, unknown>;
  return {
    latitude,
    longitude,
    hourly: {
      time: asStrings(hourly.time),
      temperature_2m: asNums(hourly.temperature_2m),
      precipitation: asNums(hourly.precipitation),
      precipitation_probability: asNums(hourly.precipitation_probability),
    },
    daily: {
      time: asStrings(daily.time),
      temperature_2m_max: asNums(daily.temperature_2m_max),
      temperature_2m_min: asNums(daily.temperature_2m_min),
    },
  };
}

export function parseOpenMeteoLista(raw: unknown): Serie[] {
  if (Array.isArray(raw)) {
    return raw.map(serieDe).filter((item): item is Serie => item != null);
  }
  const unica = serieDe(raw);
  return unica ? [unica] : [];
}

export function resumirSerie(serie: Serie, now = Date.now()) {
  const chave = chaveHoraManaus(now);
  const inicio = serie.hourly.time.length ? indiceHora(serie.hourly.time, chave) : 0;
  const dia = chave.slice(0, 10);
  const diaIdx = serie.daily.time.indexOf(dia);
  const temp = serie.hourly.temperature_2m[inicio] ?? null;
  return {
    tempC: temp == null ? null : round1(temp),
    tempMaxC: diaIdx >= 0 ? serie.daily.temperature_2m_max[diaIdx] ?? null : null,
    tempMinC: diaIdx >= 0 ? serie.daily.temperature_2m_min[diaIdx] ?? null : null,
    precip6hMm: soma(serie.hourly.precipitation, inicio, HORAS_6),
    precip24hMm: soma(serie.hourly.precipitation, inicio, HORAS_24),
    prob6h: maximo(serie.hourly.precipitation_probability, inicio, HORAS_6),
    prob24h: maximo(serie.hourly.precipitation_probability, inicio, HORAS_24),
  };
}

function distancia(aLat: number, aLon: number, bLat: number, bLon: number) {
  const dLat = aLat - bLat;
  const dLon = aLon - bLon;
  return dLat * dLat + dLon * dLon;
}

/** Cerca de 1° — aceita o ponto de grade do modelo e recusa outra sede. */
const MAX_DIST2 = 1;

export function montarPrevisao(
  municipios: Array<{ id: string; nome: string; lat: number; lon: number }>,
  raw: unknown,
  now = Date.now(),
): PrevisaoPonto[] {
  const series = parseOpenMeteoLista(raw);
  const usadas = new Set<number>();
  return municipios.map((muni, index) => {
    let serie: Serie | undefined = series[index];
    const noIndice =
      serie != null && distancia(muni.lat, muni.lon, serie.latitude, serie.longitude) <= MAX_DIST2;
    if (noIndice && serie) {
      usadas.add(index);
    } else {
      let melhor = -1;
      let melhorDist = Number.POSITIVE_INFINITY;
      series.forEach((item, i) => {
        if (usadas.has(i)) return;
        const d = distancia(muni.lat, muni.lon, item.latitude, item.longitude);
        if (d < melhorDist) {
          melhorDist = d;
          melhor = i;
        }
      });
      if (melhor >= 0 && melhorDist <= MAX_DIST2) {
        serie = series[melhor];
        usadas.add(melhor);
      } else {
        serie = undefined;
      }
    }
    const vazio = {
      tempC: null,
      tempMaxC: null,
      tempMinC: null,
      precip6hMm: null,
      precip24hMm: null,
      prob6h: null,
      prob24h: null,
    };
    return {
      id: muni.id,
      nome: muni.nome,
      lat: muni.lat,
      lon: muni.lon,
      ...(serie ? resumirSerie(serie, now) : vazio),
    };
  });
}

/** Troca os números do dia pelos de um modelo. O consenso combinado permanece nos campos originais. */
export function comFonte(ponto: PrevisaoPonto, fonte: FontePrevisao): PrevisaoPonto {
  if (fonte === "combinado") return ponto;
  const dias = (ponto.dias ?? []).map((dia) => {
    const modelo = fonte === "ecmwf" ? dia.ecmwf : dia.icon;
    if (!modelo) return dia;
    return {
      ...dia,
      chuvaP50: modelo.p50,
      chuvaP90: modelo.p90,
      prob: modelo.prob,
      tempMax: modelo.tempMax,
      tempMin: modelo.tempMin,
    };
  });
  return { ...ponto, dias };
}

/** Soma da chuva mais provável (P50) de todos os dias da rodada, em mm. Nulo se o município não tem série. */
export function acumulado7d(ponto: PrevisaoPonto): number | null {
  const dias = ponto.dias ?? [];
  if (!dias.length) return null;
  const total = dias.reduce((soma, dia) => soma + (Number.isFinite(dia.chuvaP50) ? dia.chuvaP50 : 0), 0);
  return Math.round(total * 10) / 10;
}

/** Faixas do acumulado de 7 dias (a escala de 24 h cabe em 50 mm; a semana não). */
export const FAIXAS_7D = [
  { min: 100, cor: "#1e3a8a", rotulo: "≥ 100 mm" },
  { min: 50, cor: "#1d4ed8", rotulo: "50 a 100 mm" },
  { min: 25, cor: "#3b82d6", rotulo: "25 a 50 mm" },
  { min: 10, cor: "#7eb6ea", rotulo: "10 a 25 mm" },
  { min: 0.1, cor: "#c5ddf6", rotulo: "< 10 mm" },
] as const;

export function corAcumulado7d(mm: number | null | undefined) {
  if (mm == null || !Number.isFinite(mm)) return rainHeatColor(null);
  return FAIXAS_7D.find((faixa) => mm >= faixa.min)?.cor ?? rainHeatColor(0);
}

/** Cor do polígono do município na camada de chuva escolhida. */
export function corCamadaChuva(ponto: PrevisaoPonto, metrica: PrevisaoMetrica) {
  return metrica === "precip7d" ? corAcumulado7d(acumulado7d(ponto)) : rainHeatColor(precipDaCamada(ponto, metrica));
}

export function valorPrevisao(ponto: PrevisaoPonto, metrica: PrevisaoMetrica): number | null {
  if (metrica === "precip7d") return acumulado7d(ponto);
  if (metrica === "precip6h") return ponto.precip6hMm;
  if (metrica === "precip24h") return ponto.precip24hMm;
  if (metrica === "p90") return ponto.chuvaP90 ?? null;
  if (metrica === "temp") return ponto.tempMaxC ?? ponto.tempC;
  if (metrica === "prob6h") return ponto.prob6h;
  return ponto.prob24h;
}

export function textoMarcador(ponto: PrevisaoPonto, metrica: PrevisaoMetrica) {
  const valor = valorPrevisao(ponto, metrica);
  if (valor == null) return "—";
  if (metrica === "temp") return `${Math.round(valor)}°`;
  if (metrica === "prob6h" || metrica === "prob24h") return `${Math.round(valor)}%`;
  return formatMmShort(valor);
}

export function precipDaCamada(ponto: PrevisaoPonto, metrica: PrevisaoMetrica) {
  if (metrica === "p90") return ponto.chuvaP90 ?? null;
  if (metrica === "precip6h" || metrica === "prob6h") return ponto.precip6hMm;
  return ponto.precip24hMm;
}

export function corProbabilidade(prob: number | null) {
  if (prob == null) return "#9aa3b2";
  if (prob < 20) return "#e8eef5";
  if (prob < 40) return "#c5ddf6";
  if (prob < 60) return "#7eb6ea";
  if (prob < 80) return "#3b82d6";
  return "#1e3a8a";
}

export function corMarcador(ponto: PrevisaoPonto, metrica: PrevisaoMetrica) {
  const valor = valorPrevisao(ponto, metrica);
  if (metrica === "temp") return valor == null ? "#9aa3b2" : corTemperatura(valor);
  if (metrica === "prob6h" || metrica === "prob24h") return corProbabilidade(valor);
  if (metrica === "precip7d") return corAcumulado7d(valor);
  return rainHeatColor(valor);
}

export function tintaMarcador(cor: string) {
  const hex = cor.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return "#102033";
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  const luminancia = (r * 299 + g * 587 + b * 114) / 1000;
  return luminancia > 150 ? "#102033" : "#ffffff";
}

export function janelaDaCamada(metrica: PrevisaoMetrica) {
  if (metrica === "p90") return "acumulado máximo";
  if (metrica === "precip7d") return "chuva mais provável em 7 dias";
  if (metrica === "temp") return "máxima do dia";
  if (metrica === "prob24h" || metrica === "prob6h") return "chance de chuva";
  if (metrica === "precip6h") return "6 h";
  return "chuva mais provável";
}
