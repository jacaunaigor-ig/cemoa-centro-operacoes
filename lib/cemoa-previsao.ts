import fs from "node:fs";
import path from "node:path";
import { consensoDaRodada, modelosDaRodada } from "@/lib/boletim-chuva";
import { MUNICIPALITIES } from "@/lib/municipalities";
import { PREVISAO_TTL_MS } from "@/lib/open-meteo";
import { lerUltimaRodada } from "@/lib/previsao-store";
import type { CemoaDia, ModeloChuva, PrevisaoLote, PrevisaoPonto } from "@/lib/open-meteo";

type DiaRow = {
  codigo_ibge: string;
  data_previsao: string;
  dia_semana: string;
  chuva_p50: number | null;
  chuva_p90: number | null;
  prob_chuva: number | null;
  categoria_chuva: string | null;
  periodo_chuva: string | null;
  temp_max: number | null;
  temp_min: number | null;
  consenso_nivel: number | null;
  consenso_texto: string | null;
  chuva_p50_ecmwf?: number | null;
  chuva_p90_ecmwf?: number | null;
  prob_ecmwf?: number | null;
  temp_max_ecmwf?: number | null;
  temp_min_ecmwf?: number | null;
  chuva_p50_icon?: number | null;
  chuva_p90_icon?: number | null;
  prob_icon?: number | null;
  temp_max_icon?: number | null;
  temp_min_icon?: number | null;
};

const FONTE = "CEMOA";

function fonteDaRodada(modelo: string | null) {
  return `CEMOA · ${modelosDaRodada(modelo).join(" + ")}`;
}

/** A rodada histórica gravou seis sedes com código IBGE trocado. O ECMWF cobre o ponto; o painel usa o código oficial. */
const CODIGOS_TROCADOS: Record<string, string> = {
  "1303603": "1303601",
  "1303702": "1303700",
  "1303801": "1304005",
  "1303900": "1303809",
  "1303959": "1303908",
  "1304007": "1303957",
};

export function codigoOficialIbge(codigo: string) {
  return CODIGOS_TROCADOS[codigo] ?? codigo;
}
let memo: { at: number; ciclo: string | null; data: PrevisaoLote } | null = null; // ciclo = o do banco local (não o do lote)

function temLeitura(lote: PrevisaoLote) {
  return lote.municipios.some((ponto) => ponto.precip24hMm != null || ponto.prob24h != null || ponto.tempMaxC != null);
}

function num(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function texto(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

export function caminhoBancoCemoa() {
  const fromEnv = process.env.CEMOA_DB?.trim();
  const candidatos = [
    fromEnv,
    path.join(process.cwd(), "previsao", "cemoa_database.sqlite"),
    path.join(process.cwd(), "..", "cemoa-plataforma", "cemoa_database.sqlite"),
    path.join(process.cwd(), "cemoa-plataforma", "cemoa_database.sqlite"),
  ].filter((item): item is string => Boolean(item));
  return candidatos.find((item) => fs.existsSync(item)) ?? candidatos[0] ?? "";
}

function dataManaus(now: number) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Manaus",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

const SIGLA_SEMANA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"] as const;

function isoMaisDias(iso: string, dias: number) {
  const [ano, mes, dia] = iso.split("-").map(Number);
  const data = new Date(Date.UTC(ano, (mes ?? 1) - 1, (dia ?? 1) + dias));
  const y = data.getUTCFullYear();
  const m = String(data.getUTCMonth() + 1).padStart(2, "0");
  const d = String(data.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function rotuloSemana(iso: string) {
  const [ano, mes, dia] = iso.split("-").map(Number);
  return SIGLA_SEMANA[new Date(Date.UTC(ano, (mes ?? 1) - 1, dia ?? 1)).getUTCDay()] ?? iso.slice(5);
}

function diaDaExecucao(execucao: unknown, hoje: string) {
  const iso = String(execucao ?? "").match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
  return iso ?? hoje;
}

/** A rodada vale do dia em que foi executada em diante. */
function desdeARodada(dias: CemoaDia[], diaRodada: string) {
  const daqui = dias.filter((dia) => dia.data >= diaRodada);
  return daqui.length ? daqui : dias;
}

/** Se a rodada inteira já passou, o horizonte de 7 dias passa a valer a partir de hoje. */
export function alinharHorizonte(dias: CemoaDia[], hoje: string): { dias: CemoaDia[]; ajustado: boolean } {
  if (!dias.length || dias.some((dia) => dia.data >= hoje)) return { dias, ajustado: false };
  return {
    ajustado: true,
    dias: dias.map((dia, index) => {
      const data = isoMaisDias(hoje, index);
      return { ...dia, data, rotulo: rotuloSemana(data) };
    }),
  };
}

function chance(valor: number | null) {
  if (valor == null) return 0;
  return Math.round(valor <= 1 ? valor * 100 : valor);
}

function modeloDe(
  p50: number | null,
  p90: number | null,
  prob: number | null,
  tempMax: number | null,
  tempMin: number | null,
): ModeloChuva | null {
  if (p50 == null && p90 == null && prob == null) return null;
  return { p50: p50 ?? 0, p90: p90 ?? 0, prob: chance(prob), tempMax, tempMin };
}

function diaDe(row: DiaRow, modelo: string | null): CemoaDia {
  const prob = num(row.prob_chuva);
  const p50 = num(row.chuva_p50);
  const p90 = num(row.chuva_p90);
  const consenso = consensoDaRodada(modelo, texto(row.consenso_texto), num(row.consenso_nivel));
  return {
    data: row.data_previsao,
    rotulo: row.dia_semana || row.data_previsao.slice(5),
    chuvaP50: p50 ?? 0,
    chuvaP90: p90 ?? 0,
    prob: chance(prob),
    tempMax: num(row.temp_max),
    tempMin: num(row.temp_min),
    categoria: texto(row.categoria_chuva),
    periodo: texto(row.periodo_chuva),
    consenso: consenso.texto,
    consensoNivel: consenso.nivel,
    ecmwf: modeloDe(num(row.chuva_p50_ecmwf), num(row.chuva_p90_ecmwf), num(row.prob_ecmwf), num(row.temp_max_ecmwf), num(row.temp_min_ecmwf)),
    icon: modeloDe(num(row.chuva_p50_icon), num(row.chuva_p90_icon), num(row.prob_icon), num(row.temp_max_icon), num(row.temp_min_icon)),
  };
}

function pontoDe(muni: (typeof MUNICIPALITIES)[number], dias: CemoaDia[], indice: number, seloUnico: string | null = null): PrevisaoPonto {
  const dia = dias[indice];
  return {
    id: muni.id,
    nome: muni.nome,
    lat: muni.lat,
    lon: muni.lon,
    tempC: dia?.tempMax ?? null,
    tempMaxC: dia?.tempMax ?? null,
    tempMinC: dia?.tempMin ?? null,
    precip6hMm: null,
    precip24hMm: dia?.chuvaP50 ?? null,
    prob6h: null,
    prob24h: dia?.prob ?? null,
    chuvaP90: dia?.chuvaP90 ?? null,
    categoria: dia?.categoria ?? null,
    periodo: dia?.periodo ?? null,
    consenso: dia?.consenso ?? seloUnico,
    consensoNivel: dia?.consensoNivel ?? (seloUnico ? 0 : null),
    dias,
  };
}

export async function lerPrevisaoCemoa(now = Date.now()): Promise<PrevisaoLote> {
  const arquivo = caminhoBancoCemoa();
  const vazio = (error: string): PrevisaoLote => ({
    generatedAt: now,
    source: FONTE,
    timezone: "America/Manaus",
    cache: "MISS",
    error,
    ciclo: null,
    modelo: null,
    diaOperacional: null,
    vigente: false,
    municipios: MUNICIPALITIES.map((muni) => pontoDe(muni, [], 0)),
  });
  if (!arquivo || !fs.existsSync(arquivo)) {
    return vazio("Banco da previsão CEMOA não encontrado.");
  }

  const sqlite = await import("node:sqlite");
  const db = new sqlite.DatabaseSync(arquivo, { readOnly: true });
  try {
    const rodada = db
      .prepare(
        `SELECT id, modelo, ciclo_referencia, data_execucao
         FROM rodadas
         WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS') AND COALESCE(municipios_processados, 0) > 0
         ORDER BY id DESC LIMIT 1`,
      )
      .all()[0] as { id?: number; modelo?: string; ciclo_referencia?: string; data_execucao?: string } | undefined;
    if (!rodada?.id) return vazio("Nenhuma rodada CEMOA concluída.");

    const rows = db
      .prepare(
        `SELECT codigo_ibge, data_previsao, dia_semana, chuva_p50, chuva_p90, prob_chuva,
                categoria_chuva, periodo_chuva, temp_max, temp_min, consenso_nivel, consenso_texto,
                chuva_p50_ecmwf, chuva_p90_ecmwf, prob_ecmwf, temp_max_ecmwf, temp_min_ecmwf,
                chuva_p50_icon, chuva_p90_icon, prob_icon, temp_max_icon, temp_min_icon
         FROM previsoes_diarias
         WHERE rodada_id = ?
         ORDER BY codigo_ibge, data_previsao`,
      )
      .all(rodada.id) as DiaRow[];

    return montarLote({ modelo: rodada.modelo ?? null, ciclo: rodada.ciclo_referencia ?? null, execucao: rodada.data_execucao }, rows, now);
  } finally {
    db.close();
  }
}

function montarLote(
  rodada: { modelo: string | null; ciclo: string | null; execucao: unknown },
  rows: DiaRow[],
  now: number,
): PrevisaoLote {
  {
    const porCodigo = new Map<string, CemoaDia[]>();
    for (const row of rows) {
      const codigo = codigoOficialIbge(String(row.codigo_ibge));
      const lista = porCodigo.get(codigo) ?? [];
      lista.push(diaDe(row, rodada.modelo));
      porCodigo.set(codigo, lista);
    }
    const hoje = dataManaus(now);
    const diaRodada = diaDaExecucao(rodada.execucao, hoje);
    const bruto = porCodigo.values().next().value as CemoaDia[] | undefined;
    // Rodada vencida mantém as datas reais: não se reaproveita previsão antiga como se fosse de hoje.
    const amostra = { dias: desdeARodada(bruto ?? [], diaRodada), ajustado: false };
    const indiceHoje = amostra.dias.findIndex((dia) => dia.data === hoje);
    const indice = indiceHoje >= 0 ? indiceHoje : 0;
    const diaOperacional = amostra.dias[indice]?.data ?? null;
    const selo = consensoDaRodada(rodada.modelo, "", null);
    const seloUnico = selo.texto;

    return {
      generatedAt: now,
      source: fonteDaRodada(rodada.modelo),
      timezone: "America/Manaus",
      cache: "MISS",
      error: null,
      ciclo: texto(rodada.ciclo) || null,
      modelo: texto(rodada.modelo) || null,
      diaOperacional,
      diaRodada,
      vigente: diaOperacional === hoje,
      horizonteAjustado: amostra.ajustado,
      municipios: MUNICIPALITIES.map((muni) =>
        pontoDe(
          muni,
          desdeARodada(porCodigo.get(muni.codigoIbge) ?? porCodigo.get(muni.id) ?? [], diaRodada),
          indice,
          seloUnico,
        ),
      ),
    };
  }
}

/** Sem banco local (Vercel): usa a última rodada gravada pelo botão "Rodar". */
async function lerPrevisaoRemota(now: number): Promise<PrevisaoLote | null> {
  const rodada = await lerUltimaRodada();
  if (!rodada) return null;
  const rows = [...rodada.dias].sort(
    (a, b) => a.codigo_ibge.localeCompare(b.codigo_ibge) || a.data_previsao.localeCompare(b.data_previsao),
  ) as DiaRow[];
  return montarLote({ modelo: rodada.modelo, ciclo: rodada.ciclo, execucao: dataManaus(Date.parse(rodada.criadoEm) || now) }, rows, now);
}

export function invalidarPrevisaoCemoa() {
  memo = null;
}

async function rodadaNoDisco(): Promise<{ ciclo: string | null; em: number } | null> {
  const arquivo = caminhoBancoCemoa();
  if (!arquivo || !fs.existsSync(arquivo)) return null;
  const sqlite = await import("node:sqlite");
  const db = new sqlite.DatabaseSync(arquivo, { readOnly: true });
  try {
    const row = db
      .prepare(
        `SELECT ciclo_referencia AS ciclo, data_execucao AS em
         FROM rodadas
         WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS') AND COALESCE(municipios_processados, 0) > 0
         ORDER BY id DESC LIMIT 1`,
      )
      .all()[0] as { ciclo?: string; em?: string } | undefined;
    if (!row) return { ciclo: null, em: 0 };
    // data_execucao é gravada no relógio da máquina que rodou.
    return { ciclo: row.ciclo ?? null, em: Date.parse(String(row.em ?? "").replace(" ", "T")) || 0 };
  } catch {
    return { ciclo: null, em: 0 };
  } finally {
    db.close();
  }
}

/**
 * Vale a rodada guardada pelo motor interno (Supabase ou arquivo local) quando não há banco local,
 * quando o banco está vazio ou quando ela é mais nova que a do banco. É o caso de um computador sem Python.
 */
export async function getPrevisaoMunicipios(now = Date.now()): Promise<PrevisaoLote> {
  const disco = await rodadaNoDisco();
  const ciclo = disco?.ciclo ?? null;
  if (memo && (ciclo === null || memo.ciclo === ciclo) && now - memo.at < PREVISAO_TTL_MS) {
    return { ...memo.data, cache: "HIT" };
  }
  const guardada = await lerUltimaRodada();
  const usarGuardada = guardada && (!disco || disco.ciclo === null || Date.parse(guardada.criadoEm) > disco.em);
  const remoto = usarGuardada ? await lerPrevisaoRemota(now) : null;
  const lote = remoto ?? (await lerPrevisaoCemoa(now));
  if (temLeitura(lote)) memo = { at: now, ciclo, data: lote };
  else if (memo) return { ...memo.data, cache: "HIT", error: lote.error ?? "Rodada CEMOA sem leitura; último lote." };
  return lote;
}
