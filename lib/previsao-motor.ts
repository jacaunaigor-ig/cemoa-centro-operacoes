/**
 * Rodada ECMWF + ICON em TypeScript (Open-Meteo), equivalente a
 * previsao/backend/app/services/openmeteo_engine.py. Roda em função serverless,
 * sem Python nem SQLite, e devolve as mesmas colunas de `previsoes_diarias`.
 */
import { CIDADES_PREVISAO } from "@/lib/previsao-cidades";

const API_FORECAST = "https://api.open-meteo.com/v1/forecast";
const API_ENSEMBLE = "https://ensemble-api.open-meteo.com/v1/ensemble";

const VARS_DET = [
  "temperature_2m",
  "relative_humidity_2m",
  "dew_point_2m",
  "precipitation",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "apparent_temperature",
];
const MODELOS_DET = ["ecmwf_ifs", "icon_seamless"];
const ENSEMBLES: Record<string, string[]> = {
  ECMWF: ["ecmwf_ifs025"],
  ICON: ["dwd_icon_seamless_eps", "icon_seamless_eps", "icon_seamless"],
};
const ROTULOS = Object.keys(ENSEMBLES);

const PERIODOS: ReadonlyArray<readonly [string, number, number]> = [
  ["Madrugada", 0, 6],
  ["Manhã", 6, 12],
  ["Tarde", 12, 18],
  ["Noite", 18, 24],
];
const DIAS_SEMANA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const DIAS_FUTUROS = 7;
const LOTE = 8;
const SIMULTANEAS = 3;

export type DiaPrevisto = {
  codigo_ibge: string;
  municipio: string;
  data_previsao: string;
  dia_semana: string;
  chuva_p50: number;
  chuva_p90: number;
  prob_chuva: number;
  categoria_chuva: string;
  periodo_chuva: string | null;
  temp_max: number | null;
  temp_min: number | null;
  sensacao_termica: number | null;
  ur_min: number | null;
  ur_max: number | null;
  vento_vel: number | null;
  vento_dir: number | null;
  vento_rajada: number | null;
  consenso_nivel: number;
  consenso_texto: string;
  chuva_p50_ecmwf: number | null;
  chuva_p90_ecmwf: number | null;
  prob_ecmwf: number | null;
  temp_max_ecmwf: number | null;
  temp_min_ecmwf: number | null;
  chuva_p50_icon: number | null;
  chuva_p90_icon: number | null;
  prob_icon: number | null;
  temp_max_icon: number | null;
  temp_min_icon: number | null;
};

type Horario = Record<string, Array<number | string | null> | undefined> & { time: string[] };
type Resposta = { hourly?: Horario };

function arred(valor: number | null, casas = 1) {
  if (valor == null || !Number.isFinite(valor)) return null;
  // toFixed arredonda o valor binário exato, igual ao round() do Python.
  return Number(valor.toFixed(casas));
}

function finito(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor);
}

function quantil(ordenado: number[], q: number) {
  if (!ordenado.length) return NaN;
  const pos = (ordenado.length - 1) * q;
  const base = Math.floor(pos);
  const resto = pos - base;
  const prox = ordenado[base + 1];
  return prox === undefined ? ordenado[base]! : ordenado[base]! + (prox - ordenado[base]!) * resto;
}

function mediana(valores: number[]) {
  return quantil([...valores].sort((a, b) => a - b), 0.5);
}

function dormir(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function buscar(url: string, params: Record<string, string>): Promise<Resposta[] | null> {
  const consulta = new URLSearchParams(params).toString();
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    try {
      const res = await fetch(`${url}?${consulta}`, {
        headers: { "User-Agent": "CEMOA-CentroOperacoes/1.0 (Defesa Civil do Amazonas)" },
        signal: AbortSignal.timeout(45_000),
        cache: "no-store",
      });
      if (res.status === 429 || res.status >= 500) {
        await dormir(1500 * (tentativa + 1));
        continue;
      }
      if (!res.ok) return null;
      const corpo = (await res.json()) as Resposta | Resposta[];
      return Array.isArray(corpo) ? corpo : [corpo];
    } catch {
      await dormir(800 * (tentativa + 1));
    }
  }
  return null;
}

function nomeDoDia(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a!, m! - 1, d!)).getUTCDay();
}

function categoriaChuva(prob: number) {
  if (prob >= 0.8) return "Chuva muito provável";
  if (prob >= 0.5) return "Chuva provável";
  if (prob >= 0.2) return "Chuva possível";
  return "Pouca chance de chuva";
}

function confianca(probs: number[], sig: number[], k: number): [number, string] {
  let nivel: number;
  if (probs.length >= 2 && sig.length && Math.max(...sig) < 0.2) nivel = 3;
  else if (probs.length >= 2) {
    const dif = Math.max(...probs) - Math.min(...probs);
    nivel = dif <= 0.2 ? 3 : dif <= 0.4 ? 2 : 1;
  } else return [0, "só 1 ensemble"];
  if (k >= 4) nivel = Math.min(nivel, 2);
  return [nivel, ""];
}

/** Soma por bloco ignorando vazios; devolve NaN se tudo vazio (equivale a resample.sum(min_count=1)). */
function somar(valores: Array<number | null>) {
  let total = 0;
  let n = 0;
  for (const v of valores) {
    if (finito(v)) {
      total += v;
      n++;
    }
  }
  return n ? total : NaN;
}

type Membros = { rotulo: string; tempos: string[]; series: Array<Array<number | null>> };

function membrosDe(resposta: Resposta | undefined, rotulo: string): Membros | null {
  const h = resposta?.hourly;
  if (!h?.time) return null;
  const colunas = Object.keys(h).filter((c) => c.startsWith("precipitation"));
  if (colunas.length < 2) return null;
  return {
    rotulo,
    tempos: h.time,
    series: colunas.map((c) => (h[c] as Array<number | null>) ?? []),
  };
}

function calcularMunicipio(
  cidade: (typeof CIDADES_PREVISAO)[number],
  det: Horario | undefined,
  ensembles: Membros[],
): DiaPrevisto[] {
  if (!det?.time?.length) throw new Error("sem dados determinísticos");
  if (!ensembles.length) throw new Error("nenhum ensemble retornou dados válidos");

  // Índice horário comum (união dos ensembles), como o concat do pandas.
  const tempos = [...new Set(ensembles.flatMap((e) => e.tempos))].sort();
  const posicao = new Map(tempos.map((t, i) => [t, i]));
  const colunas: Array<{ rotulo: string; valores: Array<number | null> }> = [];
  for (const e of ensembles) {
    for (const serie of e.series) {
      const valores: Array<number | null> = new Array(tempos.length).fill(null);
      e.tempos.forEach((t, i) => {
        valores[posicao.get(t)!] = serie[i] ?? null;
      });
      colunas.push({ rotulo: e.rotulo, valores });
    }
  }

  const datas = [...new Set(tempos.map((t) => t.slice(0, 10)))].slice(0, DIAS_FUTUROS);
  const indicesDoDia = (data: string) => tempos.map((t, i) => (t.startsWith(data) ? i : -1)).filter((i) => i >= 0);

  // Probabilidade de >= 1 mm em blocos de 3 h (todos os membros juntos).
  const prob3h = new Map<string, number>(); // chave "data|hora"
  for (const data of datas) {
    const idx = indicesDoDia(data);
    for (let bloco = 0; bloco < 24; bloco += 3) {
      const sel = idx.filter((i) => {
        const h = Number(tempos[i]!.slice(11, 13));
        return h >= bloco && h < bloco + 3;
      });
      if (!sel.length) continue;
      let n = 0;
      let ok = 0;
      for (const c of colunas) {
        const s = somar(sel.map((i) => c.valores[i]!));
        if (Number.isFinite(s)) {
          n++;
          if (s >= 1) ok++;
        }
      }
      if (n) prob3h.set(`${data}|${bloco}`, ok / n);
    }
  }

  const colunasTemp = (nome: string) => (det[nome] ? nome : null);
  const cTempE = colunasTemp("temperature_2m_ecmwf_ifs") ?? "temperature_2m";
  const cTempI = colunasTemp("temperature_2m_icon_seamless") ?? cTempE;
  const cUr = colunasTemp("relative_humidity_2m_ecmwf_ifs") ?? "relative_humidity_2m";
  const cVento = colunasTemp("wind_speed_10m_ecmwf_ifs") ?? "wind_speed_10m";
  const cDir = colunasTemp("wind_direction_10m_ecmwf_ifs") ?? "wind_direction_10m";
  const cRaj = colunasTemp("wind_gusts_10m_ecmwf_ifs") ?? "wind_gusts_10m";
  const cSens = colunasTemp("apparent_temperature_ecmwf_ifs") ?? "apparent_temperature";

  const serieDet = (coluna: string, data: string) => {
    const valores = (det[coluna] as Array<number | null> | undefined) ?? [];
    const out: number[] = [];
    det.time.forEach((t, i) => {
      if (t.startsWith(data) && finito(valores[i])) out.push(valores[i] as number);
    });
    return out;
  };
  const max = (v: number[]) => (v.length ? Math.max(...v) : null);
  const min = (v: number[]) => (v.length ? Math.min(...v) : null);
  const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  // Direção é ângulo: 350° e 10° dão norte, não 180°. Média vetorial.
  const mediaDirecao = (v: number[]) => {
    if (!v.length) return null;
    const rad = Math.PI / 180;
    const x = v.reduce((soma, g) => soma + Math.cos(g * rad), 0);
    const y = v.reduce((soma, g) => soma + Math.sin(g * rad), 0);
    if (Math.hypot(x, y) / v.length < 1e-6) return null;
    return ((Math.atan2(y, x) / rad) + 360) % 360;
  };

  const dias: DiaPrevisto[] = [];
  datas.forEach((data, k) => {
    const idx = indicesDoDia(data);
    const somaDia = colunas.map((c) => ({ rotulo: c.rotulo, soma: somar(idx.map((i) => c.valores[i]!)) }));
    const validos = somaDia.filter((s) => Number.isFinite(s.soma));
    if (!validos.length) return;
    const todos = validos.map((s) => s.soma).sort((a, b) => a - b);
    const prob = validos.filter((s) => s.soma >= 1).length / validos.length;
    const p50 = quantil(todos, 0.5);
    const p90 = quantil(todos, 0.9);

    const porEns: Record<string, { p1: number; p5: number }> = {};
    for (const r of ROTULOS) {
      const v = validos.filter((s) => s.rotulo === r);
      if (v.length) porEns[r] = { p1: v.filter((s) => s.soma >= 1).length / v.length, p5: v.filter((s) => s.soma >= 5).length / v.length };
    }
    const [nivel] = confianca(
      Object.values(porEns).map((p) => p.p1),
      Object.values(porEns).map((p) => p.p5),
      k,
    );

    // Período do dia com mais chance de chuva (blocos de 3 h).
    let periodo: string | null = null;
    const vals = PERIODOS.map(([, a, b]) => {
      const blocos: number[] = [];
      for (let h = a; h < b; h += 3) {
        const v = prob3h.get(`${data}|${h}`);
        if (v !== undefined) blocos.push(v);
      }
      return blocos.length ? Math.max(...blocos) : NaN;
    });
    const maior = Math.max(...vals.filter(Number.isFinite), -1);
    if (maior >= 0.15) {
      const lim = Math.max(0.15, 0.7 * maior);
      const nomes = vals.map((v, i) => (Number.isFinite(v) && v >= lim ? PERIODOS[i]![0] : null)).filter((n): n is string => n !== null);
      if (nomes.length) periodo = nomes.length === 1 ? nomes[0]! : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
    }

    const recorte = (rotulo: string, colTemp: string) => {
      const v = validos.filter((s) => s.rotulo === rotulo).map((s) => s.soma);
      const total = somaDia.filter((s) => s.rotulo === rotulo).length;
      if (total < 2 || !v.length) return null;
      const t = serieDet(colTemp, data);
      return {
        p50: arred(mediana(v)),
        p90: arred(quantil([...v].sort((a, b) => a - b), 0.9)),
        prob: arred(v.filter((x) => x >= 1).length / v.length, 2),
        tmax: arred(max(t)),
        tmin: arred(min(t)),
      };
    };
    const ecmwf = recorte("ECMWF", cTempE);
    const icon = recorte("ICON", cTempI);

    const tE = serieDet(cTempE, data);
    const dirMedia = mediaDirecao(serieDet(cDir, data));
    dias.push({
      codigo_ibge: cidade.codigoIbge,
      municipio: cidade.nome,
      data_previsao: data,
      dia_semana: DIAS_SEMANA[nomeDoDia(data)]!,
      chuva_p50: arred(p50) ?? 0,
      chuva_p90: arred(p90) ?? 0,
      prob_chuva: arred(prob, 2) ?? 0,
      categoria_chuva: categoriaChuva(prob),
      periodo_chuva: periodo,
      temp_max: arred(max(tE)),
      temp_min: arred(min(tE)),
      sensacao_termica: arred(max(serieDet(cSens, data))),
      ur_min: arred(min(serieDet(cUr, data))),
      ur_max: arred(max(serieDet(cUr, data))),
      vento_vel: arred(media(serieDet(cVento, data))),
      vento_dir: arred(dirMedia),
      vento_rajada: arred(max(serieDet(cRaj, data))),
      consenso_nivel: nivel,
      consenso_texto: ["n/d", "baixo", "médio", "alto"][nivel]!,
      chuva_p50_ecmwf: ecmwf?.p50 ?? null,
      chuva_p90_ecmwf: ecmwf?.p90 ?? null,
      prob_ecmwf: ecmwf?.prob ?? null,
      temp_max_ecmwf: ecmwf?.tmax ?? null,
      temp_min_ecmwf: ecmwf?.tmin ?? null,
      chuva_p50_icon: icon?.p50 ?? null,
      chuva_p90_icon: icon?.p90 ?? null,
      prob_icon: icon?.prob ?? null,
      temp_max_icon: icon?.tmax ?? null,
      temp_min_icon: icon?.tmin ?? null,
    });
  });
  if (!dias.length) throw new Error("sem dias calculados");
  return dias;
}

export type ResultadoMotor = {
  dias: DiaPrevisto[];
  municipiosProcessados: number;
  total: number;
  erros: string[];
};

/** Baixa os dois modelos para os 62 municípios (em lotes) e calcula as previsões diárias. */
export async function rodarPrevisaoCemoa(): Promise<ResultadoMotor> {
  const porFuso = new Map<string, Array<(typeof CIDADES_PREVISAO)[number]>>();
  for (const c of CIDADES_PREVISAO) porFuso.set(c.fuso, [...(porFuso.get(c.fuso) ?? []), c]);
  const lotes: Array<{ fuso: string; cidades: Array<(typeof CIDADES_PREVISAO)[number]> }> = [];
  for (const [fuso, lista] of porFuso) {
    for (let i = 0; i < lista.length; i += LOTE) lotes.push({ fuso, cidades: lista.slice(i, i + LOTE) });
  }

  const dias: DiaPrevisto[] = [];
  const erros: string[] = [];
  let processados = 0;

  async function processar(lote: (typeof lotes)[number]) {
    const base = {
      latitude: lote.cidades.map((c) => c.lat).join(","),
      longitude: lote.cidades.map((c) => c.lon).join(","),
      timezone: lote.fuso,
      past_days: "0",
      forecast_days: String(DIAS_FUTUROS),
    };
    const det = await buscar(API_FORECAST, { ...base, hourly: VARS_DET.join(","), models: MODELOS_DET.join(",") });
    if (!det) {
      erros.push(...lote.cidades.map((c) => `${c.nome}: sem resposta do Open-Meteo`));
      return;
    }
    const ens: Array<Array<Membros | null>> = lote.cidades.map(() => []);
    for (const rotulo of ROTULOS) {
      for (const modelo of ENSEMBLES[rotulo]!) {
        const resp = await buscar(API_ENSEMBLE, { ...base, hourly: "precipitation", models: modelo });
        if (!resp) continue;
        const membros = lote.cidades.map((_, i) => membrosDe(resp[i], rotulo));
        if (membros.some((m) => m)) {
          membros.forEach((m, i) => m && ens[i]!.push(m));
          break;
        }
      }
    }
    lote.cidades.forEach((cidade, i) => {
      try {
        dias.push(...calcularMunicipio(cidade, det[i]?.hourly, ens[i]!.filter((m): m is Membros => m !== null)));
        processados++;
      } catch (falha) {
        erros.push(`${cidade.nome}: ${falha instanceof Error ? falha.message : "falha"}`);
      }
    });
  }

  const fila = [...lotes];
  await Promise.all(
    Array.from({ length: SIMULTANEAS }, async () => {
      for (let lote = fila.shift(); lote; lote = fila.shift()) await processar(lote);
    }),
  );

  // Segunda passada, uma cidade por pedido, para quem falhou (limite do Open-Meteo ou lote derrubado).
  for (let passada = 0; passada < 2; passada++) {
    const feitos = new Set(dias.map((d) => d.codigo_ibge));
    const pendentes = CIDADES_PREVISAO.filter((c) => !feitos.has(c.codigoIbge));
    if (!pendentes.length) break;
    await dormir(5000);
    for (const cidade of pendentes) {
      for (let i = erros.length - 1; i >= 0; i--) if (erros[i]!.startsWith(`${cidade.nome}:`)) erros.splice(i, 1);
      await processar({ fuso: cidade.fuso, cidades: [cidade] });
    }
  }

  return { dias, municipiosProcessados: processados, total: CIDADES_PREVISAO.length, erros };
}
