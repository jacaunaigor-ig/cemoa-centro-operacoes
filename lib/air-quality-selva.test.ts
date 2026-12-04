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
