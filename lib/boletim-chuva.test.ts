import assert from "node:assert/strict";
import test from "node:test";
import { confiancaDe, consensoDaRodada, destaquesChuva, filaEmissao, indicativoChuva, montarBoletim, type LinhaBoletim } from "./boletim-chuva.ts";
import { alinharHorizonte, codigoOficialIbge } from "./cemoa-previsao.ts";

function linha(parcial: Partial<LinhaBoletim> & Pick<LinhaBoletim, "nome">): LinhaBoletim {
  return {
    id: "1300000",
    bacia: "Solimões",
    p50: 8,
    p90: 12,
    prob: 40,
    tempMax: 33,
    tempMin: 23,
    categoria: "Chuva provável",
    periodo: "À tarde",
    ...parcial,
  };
}

test("mostra o mais provável e o extremo, com confiança pela chance", () => {
  const alto = indicativoChuva({ id: "1", nome: "Alvarães", precip24hMm: 90, chuvaP90: 140, prob24h: 80 });
  assert.equal(alto?.nivel, "ALTO");
  assert.equal(alto?.cenario, "provavel");
  assert.equal(alto?.confianca, "alta");
  assert.match(alto?.texto ?? "", /Acumulado máximo 140 mm/);
  assert.equal(indicativoChuva({ id: "1", nome: "Codajás", precip24hMm: 60, chuvaP90: 120, prob24h: 70 })?.nivel, "MODERADO");
  assert.equal(indicativoChuva({ id: "1302603", nome: "Manaus", precip24hMm: 32, chuvaP90: 80, prob24h: 95 })?.nivel, "SEVERO");
  const soExtremo = indicativoChuva({ id: "1", nome: "Careiro", precip24hMm: 20, chuvaP90: 90, prob24h: 55 });
  assert.equal(soExtremo?.nivel, "ALTO");
  assert.equal(soExtremo?.grauChuva, "ALTO");
  assert.equal(soExtremo?.cenario, "extremo");
  assert.equal(soExtremo?.vulnerabilidade.mapeada, false);
  assert.equal(soExtremo?.confianca, "moderada");
  const figueiredo = indicativoChuva({ id: "1303536", nome: "Presidente Figueiredo", precip24hMm: 20, chuvaP90: 90, prob24h: 80 });
  assert.equal(figueiredo?.grauChuva, "ALTO");
  assert.equal(figueiredo?.nivel, "SEVERO");
  assert.match(figueiredo?.texto ?? "", /11 setores · (1\.284|1284) pessoas/);
  const peloIvm = indicativoChuva({ id: "1300201", nome: "Atalaia do Norte", precip24hMm: 20, chuvaP90: 60, prob24h: 70 });
  assert.equal(peloIvm?.grauChuva, "MODERADO");
  assert.equal(peloIvm?.nivel, "ALTO");
  assert.match(peloIvm?.texto ?? "", /IVM muito alto/);
  const pelaDensidade = indicativoChuva({ id: "1300300", nome: "Autazes", precip24hMm: 20, chuvaP90: 60, prob24h: 70 });
  assert.equal(pelaDensidade?.nivel, "ALTO");
  assert.match(pelaDensidade?.texto ?? "", /densidade e pelo IVM/);
  assert.equal(indicativoChuva({ id: "1", nome: "Fonte Boa", precip24hMm: 7, chuvaP90: 20, prob24h: 30 }), null);
  assert.equal(confiancaDe(95).nivel, "alta");
  assert.equal(confiancaDe(20).nivel, "baixa");
});

test("a fila segue Severo, Alto e Moderado", () => {
  const fila = filaEmissao(
    destaquesChuva([
      linha({ nome: "Codajás", p50: 60, p90: 20 }),
      linha({ nome: "Alvarães", p50: 90, p90: 40 }),
      linha({ nome: "Manaus", id: "1302603", p50: 32, p90: 40 }),
    ]),
  );
  assert.deepEqual(
    fila.map((item) => item.nivel),
    ["SEVERO", "ALTO", "MODERADO"],
  );
});

test("o boletim do dia 18/11 usa a nomenclatura do painel", () => {
  const boletim = montarBoletim({
    dia: "2026-11-18",
    ciclo: "2026110300",
    modelo: "ECMWF ENS",
    emissao: "18/11/2026, 12:00",
    linhas: [
      linha({ nome: "Manaus", id: "1302603", bacia: "Rio Negro", p50: 32, p90: 67, prob: 95 }),
      linha({ nome: "Presidente Figueiredo", p50: 40, p90: 90, prob: 80 }),
    ],
  });
  assert.match(boletim.texto, /Válido para 18\/11\/2026/);
  assert.match(boletim.texto, /Severo — Manaus/);
  assert.match(boletim.texto, /Mais provável 40 mm em Presidente Figueiredo/);
  assert.match(boletim.texto, /Acumulado máximo 90 mm em Presidente Figueiredo/);
  assert.match(boletim.texto, /Pluviômetro: a medição vale só para hoje/);
  assert.match(boletim.texto, /Sem área mapeada: Presidente Figueiredo 90 mm/);
  assert.doesNotMatch(boletim.texto, /confiança|confiável/i);
  assert.match(boletim.panorama, /Modelo ECMWF/);
  assert.match(boletim.panorama, /1 já no mais provável/);
  assert.match(boletim.panorama, /1 no acumulado máximo, 0 com área mapeada/);
  assert.equal(boletim.polos.find((polo) => polo.nome === "Manaus")?.nivel, "SEVERO");
  assert.equal(boletim.modelos.join(","), "ECMWF");
  assert.equal(boletim.polos.find((polo) => polo.nome === "Manaus")?.p50, 32);
  assert.equal(boletim.maiores[0]?.nome, "Presidente Figueiredo");
  assert.equal(boletim.pico?.nome, "Presidente Figueiredo");
  assert.equal(boletim.extremo?.nome, "Presidente Figueiredo");
  assert.equal(boletim.graves.length, 2);
  assert.doesNotMatch(boletim.texto, /EMERGENCIA|Open-Meteo/);
});

test("dia abaixo do limiar mostra quem está mais perto", () => {
  const boletim = montarBoletim({
    dia: "2026-11-18",
    ciclo: "2026111815",
    modelo: "ECMWF + ICON",
    emissao: "18/11/2026, 15:00",
    linhas: [
      linha({ nome: "Eirunepé", p50: 7.8, p90: 23.3 }),
      linha({ nome: "Manaus", id: "1302603", p50: 3, p90: 8.1 }),
      linha({ nome: "Fonte Boa", p50: 0, p90: 0 }),
    ],
  });
  assert.equal(boletim.destaques.length, 0);
  assert.equal(boletim.proximos[0]?.nome, "Eirunepé");
  assert.equal(boletim.proximos[0]?.limiar, 50);
  assert.equal(boletim.proximos[0]?.falta, 26.7);
  assert.equal(boletim.proximos.find((item) => item.nome === "Manaus")?.limiar, 30);
  assert.equal(boletim.proximos.some((item) => item.nome === "Fonte Boa"), false);
  assert.match(boletim.texto, /Mais perto do primeiro grau/);
  assert.match(boletim.texto, /Eirunepé: 7,8 a 23,3 mm, faltam 26,7 para 50 mm/);
  assert.doesNotMatch(boletim.texto, /Todos os que entram pelo acumulado máximo têm área mapeada/);
});

test("o selo lista os modelos e o consenso só quando há mais de um", () => {
  assert.equal(consensoDaRodada("ECMWF ENS + IFS (Base Histórica)", "médio", 2).texto, "ECMWF");
  assert.equal(consensoDaRodada("ECMWF ENS/HRES + ICON (Consenso Combinado)", "alto", 3).texto, "ECMWF · ICON · alto");
  assert.equal(consensoDaRodada("ECMWF ENS/HRES + ICON (Consenso Combinado)", "médio", 2).texto, "ECMWF · ICON · médio");
  assert.equal(consensoDaRodada("ECMWF + ICON", "baixo", 1).texto, "ECMWF · ICON · baixo");
});

test("seis sedes da rodada histórica usam o código IBGE oficial", () => {
  assert.equal(codigoOficialIbge("1303900"), "1303809");
  assert.equal(codigoOficialIbge("1303801"), "1304005");
  assert.equal(codigoOficialIbge("1303603"), "1303601");
  assert.equal(codigoOficialIbge("1303702"), "1303700");
  assert.equal(codigoOficialIbge("1303959"), "1303908");
  assert.equal(codigoOficialIbge("1304007"), "1303957");
  assert.equal(codigoOficialIbge("1302603"), "1302603");
});

test("rodada anterior a hoje passa a valer a partir de 18/11/2026", () => {
  const horizonte = alinharHorizonte(
    [
      { data: "2026-11-03", rotulo: "TER", chuvaP50: 10, chuvaP90: 20, prob: 50, tempMax: 33, tempMin: 23, categoria: "", periodo: "", consenso: "", consensoNivel: 1 },
      { data: "2026-11-04", rotulo: "QUA", chuvaP50: 4, chuvaP90: 8, prob: 20, tempMax: 34, tempMin: 23, categoria: "", periodo: "", consenso: "", consensoNivel: 1 },
    ],
    "2026-11-18",
  );
  assert.equal(horizonte.ajustado, true);
  assert.equal(horizonte.dias[0]?.data, "2026-11-18");
  assert.equal(horizonte.dias[0]?.rotulo, "QUA");
  assert.equal(horizonte.dias[1]?.data, "2026-11-19");
  assert.equal(horizonte.dias[0]?.chuvaP50, 10);
});
