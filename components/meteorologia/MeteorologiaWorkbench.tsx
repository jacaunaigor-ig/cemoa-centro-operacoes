"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CloudSun, Droplets, ImageDown, Radar, RefreshCw, Thermometer, TriangleAlert } from "lucide-react";
import { PrevisaoPainel } from "@/components/meteorologia/PrevisaoPainel";
import { TemperaturaPrevisao } from "@/components/meteorologia/TemperaturaPrevisao";
import { RadarManaus } from "@/components/meteorologia/RadarManaus";
import { TemperaturaMap } from "@/components/meteorologia/TemperaturaMap";
import { corTemperatura, type TemperaturaPayload } from "@/lib/inmet-temperatura";
import { MeteoAvisoDutyCard } from "@/components/alerts/MeteoAvisoWatch";
import { AppShell } from "@/components/shared/AppShell";
import { useOpsMode } from "@/components/shared/OpsMode";
import { KpiCard } from "@/components/shared/KpiCard";
import { MunicipioChoropleth } from "@/components/shared/MunicipioChoropleth";
import { fetchJson } from "@/lib/client";
import { startVisiblePoll, useNow } from "@/lib/client-hooks";
import { exportInstitutionalPng, pngFilename } from "@/lib/export-map-png";
import { pluvioFromRain } from "@/lib/map-overlays";
import { SEM_LEITURA_FILL } from "@/lib/map-observacao";
import { formatMm, rainBand, rainHeatColor, resumoChuvaPng } from "@/lib/rainfall-display";
import { STATIC_DEPLOY, withBase } from "@/lib/site";
import type { RainfallMunicipio, RainfallPayload } from "@/lib/types";
import { cn, formatAmazonDateTime } from "@/lib/utils";
import { toast } from "sonner";

const POLL_MS = 20_000;

const JANELAS = [
  { id: "mm1h", label: "1 h" },
  { id: "mm6h", label: "6 h" },
  { id: "mm24h", label: "24 h" },
  { id: "mm72h", label: "72 h" },
] as const;

type Janela = (typeof JANELAS)[number]["id"];

const ESCALA = [
  { ate: "sem estação", cor: "#9aa3b2" },
  { ate: "0 mm", cor: "#e8eef5" },
  { ate: "< 5 mm", cor: "#c5ddf6" },
  { ate: "< 12,5", cor: "#7eb6ea" },
  { ate: "< 25", cor: "#3b82d6" },
  { ate: "< 50", cor: "#1d4ed8" },
  { ate: "≥ 50", cor: "#1e3a8a" },
];

type GoesPayload = {
  generatedAt: number;
  imageAt: number | null;
  imageUrl: string | null;
  sourceUrl?: string | null;
  product: string;
  credit: string;
  error?: string;
};

type GoesFrame = {
  stamp: string;
  imageAt: number;
  imageUrl: string;
};

export function MeteorologiaWorkbench() {
  const { isMobile, mapFocus } = useOpsMode();
  const [rain, setRain] = useState<RainfallPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [janela, setJanela] = useState<Janela>("mm24h");
  const [recorte, setRecorte] = useState<null | "chuva" | "leitura" | "intenso">(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [goes, setGoes] = useState<GoesPayload | null>(null);
  const [goesLoading, setGoesLoading] = useState(false);
  const [goesStamp, setGoesStamp] = useState(0);
  const [goesFrames, setGoesFrames] = useState<GoesFrame[]>([]);
  const [goesFrameIdx, setGoesFrameIdx] = useState(-1);
  const [goesPlaying, setGoesPlaying] = useState(false);
  type Painel = "chuva" | "temperatura" | "previsao" | "radar";
  const painelDaUrl = useSearchParams().get("painel");
  const [painel, setPainel] = useState<Painel>(
    painelDaUrl === "chuva" || painelDaUrl === "temperatura" || painelDaUrl === "radar" ? painelDaUrl : "previsao",
  );
  const [tempVista, setTempVista] = useState<"previsao" | "agora">("previsao");
  // O rodízio automático troca o painel pela URL (?painel=...) sem remontar a página.
  const [urlAnterior, setUrlAnterior] = useState(painelDaUrl);
  if (urlAnterior !== painelDaUrl) {
    setUrlAnterior(painelDaUrl);
    if (painelDaUrl === "chuva" || painelDaUrl === "temperatura" || painelDaUrl === "radar" || painelDaUrl === "previsao") {
      setPainel(painelDaUrl);
      if (painelDaUrl === "temperatura") setTempVista("previsao");
    }
  }
  const [temp, setTemp] = useState<TemperaturaPayload | null>(null);
  const [tempErro, setTempErro] = useState<string | null>(null);
  const [exportando, setExportando] = useState<"mm1h" | "mm24h" | null>(null);
  const [buscaChuva, setBuscaChuva] = useState("");
  const [estacaoTemp, setEstacaoTemp] = useState<string | null>(null);
  const [avisoAberto, setAvisoAberto] = useState(false);
  const sala = mapFocus && !isMobile && (painel === "previsao" || (painel === "temperatura" && tempVista === "previsao"));

  const loadGoes = useCallback(async (refresh = false) => {
    if (STATIC_DEPLOY) return;
    setGoesLoading(true);
    try {
      const data = await fetchJson<GoesPayload>(
        refresh ? "/api/satellite/goes?refresh=1" : "/api/satellite/goes",
      );
      setGoes(data);
      setGoesStamp(Date.now());
      setGoesFrameIdx(-1);
      try {
        const listed = await fetchJson<{ frames?: GoesFrame[] }>("/api/satellite/goes/frames");
        setGoesFrames(listed.frames ?? []);
      } catch {
        setGoesFrames([]);
      }
    } catch {
      setGoes({
        generatedAt: Date.now(),
        imageAt: null,
        imageUrl: null,
        sourceUrl: null,
        product: "GOES-19",
        credit: "CPTEC / INPE",
        error: "Sem imagem do satélite neste momento.",
      });
    } finally {
      setGoesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (STATIC_DEPLOY) return;
    let cancelled = false;
    async function load() {
      try {
        const data = await fetchJson<RainfallPayload>("/api/rainfall");
        if (!cancelled) {
          setRain(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Falha ao consultar o CEMADEN.");
      }
    }
    const stop = startVisiblePoll(load, POLL_MS);
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  useEffect(() => {
    if (STATIC_DEPLOY) return;
    return startVisiblePoll(() => loadGoes(false), 10 * 60_000);
  }, [loadGoes]);

  useEffect(() => {
    if (STATIC_DEPLOY || painel !== "temperatura") return;
    let cancelled = false;
    async function load() {
      try {
        const data = await fetchJson<TemperaturaPayload>("/api/meteorologia/temperatura");
        if (!cancelled) {
          setTemp(data);
          setTempErro(data.error);
        }
      } catch (err) {
        if (!cancelled) setTempErro(err instanceof Error ? err.message : "Falha ao consultar o INMET.");
      }
    }
    const stop = startVisiblePoll(load, 10 * 60_000);
    return () => {
      cancelled = true;
      stop();
    };
  }, [painel]);

  useEffect(() => {
    if (!goesPlaying || goesFrames.length < 2) return;
    const id = window.setInterval(() => {
      setGoesFrameIdx((i) => {
        const start = i < 0 ? 0 : i;
        return (start + 1) % goesFrames.length;
      });
    }, 900);
    return () => window.clearInterval(id);
  }, [goesPlaying, goesFrames.length]);

  const rows = useMemo(() => {
    const list = Object.values(rain?.byNome ?? {});
    return list
      .map((item) => ({ item, mm: item[janela] }))
      .sort((a, b) => {
        const aEst = a.item.estacoes.length > 0 ? 1 : 0;
        const bEst = b.item.estacoes.length > 0 ? 1 : 0;
        if (aEst !== bEst) return bEst - aEst;
        return (b.mm ?? -1) - (a.mm ?? -1) || a.item.nome.localeCompare(b.item.nome, "pt-BR");
      });
  }, [rain, janela]);

  const comChuva = rows.filter((row) => (row.mm ?? 0) > 0.1).length;
  const pico = rows[0];
  const topoLista = Math.max(10, ...rows.map((row) => row.mm ?? 0));
  const lista = useMemo(() => {
    const base =
      recorte === "chuva"
        ? rows.filter((row) => (row.mm ?? 0) > 0.1)
        : recorte === "leitura"
          ? rows.filter((row) => row.item.estacoes.length > 0)
          : recorte === "intenso"
            ? rows.filter((row) => (row.item.mm1h ?? 0) >= 20)
            : rows;
    const termo = buscaChuva.trim().toLocaleLowerCase("pt-BR");
    if (!termo) return base;
    return base.filter(
      ({ item }) =>
        item.nome.toLocaleLowerCase("pt-BR").includes(termo) ||
        item.estacoes.some((estacao) => estacao.nome.toLocaleLowerCase("pt-BR").includes(termo)),
    );
  }, [rows, recorte, buscaChuva]);

  const fills = useMemo(() => {
    const next: Record<string, string> = {};
    for (const rec of Object.values(rain?.byNome ?? {})) {
      next[rec.nome] = rainHeatColor(rec[janela], { temEstacao: rec.estacoes.length > 0 });
    }
    return next;
  }, [rain, janela]);

  const estacoes = useMemo(() => pluvioFromRain(rain), [rain]);

  const titles = useMemo(() => {
    const next: Record<string, string> = {};
    for (const rec of Object.values(rain?.byNome ?? {})) {
      next[rec.nome] = rec.estacoes.length
        ? `${rec.nome} · ${formatMm(rec[janela])}`
        : `${rec.nome} · sem pluviômetro`;
    }
    return next;
  }, [rain, janela]);

  const foco = selected ? rain?.byNome[selected] : null;

  async function exportarChuva(id: "mm1h" | "mm24h", rotulo: string) {
    if (!rain) throw new Error("Ainda não há leitura do CEMADEN.");
    const porNome = new Map<string, { valor: string; color: string; mm: number }>();
    const semChuva = new Set<string>();
    for (const item of Object.values(rain.byNome)) {
      const mm = item[id];
      const faixa = rainBand(mm);
      if (mm == null || faixa === "sem_leitura") continue;
      if (faixa === "sem_chuva") {
        semChuva.add(item.nome);
        continue;
      }
      porNome.set(item.nome, { valor: formatMm(mm), color: rainHeatColor(mm), mm });
    }
    const resumo = resumoChuvaPng(Object.values(rain.byNome).map((item) => item[id]));
    if (!porNome.size) throw new Error(`Nenhum município com acumulado de ${rotulo}.`);
    const municipios = [...porNome.entries()]
      .sort((a, b) => b[1].mm - a[1].mm)
      .map(([nome, row]) => ({ nome, valor: row.valor, color: row.color }));
    setExportando(id);
    try {
      await exportInstitutionalPng({
        title: "Meteorologia",
        productLegend: `Chuva CEMADEN · acumulado de ${rotulo} por município`,
        filename: pngFilename(`chuva_cemaden_${id}`),
        colorFor: (nome) =>
          porNome.get(nome)?.color ?? (semChuva.has(nome) ? "#e8eef5" : SEM_LEITURA_FILL),
        legendTitle: `Acumulado ${rotulo}`,
        legendItems: [],
        municipios,
        extraNote: {
          title: "Sem leitura não é 0 mm",
          text: `${resumo.semLeitura} sem acumulado nesta janela. ${resumo.semChuva} com 0 mm. O cinza mais fechado é sem leitura.`,
        },
        footerSources: "CEMADEN · pluviômetros automáticos do Amazonas · horário de Manaus",
      });
      toast.success(`PNG de ${rotulo} exportado.`);
    } finally {
      setExportando(null);
    }
  }

  return (
    <AppShell
      consultaFalhou={Boolean(error)}
      source="CEMADEN · ANA telemetria · INMET · GOES-19 CPTEC/INPE"
      updatedAt={rain?.generatedAt}
      rainAt={rain?.generatedAt}
    >
      <div className={cn("flex min-h-0 w-full min-w-0 flex-1 flex-col gap-1.5 p-2", sala && "gap-0 overflow-hidden p-0", isMobile && painel === "previsao" ? "overflow-hidden" : "overflow-y-auto")}>
        {isMobile || sala ? null : (
          <div className="shrink-0">
            <button
              type="button"
              aria-expanded={avisoAberto}
              onClick={() => setAvisoAberto((valor) => !valor)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 text-[12px] font-bold text-text-dim hover:bg-hover"
            >
              <TriangleAlert className="size-3.5" />
              Aviso meteorológico
              <span className="text-text-mute">{avisoAberto ? "▴ ocultar" : "▾ mostrar"}</span>
            </button>
            {avisoAberto ? <div className="mt-1.5"><MeteoAvisoDutyCard /></div> : null}
          </div>
        )}

        <div className={cn("flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1", sala && "px-2 py-1.5")}>
          {isMobile || sala ? null : <h2 className="text-base font-black tracking-tight">Meteorologia</h2>}
          <div
            className="flex min-w-0 gap-1 overflow-x-auto rounded-xl border border-border bg-hover p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="Painel meteorológico"
          >
            {([
              ["previsao", "Previsão CEMOA", <CloudSun key="p" className="size-4" />],
              ["radar", "Radar Manaus", <Radar key="r" className="size-4" />],
              ["chuva", "Chuva observada", <Droplets key="c" className="size-4" />],
              ["temperatura", "Temperatura", <Thermometer key="t" className="size-4" />],
            ] as const).map(([id, label, icone]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={painel === id}
                onClick={() => setPainel(id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-bold transition-colors",
                  isMobile ? "min-h-11" : "min-h-9",
                  painel === id ? "bg-brand text-white shadow-sm" : "text-text-dim hover:bg-panel hover:text-text",
                )}
              >
                {icone}
                {label}
              </button>
            ))}
          </div>
          {error ? <p className="text-[11px] font-semibold text-risco-alto">{error}</p> : null}
        </div>

        {painel === "chuva" ? <div className={cn("grid grid-cols-2 xl:grid-cols-4", isMobile ? "gap-1.5" : "gap-2")}>
          <KpiCard compact dense={isMobile} label="Com chuva" value={rain ? String(comChuva) : "—"} sub={`na janela de ${JANELAS.find((item) => item.id === janela)?.label}`} accent="#1d4ed8" icon={<Droplets className="size-4" />} loading={!rain && !error} active={recorte === "chuva"} onClick={() => { setRecorte((atual) => atual === "chuva" ? null : "chuva"); const alvo = rows.find((row) => (row.mm ?? 0) > 0.1); if (alvo) setSelected(alvo.item.nome); }} />
          <KpiCard compact dense={isMobile} label="Maior acumulado" value={pico?.mm != null ? formatMm(pico.mm) : "—"} sub={pico ? `Abrir ${pico.item.nome}` : "sem leitura"} accent="#1e3a8a" loading={!rain && !error} active={selected === pico?.item.nome} onClick={() => { if (pico) setSelected(pico.item.nome); }} />
          <KpiCard compact dense={isMobile} label="Com leitura" value={rain ? String(rain.coverage.comLeitura) : "—"} sub="municípios com pluviômetro" accent="#3b82d6" loading={!rain && !error} active={recorte === "leitura"} onClick={() => { setRecorte((atual) => atual === "leitura" ? null : "leitura"); const alvo = rows.find((row) => row.item.estacoes.length > 0); if (alvo) setSelected(alvo.item.nome); }} />
          <KpiCard compact dense={isMobile} label="Intenso em 1 h" value={rain ? String(rain.coverage.intenso1h) : "—"} sub="≥ 20 mm na última hora" accent="#1e3a8a" loading={!rain && !error} active={recorte === "intenso"} onClick={() => { setJanela("mm1h"); setRecorte((atual) => atual === "intenso" ? null : "intenso"); const alvo = rows.find((row) => (row.item.mm1h ?? 0) >= 20); if (alvo) setSelected(alvo.item.nome); }} />
        </div> : null}

        <div className={cn("grid gap-2 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start", painel !== "chuva" && "hidden")}>
          <div className="grid content-start gap-2">
            <div className={cn("flex gap-1", isMobile ? "shrink-0 overflow-x-auto" : "flex-wrap")}>
              {JANELAS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={janela === item.id}
                  onClick={() => setJanela(item.id)}
                  className={cn(
                    "min-h-11 min-w-14 shrink-0 rounded-lg border px-3 text-[13px] font-bold",
                    !isMobile && "flex-1 sm:flex-none",
                    janela === item.id ? "border-brand bg-brand text-white" : "border-border bg-panel text-text",
                  )}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                disabled={!rain || exportando != null || STATIC_DEPLOY}
                onClick={() => void exportarChuva("mm1h", "1 h").catch((err) => toast.error(err instanceof Error ? err.message : "Falha ao exportar."))}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-border bg-panel px-3 text-[13px] font-bold disabled:opacity-50"
              >
                <ImageDown className="size-3.5" />
                {exportando === "mm1h" ? "Gerando…" : "PNG 1 h"}
              </button>
              <button
                type="button"
                disabled={!rain || exportando != null || STATIC_DEPLOY}
                onClick={() => void exportarChuva("mm24h", "24 h").catch((err) => toast.error(err instanceof Error ? err.message : "Falha ao exportar."))}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-border bg-panel px-3 text-[13px] font-bold disabled:opacity-50"
              >
                <ImageDown className="size-3.5" />
                {exportando === "mm24h" ? "Gerando…" : "PNG 24 h"}
              </button>
            </div>
            {isMobile ? null : (
              <p className="text-[11px] text-text-mute">
                O PNG separa sem leitura de 0 mm e carimba o horário de Manaus.
              </p>
            )}
            {STATIC_DEPLOY ? (
              <p className="rounded-xl border border-border bg-panel p-4 text-sm text-text-mute">
                O mapa de chuva fica indisponível na publicação estática.
              </p>
            ) : (
              <MunicipioChoropleth className="meteo-map" fills={fills} titles={titles} selected={selected} onSelect={setSelected} estacoes={estacoes} ativo={painel === "chuva"} />
            )}
            <ul className="flex flex-wrap gap-2 text-[10px] text-text-mute">
              {ESCALA.map((item) => (
                <li key={item.ate} className="flex items-center gap-1">
                  <span className="size-3 rounded-sm border border-border" style={{ background: item.cor }} />
                  {item.ate}
                </li>
              ))}
              <li className="flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-[#2563eb] ring-1 ring-white" />
                CEMADEN
              </li>
              <li className="flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-[#0f766e] ring-1 ring-white" />
                ANA
              </li>
            </ul>
          </div>

          <div className="grid content-start gap-2">
            <aside className={cn("meteo-lista flex flex-col overflow-hidden rounded-xl border border-border bg-panel", !isMobile && "max-h-[min(78vh,46rem)]! min-h-[24rem]")}>
              <div className="shrink-0 border-b border-border px-3 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[11px] font-bold tracking-wide text-text-mute uppercase">
                    Acumulado · {JANELAS.find((item) => item.id === janela)?.label}
                  </h3>
                  <span className="text-[11px] text-text-mute">
                    {rain ? `${comChuva} com chuva · ${rain.coverage.comLeitura} com leitura` : "lendo…"}
                  </span>
                </div>
                <input
                  value={buscaChuva}
                  onChange={(event) => setBuscaChuva(event.target.value)}
                  placeholder="Buscar município ou estação"
                  aria-label="Buscar município ou estação"
                  className="mt-1.5 min-h-9 w-full rounded-lg border border-border bg-bg px-2 text-[13px] font-semibold text-text"
                />
                {buscaChuva && lista.length === 0 ? <p className="mt-1 text-[12px] text-text-mute">Nenhum município com esse nome.</p> : null}
              </div>
              {foco ? (
                <Foco item={foco} janela={janela} onJanela={setJanela} onFechar={() => setSelected(null)} />
              ) : (
                <p className="shrink-0 border-b border-border px-3 py-2 text-[12px] text-text-mute">Toque um município no mapa ou na lista.</p>
              )}
              <ul className="min-h-0 flex-1 overflow-auto">
                {lista.map(({ item, mm }, index) => {
                  const temEstacao = item.estacoes.length > 0;
                  const cor = rainHeatColor(mm, { temEstacao });
                  const largura = temEstacao && mm != null && mm > 0 ? Math.max(3, Math.min(100, (mm / topoLista) * 100)) : 0;
                  const intenso = (item.mm1h ?? 0) >= 20;
                  return (
                    <li key={item.id} className="border-b border-border/50 last:border-b-0">
                      <button
                        type="button"
                        onClick={() => setSelected(selected === item.nome ? null : item.nome)}
                        className={cn(
                          "relative grid min-h-11 w-full gap-0.5 px-3 py-1.5 text-left text-[13px] hover:bg-hover",
                          selected === item.nome && "bg-hover",
                          !temEstacao && "opacity-60",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <span className="w-5 shrink-0 text-right font-mono text-[10px] text-text-mute tabular-nums">{index + 1}</span>
                          <span className={cn("min-w-0 flex-1 truncate", selected === item.nome && "font-bold")}>{item.nome}</span>
                          {intenso ? <span className="shrink-0 rounded bg-rose-600 px-1 text-[10px] font-bold text-white">Intenso 1 h</span> : null}
                          <span className="shrink-0 text-right font-mono text-[12px] font-bold tabular-nums">
                            {temEstacao ? (mm == null ? "sem leitura" : formatMm(mm)) : "sem estação"}
                          </span>
                        </span>
                        <span className="ml-7 h-1 overflow-hidden rounded-full bg-hover">
                          <span className="block h-full rounded-full" style={{ width: `${largura}%`, background: cor }} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>

            <section className="rounded-xl border border-border bg-panel p-3">
              <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-1.5 text-sm font-black">
                    <CloudSun className="size-4 text-brand" />
                    GOES-19 · infravermelho CH13
                  </h3>
                  <GoesNotice goes={goes} loading={goesLoading} />
                </div>
                <div className="flex flex-wrap gap-1">
                  {goes?.sourceUrl ? (
                    <a
                      href={goes.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[12px] font-bold text-focus hover:underline"
                    >
                      CPTEC
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => loadGoes(true)}
                    disabled={goesLoading || STATIC_DEPLOY}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[12px] font-bold disabled:opacity-50"
                  >
                    <RefreshCw className={cn("size-3.5", goesLoading && "animate-spin")} />
                    Atualizar
                  </button>
                </div>
              </div>
              {STATIC_DEPLOY ? (
                <p className="text-sm text-text-mute">A imagem GOES fica indisponível na publicação estática.</p>
              ) : goes?.imageUrl ? (
                <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    goesFrameIdx >= 0 && goesFrames[goesFrameIdx]
                      ? withBase(goesFrames[goesFrameIdx].imageUrl)
                      : `${withBase(goes.imageUrl)}?t=${goesStamp || goes.generatedAt}`
                  }
                  alt={goes.product}
                  className="meteo-goes-img h-auto w-full rounded-lg border border-border bg-[#0b1d4a] object-contain"
                />
                {goesFrames.length > 1 ? (
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      className="inline-flex min-h-9 items-center rounded-lg border border-border bg-panel px-2 py-1 text-[11px] font-bold"
                      onClick={() => setGoesPlaying((v) => !v)}
                    >
                      {goesPlaying ? "Pausar 1 h" : "Loop 1 h"}
                    </button>
                    {goesFrames.map((frame, i) => (
                      <button
                        key={frame.stamp}
                        type="button"
                        className={cn(
                          "min-h-9 rounded-md border px-1.5 font-mono text-[10px] tabular-nums",
                          i === goesFrameIdx
                            ? "border-brand bg-brand/15 font-bold"
                            : "border-border bg-panel",
                        )}
                        onClick={() => {
                          setGoesPlaying(false);
                          setGoesFrameIdx(i);
                        }}
                      >
                        {formatAmazonDateTime(frame.imageAt).slice(-5)}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="min-h-9 rounded-md border border-border px-1.5 text-[10px] font-bold"
                      onClick={() => {
                        setGoesPlaying(false);
                        setGoesFrameIdx(-1);
                      }}
                    >
                      Vigente
                    </button>
                  </div>
                ) : null}
                </>
              ) : (
                <p className="min-h-24 text-sm text-text-mute">
                  {goesLoading ? "Gerando recorte do Amazonas no acervo CPTEC/INPE…" : goes?.error ?? "Sem imagem GOES neste momento."}
                </p>
              )}
            </section>
          </div>
        </div>

        {painel === "previsao" ? <PrevisaoPainel /> : null}
        {painel === "temperatura" && !STATIC_DEPLOY ? (
          <div className={cn("flex shrink-0 gap-1 rounded-xl border border-border bg-hover p-1", !isMobile && "w-fit", sala && "mx-2")} role="tablist" aria-label="Vista da temperatura">
            {([
              ["previsao", "Previsão CEMOA"],
              ["agora", "Agora · INMET"],
            ] as const).map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tempVista === id}
                onClick={() => setTempVista(id)}
                className={cn("min-h-8 rounded-lg px-3 text-[12px] font-bold", tempVista === id ? "bg-orange-600 text-white shadow-sm" : "text-text-dim hover:bg-panel hover:text-text")}
              >
                {rotulo}
              </button>
            ))}
          </div>
        ) : null}
        {painel === "temperatura" && tempVista === "previsao" ? <TemperaturaPrevisao isMobile={isMobile} mapFocus={mapFocus} /> : null}
        {painel === "radar" ? <RadarManaus ativo mobile={isMobile} chuva={rain} /> : null}


        <section className={cn("grid gap-3 xl:grid-cols-[minmax(0,1fr)_20rem]", (painel !== "temperatura" || tempVista !== "agora") && "hidden")}>
          <div>
            <h3 className="text-sm font-black">Temperatura agora · estações INMET operando</h3>
            {isMobile ? null : (
              <p className="mt-1 max-w-3xl text-[12px] text-text-mute">
                Temperatura instantânea só onde a estação INMET está transmitindo. Não há classificação de onda de calor para o estado: faltam estações para cobrir todos os municípios.
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-text-mute">
              {[
                ["< 26 °C", "#38bdf8"],
                ["< 30", "#22c55e"],
                ["< 33", "#eab308"],
                ["< 36", "#f97316"],
                ["≥ 36", "#ef4444"],
              ].map(([label, cor]) => (
                <span key={label} className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full" style={{ background: cor }} />
                  {label}
                </span>
              ))}
            </div>
            <div className="mt-2">
              {temp ? (
                <TemperaturaMap
                  estacoes={temp.estacoes}
                  selecionada={estacaoTemp}
                  onSelect={setEstacaoTemp}
                />
              ) : (
                <p className="grid h-80 place-items-center rounded-xl border border-border text-sm text-text-mute">
                  {tempErro ?? "Consultando as estações do INMET…"}
                </p>
              )}
            </div>
          </div>
          <aside className="rounded-xl border border-border bg-panel p-3">
            <p className="text-[12px] font-bold">
              Transmitindo · {temp ? temp.estacoes.length : "—"}
            </p>
            <p className="mt-1 text-[11px] text-text-mute">
              {temp
                ? `${temp.operantes} operantes no cadastro · ${temp.semLeitura} sem temperatura nesta hora. Toque uma estação para abrir no mapa.`
                : tempErro ?? "Aguardando o INMET."}
            </p>
            {estacaoFoco(temp, estacaoTemp)}
            <ul className="mt-2 max-h-[min(60vh,560px)] space-y-1 overflow-y-auto">
              {(temp?.estacoes ?? []).map((est) => (
                <li key={est.codigo}>
                  <button
                    type="button"
                    aria-pressed={estacaoTemp === est.codigo}
                    onClick={() => setEstacaoTemp(est.codigo)}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left text-[12px] hover:bg-hover",
                      estacaoTemp === est.codigo && "bg-hover font-bold",
                    )}
                  >
                    <Thermometer className="size-3.5 shrink-0" style={{ color: corTemperatura(est.temp) }} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{est.nome}</span>
                    <span className="font-mono tabular-nums">{est.temp.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} °C</span>
                    <span className="text-[10px] text-text-mute">{est.hora}</span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        </section>

      </div>
    </AppShell>
  );
}

const GOES_ATRASO_MS = 30 * 60 * 1000;

function atrasoLabel(ms: number) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const horas = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${horas} h ${resto} min` : `${horas} h`;
}

function GoesNotice({ goes, loading }: { goes: GoesPayload | null; loading: boolean }) {
  const now = useNow();
  if (loading && !goes?.imageAt) {
    return <p className="mt-1 text-[12px] text-text-mute">Consultando o acervo CPTEC/INPE…</p>;
  }
  if (!goes?.imageAt) {
    return (
      <p className="mt-1 text-[12px] font-semibold text-risco-alto" role="status">
        {goes?.error ?? "Sem hora da imagem. O aviso GOES precisa de uma cena do CPTEC/INPE."}
      </p>
    );
  }
  const age = (now || Date.now()) - goes.imageAt;
  const quando = formatAmazonDateTime(goes.imageAt);
  const atrasada = age >= GOES_ATRASO_MS;
  return (
    <p className={cn("mt-1 text-[12px]", atrasada ? "font-semibold text-risco-alto" : "text-text-mute")} role={atrasada ? "status" : undefined}>
      {atrasada
        ? `Atraso de ${atrasoLabel(age)}. Imagem de ${quando} (Manaus). O CPTEC publica cerca de 10 em 10 min — atualize antes de montar o aviso.`
        : `Imagem recente · ${quando} (Manaus). Canal 13, recorte do Amazonas.`}
    </p>
  );
}

function estacaoFoco(temp: TemperaturaPayload | null, codigo: string | null) {
  const estacao = temp?.estacoes.find((item) => item.codigo === codigo);
  if (!estacao) return null;
  const grau = (valor: number | null, unidade: string) =>
    valor == null ? "—" : `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${unidade}`;
  return (
    <div className="mt-2 rounded-lg border border-border bg-bg/50 p-2">
      <p className="text-[13px] font-black">{estacao.nome}</p>
      <p className="font-mono text-[12px] text-text-mute">{estacao.codigo} · {estacao.hora}</p>
      <dl className="mt-1 grid grid-cols-2 gap-1 text-[12px]">
        <div><dt className="text-text-mute">Temperatura</dt><dd className="font-mono font-bold">{grau(estacao.temp, "°C")}</dd></div>
        <div><dt className="text-text-mute">Sensação</dt><dd className="font-mono font-bold">{grau(estacao.sensacao, "°C")}</dd></div>
        <div><dt className="text-text-mute">Umidade</dt><dd className="font-mono font-bold">{grau(estacao.umidade, "%")}</dd></div>
        <div><dt className="text-text-mute">Vento</dt><dd className="font-mono font-bold">{grau(estacao.vento, "m/s")}</dd></div>
        <div><dt className="text-text-mute">Rajada</dt><dd className="font-mono font-bold">{grau(estacao.rajada, "m/s")}</dd></div>
      </dl>
    </div>
  );
}

function Foco({
  item,
  janela,
  onJanela,
  onFechar,
}: {
  item: RainfallMunicipio;
  janela: Janela;
  onJanela: (id: Janela) => void;
  onFechar: () => void;
}) {
  const atual = item[janela];
  const rotuloAtual = JANELAS.find((opcao) => opcao.id === janela)?.label;
  const temEstacao = item.estacoes.length > 0;
  const estacoes = [...item.estacoes].sort((a, b) => (b[janela] ?? -1) - (a[janela] ?? -1) || a.nome.localeCompare(b.nome, "pt-BR"));
  const topo = Math.max(10, ...JANELAS.map((opcao) => item[opcao.id] ?? 0));
  return (
    <div className="shrink-0 border-b border-border bg-hover/40 px-3 py-2">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 h-10 w-1.5 shrink-0 rounded-full" style={{ background: rainHeatColor(atual, { temEstacao }) }} />
        <div className="min-w-0 flex-1">
          <strong className="block text-sm leading-tight break-words">{item.nome}</strong>
          <p className="text-[11px] text-text-mute">
            {item.bacia}
            {item.observedAt ? ` · leitura ${formatAmazonDateTime(item.observedAt)}` : ""}
          </p>
        </div>
        <div className="text-right">
          <span className="block font-mono text-lg leading-none font-black tabular-nums">
            {temEstacao ? (atual == null ? "—" : formatMm(atual)) : "—"}
          </span>
          <span className="text-[10px] text-text-mute">em {rotuloAtual}</span>
        </div>
        <button type="button" onClick={onFechar} aria-label="Fechar município" className="grid size-7 shrink-0 place-items-center rounded-md text-text-mute hover:bg-hover">
          ×
        </button>
      </div>
      {temEstacao ? (
        <div className="mt-2 grid grid-cols-4 gap-1" role="tablist" aria-label="Janela do acumulado">
          {JANELAS.map((opcao) => {
            const mm = item[opcao.id];
            const ativo = opcao.id === janela;
            return (
              <button
                key={opcao.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => onJanela(opcao.id)}
                className={cn("grid gap-0.5 rounded-lg border px-1.5 py-1 text-left", ativo ? "border-brand bg-panel shadow-sm" : "border-border bg-panel/60 hover:bg-panel")}
              >
                <span className="text-[10px] font-bold text-text-mute">{opcao.label}</span>
                <span className="font-mono text-[12px] font-bold tabular-nums">{mm == null ? "—" : formatMm(mm)}</span>
                <span className="h-1 overflow-hidden rounded-full bg-hover">
                  <span className="block h-full rounded-full" style={{ width: `${mm ? Math.max(4, Math.min(100, (mm / topo) * 100)) : 0}%`, background: rainHeatColor(mm) }} />
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="mt-1 text-[12px] text-text-mute">Sem pluviômetro neste município.</p>
      )}
      {temEstacao ? (
        <>
          <p className="mt-2 text-[10px] font-bold tracking-wide text-text-mute uppercase">
            {estacoes.length} {estacoes.length === 1 ? "estação" : "estações"} · {rotuloAtual}
          </p>
          <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto">
            {estacoes.map((estacao) => (
              <li key={estacao.id} className="flex items-center gap-2 text-[12px]">
                <span className="size-2 shrink-0 rounded-sm" style={{ background: rainHeatColor(estacao[janela]) }} />
                <span className="min-w-0 flex-1 truncate">{estacao.nome}</span>
                {estacao.observedAt ? <span className="shrink-0 text-[10px] text-text-mute">{formatAmazonDateTime(estacao.observedAt).slice(-5)}</span> : null}
                <span className="shrink-0 font-mono font-bold tabular-nums">{estacao[janela] == null ? "sem leitura" : formatMm(estacao[janela])}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
