import assert from "node:assert/strict";
import test from "node:test";
import { concentracaoPopulacional, desviosDaTendencia, leituras, regressao, resumoPorCalha, type LinhaAnalise } from "./analise-risco.ts";

const l = (nome: string, o: Partial<LinhaAnalise>): LinhaAnalise => ({
  codigo: nome, nome, calha: "A", pop: 1000, ivm: 10, irg: 30, nivel: 3, prioridade: "P3", eventoCritico: "Estiagem", ...o,
});

test("regressão recupera reta exata", () => {
  const r = regressao([1, 2, 3, 4], [3, 5, 7, 9]);
  assert.ok(r);
  assert.ok(Math.abs(r.slope - 2) < 1e-9 && Math.abs(r.intercept - 1) < 1e-9 && Math.abs(r.r - 1) < 1e-9);
  assert.equal(regressao([1, 1, 1], [1, 2, 3]), null);
});

test("desvio positivo aponta ameaça acima do esperado", () => {
  const rows = [l("a", { ivm: 5, irg: 10 }), l("b", { ivm: 10, irg: 20 }), l("c", { ivm: 15, irg: 30 }), l("d", { ivm: 10, irg: 35 })];
  assert.equal(desviosDaTendencia(rows).itens[0].row.nome, "d");
});

test("concentração N4+ e resumo por calha", () => {
  const rows = [l("g", { pop: 900, nivel: 4, irg: 45 }), l("p", { pop: 100, nivel: 5, irg: 52, calha: "B" }), l("x", { nivel: 1, irg: 5 })];
  const c = concentracaoPopulacional(rows);
  assert.equal(c.total, 1000);
  assert.equal(c.paraMetade, 1);
  assert.equal(resumoPorCalha(rows)[0].calha, "B");
  assert.ok(leituras(rows).length >= 2);
});

test("saúde × risco: o maior número de pessoas aparece mesmo com risco baixo", async () => {
  const { exposicaoComorbidade } = await import("./analise-risco.ts");
  const q = (p1: number) => ({ ivs0a100: 50, pessoas1Mais: p1, pessoas2Mais: p1 / 3 });
  const rows = [l("Capital", { nivel: 1, irg: 19.9, ivsQar: q(600000) }), l("Interior", { nivel: 4, irg: 45, ivsQar: q(20000) })];
  const exp = exposicaoComorbidade(rows);
  assert.equal(exp.ranking[0].nome, "Capital");
  assert.equal(exp.lider?.nome, "Capital");
  assert.ok(exp.pct < 5 && exp.pctLider > 95);
});
