import assert from "node:assert/strict";
import { test } from "node:test";
import { rodarPrevisaoCemoa } from "@/lib/previsao-motor";

const tempos = Array.from({ length: 24 * 7 }, (_, h) => {
  const d = new Date(Date.UTC(2026, 11, 2, h));
  return d.toISOString().slice(0, 16);
});

function ensemble(membros: number, chuva: number) {
  const hourly: Record<string, unknown> = { time: tempos };
  for (let k = 0; k < membros; k++) {
    hourly[k === 0 ? "precipitation" : `precipitation_member${String(k).padStart(2, "0")}`] = tempos.map((_, i) =>
      (i + k) % 5 === 0 ? chuva : 0,
    );
  }
  return { hourly };
}

function deterministico() {
  const hourly: Record<string, unknown> = { time: tempos };
  for (const m of ["ecmwf_ifs", "icon_seamless"]) {
    hourly[`temperature_2m_${m}`] = tempos.map((_, i) => 24 + (i % 24) / 3);
    hourly[`relative_humidity_2m_${m}`] = tempos.map(() => 80);
    hourly[`wind_speed_10m_${m}`] = tempos.map(() => 8);
    hourly[`wind_direction_10m_${m}`] = tempos.map((_, i) => (i % 2 ? 350 : 10));
    hourly[`wind_gusts_10m_${m}`] = tempos.map(() => 20);
    hourly[`apparent_temperature_${m}`] = tempos.map(() => 30);
  }
  return { hourly };
}

test("rodada ECMWF + ICON processa os 62 municípios em lotes e devolve 7 dias", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL) => {
    const url = new URL(String(input));
    const n = url.searchParams.get("latitude")!.split(",").length;
    let corpo: unknown;
    if (url.hostname.startsWith("ensemble")) {
      const modelo = url.searchParams.get("models");
      if (modelo === "ecmwf_ifs025") corpo = ensemble(51, 2);
      else if (modelo === "dwd_icon_seamless_eps") corpo = ensemble(40, 1);
      else return new Response("{}", { status: 404 });
    } else corpo = deterministico();
    return new Response(JSON.stringify(n === 1 ? corpo : Array.from({ length: n }, () => corpo)), { status: 200 });
  }) as typeof fetch;
  try {
    const r = await rodarPrevisaoCemoa();
    assert.equal(r.total, 62);
    assert.equal(r.municipiosProcessados, 62);
    assert.equal(r.dias.length, 62 * 7);
    const dia = r.dias.find((d) => d.municipio === "Manaus" && d.data_previsao === "2026-12-02")!;
    assert.ok(dia.prob_chuva > 0 && dia.prob_chuva <= 1);
    assert.ok(dia.chuva_p90 >= dia.chuva_p50);
    // Metade a 350° e metade a 10°: vento de norte, não de sul.
    assert.ok(dia.vento_dir != null && Math.min(dia.vento_dir, 360 - dia.vento_dir) < 1);
    assert.equal(dia.consenso_texto.length > 0, true);
    assert.ok(dia.chuva_p50_ecmwf != null && dia.chuva_p50_icon != null);
  } finally {
    globalThis.fetch = original;
  }
});

test("sem resposta do Open-Meteo nenhum município é processado", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}", { status: 400 })) as typeof fetch;
  try {
    const r = await rodarPrevisaoCemoa();
    assert.equal(r.municipiosProcessados, 0);
    assert.ok(r.erros.length > 0);
  } finally {
    globalThis.fetch = original;
  }
});
