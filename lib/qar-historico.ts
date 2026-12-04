import raw from "@/data/qar-historico.json";

/** Série histórica de MP2,5 da pasta QAr_24h (médias diárias por município). Gerada por scripts/preparar-qar-24h.mjs. */
export type DiaQar = { d: string; m: number; max: number | null };

export type EstatisticasQar = {
  dias: number;
  media: number;
  mediana: number;
  p95: number;
  piorDia: { data: string; valor: number };
  diasAcimaOms: number;
  porFaixa: Record<string, number>;
  ultimos7: number | null;
  anteriores7: number | null;
};

export type SensorQar = {
  sensor: string;
  sensorIndex: number | null;
  zona: string | null;
  bairro: string | null;
  zonaBairro: string | null;
  descartes: number;
  divergenciaAB: number | null;
  periodo: { inicio: string | null; fim: string | null };
  estatisticas: EstatisticasQar | null;
};

export type QarMunicipio = {
  nome: string;
  resolucao: "horaria" | "diaria";
  periodo: { inicio: string; fim: string };
  amostras: number;
  descartes: number;
  sensores: string[];
  divergenciaAB: number | null;
  diario: DiaQar[];
  estatisticas: EstatisticasQar;
  mensal: Array<{ mes: string; media: number; dias: number; diasAcimaOms: number }> | null;
  horario?: { picoHorario: { quando: string; valor: number }; p95Horario: number; perfil24h: Array<number | null> };
  porSensor?: SensorQar[];
};

const MUNICIPIOS = (raw as unknown as { municipios: Record<string, QarMunicipio> }).municipios;

export function qarHistoricoDo(codigo: string | null | undefined): QarMunicipio | null {
  return codigo ? (MUNICIPIOS[codigo] ?? null) : null;
}

/** Percentual dos dias do histórico em que a média diária ficou igual ou abaixo do valor. */
export function percentilNoHistorico(diario: DiaQar[], valor: number): number | null {
  if (!diario.length || !Number.isFinite(valor)) return null;
  const abaixo = diario.filter((d) => d.m <= valor).length;
  return Math.round((abaixo / diario.length) * 100);
}

export function tendenciaHistorica(e: EstatisticasQar): "subindo" | "estavel" | "caindo" | null {
  if (e.ultimos7 == null || e.anteriores7 == null || e.anteriores7 <= 0) return null;
  const r = e.ultimos7 / e.anteriores7;
  return r > 1.15 ? "subindo" : r < 0.85 ? "caindo" : "estavel";
}

export function dataBr(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

/** Municípios com série histórica, na ordem do arquivo. */
export function municipiosComHistorico(): Array<{ codigo: string; nome: string }> {
  return Object.entries(MUNICIPIOS).map(([codigo, m]) => ({ codigo, nome: m.nome }));
}
