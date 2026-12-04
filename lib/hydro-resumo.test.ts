import assert from "node:assert/strict";
import test from "node:test";
import { boletimCsv, contarTendencia } from "./hydro-resumo.ts";
import type { HydroStation } from "./types.ts";

const base = { calha: "Solimões", bacia: "x", rio: "R", estacao: "E", fonte: "ANA", cota: 12.5, variacao: -3, semLeitura: false } as const;
const est = (municipio: string, tendencia: string, extra: Record<string, unknown> = {}) =>
  ({ ...base, municipio, tendencia, ...extra }) as unknown as HydroStation;

test("conta subindo e baixando, ignorando sem leitura", () => {
  const r = contarTendencia([est("A", "SUBINDO"), est("B", "VAZANTE"), est("C", "BAIXANDO"), est("D", "PARADO"), est("E", "SUBINDO", { semLeitura: true })] as never);
  assert.deepEqual(r, { subindo: 1, baixando: 2 });
});

test("CSV ordena pelo pior status e escapa separadores", () => {
  const lista = [est("Beruri", "PARADO"), est("Anori; AM", "SUBINDO")];
  const csv = boletimCsv(lista, "vazante", (s) => (s.municipio.startsWith("Anori") ? "SEVERO" : "NORMAL"));
  const linhas = csv.replace("\uFEFF", "").split("\n");
  assert.ok(linhas[1].startsWith('"Anori; AM";'));
  assert.ok(linhas[1].includes(";Severo;"));
  assert.ok(linhas[1].includes(";12,5;-3;"));
});
