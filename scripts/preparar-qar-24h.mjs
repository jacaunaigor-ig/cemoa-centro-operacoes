// Prepara data/qar-historico.json a partir da pasta QAr_24h (CSV de MP2,5 por estação + estacoes.json).
// Uso: node scripts/preparar-qar-24h.mjs [pasta]   (padrão: ./QAr_24h)
//
// Regras:
// - Cada sensor tem canais A e B; o valor do sensor é a média dos dois (um só, se o outro faltar).
// - Leitura acima de 500 µg/m³ é descartada (mesmo limite anômalo do painel ao vivo) e contada.
// - Série horária vira média diária só nos dias com pelo menos 20 horas de leitura.
// - Faixas e limite da OMS: informe de referência (CONAMA 2024) da pasta QAr_24h/qualidade_ar.py.
// - Manaus: a série do município é a média dos sensores; cada sensor com coordenada ganha zona e bairro.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const RAIZ = resolve(import.meta.dirname, "..");
const PASTA = resolve(process.argv[2] ?? join(RAIZ, "QAr_24h"));
const ANOMALO = 500;
const OMS = 15;
const FAIXAS = [
  [15, "Boa"],
  [50, "Moderada"],
  [75, "Ruim"],
  [125, "Muito Ruim"],
  [Infinity, "Péssima"],
];
const faixa = (v) => FAIXAS.find(([max]) => v <= max)[1];

const municipios = JSON.parse(readFileSync(join(RAIZ, "data/municipalities.json"), "utf8"));
const porNome = new Map(municipios.map((m) => [m.nome, m.id]));
const zonas = JSON.parse(readFileSync(join(RAIZ, "public/geo/zonas-manaus.geojson"), "utf8"));
const bairros = JSON.parse(readFileSync(join(RAIZ, "public/geo/bairros-manaus.geojson"), "utf8"));

// Coordenadas dos sensores de Manaus (SELVA/PurpleAir, 04/12/2026). O sensor 9 não tem posição publicada.
const SENSORES_MANAUS = {
  "UEA_EducAIR_1": { id: 161261, lon: -60.026802, lat: -3.130093 },
  "UEA_EDUCAIR_2": { id: 161259, lon: -60.00408, lat: -3.131549 },
  "UEA_EducAIR_33": { id: 181835, lon: -59.865036, lat: -3.01552 },
  "UEA_EducAIR_9": { id: null, lon: null, lat: null },
};

function noRing(lon, lat, ring) {
  let dentro = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi) dentro = !dentro;
  }
  return dentro;
}
function achar(colecao, lon, lat) {
  for (const f of colecao.features) {
    const polys = f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates];
    if (polys.some((p) => noRing(lon, lat, p[0]))) return f.properties;
  }
  return null;
}

function lerCsv(arquivo) {
  const texto = readFileSync(arquivo, "utf8").replace(/^﻿/, "");
  const [cab, ...linhas] = texto.split(/\r?\n/).filter(Boolean);
  const cols = cab.split(";").map((c) => c.replace(/"/g, ""));
  return {
    cols,
    linhas: linhas.map((l) => l.split(";").map((c) => c.replace(/"/g, ""))),
  };
}
const num = (s) => {
  if (s == null || s === "") return null;
  const n = Number(String(s).replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const quantil = (xs, q) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo);
};

/** Agrupa as colunas "<sensor> A" e "<sensor> B". */
function sensoresDoCsv(cols) {
  const mapa = new Map();
  cols.forEach((c, i) => {
    const m = c.match(/^(.*) ([AB])$/);
    if (!m) return;
    if (!mapa.has(m[1])) mapa.set(m[1], []);
    mapa.get(m[1]).push(i);
  });
  return mapa;
}

function estatisticas(dias) {
  const valores = dias.map((d) => d.m);
  if (!valores.length) return null;
  const porFaixa = Object.fromEntries(FAIXAS.map(([, n]) => [n, 0]));
  for (const v of valores) porFaixa[faixa(v)] += 1;
  const pior = dias.reduce((a, b) => (b.m > a.m ? b : a));
  const ult7 = dias.slice(-7).map((d) => d.m);
  const ant7 = dias.slice(-14, -7).map((d) => d.m);
  return {
    dias: dias.length,
    media: r1(media(valores)),
    mediana: r1(quantil(valores, 0.5)),
    p95: r1(quantil(valores, 0.95)),
    piorDia: { data: pior.d, valor: pior.m },
    diasAcimaOms: valores.filter((v) => v > OMS).length,
    porFaixa,
    ultimos7: ult7.length === 7 ? r1(media(ult7)) : null,
    anteriores7: ant7.length === 7 ? r1(media(ant7)) : null,
  };
}

function mensal(dias) {
  const meses = new Map();
  for (const d of dias) {
    const k = d.d.slice(0, 7);
    if (!meses.has(k)) meses.set(k, []);
    meses.get(k).push(d.m);
  }
  return [...meses].map(([mes, v]) => ({ mes, media: r1(media(v)), dias: v.length, diasAcimaOms: v.filter((x) => x > OMS).length }));
}

/** Para cada sensor: valor por instante (média A/B), com contagem de descartes e divergência A/B. */
function valoresPorSensor(csv, nomes) {
  const grupos = sensoresDoCsv(csv.cols);
  const dataIdx = csv.cols.indexOf("DateTime");
  const resultado = new Map();
  for (const [nome, todosIdxs] of grupos) {
    // Com lista em estacoes.json, só os canais listados (ex.: só o B, quando o A está defeituoso).
    const idxs = nomes ? todosIdxs.filter((i) => nomes.includes(csv.cols[i])) : todosIdxs;
    if (!idxs.length) continue;
    let descartes = 0;
    let pares = 0;
    let divergencia = 0;
    const pontos = [];
    for (const linha of csv.linhas) {
      const vals = idxs.map((i) => num(linha[i]));
      const ok = vals.filter((v) => v != null && v <= ANOMALO);
      descartes += vals.filter((v) => v != null && v > ANOMALO).length;
      if (vals.length === 2 && vals[0] != null && vals[1] != null && vals[0] <= ANOMALO && vals[1] <= ANOMALO) {
        pares += 1;
        divergencia += Math.abs(vals[0] - vals[1]) / Math.max(1, (vals[0] + vals[1]) / 2);
      }
      if (ok.length) pontos.push({ t: linha[dataIdx], v: media(ok) });
    }
    resultado.set(nome, { pontos, descartes, divergenciaAB: pares ? r1((divergencia / pares) * 100) : null });
  }
  return resultado;
}

function paraDiario(pontos, horaria) {
  const dias = new Map();
  for (const p of pontos) {
    const d = p.t.slice(0, 10);
    if (!dias.has(d)) dias.set(d, []);
    dias.get(d).push(p.v);
  }
  return [...dias]
    .filter(([, v]) => (horaria ? v.length >= 20 : v.length >= 1))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, v]) => ({ d, m: r1(media(v)), max: horaria ? r1(Math.max(...v)) : null }));
}

/** Município: média dos sensores a cada instante. */
function serieMunicipal(sensores) {
  const por = new Map();
  for (const { pontos } of sensores.values()) for (const p of pontos) {
    if (!por.has(p.t)) por.set(p.t, []);
    por.get(p.t).push(p.v);
  }
  return [...por].sort(([a], [b]) => a.localeCompare(b)).map(([t, v]) => ({ t, v: media(v) }));
}

function perfilHorario(pontos) {
  const horas = Array.from({ length: 24 }, () => []);
  for (const p of pontos) horas[Number(p.t.slice(11, 13))].push(p.v);
  return horas.map((v) => r1(media(v)));
}

const estacoes = JSON.parse(readFileSync(join(PASTA, "estacoes.json"), "utf8"));
const saida = { geradoEm: new Date().toISOString().slice(0, 10), fonte: "Pasta QAr_24h (MP2,5, sensores PurpleAir/SEMA/UEA)", limiteOms: OMS, faixas: FAIXAS.slice(0, 4).map(([max, nome]) => ({ nome, ate: max })), municipios: {} };

for (const est of estacoes) {
  if (!est.arquivo_local) continue;
  const id = porNome.get(est.municipio);
  if (!id) {
    console.warn(`Município não encontrado: ${est.municipio}`);
    continue;
  }
  const csv = lerCsv(join(PASTA, est.arquivo_local));
  const manaus = est.slug === "manaus";
  // Manaus: todos os sensores do arquivo; demais: os que estacoes.json define.
  const sensores = valoresPorSensor(csv, manaus ? null : est.sensores_locais);
  const [t0, t1] = [csv.linhas[0]?.[0], csv.linhas[1]?.[0]].map((t) => (t ? Date.parse(t.replace(" ", "T")) : NaN));
  const horaria = Number.isFinite(t0) && Number.isFinite(t1) && t1 - t0 < 24 * 3600 * 1000;
  const pontosMun = serieMunicipal(sensores);
  const dias = paraDiario(pontosMun, horaria);
  const rec = {
    nome: est.municipio,
    resolucao: horaria ? "horaria" : "diaria",
    periodo: { inicio: dias[0]?.d ?? null, fim: dias.at(-1)?.d ?? null },
    amostras: pontosMun.length,
    descartes: [...sensores.values()].reduce((s, x) => s + x.descartes, 0),
    sensores: [...sensores.keys()],
    divergenciaAB: r1(media([...sensores.values()].map((x) => x.divergenciaAB).filter((x) => x != null))),
    diario: dias,
    estatisticas: estatisticas(dias),
    mensal: manaus || est.slug === "maues" ? mensal(dias) : null,
  };
  if (horaria) {
    const todos = pontosMun.map((p) => p.v);
    const pico = pontosMun.reduce((a, b) => (b.v > a.v ? b : a));
    rec.horario = { picoHorario: { quando: pico.t, valor: r1(pico.v) }, p95Horario: r1(quantil(todos, 0.95)), perfil24h: perfilHorario(pontosMun) };
  }
  if (manaus) {
    rec.porSensor = [...sensores].map(([nome, s]) => {
      const lookup = Object.entries(SENSORES_MANAUS).find(([k]) => k.toLowerCase() === nome.toLowerCase())?.[1] ?? null;
      const dsen = paraDiario(s.pontos, false);
      const zona = lookup?.lon != null ? achar(zonas, lookup.lon, lookup.lat)?.nome ?? null : null;
      const bairro = lookup?.lon != null ? achar(bairros, lookup.lon, lookup.lat) : null;
      return {
        sensor: nome,
        sensorIndex: lookup?.id ?? null,
        lon: lookup?.lon ?? null,
        lat: lookup?.lat ?? null,
        zona,
        bairro: bairro?.nome ?? null,
        zonaBairro: bairro?.zona ?? null,
        descartes: s.descartes,
        divergenciaAB: s.divergenciaAB,
        periodo: { inicio: dsen[0]?.d ?? null, fim: dsen.at(-1)?.d ?? null },
        estatisticas: estatisticas(dsen),
        diario: dsen,
      };
    });
  }
  saida.municipios[id] = rec;
}

writeFileSync(join(RAIZ, "data/qar-historico.json"), JSON.stringify(saida));
for (const [id, r] of Object.entries(saida.municipios)) {
  console.log(id, r.nome, r.resolucao, r.periodo.inicio, "→", r.periodo.fim, `${r.estatisticas?.dias} dias · média ${r.estatisticas?.media} · acima OMS ${r.estatisticas?.diasAcimaOms} · descartes ${r.descartes}`);
  for (const s of r.porSensor ?? []) console.log("   ", s.sensor, s.zona ?? "sem posição", s.bairro ?? "", s.estatisticas?.media, `A/B ${s.divergenciaAB}%`, `descartes ${s.descartes}`);
}
