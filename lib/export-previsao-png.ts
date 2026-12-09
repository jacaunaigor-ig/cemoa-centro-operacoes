import { exportInstitutionalPng, pngFilename } from "@/lib/export-map-png";
import type { PrevisaoPonto } from "@/lib/open-meteo";
import { acumulado7d, corAcumulado7d, FAIXAS_7D } from "@/lib/open-meteo";
import { rainHeatColor } from "@/lib/rainfall-display";

const MAX_LINHAS = 40;

function mm(valor: number | null | undefined) {
  return valor == null ? "—" : valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function dataCurta(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

function dataExtenso(iso: string) {
  const [ano, mes, dia] = iso.split("-").map(Number);
  const data = new Date(Date.UTC(ano!, mes! - 1, dia!, 12));
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(data);
}

const FAIXAS = [
  { key: "f50", title: "50 mm ou mais", text: "Chuva mais provável muito forte", min: 50, max: Infinity, cor: "#1e3a8a" },
  { key: "f25", title: "25 a 50 mm", text: "Chuva mais provável forte", min: 25, max: 50, cor: "#1d4ed8" },
  { key: "f12", title: "12,5 a 25 mm", text: "Chuva mais provável moderada", min: 12.5, max: 25, cor: "#3b82d6" },
  { key: "f5", title: "5 a 12,5 mm", text: "Chuva mais provável fraca", min: 5, max: 12.5, cor: "#7eb6ea" },
  { key: "f0", title: "Menos de 5 mm", text: "Chuva pouco provável ou ausente", min: -Infinity, max: 5, cor: "#c5ddf6" },
] as const;

/**
 * PNG institucional do Amazonas com a previsão de chuva em consenso (ECMWF + ICON) para um dia da rodada.
 * `pontos` já deve vir na vista do dia escolhido (consenso, não um modelo isolado).
 */
export async function exportPrevisaoConsensoPng(input: {
  dia: string;
  ciclo: string | null;
  modelos: string[];
  pontos: PrevisaoPonto[];
}) {
  const { dia, ciclo, modelos, pontos } = input;
  const comValor = pontos.filter((ponto) => ponto.precip24hMm != null);
  if (!comValor.length) throw new Error("A rodada ainda não tem previsão para este dia.");

  const porNome = new Map(pontos.map((ponto) => [ponto.nome, ponto]));
  const contagem = FAIXAS.map((faixa) => ({
    ...faixa,
    total: comValor.filter((ponto) => (ponto.precip24hMm ?? 0) >= faixa.min && (ponto.precip24hMm ?? 0) < faixa.max).length,
  }));
  const ordenados = [...comValor].sort(
    (a, b) => (b.precip24hMm ?? 0) - (a.precip24hMm ?? 0) || (b.chuvaP90 ?? 0) - (a.chuvaP90 ?? 0) || a.nome.localeCompare(b.nome, "pt-BR"),
  );
  const acordo = {
    alto: pontos.filter((ponto) => ponto.consensoNivel === 3).length,
    medio: pontos.filter((ponto) => ponto.consensoNivel === 2).length,
    baixo: pontos.filter((ponto) => ponto.consensoNivel === 1).length,
  };
  const modelosTexto = modelos.length ? modelos.join(" + ") : "ECMWF + ICON";

  await exportInstitutionalPng({
    title: "Previsão de chuva · Amazonas",
    productLegend: `${dataExtenso(dia)} · consenso ${modelosTexto}${ciclo ? ` · rodada ${ciclo}` : ""}`,
    filename: pngFilename(`previsao_consenso_${dia}`),
    colorFor: (nome) => rainHeatColor(porNome.get(nome)?.precip24hMm),
    legendTitle: "Chuva mais provável em 24 h",
    legendItems: contagem.map((faixa) => ({
      key: faixa.key,
      title: faixa.title,
      text: faixa.text,
      color: faixa.cor,
      count: faixa.total,
    })),
    painel: [
      `Maiores: ${ordenados
        .slice(0, 5)
        .map((ponto) => `${ponto.nome} ${mm(ponto.precip24hMm)} mm`)
        .join(" · ")}`,
      `Acordo entre os modelos: alto em ${acordo.alto}, médio em ${acordo.medio}, baixo em ${acordo.baixo} municípios.`,
      "Previsão (não é observação nem alerta emitido). Acumulado máximo = percentil 90 da rodada.",
    ],
    footerSources: `Previsão CEMOA · consenso ${modelosTexto}${ciclo ? ` · rodada ${ciclo}` : ""} · horário de Manaus`,
    municipios: ordenados.slice(0, MAX_LINHAS).map((ponto) => ({
      nome: ponto.nome,
      valor: `${mm(ponto.precip24hMm)} mm · até ${mm(ponto.chuvaP90)}`,
      color: rainHeatColor(ponto.precip24hMm),
    })),
  });
}

/**
 * PNG institucional do Amazonas com a chuva mais provável acumulada nos dias da rodada (até 7), em consenso.
 * Soma o P50 diário de cada município; o pico diário aparece ao lado do total.
 */
export async function exportPrevisao7dPng(input: {
  ciclo: string | null;
  modelos: string[];
  pontos: PrevisaoPonto[];
}) {
  const { ciclo, modelos, pontos } = input;
  const comSerie = pontos.filter((ponto) => acumulado7d(ponto) != null);
  if (!comSerie.length) throw new Error("A rodada ainda não tem série de dias para somar.");

  const datas = (comSerie.find((ponto) => ponto.dias?.length)?.dias ?? []).map((dia) => dia.data);
  const periodo = datas.length ? `${dataCurta(datas[0]!)} a ${dataCurta(datas[datas.length - 1]!)}` : "";
  const totalDe = (ponto: PrevisaoPonto) => acumulado7d(ponto) ?? 0;
  const porNome = new Map(pontos.map((ponto) => [ponto.nome, ponto]));
  const contagem = FAIXAS_7D.map((faixa, i) => {
    const teto = i === 0 ? Infinity : FAIXAS_7D[i - 1]!.min;
    return { ...faixa, total: comSerie.filter((ponto) => totalDe(ponto) >= faixa.min && totalDe(ponto) < teto).length };
  });
  const semChuva = comSerie.filter((ponto) => totalDe(ponto) < 0.1).length;
  const ordenados = [...comSerie].sort((a, b) => totalDe(b) - totalDe(a) || a.nome.localeCompare(b.nome, "pt-BR"));
  const picoDe = (ponto: PrevisaoPonto) => {
    const dia = [...(ponto.dias ?? [])].sort((a, b) => b.chuvaP50 - a.chuvaP50)[0];
    return dia && dia.chuvaP50 >= 0.1 ? ` · pico ${dataCurta(dia.data)} (${mm(dia.chuvaP50)})` : "";
  };
  const modelosTexto = modelos.length ? modelos.join(" + ") : "ECMWF + ICON";

  await exportInstitutionalPng({
    title: "Chuva mais provável em 7 dias · Amazonas",
    productLegend: `${periodo} · acumulado do consenso ${modelosTexto}${ciclo ? ` · rodada ${ciclo}` : ""}`,
    filename: pngFilename(`previsao_7_dias${datas[0] ? `_${datas[0]}` : ""}`),
    colorFor: (nome) => {
      const ponto = porNome.get(nome);
      return ponto ? corAcumulado7d(acumulado7d(ponto)) : corAcumulado7d(null);
    },
    legendTitle: `Acumulado em ${datas.length || 7} dias`,
    legendItems: [
      ...contagem.map((faixa) => ({ key: faixa.rotulo, title: faixa.rotulo, text: "Soma da chuva mais provável de cada dia", color: faixa.cor, count: faixa.total })),
    ],
    painel: [
      `${semChuva} município${semChuva === 1 ? "" : "s"} sem chuva relevante prevista no período.`,
      `Maiores: ${ordenados.slice(0, 4).map((ponto) => `${ponto.nome} ${mm(totalDe(ponto))} mm`).join(" · ")}`,
      "Previsão (não é observação nem alerta emitido). Soma do valor mais provável de cada dia.",
    ],
    municipios: ordenados.slice(0, MAX_LINHAS).map((ponto) => ({
      nome: ponto.nome,
      valor: `${mm(totalDe(ponto))} mm${picoDe(ponto)}`,
      color: corAcumulado7d(totalDe(ponto)),
    })),
    footerSources: `Previsão CEMOA · soma de ${datas.length || 7} dias · consenso ${modelosTexto}${ciclo ? ` · rodada ${ciclo}` : ""} · horário de Manaus`,
  });
}
