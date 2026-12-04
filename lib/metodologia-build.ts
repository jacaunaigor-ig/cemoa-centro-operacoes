// lib/metodologia-build.ts
//
// Constrói o payload da metodologia CEMOA (IRE/IRG do cemoa_app) para os
// 62 municípios, combinando:
//
//   - dados mais atualizados do Centro (Censo 2022, SGB/CPRM, alertas ao vivo)
//   - parâmetros importados do app original (IVM, %TI, agravo, setores R3R4)
//
// O fator de alerta (FA) vem do boletim de vazante e dos produtos do
// painel (chuva, alagamento, movimento, erosão e incêndio):
//   BAIXO/BOA/NORMAL → "Sem alerta" (0,30) · MODERADO → 0,70 · ALTO/RUIM → 1,00 ·
//   SEVERO/MUITO_RUIM → 1,30 · EXTREMO/PESSIMA → 1,60
// Erosão de margem (terras caídas) acompanha a vazante: a água baixa rápido,
// o barranco perde o suporte hidráulico e cede. O grau do boletim entra no FA;
// a classificação do operador só eleva.
// -----------------------------------------------------------------------------

import raw from "@/data/metodologia-cemoa.json";
import { demografiaDo } from "@/lib/demografia";
import type { FocosReferencia } from "@/lib/focos-display";
import { buildAlertsPayload } from "@/lib/live-state";
import { decretosInundacao } from "@/lib/decretos";
import { alertaEstiagemOficial, type SituacaoOficial } from "@/lib/situacao-emergencia";
import { catalogStations } from "@/lib/hydrology";
import { pessoasRiscoDo } from "@/lib/mass-risk";
import { classifyMonitorRain } from "@/lib/monitor-thresholds";
import { MUNICIPALITIES } from "@/lib/municipalities";
import {
  isPimf,
  METODOLOGIA_VERSAO,
  agravoInundacao,
  processarMunicipio,
  type MetodologiaEvento,
  type MetodologiaResultado,
  type NivelAlertaMet,
  type MetPrioridade,
  type SetoresR3R4,
} from "@/lib/metodologia";
import type { AirLevel, AirQualityMunicipio, AirQualityPayload, AlertLevel, RainfallPayload } from "@/lib/types";
import { analisarMunicipio } from "@/lib/air-analise";
import { nivel24h } from "@/lib/qar-faixas";

const SOURCE = `${METODOLOGIA_VERSAO} · Censo 2022 · SGB/CPRM + Casa Civil NT 1/2023 · alagamento no IRE de chuvas · movimento de massa no IRE correspondente · SELVA e focos no IRE de incêndio`;

function nivelHidro(status: string | undefined): NivelAlertaMet {
  if (status === "MODERADO") return "Moderado";
  if (status === "ALTO") return "Alto";
  if (status === "SEVERO") return "Severo";
  return "Sem alerta";
}

// =============================================================================
// Arquivo de parâmetros importado do cemoa_app
// =============================================================================

type MetodologiaFile = {
  fonte: string;
  nota: string;
  municipios: Record<
    string,
    {
      ivm: number;
      calha?: string;
      pctTI: number;
      agr: Partial<Record<MetodologiaEvento, number>>;
      setores: SetoresR3R4 | null;
    }
  >;
};

const FILE = raw as MetodologiaFile;

export const METODOLOGIA_FONTE = FILE.fonte;
export const METODOLOGIA_NOTA = FILE.nota;

export function metodologiaParamsDo(id: string | null | undefined) {
  if (!id) return null;
  return FILE.municipios[id] ?? null;
}

// =============================================================================
// Tipos do payload
// =============================================================================

export type MetodologiaRow = MetodologiaResultado & {
  bacia: string;
  rio: string;
  calha: string;
  pmif: boolean;
  rank: number;
  alertasVivos: Partial<Record<MetodologiaEvento, NivelAlertaMet>>;
  /** De onde veio o nível do ar no fator de risco: média de 24 h dos sensores operantes, leitura atual (sem 24 h) ou nada. */
  arBase: "24h" | "agora" | null;
  /** MP2,5 (µg/m³) que gerou esse nível. */
  arValor: number | null;
  /** Situação oficial da estiagem e o peso que ela teve no IRE (emergência só pesa como Severo com decreto reconhecido). */
  situacaoEstiagem?: { situacao: SituacaoOficial; decreto: boolean; alerta: NivelAlertaMet } | null;
  fontesSetores: {
    popR3R4: number;
    cemoa: number;
    sgb: number;
  } | null;
};

export type MetodologiaPayload = {
  generatedAt: number;
  source: string;
  metodologia: string;
  municipios: MetodologiaRow[];
  byId: Record<string, MetodologiaRow>;
  resumo: {
    total: number;
    porPrioridade: Record<MetPrioridade, number>;
    p1Confirmados: number;
    rebaixadosSemAlerta: number;
  };
};

// =============================================================================
// Conversão dos níveis ao vivo → vocabulário da metodologia
// =============================================================================

const ORDEM_ALERTA: NivelAlertaMet[] = ["Sem alerta", "Moderado", "Alto", "Severo", "Extremo"];

export function piorNivel(...niveis: Array<NivelAlertaMet | null | undefined>): NivelAlertaMet {
  return niveis.reduce<NivelAlertaMet>((best, nivel) => {
    const atual = nivel && ORDEM_ALERTA.includes(nivel) ? nivel : "Sem alerta";
    return ORDEM_ALERTA.indexOf(atual) > ORDEM_ALERTA.indexOf(best) ? atual : best;
  }, "Sem alerta");
}

/**
 * Fator de alerta do incêndio. Monitor oficial e classificação do operador
 * prevalecem: um sensor corrigido não fica Extremo só porque a contagem de
 * focos é alta. Sem monitor e sem classificação, os focos AQUA definem o fator.
 */
export function nivelIncendio(input: {
  operador?: AlertLevel;
  operadorManual?: boolean;
  ar?: AlertLevel | null;
  temMonitor: boolean;
  focos?: number | null;
}): NivelAlertaMet {
  const manual = input.operadorManual ? nivelAlertaMet(input.operador) : "Sem alerta";
  const qualidade = input.temMonitor ? nivelAlertaMet(input.ar ?? undefined) : "Sem alerta";
  if (input.temMonitor || input.operadorManual) return piorNivel(manual, qualidade);
  return nivelDeFocos(input.focos);
}

/** Focos AQUA-Tarde em 15 dias. A quantidade entra no fator de alerta do incêndio. */
export function nivelDeFocos(total: number | null | undefined): NivelAlertaMet {
  const n = total ?? 0;
  if (n >= 40) return "Extremo";
  if (n >= 15) return "Severo";
  if (n >= 5) return "Alto";
  if (n >= 1) return "Moderado";
  return "Sem alerta";
}

export function nivelAlertaMet(level: AlertLevel | undefined): NivelAlertaMet {
  switch (level) {
    case "MODERADO":
      return "Moderado";
    case "ALTO":
    case "RUIM":
      return "Alto";
    case "SEVERO":
    case "MUITO_RUIM":
      return "Severo";
    case "EXTREMO":
    case "PESSIMA":
      return "Extremo";
    default:
      // BAIXO / BOA / ausente = sem alerta emitido
      return "Sem alerta";
  }
}

// =============================================================================
// Construção
// =============================================================================

/**
 * Qualidade do ar no fator de risco: média de 24 h dos sensores que operam bem (faixas de 24 h).
 * Sem média de 24 h (sem chave do PurpleAir, ou nenhum sensor aprovado) cai na leitura atual do pior sensor.
 */
export function arParaRisco(rec: AirQualityMunicipio | undefined | null): {
  level: AirLevel | null;
  temMonitor: boolean;
  base: "24h" | "agora" | null;
  valor: number | null;
} {
  if (!rec) return { level: null, temMonitor: false, base: null, valor: null };
  const dia = rec.sensors?.length ? analisarMunicipio(rec.sensors).media24h : null;
  if (dia != null) return { level: nivel24h(dia), temMonitor: true, base: "24h", valor: dia };
  if (rec.pm25 != null && rec.level) return { level: rec.level, temMonitor: true, base: "agora", valor: rec.pm25 };
  return { level: null, temMonitor: false, base: null, valor: null };
}

export type MetodologiaAoVivo = {
  rain?: RainfallPayload | null;
  air?: AirQualityPayload | null;
  focos?: FocosReferencia | null;
};

export function buildMetodologiaPayload(
  now = Date.now(),
  live?: MetodologiaAoVivo,
): MetodologiaPayload {
  // ---- 1. Alertas ao vivo por produto e grau do boletim de estiagem -------
  const chuvaMap = new Map(
    buildAlertsPayload(now, "CHUVA").municipios.map((r) => [r.id, r.risco]),
  );
  const alagamentoMap = new Map(
    buildAlertsPayload(now, "ALAGAMENTO").municipios.map((r) => [r.id, r.risco]),
  );
  const movimentoMap = new Map(
    buildAlertsPayload(now, "MOVIMENTO").municipios.map((r) => [r.id, r.risco]),
  );
  const erosaoMap = new Map(
    buildAlertsPayload(now, "EROSAO").municipios.map((r) => [r.id, r.risco]),
  );
  const incendioMap = new Map(
    buildAlertsPayload(now, "INCENDIO").municipios.map((r) => [r.id, r]),
  );
  const hidroMap = new Map(catalogStations().map((s) => [s.id, s.statusVazante]));

  // ---- 2. Processamento dos 62 municípios ---------------------------------
  const rows: MetodologiaRow[] = [];
  const maxDecretosInundacao = Math.max(
    1,
    ...MUNICIPALITIES.map((m) => decretosInundacao(m.id)?.total ?? 0),
  );

  for (const m of MUNICIPALITIES) {
    const params = metodologiaParamsDo(m.id);
    if (!params) continue;

    const demo = demografiaDo(m.id);
    const pop = demo?.total ?? 0;
    const pctRural = demo?.pctRural ?? 0;

    // Setores R3R4: maior cobertura entre o levantamento do cemoa_app
    // (30 municípios) e o SGB/CPRM + Censo 2022 (39 municípios).
    const cemoaPop = params.setores?.popR3R4 ?? 0;
    const pessoasSgb = pessoasRiscoDo(m.id);
    const sgbPop = typeof pessoasSgb === "number" ? pessoasSgb : 0;
    const popR3R4 = Math.max(cemoaPop, sgbPop);
    const setores: SetoresR3R4 | null =
      popR3R4 > 0
        ? {
            popR3R4,
            adensamento: params.setores?.adensamento ?? 0,
            capital: params.setores?.capital ?? false,
          }
        : null;

    const chuvaRec = live?.rain?.byId[m.id] ?? live?.rain?.byNome[m.nome];
    const arRec = live?.air?.byId[m.id] ?? live?.air?.byNome[m.nome];
    const onde = { id: m.id, nome: m.nome };
    const arRisco = arParaRisco(arRec);
    const oficialEstiagem = alertaEstiagemOficial(m.nome, m.id);
    const alertasVivos: Partial<Record<MetodologiaEvento, NivelAlertaMet>> = {
      Estiagem: piorNivel(nivelHidro(hidroMap.get(m.id)), oficialEstiagem.alerta),
      Chuvas: piorNivel(
        nivelAlertaMet(chuvaMap.get(m.id)),
        nivelAlertaMet(alagamentoMap.get(m.id)),
        nivelAlertaMet(classifyMonitorRain("ALAGAMENTO", chuvaRec?.mm1h, onde).level),
      ),
      "Mov. Massa": piorNivel(
        nivelAlertaMet(movimentoMap.get(m.id)),
        nivelAlertaMet(classifyMonitorRain("MOVIMENTO", chuvaRec?.mm24h, onde).level),
      ),
      "Erosão": piorNivel(nivelAlertaMet(erosaoMap.get(m.id)), nivelHidro(hidroMap.get(m.id))),
      "Incêndio/QAr": nivelIncendio({
        operador: incendioMap.get(m.id)?.risco,
        operadorManual: incendioMap.get(m.id)?.fonte === "admin",
        ar: arRisco.level,
        temMonitor: arRisco.temMonitor,
        focos: live?.focos?.byId[m.id],
      }),
      "Inundação": "Sem alerta",
    };

    const decretos = decretosInundacao(m.id)?.total ?? 0;
    const resultado = processarMunicipio({
      codigo: m.id,
      nome: m.nome,
      pop,
      ivm: params.ivm,
      pctRural,
      pctTI: params.pctTI,
      agr: {
        ...params.agr,
        "Inundação": agravoInundacao(decretos, maxDecretosInundacao),
      },
      setores,
      alertas: alertasVivos,
    });

    rows.push({
      ...resultado,
      bacia: m.bacia,
      rio: m.rio,
      calha: params.calha ?? m.bacia,
      pmif: isPimf(m.id),
      rank: 0,
      alertasVivos,
      arBase: arRisco.base,
      arValor: arRisco.valor,
      situacaoEstiagem: oficialEstiagem.situacao
        ? { situacao: oficialEstiagem.situacao, decreto: oficialEstiagem.decreto, alerta: oficialEstiagem.alerta }
        : null,
      fontesSetores:
        popR3R4 > 0 ? { popR3R4, cemoa: cemoaPop, sgb: sgbPop } : null,
    });
  }

  // ---- 3. Ranking (IRG decrescente) ---------------------------------------
  rows.sort(
    (a, b) => b.irg - a.irg || a.nome.localeCompare(b.nome, "pt-BR"),
  );
  rows.forEach((row, i) => {
    row.rank = i + 1;
  });

  // ---- 4. Resumo -----------------------------------------------------------
  const porPrioridade: Record<MetPrioridade, number> = {
    P1: 0,
    P2: 0,
    P3: 0,
    P4: 0,
  };
  for (const row of rows) porPrioridade[row.prioridade] += 1;

  return {
    generatedAt: now,
    source: SOURCE,
    metodologia: METODOLOGIA_VERSAO,
    municipios: rows,
    byId: Object.fromEntries(rows.map((row) => [row.codigo, row])),
    resumo: {
      total: rows.length,
      porPrioridade,
      p1Confirmados: rows.filter((r) => r.p1Confirmado).length,
      rebaixadosSemAlerta: rows.filter((r) => r.rebaixadoSemAlerta).length,
    },
  };
}
