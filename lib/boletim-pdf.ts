export type PaginaJpeg = {
  bytes: Uint8Array;
  largura: number;
  altura: number;
};

const LARGURA_PT = 595.28;
const ALTURA_PT = 841.89;
const RODAPE_PT = 22;

function textoPdf(valor: string) {
  return valor.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function ascii(valor: string) {
  return new TextEncoder().encode(valor);
}

/** Junta as fatias JPEG do boletim em um PDF A4, uma página por fatia. */
export function pdfDeJpegs(paginas: PaginaJpeg[], rodape: string) {
  const n = Math.max(paginas.length, 1);
  const objetos = new Map<number, Uint8Array>();

  const kids = paginas.map((_, indice) => `${3 + indice * 3} 0 R`).join(" ");
  objetos.set(1, ascii("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"));
  objetos.set(2, ascii(`2 0 obj\n<< /Type /Pages /Count ${n} /Kids [${kids}] >>\nendobj\n`));

  paginas.forEach((pagina, indice) => {
    const paginaId = 3 + indice * 3;
    const conteudoId = paginaId + 1;
    const imagemId = paginaId + 2;
    const reserva = rodape ? RODAPE_PT : 0;
    const alturaImagem = Math.min(ALTURA_PT - reserva, LARGURA_PT * (pagina.altura / Math.max(pagina.largura, 1)));
    const y = ALTURA_PT - reserva - alturaImagem;
    const conteudo = [
      "q",
      `${LARGURA_PT} 0 0 ${alturaImagem.toFixed(2)} 0 ${y.toFixed(2)} cm`,
      "/Im0 Do",
      "Q",
      ...(rodape
        ? ["BT", "/F1 8 Tf", "0.35 0.4 0.48 rg", `36 10 Td (${textoPdf(`${rodape}  ·  ${indice + 1}/${n}`)}) Tj`, "ET"]
        : []),
    ].join("\n");
    const fluxo = ascii(conteudo);
    objetos.set(
      paginaId,
      ascii(
        `${paginaId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${LARGURA_PT} ${ALTURA_PT}] /Contents ${conteudoId} 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> /XObject << /Im0 ${imagemId} 0 R >> >> >>\nendobj\n`,
      ),
    );
    objetos.set(
      conteudoId,
      ascii(`${conteudoId} 0 obj\n<< /Length ${fluxo.length} >>\nstream\n${conteudo}\nendstream\nendobj\n`),
    );
    const cabeca = ascii(
      `${imagemId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pagina.largura} /Height ${pagina.altura} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pagina.bytes.length} >>\nstream\n`,
    );
    const cauda = ascii("\nendstream\nendobj\n");
    const imagem = new Uint8Array(cabeca.length + pagina.bytes.length + cauda.length);
    imagem.set(cabeca, 0);
    imagem.set(pagina.bytes, cabeca.length);
    imagem.set(cauda, cabeca.length + pagina.bytes.length);
    objetos.set(imagemId, imagem);
  });

  const maiorId = 2 + n * 3;
  const partes: Uint8Array[] = [ascii("%PDF-1.4\n")];
  let cursor = partes[0].length;
  const offsets = new Array<number>(maiorId + 1).fill(0);
  for (let id = 1; id <= maiorId; id += 1) {
    const corpo = objetos.get(id);
    if (!corpo) continue;
    offsets[id] = cursor;
    partes.push(corpo);
    cursor += corpo.length;
  }
  const xrefEm = cursor;
  let xref = `xref\n0 ${maiorId + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= maiorId; id += 1) {
    xref += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${maiorId + 1} /Root 1 0 R >>\nstartxref\n${xrefEm}\n%%EOF\n`;
  partes.push(ascii(xref));
  const total = partes.reduce((soma, parte) => soma + parte.length, 0);
  const pdf = new Uint8Array(total);
  let posicao = 0;
  for (const parte of partes) {
    pdf.set(parte, posicao);
    posicao += parte.length;
  }
  return pdf;
}
