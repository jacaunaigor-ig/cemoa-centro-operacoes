import type { PrevisaoPonto } from "@/lib/open-meteo";

/**
 * Média de referência das máximas no Amazonas, em °C. É uma aproximação única para o estado:
 * o CEMOA não tem climatologia por município. Ajuste aqui se o INMET/CEMADEN passar a média local.
 */
export const MEDIA_REFERENCIA_C = 32;
/** Quantos graus acima da média contam como "acima da média". */
export const ACIMA_DA_MEDIA_C = 2;
/** Quantos graus acima da média contam como "muito acima". */
export const MUITO_ACIMA_C = 4;
export const DIAS_SEGUIDOS = 3;

export const LIMIAR_ACIMA_C = MEDIA_REFERENCIA_C + ACIMA_DA_MEDIA_C;
export const LIMIAR_MUITO_ACIMA_C = MEDIA_REFERENCIA_C + MUITO_ACIMA_C;

export type DiaCalor = { data: string; rotulo: string; tempMax: number };

export type CalorMunicipio = {
  id: string;
  nome: string;
  /** Maior sequência de dias seguidos com a máxima prevista acima da média. */
  sequencia: DiaCalor[];
  /** Maior máxima prevista em toda a rodada. */
  pico: number | null;
  /** Sequência com pelo menos DIAS_SEGUIDOS dias: candidato a alerta de onda de calor. */
  candidato: boolean;
  /** Algum dia da sequência passa do limiar de "muito acima da média". */
  intenso: boolean;
};

export function analisarCalor(ponto: Pick<PrevisaoPonto, "id" | "nome" | "dias">): CalorMunicipio {
  let melhor: DiaCalor[] = [];
  let atual: DiaCalor[] = [];
  let pico: number | null = null;
  for (const dia of ponto.dias ?? []) {
    if (dia.tempMax == null) {
      atual = [];
      continue;
    }
    pico = pico == null ? dia.tempMax : Math.max(pico, dia.tempMax);
    if (dia.tempMax >= LIMIAR_ACIMA_C) {
      atual = [...atual, { data: dia.data, rotulo: dia.rotulo, tempMax: dia.tempMax }];
      if (atual.length > melhor.length) melhor = atual;
    } else {
      atual = [];
    }
  }
  return {
    id: ponto.id,
    nome: ponto.nome,
    sequencia: melhor,
    pico,
    candidato: melhor.length >= DIAS_SEGUIDOS,
    intenso: melhor.some((dia) => dia.tempMax >= LIMIAR_MUITO_ACIMA_C),
  };
}

export function municipiosEmCalor(pontos: Array<Pick<PrevisaoPonto, "id" | "nome" | "dias">>): CalorMunicipio[] {
  return pontos
    .map(analisarCalor)
    .filter((item) => item.sequencia.length > 0)
    .sort(
      (a, b) =>
        Number(b.candidato) - Number(a.candidato) ||
        b.sequencia.length - a.sequencia.length ||
        (b.pico ?? 0) - (a.pico ?? 0) ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    );
}

function dataBr(iso: string) {
  const [, mes, dia] = iso.split("-");
  return `${dia}/${mes}`;
}

function graus(valor: number) {
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 0 });
}

/** Rascunho do texto do alerta, para o operador revisar e colar. Não envia nada. */
export function textoAlertaCalor(candidatos: CalorMunicipio[]): string {
  const lista = candidatos.filter((item) => item.candidato);
  if (!lista.length) return "";
  const linhas = lista.map((item) => {
    const primeiro = item.sequencia[0]!;
    const ultimo = item.sequencia[item.sequencia.length - 1]!;
    const maior = Math.max(...item.sequencia.map((dia) => dia.tempMax));
    return `• ${item.nome}: ${item.sequencia.length} dias seguidos (${dataBr(primeiro.data)} a ${dataBr(ultimo.data)}), máxima de até ${graus(maior)} °C${item.intenso ? " (muito acima da média)" : ""}`;
  });
  return [
    "POSSÍVEL ONDA DE CALOR — Defesa Civil do Amazonas / CEMOA",
    `Previsão de temperaturas máximas acima da média (referência ${graus(MEDIA_REFERENCIA_C)} °C, +${ACIMA_DA_MEDIA_C} °C ou mais) por ${DIAS_SEGUIDOS} dias seguidos ou mais em ${lista.length} ${lista.length === 1 ? "município" : "municípios"}:`,
    ...linhas,
    "Orienta-se hidratação, evitar exposição ao sol entre 10 h e 16 h e atenção a crianças, idosos e pessoas com doenças crônicas. Previsão sujeita a atualização.",
  ].join("\n");
}
