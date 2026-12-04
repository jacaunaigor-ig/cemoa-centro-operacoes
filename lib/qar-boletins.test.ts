import assert from "node:assert/strict";
import test from "node:test";
import { boletimSemanal, informeDiario, textoBoletim } from "./qar-boletins.ts";

const dias = (vals: number[]) => vals.map((m, i) => ({ d: `2026-10-${String(10 + i).padStart(2, "0")}`, m, max: null }));
const h = { nome: "Teste", resolucao: "diaria" as const, diario: dias([10, 20, 60, 80, 130, 14, 90, 100]) };

test("informe diário: classificação, comparação com o dia anterior e limite da OMS", () => {
  const i = informeDiario(h)!;
  assert.equal(i.data, "2026-10-17");
  assert.equal(i.media, 100);
  assert.equal(i.faixa, "Muito Ruim");
  assert.equal(i.anterior?.delta, 10);
  assert.ok(i.acimaOms);
  assert.match(i.atencao, /6,7 vez/);
  assert.equal(informeDiario({ ...h, diario: [] }), null);
});

test("boletim semanal usa os 7 últimos dias", () => {
  const b = boletimSemanal(h)!;
  assert.equal(b.dias.length, 7);
  assert.equal(b.minima.v, 14);
  assert.equal(b.maxima.v, 130);
  assert.equal(b.diasAcimaOms, 6);
  assert.match(b.resumo, /6 de 7 dias/);
  assert.match(textoBoletim("semanal", h), /Recomendações/);
});
