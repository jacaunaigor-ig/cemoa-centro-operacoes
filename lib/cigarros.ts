/**
 * Equivalência de PM2,5 em cigarros, como ferramenta de comunicação de risco.
 * Só usa os estudos da base do CEMOA; não há fórmula para outros poluentes (PM10, CO, SO₂, NO₂, O₃ não são
 * medidos pelo painel). Não inventar nem extrapolar.
 */

/** Berkeley Earth (2015), Muller & Muller: 22 µg/m³ de PM2,5 (média de 24 h) ≈ 1 cigarro ativo por dia. */
export const UG_POR_CIGARRO_ATIVO = 22;
/** Universidade de Utrecht (2016), Van der Zee et al.: +10 µg/m³ de PM2,5 ≈ 5,5 cigarros passivos por dia. */
export const CIGARROS_PASSIVOS_POR_10UG = 5.5;

export const CITACAO_ATIVO = "Berkeley Earth (2015), Muller & Muller";
export const CITACAO_PASSIVO = "Universidade de Utrecht (2016), Van der Zee et al.";
export const CITACAO_CARDIO = "Arden Pope et al. (2009/2011)";

export const RESSALVA_CURTA =
  "Comparação em cigarros é ferramenta de comunicação de risco epidemiológico, não equivalência química literal.";
export const RESSALVA_COMPLETA =
  "A comparação em cigarros é uma ferramenta de comunicação de risco epidemiológico, e não uma equivalência química literal: a poluição urbana e a fumaça de queimadas não contêm nicotina nem os compostos específicos do tabaco industrializado.";

export type EquivalenciaCigarros = {
  pm25: number;
  /** PM2,5 ÷ 22. */
  ativos: number;
  /** (PM2,5 ÷ 10) × 5,5, tomando o aumento em relação ao ar limpo (0 µg/m³). */
  passivos: number;
};

const arred1 = (n: number) => Math.round(n * 10) / 10;

/** Null quando não há leitura válida (negativa, ausente ou não numérica). */
export function equivalenciaCigarros(pm25: number | null | undefined): EquivalenciaCigarros | null {
  if (pm25 == null || !Number.isFinite(pm25) || pm25 < 0) return null;
  return {
    pm25,
    ativos: arred1(pm25 / UG_POR_CIGARRO_ATIVO),
    passivos: arred1((pm25 / 10) * CIGARROS_PASSIVOS_POR_10UG),
  };
}

export function formatCigarros(n: number): string {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/**
 * Qual concentração entra na conta. O estudo de Berkeley Earth é sobre média de 24 h: usamos a média de 24 h
 * quando existe; sem ela, a leitura atual do pior sensor vira projeção ("se mantida por 24 h"), dita como tal.
 */
export function baseEquivalencia(rec: { pm25: number | null; pm25Day: number | null }): {
  valor: number;
  media24h: boolean;
} | null {
  if (rec.pm25Day != null && Number.isFinite(rec.pm25Day)) return { valor: rec.pm25Day, media24h: true };
  if (rec.pm25 != null && Number.isFinite(rec.pm25)) return { valor: rec.pm25, media24h: false };
  return null;
}

/** Texto curto para alerta, card ou tooltip. */
export function textoAlertaCigarros(nome: string, valor: number, media24h: boolean): string | null {
  const eq = equivalenciaCigarros(valor);
  if (!eq) return null;
  const base = media24h ? "média de 24 h" : "leitura atual mantida por 24 h";
  return `${nome}: PM2,5 de ${valor.toLocaleString("pt-BR")} µg/m³ (${base}) ≈ ${formatCigarros(eq.ativos)} cigarro(s) ativo(s)/dia (${CITACAO_ATIVO}) e ${formatCigarros(eq.passivos)} passivo(s)/dia (${CITACAO_PASSIVO}). ${RESSALVA_CURTA}`;
}
