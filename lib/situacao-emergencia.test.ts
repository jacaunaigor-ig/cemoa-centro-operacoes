import assert from "node:assert/strict";
import test from "node:test";
import { cenarioComEmergencia, separarPorSituacao, situacaoOficial } from "./situacao-emergencia.ts";

test("estiagem: Alerta do painel vira risco alto e o resto é emergência", () => {
  assert.equal(situacaoOficial("SÃO SEBASTIÃO DO UATUMÃ"), "RISCO_ALTO");
  assert.equal(situacaoOficial("Manaus", "estiagem"), "RISCO_ALTO");
  assert.equal(situacaoOficial("Coari (Itapéua)", "estiagem"), "EMERGENCIA");
});

test("inundação sem decretos: ninguém em emergência e a aba não mostra o botão", () => {
  assert.equal(cenarioComEmergencia("estiagem"), true);
  assert.equal(cenarioComEmergencia("inundacao"), false);
  assert.equal(situacaoOficial("Coari", "inundacao"), null);
});

test("separa e ordena por nome", () => {
  const r = separarPorSituacao([{ municipio: "Tabatinga" }, { municipio: "Borba" }, { municipio: "Beruri" }]);
  assert.deepEqual(r.RISCO_ALTO.map((e) => e.municipio), ["Beruri", "Tabatinga"]);
  assert.deepEqual(r.EMERGENCIA.map((e) => e.municipio), ["Borba"]);
  assert.equal(r.RISCO_BAIXO.length, 0);
});
