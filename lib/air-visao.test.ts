import assert from "node:assert/strict";
import test from "node:test";
import { aplicarVisao24h, nivel24h, temDados24h } from "./air-visao.ts";
import { matchesAirFilter } from "./air-quality-display.ts";
import type { AirQualityMunicipio, AirQualityPayload, AirQualitySensor } from "./types.ts";

const sensor = (name: string, pm25: number, dia: number | null, qualidade: AirQualitySensor["qualidade"] = "ok"): AirQualitySensor =>
  ({ sensorIndex: 1, name, lat: 0, lon: 0, pm25, pm25Hour: null, pm25Day: dia, pm25Cf1: null, pm25Atm: null, temperatureC: null, lastSeen: 0, municipioId: "1", municipioNome: "A", kmSede: 0, anomalous: false, indoor: false, network: "OUTRO", qualidade }) as AirQualitySensor;

function payload(sensors: AirQualitySensor[]): AirQualityPayload {
  const rec = { id: "1", nome: "A", bacia: "x", pm25: 80, pm25Hour: null, pm25Day: null, pm25Cf1: null, pm25Atm: null, level: "MUITO_RUIM", sensors, observedAt: 0 } as AirQualityMunicipio;
  return { generatedAt: 0, source: "SELVA", cache: "MISS", error: null, coverage: { municipiosCemoa: 62, sensores: sensors.length, comSensor: 1, comLeitura: 1, anomolos: 0, semaDcam: 0, ueaEducair: 0, atencao: 1, ruim: 1, pessima: 0, pico: { nome: "A", pm25: 80 } }, byId: { "1": rec }, byNome: { A: rec }, sensors } as AirQualityPayload;
}

test("faixas de 24 h: 15, 50, 75 e 125", () => {
  assert.equal(nivel24h(15), "BOA");
  assert.equal(nivel24h(15.1), "MODERADO");
  assert.equal(nivel24h(75), "RUIM");
  assert.equal(nivel24h(125.1), "PESSIMA");
});

test("visão de 24 h troca pm25 e faixa pela média dos sensores bons e refaz os totais", () => {
  const p = payload([sensor("a", 80, 20), sensor("b", 90, 30), sensor("c", 300, 500, "reprovado")]);
  assert.equal(temDados24h(p), true);
  const v = aplicarVisao24h(p);
  assert.equal(v.visao, "24h");
  assert.equal(v.byId["1"]!.pm25, 25);
  assert.equal(v.byId["1"]!.level, "MODERADO");
  assert.equal(v.byNome["A"], v.byId["1"]);
  assert.equal(v.byId["1"]!.sensors.length, 3);
  assert.equal(v.sensors.length, 2);
  assert.equal(v.coverage.ruim, 0);
  assert.equal(v.coverage.atencao, 1);
  assert.deepEqual(v.coverage.pico, { nome: "A", pm25: 25 });
  // o original não é alterado
  assert.equal(p.byId["1"]!.pm25, 80);
});

test("município sem média de 24 h confiável fica sem leitura; sem 24 h não há visão", () => {
  const v = aplicarVisao24h(payload([sensor("c", 80, 90, "reprovado")]));
  assert.equal(v.byId["1"]!.pm25, null);
  assert.equal(v.coverage.comLeitura, 0);
  assert.equal(temDados24h(payload([sensor("a", 80, null)])), false);
});

test("filtro por faixa usa o nível do município", () => {
  const v = aplicarVisao24h(payload([sensor("a", 80, 20)])).byId["1"]!;
  assert.equal(matchesAirFilter(v, "ATENCAO"), true);
  assert.equal(matchesAirFilter(v, "RUIM"), false);
});

import { duasClassificacoes } from "./air-analise.ts";

test("duas classificações: pior sensor agora (faixas do tempo real) e média de 24 h dos operantes", () => {
  const s = (name: string, pm25: number, dia: number | null, qualidade: "ok" | "reprovado" = "ok") => ({ name, pm25, pm25Day: dia, anomalous: false, qualidade });
  const d = duasClassificacoes([s("a", 80, 20), s("b", 160, 30), s("c", 300, 400, "reprovado")]);
  assert.equal(d.agora?.nivel, "PESSIMA"); // o pior sensor agora é o c (300), como na classificação oficial
  assert.equal(d.dia?.valor, 25);
  assert.equal(d.dia?.nivel, "MODERADO");
  assert.equal(duasClassificacoes([s("a", 10, null)]).dia, null);
});
