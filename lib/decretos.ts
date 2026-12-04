import estiagemJson from "@/data/decretos-estiagem.json";
import inundacaoJson from "@/data/decretos-inundacao.json";

export type DecretoRec = {
  total: number;
  anos: number[];
  ultimo: number;
};

const estiagem = estiagemJson as Record<string, DecretoRec>;
const inundacao = inundacaoJson as Record<string, DecretoRec>;

export function decretosEstiagem(codigo: string): DecretoRec | null {
  return estiagem[codigo] ?? null;
}

export function decretosInundacao(codigo: string): DecretoRec | null {
  return inundacao[codigo] ?? null;
}

function mix(from: [number, number, number], to: [number, number, number], t: number) {
  const c = from.map((channel, i) => Math.round(channel + (to[i] - channel) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Mais decretos, cor mais forte. Zero fica cinza. */
export function decretoFill(total: number, max: number, tema: "estiagem" | "inundacao"): string {
  if (total <= 0 || max <= 0) return "#e5e7eb";
  const t = Math.max(0.18, Math.min(1, total / max));
  if (tema === "estiagem") return mix([254, 226, 226], [127, 29, 29], t);
  return mix([219, 234, 254], [30, 58, 138], t);
}

// ---- Decretos de 2026 (COP + reconhecimento estadual/federal) -------------------------------

import decretos2026Json from "@/data/decretos-2026.json";

export type EventoDecreto = "Estiagem" | "Inundação" | "Chuvas" | "Erosão" | "Mov. Massa" | "Incêndio/QAr" | "Outros";

export type Decreto2026 = {
  codigoIbge: string;
  municipio: string;
  evento: EventoDecreto;
  cobrade: string;
  dataDesastre: string;
  decretoMunicipal: { numero: string | null; dataPublicacao: string | null; validoAte: string | null };
  reconhecimento: { esfera: string; estadual: boolean; federal: boolean };
  afetadosDH: number;
};

const OCORRENCIAS_2026 = decretos2026Json.ocorrencias as Decreto2026[];
export const DECRETOS_2026_REFERENCIA = decretos2026Json.dataReferencia;
export const DECRETOS_2026_FONTE = decretos2026Json.fonte;

export function decretos2026Do(codigo: string, evento?: EventoDecreto): Decreto2026[] {
  return OCORRENCIAS_2026.filter((d) => d.codigoIbge === codigo && (!evento || d.evento === evento)).sort((a, b) =>
    (b.decretoMunicipal.dataPublicacao ?? "").localeCompare(a.decretoMunicipal.dataPublicacao ?? ""),
  );
}

export function decretoReconhecido(d: Decreto2026) {
  return d.reconhecimento.estadual || d.reconhecimento.federal;
}

/** Vigência pelo prazo do decreto municipal, contada a partir de `hoje` (AAAA-MM-DD). */
export function vigenciaDecreto(d: Decreto2026, hoje: string): "VIGENTE" | "PRESTES A VENCER" | "VENCIDO" | "SEM DATA" {
  const fim = d.decretoMunicipal.validoAte;
  if (!fim) return "SEM DATA";
  const dias = Math.round((Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000);
  return dias < 0 ? "VENCIDO" : dias <= 7 ? "PRESTES A VENCER" : "VIGENTE";
}

export function esferaTexto(d: Decreto2026) {
  const { estadual, federal } = d.reconhecimento;
  if (estadual && federal) return "Reconhecido: estadual e federal";
  if (federal) return "Reconhecido: federal";
  if (estadual) return "Reconhecido: estadual";
  return "Sem reconhecimento";
}
