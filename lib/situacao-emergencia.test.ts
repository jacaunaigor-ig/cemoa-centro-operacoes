import assert from "node:assert/strict";
import test from "node:test";
import { separarPorSituacao, situacaoOficial } from "./situacao-emergencia.ts";

test("Alerta do painel vira Risco alto e o resto é Emergência", () => {
  assert.equal(situacaoOficial("SÃO SEBASTIÃO DO UATUMÃ"), "RISCO_ALTO");
  assert.equal(situacaoOficial("Manaus"), "RISCO_ALTO");
  assert.equal(situacaoOficial("Coari (Itapéua)"), "EMERGENCIA");
});

test("separa e ordena por nome", () => {
  const r = separarPorSituacao([{ municipio: "Tabatinga" }, { municipio: "Borba" }, { municipio: "Beruri" }]);
  assert.deepEqual(r.riscoAlto.map((e) => e.municipio), ["Beruri", "Tabatinga"]);
  assert.deepEqual(r.emergencia.map((e) => e.municipio), ["Borba"]);
});
