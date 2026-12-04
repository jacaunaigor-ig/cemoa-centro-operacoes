import { demografiaDo } from "@/lib/demografia";
import { CONDICOES_QAR, IVS_QAR_MUNICIPIOS, LACUNAS_QAR } from "@/lib/metodologia";

export type ComorbidadeMunicipio = {
  ivs: number;
  fe: number;
  prev1MaisPct: number;
  prev2MaisPct: number;
  /** Estimativa: população × prevalência (PNS 2019). Nulo sem população no Censo. */
  pessoas1Mais: number | null;
  pessoas2Mais: number | null;
  confiabilidade: string;
  /** Mostrado mesmo com confiabilidade baixa; o card avisa. */
  baixaConfiabilidade: boolean;
};

export { CONDICOES_QAR, LACUNAS_QAR };

/** Dados de comorbidade do município para o card de qualidade do ar. Não descarta confiabilidade baixa. */
export function comorbidadeDo(codigo: string | null | undefined): ComorbidadeMunicipio | null {
  if (!codigo) return null;
  const raw = IVS_QAR_MUNICIPIOS[codigo];
  if (!raw) return null;
  const pop = demografiaDo(codigo)?.total ?? null;
  const pessoas = (pct: number) => (pop != null ? Math.round((pop * pct) / 100) : null);
  return {
    ivs: raw.ivs_qar_0_100,
    fe: raw.fe_qar_proposto,
    prev1MaisPct: raw.prev_qar_1_mais_pct,
    prev2MaisPct: raw.prev_qar_2_mais_pct,
    pessoas1Mais: pessoas(raw.prev_qar_1_mais_pct),
    pessoas2Mais: pessoas(raw.prev_qar_2_mais_pct),
    confiabilidade: raw.confiabilidade,
    baixaConfiabilidade: raw.confiabilidade.trim().toLowerCase() === "baixa",
  };
}
