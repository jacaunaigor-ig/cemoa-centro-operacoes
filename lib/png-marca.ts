/**
 * Marca institucional única para todos os PNG/PDF gerados pelo painel.
 *
 * Logo oficial em `public/brand/defesa-civil-am.svg`: usado em todas as artes. Sem o arquivo, desenha-se o brasão vetorial do CEMOA (o mesmo do
 * cabeçalho do site), para que nenhuma arte saia sem marca nem com variações.
 */
export const LOGO_OFICIAL_URL = "/brand/defesa-civil-am.svg";
export const MARCA_NOME = "DEFESA CIVIL DO AMAZONAS";
export const MARCA_SUB = "Centro de Monitoramento e Alerta – CEMOA";

let logo: HTMLImageElement | null = null;
let carregando: Promise<HTMLImageElement | null> | null = null;

/** Carrega o logo oficial uma vez; resolve com null se o arquivo não existir. */
export function carregarLogoOficial(): Promise<HTMLImageElement | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!carregando) {
    carregando = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        logo = img;
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = LOGO_OFICIAL_URL;
    });
  }
  return carregando;
}

// Começa a carregar assim que o módulo entra no navegador, para as artes síncronas (PDF do boletim).
if (typeof window !== "undefined") void carregarLogoOficial();

const CASCO = "M24 6l14 6v11c0 9.2-6.1 17.4-14 19.8C16.1 40.4 10 32.2 10 23V12l14-6z";
const MIOLO = "M24 10l10 4.2v9c0 6.6-4.3 12.5-10 14.3-5.7-1.8-10-7.7-10-14.3v-9L24 10z";
const SETA = "M16 24.5h16l-8 9-8-9z";

function quadrado(ctx: CanvasRenderingContext2D, x: number, y: number, tam: number, raio: number) {
  ctx.beginPath();
  ctx.moveTo(x + raio, y);
  ctx.arcTo(x + tam, y, x + tam, y + tam, raio);
  ctx.arcTo(x + tam, y + tam, x, y + tam, raio);
  ctx.arcTo(x, y + tam, x, y, raio);
  ctx.arcTo(x, y, x + tam, y, raio);
  ctx.closePath();
}

/** Desenha só o emblema (quadrado `tam` × `tam`, canto superior esquerdo em x,y). */
export function desenharEmblema(ctx: CanvasRenderingContext2D, x: number, y: number, tam: number) {
  ctx.save();
  if (logo && logo.naturalWidth > 0) {
    const proporcao = logo.naturalWidth / logo.naturalHeight;
    const h = tam;
    const w = tam * proporcao;
    ctx.drawImage(logo, x, y, w, h);
    ctx.restore();
    return w;
  }
  const k = tam / 48;
  ctx.fillStyle = "#2563eb";
  quadrado(ctx, x, y, tam, 12 * k);
  ctx.fill();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = "#1d4ed8";
  ctx.fill(new Path2D(CASCO));
  ctx.fillStyle = "#eff6ff";
  ctx.fill(new Path2D(MIOLO));
  ctx.fillStyle = "#2563eb";
  ctx.fill(new Path2D(SETA));
  ctx.fillStyle = "#f59e0b";
  ctx.beginPath();
  ctx.arc(24, 20, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return tam;
}

/**
 * Assinatura completa: emblema + "DEFESA CIVIL DO AMAZONAS" + subtítulo.
 * `altura` é a altura do emblema; os textos acompanham essa medida. Retorna a largura total ocupada.
 */
export function desenharMarca(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  altura: number,
  opcoes: { fonte?: string; corTitulo?: string; corSub?: string; subtitulo?: boolean } = {},
) {
  const fonte = opcoes.fonte ?? "Arial, sans-serif";
  const larguraEmblema = desenharEmblema(ctx, x, y, altura);
  // O logo oficial já traz "Defesa Civil Amazonas": o texto ao lado só identifica o centro.
  const oficial = Boolean(logo && logo.naturalWidth > 0);
  const titulo = oficial ? "CEMOA" : MARCA_NOME;
  const subtitulo = oficial ? "Centro de Monitoramento e Alerta" : MARCA_SUB;
  const tx = x + larguraEmblema + altura * 0.28;
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const mostrarSub = opcoes.subtitulo !== false;
  const tamTitulo = Math.round(altura * (mostrarSub ? 0.3 : 0.38));
  ctx.fillStyle = opcoes.corTitulo ?? "#ffffff";
  ctx.font = `900 ${tamTitulo}px ${fonte}`;
  const baseTitulo = mostrarSub ? y + altura * 0.46 : y + altura * 0.6;
  ctx.fillText(titulo, tx, baseTitulo);
  let largura = ctx.measureText(titulo).width;
  if (mostrarSub) {
    const tamSub = Math.round(altura * 0.22);
    ctx.fillStyle = opcoes.corSub ?? "#d5e2eb";
    ctx.font = `700 ${tamSub}px ${fonte}`;
    ctx.fillText(subtitulo, tx, y + altura * 0.78);
    largura = Math.max(largura, ctx.measureText(subtitulo).width);
  }
  ctx.restore();
  return larguraEmblema + altura * 0.28 + largura;
}
