import assert from "node:assert/strict";
import { test } from "node:test";
import { cotaDoNivel, fetchAnaRainStation, parseCotaNearSeven } from "@/lib/ana-telemetria";
import { catalogStations } from "@/lib/hydrology";
import { mergeAlertsPreserveOperator } from "@/lib/live-state";
import { MUNICIPALITIES } from "@/lib/municipalities";
import { getOverrides, marcarNaoGravado, mergeOverrides, syncOverridesFromRemote } from "@/lib/overrides";
import { pedidoDesteComputador } from "@/lib/admins";
import { getRainfallPayload } from "@/lib/rainfall";
import type { AlertsPayload } from "@/lib/types";

const bloco = (nivel: string) =>
  `<DadosHidrometereologicos><CodEstacao>10100000</CodEstacao><DataHora>2026-10-08 07:00:00</DataHora><Nivel>${nivel}</Nivel></DadosHidrometereologicos>`;
const agora = Date.parse("2026-10-08T09:00:00-04:00");

test("campo Nivel vazio é sem leitura, não cota zero", () => {
  assert.equal(parseCotaNearSeven(bloco(""), agora), null);
  assert.equal(parseCotaNearSeven(bloco("  "), agora), null);
});

test("nível baixo ou negativo em centímetros não vira dezenas de metros", () => {
  const tabatinga = { cotas: [1.2, 1.0], minimaHistorica: { data: null, cota: -2.54 }, maximaHistorica: { data: null, cota: 13.8 } };
  assert.equal(cotaDoNivel(75, tabatinga), 0.75);
  assert.equal(cotaDoNivel(-86, tabatinga), -0.86);
  assert.equal(cotaDoNivel(245, tabatinga), 2.45);
});

test("lote em metros continua aceito quando cabe no histórico", () => {
  const manaus = { cotas: [12.3], minimaHistorica: { data: null, cota: 12.11 }, maximaHistorica: { data: null, cota: 30.02 } };
  assert.equal(cotaDoNivel(12.4, manaus), 12.4);
  assert.equal(cotaDoNivel(1240, manaus), 12.4);
});

test("sem leitura no dia do boletim não sobra variação antiga", () => {
  const velhas = catalogStations().filter((s) => s.cota == null);
  assert.ok(velhas.length > 0);
  assert.ok(velhas.every((s) => s.variacao == null && s.tendencia === "SL"));
});

test("acumulado de 1 h não soma a leitura de 60 minutos atrás", async () => {
  const https = (await import("node:https")).default;
  const { EventEmitter } = await import("node:events");
  const original = https.request;
  const now = Date.now();
  const quando = (min: number) => new Date(now - min * 60_000 - 4 * 3_600_000).toISOString().slice(0, 19).replace("T", " ");
  const xml = [5, 65].map((m) => `<DadosHidrometereologicos><DataHora>${quando(m)}</DataHora><Chuva>10</Chuva></DadosHidrometereologicos>`).join("");
  https.request = ((_opts: unknown, cb: (res: InstanceType<typeof EventEmitter>) => void) => {
    const req = Object.assign(new EventEmitter(), {
      end() {
        const res = new EventEmitter();
        cb(res);
        res.emit("data", Buffer.from(xml));
        res.emit("end");
      },
      destroy() {},
    });
    return req;
  }) as unknown as typeof https.request;
  try {
    const st = await fetchAnaRainStation("99999999", "teste", now);
    assert.equal(st?.mm1h, 10);
    assert.equal(st?.mm6h, 20);
  } finally {
    https.request = original;
  }
});

test("queda do CEMADEN mantém a última leitura e não inventa acumulado da ANA", async () => {
  const original = globalThis.fetch;
  const relogio = Date.now;
  let ok = true;
  globalThis.fetch = (async () =>
    ok
      ? new Response(JSON.stringify(MUNICIPALITIES.map((m, i) => ({ codibge: m.codigoIbge, idestacao: i, nomeestacao: "x", acc24hr: 80 }))))
      : new Response("", { status: 503 })) as typeof fetch;
  try {
    const antes = await getRainfallPayload();
    assert.equal(antes.coverage.comAcumulado24h, 62);
    ok = false;
    Date.now = () => relogio() + 3 * 60_000;
    const depois = await getRainfallPayload();
    assert.equal(depois.coverage.comAcumulado24h, 62);
    assert.equal(depois.generatedAt, antes.generatedAt);
    assert.match(depois.error ?? "", /última leitura/i);
    Date.now = () => relogio() + 7 * 3_600_000;
    const vencida = await getRainfallPayload();
    assert.equal(vencida.coverage.comAcumulado24h, 0);
  } finally {
    globalThis.fetch = original;
    Date.now = relogio;
  }
});

test("alerta removido no banco some daqui; o recém-emitido e o não gravado ficam", () => {
  const t0 = Date.now();
  syncOverridesFromRemote({ "CHUVA:a": { level: "ALTO", issuedAt: t0 }, "CHUVA:b": { level: "ALTO", issuedAt: t0 } }, t0);
  assert.deepEqual(Object.keys(getOverrides("CHUVA")).sort(), ["a", "b"]);
  syncOverridesFromRemote({}, t0 + 60_000);
  assert.deepEqual(getOverrides("CHUVA"), {});
  mergeOverrides("CHUVA", { c: "SEVERO" });
  syncOverridesFromRemote({}, Date.now());
  assert.deepEqual(getOverrides("CHUVA"), { c: "SEVERO" });
  marcarNaoGravado("CHUVA", ["c"]);
  syncOverridesFromRemote({}, Date.now() + 3_600_000);
  assert.deepEqual(getOverrides("CHUVA"), { c: "SEVERO" });
});

test("tela aberta solta o alerta cancelado por outro operador quando há banco", () => {
  const base = { id: "x", nome: "X", bacia: "", lon: 0, lat: 0, expiresAt: null };
  const prev = { tipo: "CHUVA", alerts: [], municipios: [{ ...base, risco: "ALTO", fonte: "admin", issuedAt: 1000, classifiedAt: 1000 }] };
  const next = { tipo: "CHUVA", generatedAt: 100_000, alerts: [], municipios: [{ ...base, risco: "BAIXO", fonte: "monitor", issuedAt: null, classifiedAt: null }] };
  const junta = (persistente: boolean) =>
    mergeAlertsPreserveOperator(prev as unknown as AlertsPayload, { ...next, persistente } as unknown as AlertsPayload).municipios[0].risco;
  assert.equal(junta(true), "BAIXO");
  assert.equal(junta(false), "ALTO");
});

test("redefinir acesso local não vale pelo túnel", () => {
  assert.equal(pedidoDesteComputador(new Headers({ host: "127.0.0.1:43127" })), true);
  assert.equal(pedidoDesteComputador(new Headers({ host: "abc.trycloudflare.com" })), false);
  assert.equal(pedidoDesteComputador(new Headers({ host: "localhost:43127", "cf-connecting-ip": "1.2.3.4" })), false);
});
