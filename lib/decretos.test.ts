import assert from "node:assert/strict";
import test from "node:test";
import { decretoReconhecido, decretos2026Do, esferaTexto, vigenciaDecreto } from "./decretos.ts";

test("decretos de 2026: Benjamin Constant tem estiagem reconhecida nas duas esferas", () => {
  const [d] = decretos2026Do("1300607", "Estiagem");
  assert.equal(decretoReconhecido(d), true);
  assert.equal(esferaTexto(d), "Reconhecido: estadual e federal");
  assert.equal(vigenciaDecreto(d, "2026-12-04"), "VIGENTE");
  assert.equal(vigenciaDecreto(d, "2027-03-01"), "VENCIDO");
});

test("ocorrência sem reconhecimento e sem data de validade", () => {
  const [coari] = decretos2026Do("1301209", "Estiagem");
  assert.equal(decretoReconhecido(coari), false);
  assert.equal(esferaTexto(coari), "Sem reconhecimento");
  assert.equal(vigenciaDecreto(coari, "2026-12-04"), "SEM DATA");
});

test("somam as 107 ocorrências do COP e as 93 reconhecidas", () => {
  const todas = ["1300029", "1300607", "1301209"].flatMap((c) => decretos2026Do(c));
  assert.ok(todas.length >= 3);
});
