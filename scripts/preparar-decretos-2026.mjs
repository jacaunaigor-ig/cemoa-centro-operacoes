// Junta o COP (decreto municipal e validade) com os decretos reconhecidos (estadual/federal) em data/decretos-2026.json.
// Uso: node scripts/preparar-decretos-2026.mjs <pasta com desastres-cop-2026.json e decretos-reconhecidos-2026.json>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const pasta = process.argv[2];
if (!pasta) throw new Error("Informe a pasta dos arquivos de origem.");
const cop = JSON.parse(readFileSync(join(pasta, "desastres-cop-2026.json"), "utf8"));
const rec = JSON.parse(readFileSync(join(pasta, "decretos-reconhecidos-2026.json"), "utf8"));

const eventoDe = (cobrade) => {
  const c = cobrade.toUpperCase();
  if (c.startsWith("ESTIAGEM")) return "Estiagem";
  if (c.startsWith("INUNDA")) return "Inundação";
  if (c.includes("EROS")) return "Erosão";
  if (c.includes("DESLIZ")) return "Mov. Massa";
  if (c.includes("INC") && c.includes("FLOREST")) return "Incêndio/QAr";
  if (c.includes("CHUVAS") || c.includes("ALAGAMENTO") || c.includes("VENDAVAL")) return "Chuvas";
  return "Outros";
};

const chaveRec = new Map(rec.decretosReconhecidos.map((r) => [`${r.codigoIbge}|${r.cobrade}|${r.dataDecMunicipal}`, r]));
const ocorrencias = cop.ocorrencias.map((o) => {
  const r = chaveRec.get(`${o.codigoIbge}|${o.cobrade}|${o.decretoMunicipal.dataPublicacao}`);
  return {
    codigoIbge: o.codigoIbge,
    municipio: o.municipio,
    evento: r?.eventoCemoa ?? eventoDe(o.cobrade),
    cobrade: o.cobrade,
    dataDesastre: o.dataDesastre,
    decretoMunicipal: {
      numero: o.decretoMunicipal.numero,
      dataPublicacao: o.decretoMunicipal.dataPublicacao,
      validoAte: o.decretoMunicipal.validoAte,
    },
    // Reconhecimento: só o que consta na lista de decretos reconhecidos. Sem par ali = sem reconhecimento.
    reconhecimento: r
      ? {
          esfera: r.esferaReconhecimento,
          estadual: r.estadual.reconhecido,
          federal: r.federal.reconhecido,
        }
      : { esfera: "SEM RECONHECIMENTO", estadual: false, federal: false },
    afetadosDH: o.afetadosDH,
  };
});

writeFileSync(
  "data/decretos-2026.json",
  JSON.stringify(
    {
      fonte: rec.fonte,
      dataReferencia: rec.dataReferencia,
      resumoPorEsfera: rec.resumoPorEsfera,
      total: ocorrencias.length,
      ocorrencias,
    },
    null,
    1,
  ),
);
console.log("ocorrências:", ocorrencias.length, "reconhecidas:", ocorrencias.filter((o) => o.reconhecimento.estadual || o.reconhecimento.federal).length);
