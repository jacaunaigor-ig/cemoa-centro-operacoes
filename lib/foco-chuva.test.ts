import assert from "node:assert/strict";
import test from "node:test";
import { focoMudou, focosDeChuva, MANAUS_ID } from "./foco-chuva.ts";
import type { RainfallMunicipio, RainfallPayload } from "./types.ts";

function rec(id: string, nome: string, mm24h: number): RainfallMunicipio {
  return { id, nome, codigoIbge: id, bacia: "x", ultimoMm: 0, observedAt: 1, estacoes: [], mm1h: 0, mm6h: null, mm24h, mm72h: null, mm96h: null };
}
function payload(rows: RainfallMunicipio[]): RainfallPayload {
  return {
    generatedAt: 1, source: "t", cache: "MISS", error: null,
    coverage: { municipiosCemoa: 62, comEstacao: 0, comLeitura: 0, comAcumulado24h: 0, comChuva: 0, intenso1h: 0, estacoes: 0, semEstacao: [] },
    byId: Object.fromEntries(rows.map((r) => [r.id, r])),
  } as unknown as RainfallPayload;
}
const alvos = [
  { id: MANAUS_ID, nome: "Manaus", lat: -3.1, lon: -60 },
  { id: "1304203", nome: "Rio Preto da Eva", lat: -2.7, lon: -59.7 },
  { id: "1301852", nome: "Iranduba", lat: -3.3, lon: -60.2 },
];

test("sem chuva intensa não há foco", () => {
  assert.deepEqual(focosDeChuva(payload([rec(MANAUS_ID, "Manaus", 2)]), alvos), []);
});

test("em empate de nível o IRG maior vem primeiro", () => {
  const p = payload([rec("1301852", "Iranduba", 120), rec("1304203", "Rio Preto da Eva", 120)]);
  const focos = focosDeChuva(p, alvos, { "1304203": 20, "1301852": 10 });
  assert.equal(focos[0].id, "1304203");
  assert.ok(focos.length === 2);
});

test("detecta foco novo ou agravado", () => {
  const p = payload([rec(MANAUS_ID, "Manaus", 120)]);
  const a = focosDeChuva(p, alvos);
  assert.equal(focoMudou([], a), true);
  assert.equal(focoMudou(a, a), false);
});
