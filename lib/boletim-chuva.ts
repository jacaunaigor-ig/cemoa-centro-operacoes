import metRaw from "@/data/metodologia-cemoa.json";
import demoRaw from "@/data/demografia.json";
import { massRiskDo, pessoasRiscoDo, type MassSusc, type MassTipo } from "./mass-risk";
import { classeIvm } from "./metodologia";
import { MUNICIPALITIES } from "./municipalities";
import { classifyMonitorRain, monitorProfileFor } from "./monitor-thresholds";
import type { PrevisaoPonto } from "./open-meteo";
import { RISK_LABELS, riskRank } from "./risk";
import type { RiskLevel } from "./types";

/** Chuva prevista em 24 h usa as faixas de movimento de massa do painel de alertas. */
export const NOTA_LIMIAR =
  "Limiar de 24 h do painel: Moderado 50–85, Alto 85–140 e Severo acima de 140 mm. Manaus entra em Severo a partir de 30 mm. No acumulado máximo, o grau sobe um passo com área mapeada de alta susceptibilidade, IVM muito alto ou densidade urbana da metodologia.";

export type NivelEmissao = Exclude<RiskLevel, "BAIXO">;

export const POLOS_BOLETIM = [
  "Manaus",
  "Parintins",
  "Itacoatiara",
  "Tefé",
  "Coari",
  "Tabatinga",
  "São Gabriel da Cachoeira",
  "Barcelos",
  "Eirunepé",
  "Lábrea",
  "Humaitá",
  "Manicoré",
] as const;

export type LinhaBoletim = {
  id: string;
  nome: string;
  bacia: string;
  p50: number | null;
  p90: number | null;
  prob: number | null;
  tempMax: number | null;
  tempMin: number | null;
  categoria: string | null;
  periodo: string | null;
};

export type CenarioChuva = "provavel" | "extremo";

export type PoloBoletim = {
  nome: string;
  bacia: string | null;
  p50: number | null;
  p90: number | null;
  prob: number | null;
  tempMax: number | null;
  tempMin: number | null;
  nivel: RiskLevel | null;
  cenario: CenarioChuva | null;
};
export type ConfiancaPrevisao = "alta" | "boa" | "moderada" | "baixa";

export type VulnerabilidadeMunicipio = {
  mapeada: boolean;
  susceptibilidade: MassSusc;
  setores: number;
  pessoas: number | null;
  tipos: MassTipo[];
  ivm: number | null;
  classeIvm: string | null;
  habKm2: number | null;
  adensamento: number | null;
  exposicao: string;
};

export type DestaqueChuva = LinhaBoletim & {
  nivel: NivelEmissao;
  grauChuva: NivelEmissao;
  cenario: CenarioChuva;
  confianca: ConfiancaPrevisao;
  vulnerabilidade: VulnerabilidadeMunicipio;
  texto: string;
};

/** Quanto maior a chance de chuva, mais confiável é a previsão daquele dia. */
export function confiancaDe(prob: number | null | undefined): { nivel: ConfiancaPrevisao; frase: string } {
  const pct = prob != null && Number.isFinite(prob) ? Math.round(prob) : null;
  if (pct == null) return { nivel: "baixa", frase: "Sem a chance de chuva, a previsão fica pouco confiável." };
  if (pct >= 80) return { nivel: "alta", frase: `Chance de ${pct}%: previsão bem confiável.` };
  if (pct >= 60) return { nivel: "boa", frase: `Chance de ${pct}%: previsão confiável.` };
  if (pct >= 40) return { nivel: "moderada", frase: `Chance de ${pct}%: previsão com confiança moderada.` };
  return { nivel: "baixa", frase: `Chance de ${pct}%: previsão ainda pouco confiável.` };
}

export function rotuloNivel(nivel: RiskLevel) {
  return RISK_LABELS[nivel];
}

function mm(valor: number | null | undefined) {
  if (valor == null || !Number.isFinite(valor)) return "—";
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function grau(valor: number | null | undefined) {
  if (valor == null || !Number.isFinite(valor)) return "—";
  return `${Math.round(valor)}`;
}

/** Nomes curtos dos modelos presentes na rodada, na ordem ECMWF, ICON, GFS. */
export function modelosDaRodada(modelo: string | null) {
  const nome = (modelo ?? "").toLowerCase();
  const lista: string[] = [];
  if (nome.includes("ecmwf")) lista.push("ECMWF");
  if (nome.includes("icon")) lista.push("ICON");
  if (nome.includes("gfs")) lista.push("GFS");
  if (!lista.length) lista.push("ECMWF");
  return lista;
}

/** O selo mostra os modelos. Alto, médio e baixo só entram quando há mais de um para comparar. */
export function consensoDaRodada(modelo: string | null, texto: string, nivel: number | null) {
  const nome = (modelo ?? "").toLowerCase();
  const modelos = modelosDaRodada(modelo);
  const selo = modelos.join(" · ");
  const varios = modelos.length >= 2 || nome.includes("consenso combinado");
  if (!varios) return { texto: selo, nivel: 0 };
  const limpo = texto.trim().toLowerCase().replace("é", "e");
  if (limpo === "alto") return { texto: `${selo} · alto`, nivel: 3 };
  if (limpo === "medio") return { texto: `${selo} · médio`, nivel: 2 };
  if (limpo === "baixo") return { texto: `${selo} · baixo`, nivel: 1 };
  return { texto: selo, nivel: nivel ?? 0 };
}

export function dataBoletim(iso: string) {
  const [ano, mes, dia] = iso.split("-");
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}

const PASSOS: RiskLevel[] = ["BAIXO", "MODERADO", "ALTO", "SEVERO"];

type LinhaMetodologia = { ivm?: number; setores?: { adensamento?: number; capital?: boolean } | null };
const METODOLOGIA = (metRaw as { municipios: Record<string, LinhaMetodologia> }).municipios;
const DEMOGRAFIA = (demoRaw as { municipios: Record<string, { total?: number }> }).municipios;
const AREA_KM2 = new Map(MUNICIPALITIES.map((municipio) => [municipio.codigoIbge, municipio.areaKm2]));

function densidadeDe(id: string) {
  const pop = DEMOGRAFIA[id]?.total;
  const area = AREA_KM2.get(id);
  if (pop == null || !area) return null;
  return pop / area;
}

export function vulnerabilidadeDe(id: string | null | undefined): VulnerabilidadeMunicipio {
  const risco = massRiskDo(id);
  const pessoasBrutas = risco.pessoas !== undefined ? risco.pessoas : pessoasRiscoDo(id);
  const pessoas = typeof pessoasBrutas === "number" ? pessoasBrutas : null;
  const mapeada = risco.setores > 0;
  const metodologia = id ? METODOLOGIA[id] : undefined;
  const ivm = typeof metodologia?.ivm === "number" ? metodologia.ivm : null;
  const classe = ivm != null ? classeIvm(ivm).nome.toLowerCase() : null;
  const adensamento = typeof metodologia?.setores?.adensamento === "number" ? metodologia.setores.adensamento : null;
  const habKm2 = id ? densidadeDe(id) : null;
  const setores = mapeada ? `${risco.setores} ${risco.setores === 1 ? "setor" : "setores"}` : "";
  const gente = pessoas != null ? `${pessoas.toLocaleString("pt-BR")} pessoas` : "";
  const social = [
    ivm != null ? `IVM ${ivm.toLocaleString("pt-BR")} ${classe}` : null,
    habKm2 != null ? `${habKm2.toLocaleString("pt-BR", { maximumFractionDigits: habKm2 >= 10 ? 0 : 1 })} hab/km²` : null,
  ].filter((parte): parte is string => Boolean(parte));
  const exposicao = [...(mapeada ? [setores, gente] : ["Sem área mapeada"]), ...social].filter(Boolean).join(" · ");
  return {
    mapeada,
    susceptibilidade: risco.susceptibilidade,
    setores: risco.setores,
    pessoas,
    tipos: risco.tipos,
    ivm,
    classeIvm: classe,
    habKm2,
    adensamento,
    exposicao,
  };
}

/** Área mapeada de alta susceptibilidade, com encosta ou muita gente exposta, sobe um passo. */
export function exposicaoGrave(vulnerabilidade: VulnerabilidadeMunicipio) {
  if (!vulnerabilidade.mapeada || vulnerabilidade.susceptibilidade !== "alta") return false;
  const encosta = vulnerabilidade.tipos.includes("deslizamento") || vulnerabilidade.tipos.includes("movimento_massa");
  return encosta || vulnerabilidade.setores >= 8 || (vulnerabilidade.pessoas ?? 0) >= 1000;
}

/** IVM muito alto, ou densidade urbana da metodologia junto com IVM alto, também sobe um passo. */
export function vulnerabilidadeSobe(vulnerabilidade: VulnerabilidadeMunicipio) {
  if (exposicaoGrave(vulnerabilidade)) return "área mapeada";
  if ((vulnerabilidade.ivm ?? 0) >= 19) return "IVM";
  if ((vulnerabilidade.adensamento ?? 0) > 5 && (vulnerabilidade.ivm ?? 0) >= 15) return "densidade";
  return null;
}

function subirGrau(nivel: NivelEmissao): NivelEmissao {
  const indice = PASSOS.indexOf(nivel);
  return PASSOS[Math.min(indice + 1, PASSOS.indexOf("SEVERO"))] as NivelEmissao;
}

export function indicativoChuva(
  ponto: Pick<PrevisaoPonto, "precip24hMm" | "chuvaP90" | "prob24h" | "nome" | "id">,
): { nivel: NivelEmissao; grauChuva: NivelEmissao; cenario: CenarioChuva; confianca: ConfiancaPrevisao; vulnerabilidade: VulnerabilidadeMunicipio; texto: string } | null {
  const onde = { nome: ponto.nome, id: ponto.id };
  const provavel = classifyMonitorRain("MOVIMENTO", ponto.precip24hMm, onde);
  const extremo = classifyMonitorRain("MOVIMENTO", ponto.chuvaP90, onde);
  const peloProvavel = provavel.level !== "BAIXO" && provavel.band != null;
  const peloExtremo = extremo.level !== "BAIXO" && extremo.band != null;
  if (!peloProvavel && !peloExtremo) return null;
  const confianca = confiancaDe(ponto.prob24h);
  const cenario: CenarioChuva = peloProvavel ? "provavel" : "extremo";
  const grauChuva = (peloProvavel ? provavel.level : extremo.level) as NivelEmissao;
  const vulnerabilidade = vulnerabilidadeDe(ponto.id);
  const motivo = cenario === "extremo" ? vulnerabilidadeSobe(vulnerabilidade) : null;
  const sobe = motivo != null && grauChuva !== "SEVERO";
  const nivel = sobe ? subirGrau(grauChuva) : grauChuva;
  const por = motivo === "IVM" ? "pelo IVM muito alto" : motivo === "densidade" ? "pela densidade e pelo IVM" : "pela área mapeada";
  const base = peloProvavel
    ? `${RISK_LABELS[grauChuva]} no mais provável, ${mm(ponto.precip24hMm)} mm. Acumulado máximo ${mm(ponto.chuvaP90)} mm.`
    : sobe
      ? `Acumulado máximo ${mm(ponto.chuvaP90)} mm: ${RISK_LABELS[grauChuva]} pelo limiar, ${RISK_LABELS[nivel]} ${por}.`
      : `Acumulado máximo ${mm(ponto.chuvaP90)} mm, em ${RISK_LABELS[nivel]}. O mais provável fica em ${mm(ponto.precip24hMm)} mm.`;
  return { nivel, grauChuva, cenario, confianca: confianca.nivel, vulnerabilidade, texto: `${base} ${vulnerabilidade.exposicao}.` };
}

export function destaquesChuva(linhas: LinhaBoletim[]): DestaqueChuva[] {
  return linhas
    .flatMap((linha) => {
      const sinal = indicativoChuva({
        id: linha.id,
        nome: linha.nome,
        precip24hMm: linha.p50,
        chuvaP90: linha.p90,
        prob24h: linha.prob,
      });
      return sinal
        ? [{ ...linha, nivel: sinal.nivel, grauChuva: sinal.grauChuva, cenario: sinal.cenario, confianca: sinal.confianca, vulnerabilidade: sinal.vulnerabilidade, texto: sinal.texto }]
        : [];
    })
    .sort(
      (a, b) =>
        riskRank(b.nivel) - riskRank(a.nivel) ||
        (a.cenario === "provavel" ? 0 : 1) - (b.cenario === "provavel" ? 0 : 1) ||
        Number(b.vulnerabilidade.mapeada) - Number(a.vulnerabilidade.mapeada) ||
        (b.vulnerabilidade.ivm ?? 0) - (a.vulnerabilidade.ivm ?? 0) ||
        (b.vulnerabilidade.habKm2 ?? 0) - (a.vulnerabilidade.habKm2 ?? 0) ||
        (b.vulnerabilidade.pessoas ?? 0) - (a.vulnerabilidade.pessoas ?? 0) ||
        (b.p90 ?? 0) - (a.p90 ?? 0) ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    );
}

/** Fila curta: Severo e Alto primeiro, Moderado completa a vitrine. */
export function filaEmissao(destaques: DestaqueChuva[], limite = 8) {
  return destaques.slice(0, limite);
}

const ORDEM_FAIXA: RiskLevel[] = ["SEVERO", "ALTO", "MODERADO", "BAIXO"];

export type FaixaBoletim = { nivel: RiskLevel; quantidade: number };

export type ProximoLimiar = {
  id: string;
  nome: string;
  p50: number | null;
  p90: number;
  limiar: number;
  falta: number;
};

/** Quem ainda está abaixo do primeiro grau, do mais perto para o mais longe. */
export function proximosDoLimiar(linhas: Array<Pick<LinhaBoletim, "id" | "nome" | "p50" | "p90">>, limite = 8): ProximoLimiar[] {
  return linhas
    .flatMap((linha) => {
      const p90 = linha.p90;
      if (p90 == null || !Number.isFinite(p90) || p90 <= 0) return [];
      const onde = { id: linha.id, nome: linha.nome };
      if (classifyMonitorRain("MOVIMENTO", p90, onde).band) return [];
      const limiar = monitorProfileFor(onde).movimento[0]?.min;
      if (limiar == null || p90 >= limiar) return [];
      const falta = Math.round((limiar - p90) * 10) / 10;
      return [{ id: linha.id, nome: linha.nome, p50: linha.p50, p90, limiar, falta }];
    })
    .sort((a, b) => b.p90 / b.limiar - a.p90 / a.limiar || a.falta - b.falta || a.nome.localeCompare(b.nome, "pt-BR"))
    .slice(0, limite);
}

export function faixasDoDia(linhas: LinhaBoletim[]): FaixaBoletim[] {
  const contagem: Record<RiskLevel, number> = { EXTREMO: 0, SEVERO: 0, ALTO: 0, MODERADO: 0, BAIXO: 0 };
  for (const linha of linhas) {
    const sinal = indicativoChuva({ id: linha.id, nome: linha.nome, precip24hMm: linha.p50, chuvaP90: linha.p90, prob24h: linha.prob });
    contagem[sinal?.nivel ?? "BAIXO"] += 1;
  }
  return ORDEM_FAIXA.map((nivel) => ({ nivel, quantidade: contagem[nivel] }));
}

export function montarBoletim(entrada: {
  dia: string;
  ciclo: string | null;
  modelo: string | null;
  emissao: string;
  linhas: LinhaBoletim[];
  leituraDeHoje?: boolean;
  observado?: { nome: string; mm: number } | null;
}) {
  const destaques = destaquesChuva(entrada.linhas);
  const graves = destaques.filter((item) => item.nivel === "SEVERO" || item.nivel === "EXTREMO" || item.nivel === "ALTO");
  const moderados = destaques.filter((item) => item.nivel === "MODERADO");
  const comChuva = entrada.linhas.filter((linha) => (linha.p50 ?? 0) >= 10).length;
  const pico = [...entrada.linhas].sort((a, b) => (b.p50 ?? 0) - (a.p50 ?? 0) || (b.p90 ?? 0) - (a.p90 ?? 0))[0];
  const extremo = [...entrada.linhas].sort((a, b) => (b.p90 ?? 0) - (a.p90 ?? 0) || (b.p50 ?? 0) - (a.p50 ?? 0))[0];
  const maximas = entrada.linhas.map((linha) => linha.tempMax).filter((n): n is number => n != null);
  const minimas = entrada.linhas.map((linha) => linha.tempMin).filter((n): n is number => n != null);
  const tmax = maximas.length ? Math.max(...maximas) : null;
  const tmin = minimas.length ? Math.min(...minimas) : null;
  const ondeMax = entrada.linhas.find((linha) => linha.tempMax === tmax);
  const ondeMin = entrada.linhas.find((linha) => linha.tempMin === tmin);
  const porNome = new Map(entrada.linhas.map((linha) => [linha.nome, linha]));
  const maiores = [...entrada.linhas]
    .filter((linha) => linha.p50 != null)
    .sort((a, b) => (b.p50 ?? 0) - (a.p50 ?? 0) || (b.p90 ?? 0) - (a.p90 ?? 0))
    .slice(0, 5);
  const noProvavel = destaques.filter((item) => item.cenario === "provavel").length;
  const noExtremo = destaques.filter((item) => item.cenario === "extremo");
  const comArea = noExtremo.filter((item) => item.vulnerabilidade.mapeada);
  const modelos = modelosDaRodada(entrada.modelo);
  const panorama = [
    modelos.length > 1 ? `Modelos ${modelos.join(" e ")}.` : `Modelo ${modelos[0]}.`,
    `${comChuva} de ${entrada.linhas.length} municípios com pelo menos 10 mm no mais provável.`,
    pico && extremo
      ? `Mais provável ${mm(pico.p50)} mm em ${pico.nome}. Acumulado máximo ${mm(extremo.p90)} mm em ${extremo.nome}.`
      : "Sem acumulado previsto nesta rodada.",
    destaques.length
      ? `${noProvavel} já no mais provável e ${noExtremo.length} no acumulado máximo, ${comArea.length} com área mapeada.`
      : "Nenhum município entra no limiar neste dia.",
  ].join(" ");
  const polos: PoloBoletim[] = POLOS_BOLETIM.map((nome) => {
    const polo = porNome.get(nome);
    const sinal = polo
      ? indicativoChuva({ id: polo.id, nome: polo.nome, precip24hMm: polo.p50, chuvaP90: polo.p90, prob24h: polo.prob })
      : null;
    return {
      nome,
      bacia: polo?.bacia ?? null,
      p50: polo?.p50 ?? null,
      p90: polo?.p90 ?? null,
      prob: polo?.prob ?? null,
      tempMax: polo?.tempMax ?? null,
      tempMin: polo?.tempMin ?? null,
      nivel: sinal?.nivel ?? (polo?.p50 != null ? "BAIXO" : null),
      cenario: sinal?.cenario ?? null,
    };
  });

  const noMaisProvavel = destaques.filter((item) => item.cenario === "provavel");
  const semArea = noExtremo.filter((item) => !item.vulnerabilidade.mapeada);
  const proximos = destaques.length ? [] : proximosDoLimiar(entrada.linhas);
  const linhasTexto = [
    "BOLETIM DIÁRIO — CEMOA",
    `Válido para ${dataBoletim(entrada.dia)} · ${entrada.emissao} (Manaus) · ${modelos.join(" · ")} · ciclo ${entrada.ciclo ?? "—"}`,
    panorama,
    entrada.leituraDeHoje
      ? entrada.observado
        ? `Pluviômetro 24 h: ${mm(entrada.observado.mm)} mm em ${entrada.observado.nome}.`
        : "Pluviômetro 24 h: sem acumulado medido."
      : "Pluviômetro: a medição vale só para hoje.",
    `Temperatura: ${grau(tmin)}°${ondeMin ? ` em ${ondeMin.nome}` : ""} a ${grau(tmax)}°${ondeMax ? ` em ${ondeMax.nome}` : ""}.`,
    "",
    "ACUMULADO MÁXIMO PREVISTO",
    ...(destaques.length
      ? [
          ...(comArea.length
            ? comArea.map(
                (item) =>
                  `${RISK_LABELS[item.nivel]}${item.nivel !== item.grauChuva ? ` (limiar ${RISK_LABELS[item.grauChuva]})` : ""} — ${item.nome}: ${mm(item.p50)} a ${mm(item.p90)} mm · ${item.vulnerabilidade.exposicao}`,
              )
            : ["Nenhum município com área mapeada entra só pelo acumulado máximo."]),
          semArea.length
            ? `Sem área mapeada: ${semArea
                .slice(0, 3)
                .map((item) => `${item.nome} ${mm(item.p90)} mm`)
                .join(", ")}${semArea.length > 3 ? ` e mais ${semArea.length - 3}` : ""}. O grau fica o do limiar.`
            : "Todos os que entram pelo acumulado máximo têm área mapeada.",
        ]
      : [
          "Nenhum município chega ao limiar.",
          "Mais perto do primeiro grau:",
          ...(proximos.length
            ? proximos.map((item) => `${item.nome}: ${mm(item.p50)} a ${mm(item.p90)} mm, faltam ${mm(item.falta)} para ${mm(item.limiar)} mm.`)
            : ["Sem chuva prevista acima de 0 mm."]),
        ]),
    "",
    "NO MAIS PROVÁVEL",
    ...(noMaisProvavel.length
      ? noMaisProvavel.map((item) => `${RISK_LABELS[item.nivel]} — ${item.nome}: ${mm(item.p50)} mm, máximo ${mm(item.p90)} mm · ${item.vulnerabilidade.exposicao}`)
      : ["Nenhum município chega ao limiar no valor mais provável."]),
    "",
    "MUNICÍPIOS POR GRAU",
    ...faixasDoDia(entrada.linhas).map((faixa) => `${RISK_LABELS[faixa.nivel]}: ${faixa.quantidade}`),
    "",
    NOTA_LIMIAR,
    "Indicativo do CEMOA. A emissão oficial compete à Defesa Civil.",
  ];

  return {
    texto: linhasTexto.join("\n"),
    destaques,
    graves,
    moderados,
    comChuva,
    pico,
    extremo,
    observado: entrada.leituraDeHoje ? entrada.observado ?? null : null,
    tmax,
    tmin,
    ondeMax: ondeMax?.nome ?? null,
    ondeMin: ondeMin?.nome ?? null,
    maiores,
    panorama,
    polos,
    faixas: faixasDoDia(entrada.linhas),
    modelos,
    noProvavel,
    noExtremo: noExtremo.length,
    comArea: comArea.length,
    proximos,
  };
}

export function linhaDePonto(ponto: PrevisaoPonto, bacia: string): LinhaBoletim {
  return {
    id: ponto.id,
    nome: ponto.nome,
    bacia,
    p50: ponto.precip24hMm,
    p90: ponto.chuvaP90 ?? null,
    prob: ponto.prob24h,
    tempMax: ponto.tempMaxC,
    tempMin: ponto.tempMinC,
    categoria: ponto.categoria ?? null,
    periodo: ponto.periodo ?? null,
  };
}
