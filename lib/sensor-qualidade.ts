/**
 * Teste de "sensor operando direito" com os campos de qualidade do PurpleAir.
 * Vale só para as análises de 24 h; a classificação oficial do município não muda por ele.
 * Referência da checagem A/B: Barkjohn et al. (EPA), que descarta quando |A−B| ≥ 5 µg/m³ e ≥ 61 %.
 */
export type QualidadeSensor = "ok" | "atencao" | "reprovado" | "sem-dados";

export type EntradaQualidade = {
  /** 3 = canais A e B ativos. */
  channelState?: number | null;
  /** 0 normal, 1 A rebaixado, 2 B rebaixado, 3 A e B rebaixados. */
  channelFlags?: number | null;
  /** Sinalização manual do PurpleAir (diferente de 0 = marcado como defeituoso). */
  channelFlagsManual?: number | null;
  /** Índice 0 a 100 de concordância entre canais, calculado pelo PurpleAir. */
  confidence?: number | null;
  a?: number | null;
  b?: number | null;
  /** Idade da última leitura, em ms. */
  idadeMs?: number | null;
};

export const IDADE_MAX_MS = 2 * 60 * 60 * 1000;

export type ResultadoQualidade = {
  status: QualidadeSensor;
  motivos: string[];
  /** |A−B| em µg/m³ e em % da média dos dois. */
  divergenciaAbs: number | null;
  divergenciaPct: number | null;
};

const nulo = (v: unknown) => v == null || !Number.isFinite(Number(v));

export function avaliarSensor(e: EntradaQualidade): ResultadoQualidade {
  const semInfo =
    nulo(e.channelState) && nulo(e.channelFlags) && nulo(e.confidence) && nulo(e.a) && nulo(e.b);
  if (semInfo) return { status: "sem-dados", motivos: [], divergenciaAbs: null, divergenciaPct: null };

  const reprova: string[] = [];
  const atencao: string[] = [];

  let abs: number | null = null;
  let pct: number | null = null;
  if (!nulo(e.a) && !nulo(e.b)) {
    const a = Number(e.a);
    const b = Number(e.b);
    abs = Math.abs(a - b);
    const m = (a + b) / 2;
    pct = m > 0 ? (abs / m) * 100 : abs > 0 ? 100 : 0;
  }

  if (!nulo(e.channelState) && Number(e.channelState) !== 3) reprova.push("falta um dos canais (A ou B)");
  if (Number(e.channelFlags) === 3) reprova.push("os dois canais rebaixados pelo PurpleAir");
  else if (Number(e.channelFlags) === 1 || Number(e.channelFlags) === 2) {
    atencao.push(`canal ${Number(e.channelFlags) === 1 ? "A" : "B"} rebaixado pelo PurpleAir`);
  }
  if (!nulo(e.channelFlagsManual) && Number(e.channelFlagsManual) !== 0) reprova.push("marcado como defeituoso pelo PurpleAir");
  if (!nulo(e.idadeMs) && Number(e.idadeMs) > IDADE_MAX_MS) reprova.push("sem leitura há mais de 2 h");
  if (abs != null && pct != null) {
    if (abs >= 5 && pct >= 61) reprova.push(`canais A e B discordam (${abs.toFixed(1)} µg/m³, ${Math.round(pct)}%)`);
    else if (abs >= 5 && pct >= 30) atencao.push(`canais A e B divergem (${abs.toFixed(1)} µg/m³, ${Math.round(pct)}%)`);
  }
  if (!nulo(e.confidence)) {
    const c = Number(e.confidence);
    if (c < 70) atencao.push(`confiança do PurpleAir ${Math.round(c)}`);
  }

  const motivos = [...reprova, ...atencao];
  const status: QualidadeSensor = reprova.length ? "reprovado" : atencao.length ? "atencao" : "ok";
  return { status, motivos, divergenciaAbs: abs, divergenciaPct: pct };
}

export const ROTULO_QUALIDADE: Record<QualidadeSensor, string> = {
  ok: "Operando bem",
  atencao: "Atenção",
  reprovado: "Fora da análise",
  "sem-dados": "Sem dado de qualidade",
};
