"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LeafletMap } from "leaflet";
import { addOsmTiles, loadLeafletWithCluster, resetLeafletHost } from "@/lib/leaflet-osm";
import { fitMapToAmazonas, panToIfNeeded } from "@/lib/map";
import { addMapCoordinates } from "@/lib/map-coordinates";
import { corTemperatura, type TemperaturaEstacao } from "@/lib/inmet-temperatura";
import { loadMunicipalMesh } from "@/lib/stain-clip";

export function TemperaturaMap({
  estacoes,
  selecionada,
  onSelect,
}: {
  estacoes: TemperaturaEstacao[];
  selecionada: string | null;
  onSelect: (codigo: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const pinsRef = useRef<LayerGroup | null>(null);
  const estacoesRef = useRef(estacoes);
  const selecionadaRef = useRef(selecionada);
  const onSelectRef = useRef(onSelect);
  estacoesRef.current = estacoes;
  selecionadaRef.current = selecionada;
  onSelectRef.current = onSelect;

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;

    async function boot() {
      const L = await loadLeafletWithCluster();
      if (cancelled || !hostRef.current) return;
      resetLeafletHost(hostRef.current);
      const map = L.map(hostRef.current, { zoomControl: true, attributionControl: true });
      addMapCoordinates(L, map);
      addOsmTiles(L, map);
      const geo = await loadMunicipalMesh();
      if (cancelled) {
        map.remove();
        return;
      }
      L.geoJSON(geo, {
        style: {
          color: "#ffffff",
          weight: 1,
          fillColor: "#dbe4ef",
          fillOpacity: 0.55,
        },
        interactive: false,
      }).addTo(map);
      pinsRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      paint(L);
      const refit = () => {
        map.invalidateSize();
        fitMapToAmazonas(map, false);
      };
      refit();
      requestAnimationFrame(refit);
    }

    function paint(L: typeof import("leaflet")) {
      const group = pinsRef.current;
      if (!group) return;
      group.clearLayers();
      for (const est of estacoesRef.current) {
        marcar(L, est).addTo(group);
      }
    }

    function marcar(L: typeof import("leaflet"), est: TemperaturaEstacao) {
      const cor = corTemperatura(est.temp);
      const texto = est.temp.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const ativa = selecionadaRef.current === est.codigo;
      const icon = L.divIcon({
        className: "cemoa-temp-pin",
        html: `<button type="button" style="display:inline-flex;align-items:center;justify-content:center;min-width:48px;height:26px;padding:0 6px;border-radius:999px;background:${cor};color:#102033;font:700 12px ui-monospace,monospace;border:${ativa ? "2px solid #0f172a" : "1px solid #fff"};box-shadow:${ativa ? "0 0 0 3px #fff, 0 1px 3px rgba(16,32,51,.35)" : "0 1px 3px rgba(16,32,51,.35)"};cursor:pointer">${texto}°</button>`,
        iconSize: [58, 26],
        iconAnchor: [29, 13],
      });
      return L.marker([est.lat, est.lon], { icon, keyboard: false, zIndexOffset: ativa ? 500 : 0 })
        .bindTooltip(`${est.nome} · ${est.codigo}<br>${texto} °C · ${est.hora}`, { direction: "top" })
        .on("click", () => onSelectRef.current(est.codigo));
    }

    void boot();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      pinsRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadLeafletWithCluster().then((L) => {
      const group = pinsRef.current;
      if (cancelled || !mapRef.current || !group) return;
      group.clearLayers();
      for (const est of estacoes) {
        const cor = corTemperatura(est.temp);
        const texto = est.temp.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        const ativa = selecionada === est.codigo;
        const icon = L.divIcon({
          className: "cemoa-temp-pin",
          html: `<span style="display:inline-flex;align-items:center;justify-content:center;min-width:48px;height:26px;padding:0 6px;border-radius:999px;background:${cor};color:#102033;font:700 12px ui-monospace,monospace;border:${ativa ? "2px solid #0f172a" : "1px solid #fff"};box-shadow:${ativa ? "0 0 0 3px #fff, 0 1px 3px rgba(16,32,51,.35)" : "0 1px 3px rgba(16,32,51,.35)"}">${texto}°</span>`,
          iconSize: [58, 26],
          iconAnchor: [29, 13],
        });
        L.marker([est.lat, est.lon], { icon, keyboard: false, zIndexOffset: ativa ? 500 : 0 })
          .bindTooltip(`${est.nome} · ${est.codigo}<br>${texto} °C · ${est.hora}`, { direction: "top" })
          .on("click", () => onSelect(est.codigo))
          .addTo(group);
      }
      const foco = estacoes.find((est) => est.codigo === selecionada);
      if (foco) panToIfNeeded(mapRef.current, foco.lat, foco.lon);
      mapRef.current.invalidateSize();
    });
    return () => {
      cancelled = true;
    };
  }, [estacoes, selecionada, onSelect]);

  return (
    <>
      <style>{`.cemoa-temp-pin{background:transparent !important;border:none !important;}`}</style>
      <div ref={hostRef} className="h-[min(68vh,640px)] min-h-80 w-full rounded-xl border border-border" />
    </>
  );
}
