import { faixaConama24h, OMS_PM25_24H, type FaixaConama24h } from "@/lib/qar-faixas";
import { dataBr, type DiaQar, type QarMunicipio } from "@/lib/qar-historico";

/**
 * Informe diário e boletim semanal de MP2,5, no formato de gerar_boletins.py (pasta QAr_24h),
 * calculados no painel a partir da série diária do município. Funções puras, sem chamadas de rede.
 */
const n1 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const n0 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
const dm = (iso: string) => dataBr(iso).slice(0, 5);

export const RECOMENDACOES: Array<{ titulo: string; texto: string }> = [
  { titulo: "Ar livre", texto: "Evite atividades físicas intensas ao ar livre, sobretudo nos horários de pico da fumaça." },
  { titulo: "Ambientes fechados", texto: "Mantenha portas e janelas fechadas quando a fumaça estiver intensa no exterior." },
  { titulo: "Grupos de risco", texto: "Crianças, idosos, gestantes e pessoas com doença respiratória ou cardíaca devem reduzir a exposição." },
  { titulo: "Cuidados", texto: "Beba água e evite outras fontes de fumaça em casa. Se a falta de ar ou a tosse piorar, procure atendimento." },
];

export type InformeDiario = {
  municipio: string;
  data: string;
  media: number;
  faixa: FaixaConama24h;
  vezesOms: number;
  pico: number | null;
  anterior: { data: string; valor: number; delta: number } | null;
  acimaOms: boolean;
  atencao: string;
  porHora: boolean;
};

export function informeDiario(h: Pick<QarMunicipio, "nome" | "diario" | "resolucao">, dataAlvo?: string): InformeDiario | null {
  const serie = h.diario;
  if (!serie.length) return null;
  const i = dataAlvo ? serie.findIndex((d) => d.d === dataAlvo) : serie.length - 1;
  if (i < 0) return null;
  const dia = serie[i]!;
  const ant = i > 0 ? serie[i - 1]! : null;
  const faixa = faixaConama24h(dia.m);
  const vezes = Math.round((dia.m / OMS_PM25_24H) * 10) / 10;
  const anterior = ant ? { data: ant.d, valor: ant.m, delta: Math.round((dia.m - ant.m) * 10) / 10 } : null;
  const acima = dia.m > OMS_PM25_24H;
  const comparacao = anterior
    ? ` No dia anterior (${dm(anterior.data)}) a média foi ${n1(anterior.valor)} µg/m³ (${anterior.delta > 0 ? "+" : ""}${n1(anterior.delta)}).`
    : "";
  const abertura = acima
    ? `${h.nome} registrou média de ${n1(dia.m)} µg/m³ em ${dm(dia.d)}, cerca de ${n1(vezes)} vez(es) o valor-guia diário da OMS (${OMS_PM25_24H} µg/m³), classificada como ${faixa}.`
    : `${h.nome} registrou média de ${n1(dia.m)} µg/m³ em ${dm(dia.d)}, dentro do valor-guia diário da OMS (${OMS_PM25_24H} µg/m³), classificada como ${faixa}.`;
  const pico = dia.max != null ? ` O maior valor horário do dia foi ${n1(dia.max)} µg/m³.` : "";
  return {
    municipio: h.nome,
    data: dia.d,
    media: dia.m,
    faixa,
    vezesOms: vezes,
    pico: dia.max,
    anterior,
    acimaOms: acima,
    atencao: `${abertura}${pico}${comparacao}`,
    porHora: h.resolucao === "horaria",
  };
}

export type BoletimSemanal = {
  municipio: string;
  inicio: string;
  fim: string;
  dias: DiaQar[];
  media: number;
  minima: { d: string; v: number };
  maxima: { d: string; v: number };
  diasAcimaOms: number;
  faixa: FaixaConama24h;
  resumo: string;
  semana: string;
};

/** Boletim dos 7 dias que terminam em `fim` (padrão: último dia da série). */
export function boletimSemanal(h: Pick<QarMunicipio, "nome" | "diario">, fim?: string): BoletimSemanal | null {
  const serie = h.diario;
  if (!serie.length) return null;
  const iFim = fim ? serie.findIndex((d) => d.d === fim) : serie.length - 1;
  if (iFim < 0) return null;
  const dias = serie.slice(Math.max(0, iFim - 6), iFim + 1);
  const media = dias.reduce((a, d) => a + d.m, 0) / dias.length;
  const minD = dias.reduce((a, d) => (d.m < a.m ? d : a));
  const maxD = dias.reduce((a, d) => (d.m > a.m ? d : a));
  const acima = dias.filter((d) => d.m > OMS_PM25_24H).length;
  const faixa = faixaConama24h(media);
  const resumo =
    `A média diária de MP2,5 ficou acima de ${OMS_PM25_24H} µg/m³ em ${acima} de ${dias.length} dias. ` +
    `As médias diárias variaram de ${n1(minD.m)} a ${n1(maxD.m)} µg/m³. ` +
    `A média do período é ${n1(media)} µg/m³, classificada como ${faixa}.`;
  return {
    municipio: h.nome,
    inicio: dias[0]!.d,
    fim: dias[dias.length - 1]!.d,
    dias,
    media: Math.round(media * 10) / 10,
    minima: { d: minD.d, v: minD.m },
    maxima: { d: maxD.d, v: maxD.m },
    diasAcimaOms: acima,
    faixa,
    resumo,
    semana: `${dataBr(dias[0]!.d)} a ${dataBr(dias[dias.length - 1]!.d)}`,
  };
}

/** Texto único, pronto para colar em mensagem ou boletim. */
export function textoBoletim(tipo: "diario" | "semanal", h: Pick<QarMunicipio, "nome" | "diario" | "resolucao">): string {
  const base = tipo === "diario" ? informeDiario(h) : boletimSemanal(h);
  if (!base) return "";
  const cab = tipo === "diario" ? `INFORME DIÁRIO DE QUALIDADE DO AR · ${h.nome}` : `BOLETIM SEMANAL DE QUALIDADE DO AR · ${h.nome}`;
  const corpo = tipo === "diario" ? (base as InformeDiario).atencao : (base as BoletimSemanal).resumo;
  return `${cab}\n${corpo}\n\nRecomendações:\n${RECOMENDACOES.map((r) => `- ${r.titulo}: ${r.texto}`).join("\n")}\n\nFaixas CONAMA 2024 (média de 24 h). Limite diário da OMS: ${OMS_PM25_24H} µg/m³. Dados: arquivo QAr_24h (histórico, ${n0(h.diario.length)} dias).`;
}
