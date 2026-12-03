import assert from "node:assert/strict";
import test from "node:test";
import { analisarCalor, municipiosEmCalor, textoAlertaCalor } from "./onda-calor";

const dia = (data: string, tempMax: number | null) => ({
  data,
  rotulo: data,
  chuvaP50: 0,
  chuvaP90: 0,
  prob: 0,
  tempMax,
  tempMin: 24,
  categoria: "",
  periodo: "",
  consenso: "",
  consensoNivel: 0,
});

test("3 dias seguidos acima do limiar viram candidato", () => {
  const r = analisarCalor({ id: "1", nome: "A", dias: [dia("2026-12-02", 34), dia("2026-12-03", 35), dia("2026-12-04", 36), dia("2026-12-05", 30)] });
  assert.equal(r.candidato, true);
  assert.equal(r.sequencia.length, 3);
  assert.equal(r.intenso, true);
});

test("dia frio no meio quebra a sequência", () => {
  const r = analisarCalor({ id: "1", nome: "A", dias: [dia("2026-12-02", 35), dia("2026-12-03", 30), dia("2026-12-04", 35), dia("2026-12-05", 35)] });
  assert.equal(r.candidato, false);
  assert.equal(r.sequencia.length, 2);
});

test("lista ordena candidatos primeiro e gera texto", () => {
  const a = { id: "1", nome: "Beta", dias: [dia("2026-12-02", 34), dia("2026-12-03", 34)] };
  const b = { id: "2", nome: "Alfa", dias: [dia("2026-12-02", 34), dia("2026-12-03", 34), dia("2026-12-04", 34)] };
  const lista = municipiosEmCalor([a, b]);
  assert.equal(lista[0]!.nome, "Alfa");
  assert.match(textoAlertaCalor(lista), /Alfa: 3 dias seguidos/);
  assert.doesNotMatch(textoAlertaCalor(lista), /Beta/);
});
