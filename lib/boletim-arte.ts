import { pdfDeJpegs, type PaginaJpeg } from "./boletim-pdf";
import { dataBoletim, type FaixaBoletim, type NivelEmissao, type PoloBoletim } from "./boletim-chuva";
import { RISK_LABELS } from "./risk";
import type { RiskLevel } from "./types";

export type ArteBoletim = {
  dia: string;
  emissao: string;
  ciclo: string | null;
  modelo: string | null;
  modelos: string[];
  panorama: string;
  comChuva: number;
  total: number;
  picoNome: string | null;
  picoMm: number | null;
  extremoNome: string | null;
  extremoMm: number | null;
  observadoNome: string | null;
  observadoMm: number | null;
  tmax: number | null;
  tmin: number | null;
  ondeMax: string | null;
  ondeMin: string | null;
  destaques: Array<{ nome: string; bacia: string; nivel: NivelEmissao; grauChuva?: NivelEmissao; p90: number | null; p50: number | null; prob?: number | null; confianca: string; cenario: string; vulnerabilidade?: { mapeada: boolean; exposicao: string } }>;
  maiores: Array<{ nome: string; p50: number | null; p90: number | null }>;
  proximos?: Array<{ nome: string; p50: number | null; p90: number; limiar: number; falta: number }>;
  faixas: FaixaBoletim[];
  polos: PoloBoletim[];
};

const LARGURA = 1080;
const ALTURA_PAGINA = 1527;
const ESCALA = 3;
const FONTE = "Segoe UI, Arial, sans-serif";
const FUNDO = "#f7f8fa";
const PAINEL = "#ffffff";
const TEXTO = "#111827";
const MUDO = "#3f4a5a";
const LINHA = "#c5ced9";

export function arteDataUrl(arte: ArteBoletim) {
  const tela = telaDoBoletim(arte);
  return tela ? tela.toDataURL("image/jpeg", 0.95) : "";
}

export function baixarArteBoletim(arte: ArteBoletim) {
  const href = arteDataUrl(arte);
  if (!href) return href;
  const link = document.createElement("a");
  link.href = href;
  link.download = `boletim_cemoa_${arte.dia}.jpg`;
  link.click();
  return href;
}

function telaDoBoletim(arte: ArteBoletim) {
  const tela = document.createElement("canvas");
  tela.width = LARGURA * ESCALA;
  tela.height = ALTURA_PAGINA * ESCALA;
  const ctx = tela.getContext("2d");
  if (!ctx) return null;
  ctx.scale(ESCALA, ESCALA);
  desenharBoletim(ctx, arte, ALTURA_PAGINA);
  return tela;
}

function jpegDaTela(tela: HTMLCanvasElement): PaginaJpeg {
  const binario = atob(tela.toDataURL("image/jpeg", 0.95).split(",")[1] ?? "");
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return { bytes, largura: tela.width, altura: tela.height };
}

export function baixarPdfBoletim(arte: ArteBoletim) {
  const tela = telaDoBoletim(arte);
  if (!tela) return false;
  const pdf = pdfDeJpegs([jpegDaTela(tela)], "");
  const blob = new Blob([pdf], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `boletim_cemoa_${arte.dia}.pdf`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}

export function desenharBoletim(ctx: CanvasRenderingContext2D, arte: ArteBoletim, altura: number) {
  ctx.fillStyle = "#e8eef5";
  ctx.fillRect(0, 0, LARGURA, altura);
  ctx.fillStyle = "#0c2340";
  ctx.fillRect(0, 0, LARGURA, 188);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(0, 188, LARGURA, 4);

  ctx.fillStyle = "#7dd3fc";
  ctx.font = `700 12px ${FONTE}`;
  ctx.fillText("DEFESA CIVIL DO AMAZONAS  ·  CEMOA", 40, 42);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 38px ${FONTE}`;
  ctx.fillText(`Boletim de ${dataBoletim(arte.dia)}`, 40, 92);
  ctx.fillStyle = "#d6e2ef";
  ctx.font = `500 15px ${FONTE}`;
  ctx.fillText(dataPorExtenso(arte.dia), 40, 122);

  let xChip = 40;
  ctx.font = `700 13px ${FONTE}`;
  for (const modelo of arte.modelos.length ? arte.modelos : ["ECMWF"]) {
    const w = 24 + ctx.measureText(modelo).width;
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    round(ctx, xChip, 140, w, 28, 14);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(modelo, xChip + 12, 159);
    xChip += w + 8;
  }
  ctx.textAlign = "right";
  ctx.fillStyle = "#d6e2ef";
  ctx.font = `600 14px ${FONTE}`;
  ctx.fillText(`ciclo ${arte.ciclo ?? "—"}`, 1040, 122);
  ctx.fillText(`${arte.comChuva} de ${arte.total} municípios com pelo menos 10 mm`, 1040, 159);
  ctx.textAlign = "left";

  const fatos = [
    ["Mais provável", arte.picoMm != null ? `${mm(arte.picoMm)} mm` : "—", arte.picoNome ?? "sem leitura"],
    ["Acumulado máximo", arte.extremoMm != null ? `${mm(arte.extremoMm)} mm` : "—", arte.extremoNome ?? "sem leitura"],
    ["Pluviômetro 24 h", arte.observadoMm != null ? `${mm(arte.observadoMm)} mm` : "—", arte.observadoNome ?? "medição só de hoje"],
    [
      "Temperatura",
      arte.tmin != null || arte.tmax != null ? `${arte.tmin != null ? Math.round(arte.tmin) : "—"}–${arte.tmax != null ? Math.round(arte.tmax) : "—"}°` : "—",
      arte.ondeMax ? `máxima em ${arte.ondeMax}` : "mínima e máxima",
    ],
  ];
  fatos.forEach((fato, indice) => {
    const x = 36 + indice * 255;
    cartao(ctx, x, 212, 243, 96);
    ctx.fillStyle = "#1d4ed8";
    ctx.fillRect(x, 224, 4, 72);
    ctx.fillStyle = MUDO;
    ctx.font = `700 11px ${FONTE}`;
    ctx.fillText(fato[0].toUpperCase(), x + 18, 236);
    ctx.fillStyle = TEXTO;
    ctx.font = `800 28px ${FONTE}`;
    ctx.fillText(fato[1], x + 18, 272);
    ctx.fillStyle = MUDO;
    ctx.font = `500 13px ${FONTE}`;
    ctx.fillText(cortar(ctx, fato[2], 206), x + 18, 294);
  });

  ctx.fillStyle = TEXTO;
  ctx.font = `400 15px ${FONTE}`;
  quebrar(ctx, arte.panorama, 1008).slice(0, 2).forEach((linha, indice) => ctx.fillText(linha, 36, 340 + indice * 22));

  const painelY = 392;
  const painelH = 900;
  cartao(ctx, 36, painelY, 656, painelH);
  cartao(ctx, 708, painelY, 336, painelH);

  const noProvavel = arte.destaques.filter((item) => item.cenario !== "extremo");
  const comArea = arte.destaques.filter((item) => item.cenario === "extremo" && item.vulnerabilidade?.mapeada);
  const semArea = arte.destaques.filter((item) => item.cenario === "extremo" && !item.vulnerabilidade?.mapeada);
  const fila = [...noProvavel, ...comArea].slice(0, 11);

  ctx.fillStyle = TEXTO;
  ctx.font = `800 18px ${FONTE}`;
  ctx.fillText("Acumulado máximo previsto", 56, painelY + 34);
  ctx.fillStyle = MUDO;
  ctx.font = `400 13px ${FONTE}`;
  if (fila.length) {
    ctx.fillText(cortar(ctx, `${comArea.length} com área mapeada · IVM muito alto ou densidade urbana sobe um passo`, 600), 56, painelY + 56);
  } else {
    ctx.fillText("Nenhum município chega ao limiar.", 56, painelY + 56);
    ctx.fillText("A barra vai até 50 mm no estado e 30 mm em Manaus.", 56, painelY + 74);
  }

  if (!fila.length) {
    const proximos = (arte.proximos ?? []).slice(0, 8);
    if (!proximos.length) {
      ctx.font = `400 14px ${FONTE}`;
      ctx.fillText("Sem chuva prevista acima de 0 mm neste dia.", 56, painelY + 96);
    }
    proximos.forEach((item, indice) => {
      const y = painelY + 96 + indice * 94;
      ctx.fillStyle = TEXTO;
      ctx.font = `700 16px ${FONTE}`;
      ctx.fillText(cortar(ctx, item.nome, 360), 56, y + 18);
      ctx.textAlign = "right";
      ctx.font = `700 16px ${FONTE}`;
      ctx.fillText(`${mm(item.p90)} mm`, 652, y + 18);
      ctx.textAlign = "left";
      const parte = Math.max(0, Math.min(1, item.p90 / item.limiar));
      ctx.fillStyle = "#e2e8f0";
      round(ctx, 56, y + 32, 420, 12, 6);
      ctx.fill();
      ctx.fillStyle = "#1d4ed8";
      round(ctx, 56, y + 32, Math.max(parte > 0 ? 12 : 0, 420 * parte), 12, 6);
      ctx.fill();
      ctx.fillStyle = MUDO;
      ctx.font = `500 13px ${FONTE}`;
      ctx.fillText(`faltam ${mm(item.falta)} para ${mm(item.limiar)} mm`, 488, y + 43);
      ctx.font = `400 12px ${FONTE}`;
      ctx.fillText(`mais provável ${mm(item.p50)} mm`, 56, y + 64);
    });
  }
  fila.forEach((item, indice) => {
    const y = painelY + 70 + indice * 66;
    const tinta = corRisco(item.nivel);
    ctx.fillStyle = tinta.fundo;
    round(ctx, 56, y, 616, 58, 12);
    ctx.fill();
    ctx.fillStyle = tinta.barra;
    ctx.fillRect(56, y, 6, 58);
    ctx.fillStyle = tinta.barra;
    ctx.font = `800 11px ${FONTE}`;
    ctx.fillText(RISK_LABELS[item.nivel].toUpperCase(), 76, y + 24);
    ctx.fillStyle = TEXTO;
    ctx.font = `700 16px ${FONTE}`;
    ctx.fillText(cortar(ctx, item.nome, 250), 168, y + 26);
    ctx.fillStyle = MUDO;
    ctx.font = `400 12px ${FONTE}`;
    const extra = item.grauChuva && item.grauChuva !== item.nivel ? `limiar ${RISK_LABELS[item.grauChuva]} · ` : "";
    ctx.fillText(cortar(ctx, `${extra}${item.vulnerabilidade?.exposicao ?? item.bacia}`, 380), 76, y + 46);
    ctx.textAlign = "right";
    ctx.fillStyle = TEXTO;
    ctx.font = `700 16px ${FONTE}`;
    ctx.fillText(`${mm(item.p50)}  →  ${mm(item.p90)} mm`, 656, y + 36);
    ctx.textAlign = "left";
  });
  if (semArea.length) {
    ctx.fillStyle = MUDO;
    ctx.font = `400 12px ${FONTE}`;
    const resto = `Sem área mapeada: ${semArea.slice(0, 3).map((item) => item.nome).join(", ")}${semArea.length > 3 ? ` e mais ${semArea.length - 3}` : ""}.`;
    ctx.fillText(cortar(ctx, resto, 600), 56, painelY + 70 + fila.length * 66 + 16);
  }

  ctx.fillStyle = TEXTO;
  ctx.font = `800 18px ${FONTE}`;
  ctx.fillText("Municípios por grau", 728, painelY + 34);
  const faixas = arte.faixas.length ? arte.faixas : [];
  const topoFaixa = Math.max(1, ...faixas.map((faixa) => faixa.quantidade));
  faixas.forEach((faixa, indice) => {
    const y = painelY + 58 + indice * 52;
    const tinta = corRisco(faixa.nivel);
    ctx.fillStyle = MUDO;
    ctx.font = `700 12px ${FONTE}`;
    ctx.fillText(RISK_LABELS[faixa.nivel].toUpperCase(), 728, y + 14);
    ctx.fillStyle = "#e2e8f0";
    round(ctx, 728, y + 22, 250, 14, 7);
    ctx.fill();
    ctx.fillStyle = tinta.barra;
    round(ctx, 728, y + 22, Math.max(faixa.quantidade > 0 ? 14 : 0, 250 * (faixa.quantidade / topoFaixa)), 14, 7);
    ctx.fill();
    ctx.fillStyle = TEXTO;
    ctx.font = `700 13px ${FONTE}`;
    ctx.textAlign = "right";
    ctx.fillText(String(faixa.quantidade), 1024, y + 34);
    ctx.textAlign = "left";
  });

  ctx.fillStyle = TEXTO;
  ctx.font = `800 18px ${FONTE}`;
  ctx.fillText("Maiores deste dia", 728, painelY + 290);
  ctx.fillStyle = MUDO;
  ctx.font = `400 11px ${FONTE}`;
  ctx.fillText("Clara: mais provável. Escura: máximo.", 728, painelY + 310);
  const maioresGrafico = arte.maiores.slice(0, 5);
  const topoGrafico = Math.max(1, ...maioresGrafico.map((item) => item.p90 ?? item.p50 ?? 0));
  maioresGrafico.forEach((item, indice) => {
    const y = painelY + 328 + indice * 104;
    ctx.fillStyle = TEXTO;
    ctx.font = `700 14px ${FONTE}`;
    ctx.fillText(cortar(ctx, item.nome, 200), 728, y + 16);
    ctx.textAlign = "right";
    ctx.font = `600 12px ${FONTE}`;
    ctx.fillText(`${mm(item.p50)} → ${mm(item.p90)}`, 1024, y + 16);
    ctx.textAlign = "left";
    faixa(ctx, 728, y + 28, 296, item.p50 ?? 0, topoGrafico, "#7dd3fc");
    faixa(ctx, 728, y + 46, 296, item.p90 ?? 0, topoGrafico, "#0c2340");
  });

  ctx.fillStyle = MUDO;
  ctx.font = `400 12px ${FONTE}`;
  ctx.fillText("Limiar de 24 h: Moderado 50–85, Alto 85–140, Severo acima de 140 mm. Manaus entra em Severo a partir de 30 mm.", 36, 1472);
  ctx.fillText("Indicativo do CEMOA. A emissão oficial compete à Defesa Civil.", 36, 1494);
}

function faixa(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, valor: number, topo: number, cor: string) {
  ctx.fillStyle = "#e2e8f0";
  round(ctx, x, y, w, 8, 4);
  ctx.fill();
  ctx.fillStyle = cor;
  round(ctx, x, y, Math.max(valor > 0 ? 8 : 0, w * (valor / topo)), 8, 4);
  ctx.fill();
}

function corRisco(nivel: RiskLevel | null) {
  if (nivel === "MODERADO") return { barra: "#a16207", fundo: "#fef3c7" };
  if (nivel === "ALTO") return { barra: "#c2410c", fundo: "#ffedd5" };
  if (nivel === "SEVERO") return { barra: "#b91c1c", fundo: "#fee2e2" };
  if (nivel === "EXTREMO") return { barra: "#6d28d9", fundo: "#ede9fe" };
  if (nivel === "BAIXO") return { barra: "#047857", fundo: "#d1fae5" };
  return { barra: "#475569", fundo: "#f3f4f6" };
}

function cartao(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = PAINEL;
  round(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = LINHA;
  ctx.stroke();
}

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function quebrar(ctx: CanvasRenderingContext2D, texto: string, max: number) {
  const palavras = texto.split(/\s+/).filter(Boolean);
  const linhas: string[] = [];
  let atual = "";
  for (const palavra of palavras) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (ctx.measureText(tentativa).width <= max) atual = tentativa;
    else {
      if (atual) linhas.push(atual);
      atual = palavra;
    }
  }
  if (atual) linhas.push(atual);
  return linhas.length ? linhas : [""];
}

function cortar(ctx: CanvasRenderingContext2D, texto: string, max: number) {
  if (ctx.measureText(texto).width <= max) return texto;
  let curto = texto;
  while (curto.length > 1 && ctx.measureText(`${curto}…`).width > max) curto = curto.slice(0, -1);
  return `${curto}…`;
}

function mm(valor: number | null) {
  if (valor == null || !Number.isFinite(valor)) return "—";
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function dataPorExtenso(iso: string) {
  const [ano, mes, dia] = iso.split("-").map(Number);
  if (!ano || !mes || !dia) return iso;
  return new Date(Date.UTC(ano, mes - 1, dia)).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
