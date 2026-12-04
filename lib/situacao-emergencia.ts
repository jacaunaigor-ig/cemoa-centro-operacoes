import raw from "@/data/situacao-emergencia.json";
import { decretoReconhecido, decretos2026Do } from "@/lib/decretos";
import type { HydroStation, HydroStatus } from "@/lib/types";

export type SituacaoOficial = "EMERGENCIA" | "RISCO_ALTO" | "RISCO_MODERADO" | "RISCO_BAIXO";
export type CenarioSituacao = "estiagem" | "inundacao";

// Painel de origem → CEMOA: Normalidade = risco baixo, Atenção = risco moderado, Alerta = risco alto.
export const SITUACAO_ROTULO: Record<SituacaoOficial, string> = {
  EMERGENCIA: "Emergência",
  RISCO_ALTO: "Risco alto",
  RISCO_MODERADO: "Risco moderado",
  RISCO_BAIXO: "Risco baixo",
};

/** Contorno do município sob emergência por estiagem no mapa do boletim (fora da paleta de risco). */
export const EMERGENCIA_CONTORNO = "#dc2626";

/** Preenchimento do município sob emergência quando o mapa é pintado por emergência. */
export const EMERGENCIA_VERMELHO = "#dc2626";

export const SITUACAO_COR: Record<SituacaoOficial, string> = {
  EMERGENCIA: "#dc2626",
  RISCO_ALTO: "#f97316",
  RISCO_MODERADO: "#eab308",
  RISCO_BAIXO: "#10b981",
};

type Cenario = {
  fonte: string;
  atualizadoEm: string | null;
  observacao: string;
  emergencia: "demais" | string[];
  riscoAlto: string[];
  riscoModerado: string[];
  riscoBaixo: string[];
  /** Todos os municípios sob risco baixo no cenário (ex.: inundação fora da cheia). */
  todosRiscoBaixo?: boolean;
};

const CENARIOS = raw as unknown as Record<CenarioSituacao, Cenario>;

export function chave(nome: string) {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

const conjuntos = (lista: string[]) => new Set(lista.map(chave));
const INDICE = Object.fromEntries(
  (Object.keys(CENARIOS) as CenarioSituacao[]).map((k) => {
    const c = CENARIOS[k];
    return [
      k,
      {
        emergencia: c.emergencia === "demais" ? null : conjuntos(c.emergencia),
        alto: conjuntos(c.riscoAlto),
        moderado: conjuntos(c.riscoModerado),
        baixo: conjuntos(c.riscoBaixo),
      },
    ];
  }),
) as Record<CenarioSituacao, { emergencia: Set<string> | null; alto: Set<string>; moderado: Set<string>; baixo: Set<string> }>;

export function fonteDoCenario(cenario: CenarioSituacao) {
  const c = CENARIOS[cenario];
  return { fonte: c.fonte, atualizadoEm: c.atualizadoEm, observacao: c.observacao };
}

/** Situação oficial do município no cenário, ou null quando ele não consta (ex.: inundação sem decreto). */
export function situacaoOficial(nome: string, cenario: CenarioSituacao = "estiagem"): SituacaoOficial | null {
  const k = chave(nome);
  const i = INDICE[cenario];
  if (i.alto.has(k)) return "RISCO_ALTO";
  if (i.moderado.has(k)) return "RISCO_MODERADO";
  if (i.baixo.has(k)) return "RISCO_BAIXO";
  if (i.emergencia === null || i.emergencia.has(k)) return "EMERGENCIA";
  return null;
}

export function separarPorSituacao<T extends { municipio: string }>(estacoes: T[], cenario: CenarioSituacao = "estiagem") {
  const grupos: Record<SituacaoOficial, T[]> = { EMERGENCIA: [], RISCO_ALTO: [], RISCO_MODERADO: [], RISCO_BAIXO: [] };
  for (const e of estacoes) {
    const s = situacaoOficial(e.municipio, cenario);
    if (s) grupos[s].push(e);
  }
  for (const lista of Object.values(grupos)) lista.sort((a, b) => a.municipio.localeCompare(b.municipio, "pt-BR"));
  return grupos;
}

/** A aba só mostra o botão quando há município em emergência no cenário. */
export function cenarioComEmergencia(cenario: CenarioSituacao) {
  const e = CENARIOS[cenario].emergencia;
  return e === "demais" || e.length > 0;
}

const STATUS_DA_SITUACAO: Record<Exclude<SituacaoOficial, "EMERGENCIA">, HydroStatus> = {
  RISCO_ALTO: "ALTO",
  RISCO_MODERADO: "MODERADO",
  RISCO_BAIXO: "NORMAL",
};

/**
 * Separa duas coisas: o RISCO da estiagem (Baixo, Moderado, Alto, Severo) e estar SOB EMERGÊNCIA por estiagem.
 * Município em emergência recebe só a marcação (e se o decreto foi reconhecido); o risco dele não muda.
 * Os demais seguem a faixa do painel: Alerta = risco alto, Atenção = moderado, Normalidade = baixo.
 */
export function aplicarSituacaoOficial(station: HydroStation): HydroStation {
  const situacao = situacaoOficial(station.municipio, "estiagem");
  if (!situacao) return station;
  if (situacao === "EMERGENCIA") {
    const decretos = decretos2026Do(station.id, "Estiagem");
    return {
      ...station,
      emergenciaEstiagem: {
        decreto: decretos.some(decretoReconhecido),
        municipal: decretos.length > 0,
      },
    };
  }
  return { ...station, statusVazante: STATUS_DA_SITUACAO[situacao] };
}

/** Decreto de estiagem reconhecido = há decreto de estiagem de 2026 com reconhecimento estadual e/ou federal. */
export function decretoEstiagemReconhecido(codigo: string) {
  return decretos2026Do(codigo, "Estiagem").some(decretoReconhecido);
}

export type AlertaEstiagem = "Sem alerta" | "Moderado" | "Alto" | "Severo";

/**
 * Peso da situação oficial na Gestão de Risco. A emergência só pesa como Severo com decreto de estiagem
 * reconhecido (estadual e/ou federal); sem reconhecimento conta como Alto. Risco alto, moderado e baixo seguem a faixa do painel.
 */
export function alertaEstiagemOficial(nome: string, codigo: string) {
  const situacao = situacaoOficial(nome, "estiagem");
  const decreto = decretoEstiagemReconhecido(codigo);
  let alerta: AlertaEstiagem = "Sem alerta";
  if (situacao === "EMERGENCIA") alerta = decreto ? "Severo" : "Alto";
  else if (situacao === "RISCO_ALTO") alerta = "Alto";
  else if (situacao === "RISCO_MODERADO") alerta = "Moderado";
  return { situacao, decreto, alerta };
}

/** Inundação fora da cheia: todo município fica em risco baixo, valendo por cima da classificação do operador. */
export function aplicarInundacaoBaixa(station: HydroStation): HydroStation {
  return CENARIOS.inundacao.todosRiscoBaixo ? { ...station, statusEnchente: "NORMAL" } : station;
}
