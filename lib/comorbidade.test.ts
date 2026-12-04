import assert from "node:assert/strict";
import test from "node:test";
import { comorbidadeDo } from "./comorbidade.ts";
import { IVS_QAR_MUNICIPIOS } from "./metodologia.ts";

test("Manaus tem comorbidade com pessoas estimadas", () => {
  const m = comorbidadeDo("1302603");
  assert.ok(m);
  assert.equal(m.prev1MaisPct, 32.07);
  assert.ok((m.pessoas1Mais ?? 0) > 600_000);
});

test("municípios de confiabilidade baixa também retornam dados", () => {
  const baixos = Object.entries(IVS_QAR_MUNICIPIOS).filter(([, v]) => v.confiabilidade === "Baixa");
  assert.ok(baixos.length >= 1);
  for (const [codigo] of baixos) {
    const c = comorbidadeDo(codigo);
    assert.ok(c && c.baixaConfiabilidade);
    assert.ok(c.prev1MaisPct > 0);
  }
  assert.equal(comorbidadeDo("0000000"), null);
});

test("posição no ranking: Manaus lidera em pessoas e as posições são válidas", () => {
  const m = comorbidadeDo("1302603");
  assert.ok(m);
  assert.equal(m.posicaoPessoas, 1);
  assert.equal(m.totalMunicipios, 62);
  assert.ok(m.posicaoIvs >= 1 && m.posicaoIvs <= 62);
});
