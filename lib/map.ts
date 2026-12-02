import { STATIC_DEPLOY, withBase } from "@/lib/site";

/** Same-origin OSM proxy in Node; direct OSM tiles on GitHub Pages. Never Carto. */
export const OSM_TILE_URL = STATIC_DEPLOY
  ? "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
  : withBase("/tiles/osm/{z}/{x}/{y}");

export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

export const OSM_BASEMAP_ID = STATIC_DEPLOY ? "osm-github-pages-v1" : "osm-local-proxy-v3";

/** Contorno dos municípios: branco no claro, mais suave no escuro. */
export function muniStroke(isSel: boolean, isHov: boolean, match: boolean): string {
  const dark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  if (dark) {
    return isSel ? "#f8fafc" : isHov ? "#fbbf24" : match ? "rgba(232,238,246,.62)" : "#4b5d78";
  }
  return isSel ? "#ffffff" : isHov ? "#ffb020" : match ? "rgba(255,255,255,.85)" : "#3a4b60";
}

/** Southwest → northeast, used to keep the maps on Amazonas. */
export const AMAZONAS_CENTER: [number, number] = [-3.9, -64.5];
export const AMAZONAS_BOUNDS: [[number, number], [number, number]] = [
  [-9.95, -73.95],
  [2.35, -56.0],
];

const AMAZONAS_LAT = { min: -12, max: 5 } as const;
const AMAZONAS_LNG = { min: -76, max: -54 } as const;
const FIT_PADDING: [number, number] = [16, 16];
const MIN_MAP_PX = 40;

type LeafletMap = import("leaflet").Map;
type ResetView = import("leaflet").ZoomPanOptions & { reset?: boolean };
type ResetFit = import("leaflet").FitBoundsOptions & { reset?: boolean };

export function mapCenterInAmazonas(map: LeafletMap): boolean {
  const c = map.getCenter();
  return (
    c.lat >= AMAZONAS_LAT.min &&
    c.lat <= AMAZONAS_LAT.max &&
    c.lng >= AMAZONAS_LNG.min &&
    c.lng <= AMAZONAS_LNG.max
  );
}

/** Pan only when the target is outside the current view — avoids snapping on every poll/filter. */
export function panToIfNeeded(map: LeafletMap, lat: number, lng: number) {
  try {
    if (map.getBounds().pad(-0.12).contains([lat, lng])) return;
    map.panTo([lat, lng], { animate: true, duration: 0.35 });
  } catch {
    /* map not ready */
  }
}

/**
 * Modo TV: leva o ponto ao centro da faixa de mapa que sobra entre a Sala (esquerda) e a ficha (direita).
 * Devolve false fora do modo TV, para o chamador manter o comportamento normal.
 */
export function centralizarNaFaixaLivre(map: LeafletMap, lat: number, lng: number): boolean {
  try {
    if (document.documentElement.dataset.tv !== "1") return false;
    const caixa = map.getContainer().getBoundingClientRect();
    const sala = document.querySelector("aside[aria-label^='Sala de situação']")?.getBoundingClientRect();
    const ficha = document.querySelector("[data-tv-ficha]")?.getBoundingClientRect();
    const esquerda = Math.max(caixa.left, sala ? sala.right : caixa.left);
    const direita = Math.min(caixa.right, ficha ? ficha.left : caixa.right);
    if (direita - esquerda < 160) return false;
    const alvoX = (esquerda + direita) / 2 - caixa.left;
    const alvoY = caixa.height / 2;
    const ponto = map.latLngToContainerPoint([lat, lng]);
    const dx = ponto.x - alvoX;
    const dy = ponto.y - alvoY;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return true;
    map.panBy([dx, dy], { animate: true, duration: 0.5 });
    return true;
  } catch {
    return false;
  }
}

/** Debounced resize → invalidateSize, refit Amazonas only on large layout jumps. */
export function observeAmazonasResize(host: HTMLElement, map: LeafletMap): () => void {
  let timer = 0;
  const obs = new ResizeObserver(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      try {
        const before = map.getSize().y;
        map.invalidateSize();
        const after = map.getSize();
        if (after.x < MIN_MAP_PX || after.y < MIN_MAP_PX) return;
        if (!mapCenterInAmazonas(map)) {
          fitMapToAmazonas(map, false);
          return;
        }
        // Um zoom já aproximado (bairro, município) não volta para o estado
        // quando a ficha muda a altura do mapa.
        if (map.getZoom() < 8 && Math.abs(after.y - before) > 48) {
          fitMapToAmazonas(map, false);
        }
      } catch {
        /* map removed mid-callback */
      }
    }, 90);
  });
  obs.observe(host);
  return () => {
    window.clearTimeout(timer);
    obs.disconnect();
  };
}

/** Fit only after the container has a real size. Leaflet 0×0 init frames the wrong continent. */
export function fitMapToAmazonas(map: LeafletMap, animate = false): boolean {
  map.invalidateSize();
  const size = map.getSize();
  if (size.x < MIN_MAP_PX || size.y < MIN_MAP_PX) return false;
  // `reset` forces a redraw even when the internal center is already Amazonas
  // (0×0 boot leaves tiles on the wrong continent while getCenter() looks fine).
  const fit: ResetFit = {
    animate,
    padding: FIT_PADDING,
    reset: true,
  };
  map.fitBounds(AMAZONAS_BOUNDS, fit);
  if (!mapCenterInAmazonas(map)) {
    const view: ResetView = { animate: false, reset: true };
    map.setView(AMAZONAS_CENTER, 6, view);
  }
  return mapCenterInAmazonas(map);
}

export function restrictMapToAmazonas(
  map: LeafletMap,
  L: typeof import("leaflet"),
) {
  map.options.maxBoundsViscosity = 0.7;
  map.setMaxBounds(L.latLngBounds(AMAZONAS_BOUNDS).pad(0.18));
}

/**
 * Retry fit after layout (rAF + delayed timeouts). Apply maxBounds only after
 * the first successful Amazonas frame so a 0-size boot cannot lock onto NA.
 */
export function scheduleAmazonasFit(
  map: LeafletMap,
  L: typeof import("leaflet"),
): () => void {
  let cancelled = false;
  let boundsApplied = false;
  const timers: number[] = [];

  const attempt = () => {
    if (cancelled) return;
    if (!fitMapToAmazonas(map, false)) return;
    if (!boundsApplied) {
      restrictMapToAmazonas(map, L);
      boundsApplied = true;
    }
  };

  attempt();
  const raf = requestAnimationFrame(attempt);
  for (const delay of [80, 200, 450, 900]) {
    timers.push(window.setTimeout(attempt, delay));
  }

  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
    timers.forEach((id) => clearTimeout(id));
  };
}
