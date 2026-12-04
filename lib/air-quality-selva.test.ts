import assert from "node:assert/strict";
import test from "node:test";
import { packetFromSelvaGeoJson } from "./air-quality.ts";

test("GeoJSON do SELVA vira pacote com °F e descarta sensor sem leitura", () => {
  const p = packetFromSelvaGeoJson({
    features: [
      { geometry: { coordinates: [-60, -3] }, properties: { id: 1, name: "A", pm2_5: 12.5, temperature: 30, last_seen: 1000 } },
      { geometry: { coordinates: [-61, -4] }, properties: { id: 2, name: "B", pm2_5: null, temperature: 30, last_seen: 2000 } },
    ],
  });
  assert.equal(p.data?.length, 1);
  const row = p.data?.[0] as unknown[];
  const f = p.fields ?? [];
  assert.equal(row[f.indexOf("latitude")], -3);
  assert.equal(row[f.indexOf("longitude")], -60);
  assert.equal(row[f.indexOf("pm2.5")], 12.5);
  assert.equal(row[f.indexOf("temperature")], 86);
  assert.equal(p.time_stamp, 1000);
});

import { mesclarPurpleAir } from "./air-quality.ts";

test("mescla a média de 24 h pelo id do sensor e deixa nulo o que não casa", () => {
  const selva = packetFromSelvaGeoJson({
    features: [
      { geometry: { coordinates: [-60, -3] }, properties: { id: 1, name: "A", pm2_5: 12.5, temperature: 30, last_seen: 1000 } },
      { geometry: { coordinates: [-61, -4] }, properties: { id: 2, name: "B", pm2_5: 8, temperature: 30, last_seen: 1000 } },
    ],
  });
  const purple = { fields: ["sensor_index", "pm2.5_24hour"], data: [[1, 30.2]] };
  const m = mesclarPurpleAir(selva, purple);
  const f = m.fields ?? [];
  const i = f.indexOf("pm2.5_24hour");
  assert.equal((m.data?.[0] as unknown[])[i], 30.2);
  assert.equal((m.data?.[1] as unknown[])[i], null);
  assert.equal(mesclarPurpleAir(selva, { fields: [], data: [] }), selva);
});
