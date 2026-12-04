import assert from "node:assert/strict";
import test from "node:test";
import { analisarMunicipio, analisarPorZona } from "./air-analise.ts";
import { avaliarSensor } from "./sensor-qualidade.ts";

const bom = { channelState: 3, channelFlags: 0, channelFlagsManual: 0, confidence: 100, a: 10, b: 11, idadeMs: 60_000 };

test("sensor normal passa; sem campos de qualidade fica 'sem-dados'", () => {
  assert.equal(avaliarSensor(bom).status, "ok");
  assert.equal(avaliarSensor({}).status, "sem-dados");
});

test("canal rebaixado ou confiança baixa é atenção; dois canais, manual ou velho reprova", () => {
  assert.equal(avaliarSensor({ ...bom, channelFlags: 1 }).status, "atencao");
  assert.equal(avaliarSensor({ ...bom, confidence: 40 }).status, "atencao");
  assert.equal(avaliarSensor({ ...bom, channelFlags: 3 }).status, "reprovado");
  assert.equal(avaliarSensor({ ...bom, channelFlagsManual: 1 }).status, "reprovado");
  assert.equal(avaliarSensor({ ...bom, channelState: 1 }).status, "reprovado");
  assert.equal(avaliarSensor({ ...bom, idadeMs: 3 * 3600_000 }).status, "reprovado");
});

test("A/B: diferença pequena em valor baixo não reprova; grande e relativa reprova", () => {
  assert.equal(avaliarSensor({ ...bom, a: 1, b: 4 }).status, "ok");
  assert.equal(avaliarSensor({ ...bom, a: 0, b: 40 }).status, "reprovado");
  assert.equal(avaliarSensor({ ...bom, a: 30, b: 45 }).status, "atencao");
  assert.equal(avaliarSensor({ ...bom, a: 30, b: 45 }).divergenciaAbs, 15);
});

test("análise usa só sensores bons; cai para 'atenção' se não houver; ignora reprovados", () => {
  const s = (name: string, q: "ok" | "atencao" | "reprovado", dia: number, extra = {}) => ({ name, anomalous: false, pm25Day: dia, pm25Hour6: dia, pm25Week: dia / 2, qualidade: q, ...extra });
  const a = analisarMunicipio([s("A", "ok", 30), s("B", "ok", 50), s("C", "reprovado", 400), s("D", "atencao", 90)]);
  assert.equal(a.base, "ok");
  assert.equal(a.usados, 2);
  assert.equal(a.media24h, 40);
  assert.equal(a.reprovados, 1);
  assert.equal(a.pior24h?.name, "B");
  assert.equal(a.razaoSemana, 2);
  assert.equal(a.faixa24h, "Moderada");
  const b = analisarMunicipio([s("D", "atencao", 90), s("C", "reprovado", 400)]);
  assert.equal(b.base, "atencao");
  assert.equal(b.media24h, 90);
  assert.equal(analisarMunicipio([s("C", "reprovado", 400)]).base, "nenhuma");
});

test("tendência compara 6 h com 24 h", () => {
  const base = { name: "A", anomalous: false, qualidade: "ok" as const, pm25Day: 20 };
  assert.equal(analisarMunicipio([{ ...base, pm25Hour6: 30 }]).tendencia, "subindo");
  assert.equal(analisarMunicipio([{ ...base, pm25Hour6: 10 }]).tendencia, "caindo");
  assert.equal(analisarMunicipio([{ ...base, pm25Hour6: 21 }]).tendencia, "estavel");
});

test("por zona agrupa sensores bons e ordena do pior para o melhor", () => {
  const z = (name: string, zona: string | null, dia: number, q: "ok" | "reprovado" = "ok") => ({ name, anomalous: false, pm25Day: dia, qualidade: q, zona, bairro: "X" });
  const r = analisarPorZona([z("a", "Sul", 10), z("b", "Sul", 20), z("c", "Leste", 60), z("d", "Norte", 90, "reprovado"), z("e", null, 99)]);
  assert.deepEqual(r.map((l) => l.zona), ["Leste", "Sul"]);
  assert.equal(r[1]!.media24h, 15);
  assert.equal(r[1]!.sensores, 2);
});

import { dataBr, percentilNoHistorico, qarHistoricoDo, tendenciaHistorica } from "./qar-historico.ts";

test("histórico: Manaus tem 4 sensores, posições e estatísticas coerentes", () => {
  const m = qarHistoricoDo("1302603");
  assert.ok(m);
  assert.equal(m.resolucao, "diaria");
  assert.ok(m.porSensor && m.porSensor.length === 4);
  assert.ok(m.porSensor.filter((s) => s.zona).length >= 3);
  assert.equal(m.estatisticas.diasAcimaOms, m.diario.filter((d) => d.m > 15).length);
  assert.equal(qarHistoricoDo("0000000"), null);
});

test("percentil, tendência e data", () => {
  const diario = [10, 20, 30, 40].map((m, i) => ({ d: `2026-01-0${i + 1}`, m, max: null }));
  assert.equal(percentilNoHistorico(diario, 30), 75);
  assert.equal(percentilNoHistorico([], 30), null);
  assert.equal(dataBr("2026-10-05"), "05/10/2026");
  const e = { ultimos7: 30, anteriores7: 20 } as never;
  assert.equal(tendenciaHistorica(e), "subindo");
});
