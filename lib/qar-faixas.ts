import type { AirLevel } from "@/lib/alert-types";

/**
 * Faixas de MP2,5 em média de 24 h do informe de referência (CONAMA 2024) usado na pasta QAr_24h, e o
 * limite diário da OMS. São diferentes das faixas do tempo real do painel (US AQI), que classificam o
 * pior sensor agora; estas leem médias de 24 h.
 */
export const OMS_PM25_24H = 15;

export type FaixaConama24h = "Boa" | "Moderada" | "Ruim" | "Muito Ruim" | "Péssima";

export const FAIXAS_24H: Array<{ nome: FaixaConama24h; ate: number; cor: string }> = [
  { nome: "Boa", ate: 15, cor: "#00B050" },
  { nome: "Moderada", ate: 50, cor: "#C9A000" },
  { nome: "Ruim", ate: 75, cor: "#E67E22" },
  { nome: "Muito Ruim", ate: 125, cor: "#E10600" },
  { nome: "Péssima", ate: Infinity, cor: "#7030A0" },
];

export function faixaConama24h(v: number): FaixaConama24h {
  return FAIXAS_24H.find((f) => v <= f.ate)!.nome;
}

export function corFaixa24h(f: FaixaConama24h): string {
  return FAIXAS_24H.find((x) => x.nome === f)!.cor;
}

/** Faixas de 24 h (informe de referência CONAMA 2024) no vocabulário de níveis do painel. */
const NIVEL_POR_FAIXA: Record<string, AirLevel> = {
  Boa: "BOA",
  Moderada: "MODERADO",
  Ruim: "RUIM",
  "Muito Ruim": "MUITO_RUIM",
  Péssima: "PESSIMA",
};

export function nivel24h(media: number): AirLevel {
  return NIVEL_POR_FAIXA[FAIXAS_24H.find((f) => media <= f.ate)!.nome]!;
}

export const AIR_RANGES_24H: Record<AirLevel, string> = {
  BOA: "0–15 µg/m³",
  MODERADO: "15,1–50 µg/m³",
  RUIM: "50,1–75 µg/m³",
  MUITO_RUIM: "75,1–125 µg/m³",
  PESSIMA: ">125 µg/m³",
};

