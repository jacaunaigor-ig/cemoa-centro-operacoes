import assert from "node:assert/strict";
import test from "node:test";
import { alertaEstiagemOficial, aplicarInundacaoBaixa, aplicarSituacaoOficial, cenarioComEmergencia, separarPorSituacao, situacaoOficial } from "./situacao-emergencia.ts";
import type { HydroStation } from "./types.ts";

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

test("Gestão de Risco: emergência só pesa como Severo com decreto de estiagem reconhecido", () => {
  // Benjamin Constant (1300607): decreto de estiagem reconhecido nas duas esferas. Coari (1301209): sem decreto/data.
  const com = alertaEstiagemOficial("Benjamin Constant", "1300607");
  assert.equal(com.situacao, "EMERGENCIA");
  assert.equal(com.decreto, true);
  assert.equal(com.alerta, "Severo");
  const sem = alertaEstiagemOficial("Coari", "1301209");
  assert.equal(sem.decreto, false);
  assert.equal(sem.alerta, "Alto");
  assert.equal(alertaEstiagemOficial("Manaus", "1302603").alerta, "Alto");
});

test("emergência é marcação à parte: o risco da estação não muda; as demais faixas viram risco", () => {
  const base = { id: "1300607", municipio: "Benjamin Constant", statusVazante: "MODERADO", statusEnchente: "NORMAL" } as unknown as HydroStation;
  const emerg = aplicarSituacaoOficial(base);
  assert.equal(emerg.statusVazante, "MODERADO");
  assert.deepEqual(emerg.emergenciaEstiagem, { decreto: true, municipal: true });
  const sem = aplicarSituacaoOficial({ ...base, id: "1301209", municipio: "Coari" });
  assert.deepEqual(sem.emergenciaEstiagem, { decreto: false, municipal: true });
  const alerta = aplicarSituacaoOficial({ ...base, municipio: "Beruri", statusVazante: "NORMAL" });
  assert.equal(alerta.statusVazante, "ALTO");
  assert.equal(alerta.emergenciaEstiagem, undefined);
});

test("inundação: todos os municípios em risco baixo, mesmo com edição do operador", () => {
  const est = { id: "1", municipio: "Manaus", statusVazante: "ALTO", statusEnchente: "SEVERO", editadoPorOperador: true } as unknown as HydroStation;
  const r = aplicarInundacaoBaixa(est);
  assert.equal(r.statusEnchente, "NORMAL");
  assert.equal(r.statusVazante, "ALTO");
});
