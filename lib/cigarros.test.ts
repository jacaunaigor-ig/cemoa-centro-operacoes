import assert from "node:assert/strict";
import test from "node:test";
import { baseEquivalencia, equivalenciaCigarros, textoAlertaCigarros } from "./cigarros.ts";

test("22 µg/m³ = 1 cigarro ativo; 10 µg/m³ = 5,5 passivos", () => {
  assert.equal(equivalenciaCigarros(22)?.ativos, 1);
  assert.equal(equivalenciaCigarros(10)?.passivos, 5.5);
  assert.equal(equivalenciaCigarros(154.7)?.ativos, 7);
  assert.equal(equivalenciaCigarros(154.7)?.passivos, 85.1);
  assert.equal(equivalenciaCigarros(0)?.ativos, 0);
});

test("sem leitura válida não há equivalência", () => {
  for (const v of [null, undefined, NaN, -1]) assert.equal(equivalenciaCigarros(v), null);
});

test("usa a média de 24 h quando existe, senão projeta a leitura atual", () => {
  assert.deepEqual(baseEquivalencia({ pm25: 50, pm25Day: 30 }), { valor: 30, media24h: true });
  assert.deepEqual(baseEquivalencia({ pm25: 50, pm25Day: null }), { valor: 50, media24h: false });
  assert.equal(baseEquivalencia({ pm25: null, pm25Day: null }), null);
});

test("texto cita estudos, base e ressalva", () => {
  const t = textoAlertaCigarros("Parintins", 44, false)!;
  assert.match(t, /Berkeley Earth \(2015\)/);
  assert.match(t, /Utrecht \(2016\)/);
  assert.match(t, /mantida por 24 h/);
  assert.match(t, /não equivalência química literal/);
});
