import type { HydroMode, HydroStation, HydroStatus } from "@/lib/types";

const ROTULO: Record<string, string> = { NORMAL: "Baixo", MODERADO: "Moderado", ALTO: "Alto", SEVERO: "Severo" };

/** Estações subindo e baixando entre as que têm leitura (VAZANTE conta como baixando). */
export function contarTendencia(stations: Array<Pick<HydroStation, "tendencia" | "semLeitura">>) {
  let subindo = 0;
  let baixando = 0;
  for (const s of stations) {
    if (s.semLeitura) continue;
    if (s.tendencia === "SUBINDO") subindo += 1;
    else if (s.tendencia === "BAIXANDO" || s.tendencia === "VAZANTE") baixando += 1;
  }
  return { subindo, baixando };
}

function celula(valor: string | number | null | undefined) {
  if (valor == null) return "";
  const texto = typeof valor === "number" ? String(valor).replace(".", ",") : valor;
  return /[;"\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/** CSV (separador ;, vírgula decimal) do recorte visível do boletim, pior situação primeiro. */
export function boletimCsv(
  stations: HydroStation[],
  modo: HydroMode,
  statusDe: (s: HydroStation, modo: HydroMode) => HydroStatus,
) {
  const ordem: Record<string, number> = { SEVERO: 3, ALTO: 2, MODERADO: 1, NORMAL: 0 };
  const linhas = stations
    .map((s) => ({ s, st: statusDe(s, modo) }))
    .sort((a, b) => ordem[b.st] - ordem[a.st] || a.s.municipio.localeCompare(b.s.municipio, "pt-BR"));
  const cabecalho = ["Município", "Calha", "Bacia", "Rio", "Estação", "Fonte", "Cota (m)", "Variação (cm/dia)", "Tendência", modo === "enchente" ? "Status inundação" : "Status estiagem", "Sem leitura"];
  const corpo = linhas.map(({ s, st }) =>
    [s.municipio, s.calha, s.bacia, s.rio, s.estacao, s.fonte, s.cota, s.variacao, s.tendencia, ROTULO[st] ?? st, s.semLeitura ? "Sim" : "Não"]
      .map(celula)
      .join(";"),
  );
  return `\uFEFF${[cabecalho.join(";"), ...corpo].join("\n")}`;
}
