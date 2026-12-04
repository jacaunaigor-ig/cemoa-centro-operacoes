import raw from "@/data/situacao-emergencia.json";

export type SituacaoOficial = "EMERGENCIA" | "RISCO_ALTO" | "RISCO_MODERADO" | "RISCO_BAIXO";
export type CenarioSituacao = "estiagem" | "inundacao";

// Painel de origem → CEMOA: Normalidade = risco baixo, Atenção = risco moderado, Alerta = risco alto.
export const SITUACAO_ROTULO: Record<SituacaoOficial, string> = {
  EMERGENCIA: "Emergência",
  RISCO_ALTO: "Risco alto",
  RISCO_MODERADO: "Risco moderado",
  RISCO_BAIXO: "Risco baixo",
};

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
