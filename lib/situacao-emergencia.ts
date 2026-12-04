import raw from "@/data/situacao-emergencia.json";

export type SituacaoOficial = "EMERGENCIA" | "RISCO_ALTO";

export const SITUACAO_ROTULO: Record<SituacaoOficial, string> = {
  EMERGENCIA: "Emergência",
  // O "Alerta" do painel de origem é exibido no CEMOA como Risco alto.
  RISCO_ALTO: "Risco alto",
};

export const SITUACAO_FONTE = {
  fonte: raw.fonte,
  atualizadoEm: raw.atualizadoEm,
  cenario: raw.cenario,
  observacao: raw.observacao,
};

function chave(nome: string) {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

const EM_ALERTA = new Set(raw.alerta.map(chave));

/** Todo município do cenário que não está em Alerta está em Emergência (painel: 55 + 7 = 62). */
export function situacaoOficial(nome: string): SituacaoOficial {
  return EM_ALERTA.has(chave(nome)) ? "RISCO_ALTO" : "EMERGENCIA";
}

export function separarPorSituacao<T extends { municipio: string }>(estacoes: T[]) {
  const emergencia: T[] = [];
  const riscoAlto: T[] = [];
  for (const e of estacoes) (situacaoOficial(e.municipio) === "RISCO_ALTO" ? riscoAlto : emergencia).push(e);
  const ordem = (a: T, b: T) => a.municipio.localeCompare(b.municipio, "pt-BR");
  return { emergencia: emergencia.sort(ordem), riscoAlto: riscoAlto.sort(ordem) };
}
