"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LeafletMap, TileLayer } from "leaflet";
import { Layers, LocateFixed, Pause, Play, SkipBack, SkipForward, Tag } from "lucide-react";
import { addOsmTiles, loadLeafletWithCluster, resetLeafletHost } from "@/lib/leaflet-osm";
import { fetchJson } from "@/lib/client";
import { startVisiblePoll, useNow } from "@/lib/client-hooks";
import type { RainfallPayload } from "@/lib/types";
import { cn, formatAmazonTime } from "@/lib/utils";

const CENTRO: [number, number] = [-3.13, -60.08];
const SELOS = [
  ["Manaus", -3.119, -60.022],
  ["Iranduba", -3.284, -60.186],
  ["Manacapuru", -3.3, -60.62],
  ["Careiro da Várzea", -3.2, -59.86],
  ["Rio Preto da Eva", -2.699, -59.7],
] as const;

/** Escala do produto de radar (NEXRAD Level III, em dBZ). Os cortes são aproximados. */
const ESCALA = [
  { cor: "#04e9e7", rotulo: "5–20", classe: "fraca" },
  { cor: "#02fd02", rotulo: "20–35", classe: "fraca a moderada" },
  { cor: "#fdf802", rotulo: "35–40", classe: "moderada" },
  { cor: "#fd9500", rotulo: "40–50", classe: "forte" },
  { cor: "#fd0000", rotulo: "50–65", classe: "muito forte" },
  { cor: "#f800fd", rotulo: "> 65", classe: "extrema" },
] as const;

const COBERTURA_URL = "https://tilecache.rainviewer.com/v2/coverage/0/256/{z}/{x}/{y}/0/0_0.png";

/** Cor do marcador pela chuva medida na última hora (mesma paleta do radar, para comparar). */
function corDoPluviometro(mm1h: number | null | undefined) {
  if (mm1h == null) return "#94a3b8";
  if (mm1h < 0.1) return "#ffffff";
  if (mm1h < 2.5) return "#04e9e7";
  if (mm1h < 10) return "#02fd02";
  if (mm1h < 20) return "#fdf802";
  if (mm1h < 50) return "#fd9500";
  return "#fd0000";
}

const VELOCIDADES = [
  { id: 0.5, rotulo: "0,5×", ms: 1400 },
  { id: 1, rotulo: "1×", ms: 700 },
  { id: 2, rotulo: "2×", ms: 350 },
] as const;

type Quadro = { em: number; path: string; previsto?: boolean };
type RadarLote = { host: string; quadros: Quadro[]; fonte: string; geradoEm?: number; error?: string };

function urlDoQuadro(host: string, quadro: Quadro) {
  return `${host}${quadro.path}/256/{z}/{x}/{y}/6/0_0.png`;
}

function minutos(ms: number) {
  return Math.max(0, Math.round(ms / 60_000));
}

function textoIdade(ms: number) {
  const min = minutos(ms);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  return `há ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

function mmTexto(valor: number | null | undefined) {
  return valor == null ? "sem leitura" : `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mm`;
}

export function RadarManaus({
  ativo,
  mobile,
  chuva,
}: {
  ativo: boolean;
  mobile: boolean;
  chuva?: RainfallPayload | null;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const camadasRef = useRef<Map<string, TileLayer>>(new Map());
  const selosRef = useRef<LayerGroup | null>(null);
  const agora = useNow();
  const [mapaPronto, setMapaPronto] = useState(0);
  const [lote, setLote] = useState<RadarLote | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [indice, setIndice] = useState(-1);
  const [tocando, setTocando] = useState(false);
  const [velocidade, setVelocidade] = useState<(typeof VELOCIDADES)[number]["id"]>(1);
  const [nomes, setNomes] = useState(false);
  const [opacidade, setOpacidade] = useState(0.85);
  const [cobertura, setCobertura] = useState(false);
  const coberturaRef = useRef<TileLayer | null>(null);

  useEffect(() => {
    if (!ativo) return;
    let cancel = false;
    async function ler() {
      try {
        const data = await fetchJson<RadarLote>("/api/meteorologia/radar");
        if (cancel) return;
        setLote(data);
        setErro(data.error ?? null);
      } catch (err) {
        if (!cancel) setErro(err instanceof Error ? err.message : "Radar indisponível.");
      }
    }
    const stop = startVisiblePoll(ler, 2 * 60_000);
    return () => {
      cancel = true;
      stop();
    };
  }, [ativo]);

  useEffect(() => {
    if (!ativo) return;
    const host = hostRef.current;
    if (!host) return;
    let cancelado = false;
    const camadas = camadasRef.current;

    async function subir() {
      const L = await loadLeafletWithCluster();
      if (cancelado || !hostRef.current) return;
      resetLeafletHost(hostRef.current);
      const mapa = L.map(hostRef.current, {
        zoomControl: !mobile,
        attributionControl: true,
        minZoom: 7,
        maxZoom: 11,
      }).setView(CENTRO, mobile ? 8 : 9);
      addOsmTiles(L, mapa, { className: "radar-base" });
      selosRef.current = L.layerGroup().addTo(mapa);
      mapRef.current = mapa;
      setMapaPronto((valor) => valor + 1);
      requestAnimationFrame(() => mapa.invalidateSize());
    }

    void subir();
    return () => {
      cancelado = true;
      camadas.clear();
      mapRef.current?.remove();
      mapRef.current = null;
      selosRef.current = null;
    };
  }, [ativo, mobile]);

  const quadros = useMemo(() => lote?.quadros ?? [], [lote]);
  const ultimoObservado = useMemo(() => {
    for (let i = quadros.length - 1; i >= 0; i -= 1) if (!quadros[i]!.previsto) return i;
    return quadros.length - 1;
  }, [quadros]);
  const atual = indice >= 0 && indice < quadros.length ? indice : ultimoObservado;
  const quadro = quadros[atual];
  const observado = quadros[ultimoObservado];
  const idadeMs = observado && agora ? agora - observado.em : null;
  const estado =
    idadeMs == null ? null : idadeMs <= 20 * 60_000 ? "vivo" : idadeMs <= 45 * 60_000 ? "atrasado" : "desatualizado";

  // Uma camada por quadro, todas carregadas: a animação só troca a opacidade e não pisca.
  useEffect(() => {
    const mapa = mapRef.current;
    if (!mapa || !lote?.host) return;
    let cancelado = false;
    void loadLeafletWithCluster().then((L) => {
      if (cancelado || !mapRef.current) return;
      const camadas = camadasRef.current;
      const vivos = new Set(quadros.map((item) => item.path));
      for (const [path, camada] of camadas) {
        if (!vivos.has(path)) {
          camada.remove();
          camadas.delete(path);
        }
      }
      for (const item of quadros) {
        if (camadas.has(item.path)) continue;
        const camada = L.tileLayer(urlDoQuadro(lote.host, item), {
          opacity: 0,
          zIndex: 2,
          className: "radar-chuva",
          maxNativeZoom: 7,
          maxZoom: 11,
          keepBuffer: 1,
        }).addTo(mapRef.current);
        camadas.set(item.path, camada);
      }
    });
    return () => {
      cancelado = true;
    };
  }, [lote, quadros, mapaPronto]);

  useEffect(() => {
    for (const [path, camada] of camadasRef.current) {
      camada.setOpacity(path === quadro?.path ? opacidade : 0);
    }
  }, [quadro, opacidade, lote, mapaPronto]);

  // Área em que o mosaico RainViewer tem radar de fato: fora dela, "sem eco" não quer dizer "sem chuva".
  useEffect(() => {
    const mapa = mapRef.current;
    if (!mapa) return;
    let cancelado = false;
    void loadLeafletWithCluster().then((L) => {
      if (cancelado || !mapRef.current) return;
      if (cobertura && !coberturaRef.current) {
        coberturaRef.current = L.tileLayer(COBERTURA_URL, {
          opacity: 0.55,
          zIndex: 1,
          maxNativeZoom: 7,
          maxZoom: 11,
        }).addTo(mapRef.current);
      } else if (!cobertura && coberturaRef.current) {
        coberturaRef.current.remove();
        coberturaRef.current = null;
      }
    });
    return () => {
      cancelado = true;
    };
  }, [cobertura, mapaPronto]);

  // Marcadores com a leitura observada (CEMADEN), para cruzar com o radar.
  useEffect(() => {
    const grupo = selosRef.current;
    if (!ativo || !grupo || !mapaPronto) return;
    let cancelado = false;
    void loadLeafletWithCluster().then((L) => {
      if (cancelado) return;
      grupo.clearLayers();
      for (const [nome, lat, lon] of SELOS) {
        const leitura = chuva?.byNome?.[nome];
        const detalhe = leitura
          ? `<br/><span style="font-weight:400">CEMADEN · 1 h ${mmTexto(leitura.mm1h)} · 24 h ${mmTexto(leitura.mm24h)}</span>`
          : "";
        L.circleMarker([lat, lon], {
          radius: nome === "Manaus" ? 6 : 4,
          color: "#0f172a",
          weight: 1.5,
          fillColor: corDoPluviometro(leitura?.mm1h),
          fillOpacity: 0.95,
        })
          .bindTooltip(`<strong>${nome}</strong>${detalhe}`, {
            permanent: nomes,
            direction: "top",
            offset: [0, -6],
            className: "map-point-tip",
          })
          .addTo(grupo);
      }
    });
    return () => {
      cancelado = true;
    };
  }, [ativo, mapaPronto, nomes, chuva]);

  const passo = VELOCIDADES.find((item) => item.id === velocidade)?.ms ?? 700;
  useEffect(() => {
    if (!tocando || quadros.length < 2) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setIndice((valor) => {
        const base = valor < 0 || valor >= quadros.length ? ultimoObservado : valor;
        return (base + 1) % quadros.length;
      });
    }, passo);
    return () => window.clearInterval(id);
  }, [tocando, quadros.length, passo, ultimoObservado]);

  useEffect(() => {
    if (!ativo) return;
    const id = window.requestAnimationFrame(() => mapRef.current?.invalidateSize());
    return () => window.cancelAnimationFrame(id);
  }, [ativo, lote]);

  const irPara = useCallback((destino: number) => {
    setTocando(false);
    setIndice(destino);
  }, []);

  const recentrar = useCallback(() => {
    mapRef.current?.setView(CENTRO, mobile ? 8 : 9, { animate: true });
  }, [mobile]);

  const chip =
    estado === "vivo"
      ? { texto: "Ao vivo", classe: "border-emerald-600/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" }
      : estado === "atrasado"
        ? { texto: "Atrasado", classe: "border-amber-600/50 bg-amber-500/15 text-amber-800 dark:text-amber-300" }
        : estado === "desatualizado"
          ? { texto: "Desatualizado", classe: "border-red-600/50 bg-red-500/15 text-red-800 dark:text-red-300" }
          : null;

  return (
    <section className="grid gap-2">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-black">Radar · Manaus</h3>
            {chip ? (
              <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase", chip.classe)}>
                {chip.texto}
              </span>
            ) : null}
            {quadro?.previsto ? (
              <span className="rounded-full border border-sky-600/50 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wide text-sky-800 uppercase dark:text-sky-300">
                Previsão de curto prazo
              </span>
            ) : null}
          </span>
          <p className="mt-0.5 text-[12px] text-text-mute" suppressHydrationWarning>
            {quadro ? `Quadro das ${formatAmazonTime(quadro.em).slice(0, 5)} (Manaus)` : "Aguardando quadros do radar…"}
            {observado && idadeMs != null ? ` · último observado ${textoIdade(idadeMs)}` : ""}
          </p>
        </div>
        {mobile ? null : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={recentrar}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border bg-panel px-2.5 text-[12px] font-bold hover:border-border-strong"
            >
              <LocateFixed className="size-3.5" /> Centralizar
            </button>
            <button
              type="button"
              aria-pressed={nomes}
              onClick={() => setNomes((valor) => !valor)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-[12px] font-bold",
                nomes ? "border-sky-700 bg-sky-700 text-white" : "border-border bg-panel hover:border-border-strong",
              )}
            >
              <Tag className="size-3.5" /> Nomes
            </button>
            <button
              type="button"
              aria-pressed={cobertura}
              onClick={() => setCobertura((valor) => !valor)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-[12px] font-bold",
                cobertura ? "border-sky-700 bg-sky-700 text-white" : "border-border bg-panel hover:border-border-strong",
              )}
            >
              <Layers className="size-3.5" /> Cobertura
            </button>
          </div>
        )}
      </header>

      {erro ? (
        <p role="alert" className="rounded-lg border border-red-600/40 bg-red-500/10 px-2 py-1 text-[12px] font-semibold">
          {erro} O mapa mostra o último quadro recebido, se houver.
        </p>
      ) : null}
      <p className="rounded-lg border border-border bg-panel px-2 py-1 text-[12px] text-text-mute">
        O radar é o mosaico RainViewer, com cobertura parcial na Amazônia: mapa sem cores não quer dizer sem chuva.
        Os círculos mostram a chuva medida na última hora nos pluviômetros (CEMADEN) e valem mais que o radar quando divergem.
        Ative <strong className="text-text">Cobertura</strong> para ver onde há radar.
      </p>
      {estado === "desatualizado" ? (
        <p role="alert" className="rounded-lg border border-amber-600/40 bg-amber-500/10 px-2 py-1 text-[12px] font-semibold">
          O último quadro observado tem mais de 45 minutos. Não use este radar para dizer que não está chovendo; confira o pluviômetro.
        </p>
      ) : null}

      <div className="relative">
        <div
          ref={hostRef}
          className="meteo-map radar-mapa w-full overflow-hidden rounded-xl border border-border"
          style={{ height: mobile ? "min(58dvh, 460px)" : "min(62vh, 560px)" }}
        />
        {mobile ? (
          <div className="absolute top-2 right-2 z-[500] flex flex-col gap-1">
            <button
              type="button"
              aria-label="Centralizar em Manaus"
              onClick={recentrar}
              className="grid size-11 place-items-center rounded-xl border border-border bg-panel/95 shadow-[var(--shadow-card)]"
            >
              <LocateFixed className="size-4" />
            </button>
            <button
              type="button"
              aria-label={nomes ? "Ocultar nomes" : "Mostrar nomes"}
              aria-pressed={nomes}
              onClick={() => setNomes((valor) => !valor)}
              className={cn(
                "grid size-11 place-items-center rounded-xl border shadow-[var(--shadow-card)]",
                nomes ? "border-sky-700 bg-sky-700 text-white" : "border-border bg-panel/95",
              )}
            >
              <Tag className="size-4" />
            </button>
            <button
              type="button"
              aria-label={cobertura ? "Ocultar cobertura do radar" : "Mostrar cobertura do radar"}
              aria-pressed={cobertura}
              onClick={() => setCobertura((valor) => !valor)}
              className={cn(
                "grid size-11 place-items-center rounded-xl border shadow-[var(--shadow-card)]",
                cobertura ? "border-sky-700 bg-sky-700 text-white" : "border-border bg-panel/95",
              )}
            >
              <Layers className="size-4" />
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-2 rounded-xl border border-border bg-panel p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-label="Quadro anterior"
            disabled={quadros.length < 2}
            onClick={() => irPara(Math.max(0, atual - 1))}
            className="grid size-11 place-items-center rounded-xl border border-border bg-bg/40 disabled:opacity-40"
          >
            <SkipBack className="size-4" />
          </button>
          <button
            type="button"
            aria-label={tocando ? "Pausar animação" : "Animar o deslocamento da chuva"}
            aria-pressed={tocando}
            disabled={quadros.length < 2}
            onClick={() => setTocando((valor) => !valor)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-sky-700 bg-sky-700 px-3 text-[13px] font-bold text-white disabled:opacity-40"
          >
            {tocando ? <Pause className="size-4" /> : <Play className="size-4" />}
            {tocando ? "Pausar" : "Animar"}
          </button>
          <button
            type="button"
            aria-label="Próximo quadro"
            disabled={quadros.length < 2}
            onClick={() => irPara(Math.min(quadros.length - 1, atual + 1))}
            className="grid size-11 place-items-center rounded-xl border border-border bg-bg/40 disabled:opacity-40"
          >
            <SkipForward className="size-4" />
          </button>
          <div className="ml-auto flex items-center gap-1" role="group" aria-label="Velocidade da animação">
            {VELOCIDADES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={velocidade === item.id}
                onClick={() => setVelocidade(item.id)}
                className={cn(
                  "min-h-9 rounded-lg border px-2 font-mono text-[12px] font-bold",
                  velocidade === item.id ? "border-sky-700 bg-sky-700 text-white" : "border-border bg-bg/40",
                )}
              >
                {item.rotulo}
              </button>
            ))}
          </div>
        </div>

        {quadros.length > 1 ? (
          <div className="grid gap-1">
            <input
              type="range"
              min={0}
              max={quadros.length - 1}
              value={atual}
              aria-label="Horário do quadro do radar"
              aria-valuetext={quadro ? `${formatAmazonTime(quadro.em).slice(0, 5)}${quadro.previsto ? " (previsão)" : ""}` : ""}
              onChange={(event) => irPara(Number(event.target.value))}
              className="h-8 w-full accent-sky-700"
            />
            <ol className="flex justify-between gap-0.5 font-mono text-[10px] text-text-mute" aria-hidden="true">
              {quadros.map((item, i) => (
                <li
                  key={item.path}
                  className={cn(
                    "min-w-0 flex-1 text-center",
                    i === atual && "font-black text-text",
                    item.previsto && "text-sky-700 dark:text-sky-300",
                    mobile && i % 2 === 1 && "invisible",
                  )}
                >
                  {formatAmazonTime(item.em).slice(0, 5)}
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        <label className="flex items-center gap-2 text-[11px] font-bold text-text-mute">
          Opacidade
          <input
            type="range"
            min={30}
            max={100}
            step={5}
            value={Math.round(opacidade * 100)}
            onChange={(event) => setOpacidade(Number(event.target.value) / 100)}
            className="h-6 max-w-48 flex-1 accent-sky-700"
          />
          <span className="w-9 font-mono tabular-nums">{Math.round(opacidade * 100)}%</span>
        </label>
      </div>

      <div className="grid gap-1.5 rounded-xl border border-border bg-panel p-2">
        <div className="flex h-2.5 overflow-hidden rounded-full" aria-hidden="true">
          {ESCALA.map((item) => (
            <span key={item.cor} className="flex-1" style={{ background: item.cor }} />
          ))}
        </div>
        <ul className="grid grid-cols-3 gap-x-2 gap-y-0.5 text-[10px] text-text-mute sm:grid-cols-6">
          {ESCALA.map((item) => (
            <li key={item.cor} className="min-w-0">
              <span className="block font-mono font-bold text-text">{item.rotulo} dBZ</span>
              <span className="block truncate">{item.classe}</span>
            </li>
          ))}
        </ul>
        <p className="text-[11px] leading-snug text-text-mute">
          Fonte: {lote?.fonte ?? "RainViewer"} (radar composto, resolução limitada). Mostra refletividade no ar, não chuva medida no
          solo: confirme no pluviômetro (CEMADEN). Quadros marcados como previsão são extrapolação do deslocamento, não observação.
        </p>
      </div>
    </section>
  );
}
