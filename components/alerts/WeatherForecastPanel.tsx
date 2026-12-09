"use client";

import { useEffect, useState } from "react";
import { CloudRain, CloudSun, Thermometer } from "lucide-react";
import { fetchJson } from "@/lib/client";
import { norteDe, vistaDoDia } from "@/lib/cemoa-norte";
import { CemoaMeteograma } from "@/components/meteorologia/CemoaMeteograma";
import { indicativoChuva } from "@/lib/boletim-chuva";
import { RISK_COLORS, RISK_LABELS } from "@/lib/risk";
import type { ModeloChuva, PrevisaoLote } from "@/lib/open-meteo";
import { formatMm, formatMmShort } from "@/lib/rainfall-display";
import { STATIC_DEPLOY } from "@/lib/site";
import type { RainfallMunicipio, WeatherForecast } from "@/lib/types";
import { cn, formatAmazonDateTime } from "@/lib/utils";
import {
  formatTempC,
  periodLabel,
} from "@/lib/weather-forecast";

export function useWeatherForecast(ibge?: string) {
  const [data, setData] = useState<WeatherForecast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(ibge) && !STATIC_DEPLOY);

  useEffect(() => {
    if (!ibge || STATIC_DEPLOY) {
      setLoading(false);
      setData(null);
      setError(STATIC_DEPLOY && ibge ? "Previsão INMET indisponível no modo estático." : null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchJson<WeatherForecast>(`/api/weather?ibge=${encodeURIComponent(ibge)}`)
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setError(payload.error);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setData(null);
        setError(err instanceof Error ? err.message : "Não foi possível carregar a previsão.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ibge]);

  return { data, error, loading };
}

export function WeatherForecastPanel({
  ibge,
  nome,
  rain,
  forecast,
}: {
  ibge: string;
  nome: string;
  rain?: RainfallMunicipio | null;
  forecast?: ReturnType<typeof useWeatherForecast>;
}) {
  const local = useWeatherForecast(forecast ? undefined : ibge);
  const { data, error, loading } = forecast ?? local;

  const today = data?.today;
  const now = data?.now;
  const station = data?.station;
  const tempMax = now?.tempMax ?? today?.tempMax ?? station?.tempMaxObs ?? null;
  const tempMin = now?.tempMin ?? today?.tempMin ?? station?.tempMinObs ?? null;

  return (
    <div className="mt-3 rounded-lg border border-border bg-bg/40 p-2.5">
      <div className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-md bg-focus/12 text-focus">
          <CloudSun className="size-4" />
        </span>
        <div className="min-w-0">
          <small className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
            Tempo
          </small>
          <p className="text-xs leading-snug text-text-mute">
            {now
              ? `${periodLabel(now.period)} · ${now.resumo ?? "—"}`
              : loading
                ? "Consultando CEMADEN e INMET…"
                : nome}
          </p>
        </div>
      </div>

      <SectionLabel icon={<CloudRain className="size-3.5" />}>Chuva · CEMADEN · mm</SectionLabel>
      <div className="mt-1.5 grid grid-cols-5 gap-1">
        <ClimaStat label="1 h" value={rain ? formatMmShort(rain.mm1h) : "—"} />
        <ClimaStat label="6 h" value={rain ? formatMmShort(rain.mm6h) : "—"} />
        <ClimaStat label="24 h" value={rain ? formatMmShort(rain.mm24h) : "—"} />
        <ClimaStat label="72 h" value={rain ? formatMmShort(rain.mm72h) : "—"} />
        <ClimaStat
          label="7 d"
          value="—"
          title="CEMADEN publica até 96 h. A série de 7 dias do INMET Tempo não está disponível."
        />
      </div>
      {rain?.mm96h != null ? (
        <p className="mt-1 text-center text-[10px] leading-snug text-text-mute">
          96 h: {formatMm(rain.mm96h)} · teto do CEMADEN
        </p>
      ) : rain === null ? (
        <p className="mt-1 text-center text-[10px] text-text-mute">Sem pluviômetro CEMADEN neste município.</p>
      ) : (
        <p className="mt-1 text-center text-[10px] leading-snug text-text-mute">
          Sem série de 7 dias · CEMADEN fecha em 96 h
        </p>
      )}

      <SectionLabel icon={<Thermometer className="size-3.5" />}>Temperatura · INMET</SectionLabel>
      {loading && !data ? (
        <p className="mt-1.5 text-center text-[11px] text-text-mute">Carregando temperatura da estação…</p>
      ) : (
        <>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            <ClimaStat label="Atual" value={formatTempC(station?.tempNow)} />
            <ClimaStat label="Máxima" value={formatTempC(tempMax)} />
            <ClimaStat label="Mínima" value={formatTempC(tempMin)} />
          </div>
          {station ? (
            <p className="mt-1 text-center text-[10px] leading-snug text-text-mute">
              {station.codigo} {station.nome}
              {station.km != null ? ` · ${station.km.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} km` : ""}
              {station.observedAt ? ` · ${formatAmazonDateTime(station.observedAt)}` : ""}
            </p>
          ) : (
            <p className="mt-1 text-center text-[10px] text-text-mute">
              Sem leitura da estação; máxima e mínima da previsão do dia.
            </p>
          )}
        </>
      )}

      <SectionLabel icon={<CloudSun className="size-3.5" />}>Previsão · CEMOA</SectionLabel>
      <CemoaNoAlerta ibge={ibge} rain={rain} />

      {error && (data?.days.length || station) ? (
        <p className="mt-1.5 text-center text-[10px] text-risco-alto">{error}</p>
      ) : null}

      <p className="mt-2 text-center text-[10px] leading-snug text-text-mute">
        Temperatura observada no INMET. A chuva prevista é a rodada CEMOA; o CEMADEN confirma o que já caiu.
      </p>
    </div>
  );
}

function CemoaNoAlerta({ ibge, rain }: { ibge: string; rain?: RainfallMunicipio | null }) {
  const [lote, setLote] = useState<PrevisaoLote | null>(null);
  const [falha, setFalha] = useState<string | null>(null);

  useEffect(() => {
    if (STATIC_DEPLOY) return;
    let cancel = false;
    lerLoteCemoa()
      .then((data) => {
        if (!cancel) setLote(data);
      })
      .catch((err: unknown) => {
        if (!cancel) setFalha(err instanceof Error ? err.message : "Sem rodada CEMOA.");
      });
    return () => {
      cancel = true;
    };
  }, []);

  const bruto = lote?.municipios.find((ponto) => ponto.id === ibge) ?? null;
  const indice = bruto?.dias?.findIndex((dia) => dia.data === lote?.diaOperacional) ?? 0;
  const ponto = bruto ? vistaDoDia(bruto, indice >= 0 ? indice : 0) : null;
  const norte = ponto ? norteDe(ponto, rain, lote?.vigente === false ? null : (lote?.diaOperacional ?? null)) : null;
  const sinal = ponto ? indicativoChuva(ponto) : null;

  if (STATIC_DEPLOY) {
    return <p className="mt-1.5 text-center text-[11px] text-text-mute">Previsão CEMOA indisponível no modo estático.</p>;
  }
  if (!ponto) {
    return <p className="mt-1.5 text-center text-[11px] text-text-mute">{falha ?? "Lendo a rodada CEMOA…"}</p>;
  }
  if (lote?.vigente === false) {
    return (
      <p role="alert" className="mt-1.5 rounded-md border border-amber-500/60 bg-amber-500/15 px-2 py-1 text-center text-[11px] leading-snug font-semibold text-text">
        Sem previsão vigente para hoje: a última rodada CEMOA é de {lote.diaRodada ? `${lote.diaRodada.slice(8, 10)}/${lote.diaRodada.slice(5, 7)}` : "data não informada"}.
      </p>
    );
  }
  const diaSerie = bruto?.dias?.find((dia) => dia.data === lote?.diaOperacional) ?? null;
  const consenso = (bruto?.consenso ?? "").replace(/^somente\s+/i, "").split("·").map((parte) => parte.trim()).filter(Boolean);
  const nivelConsenso = consenso.map((parte) => parte.toLowerCase().replace("é", "e")).find((parte) => ["alto", "medio", "baixo"].includes(parte));
  const modelosRodada = consenso.filter((parte) => /^(ecmwf|icon|gfs)$/i.test(parte)).map((parte) => parte.toUpperCase());
  return (
    <div className="mt-1.5 grid gap-1.5">
      <p className="text-center text-[11px] leading-snug text-text-mute">
        {ponto.categoria || "tempo variável"}
        {ponto.periodo ? `, ${ponto.periodo.toLowerCase()}` : ""}
        {modelosRodada.length ? ` · ${modelosRodada.join(" + ")}` : ""}
        {nivelConsenso ? ` · consenso ${nivelConsenso === "medio" ? "médio" : nivelConsenso}` : ""}
      </p>
      {sinal ? (
        <p
          className="rounded-lg border border-border px-2 py-1.5 text-[11px] leading-snug text-text"
          style={{ background: `${RISK_COLORS[sinal.nivel]}18` }}
        >
          <strong>{RISK_LABELS[sinal.nivel]}</strong> · {sinal.texto}
        </p>
      ) : (
        <p className="text-center text-[11px] leading-snug text-text">
          Mais provável {formatMmShort(ponto.precip24hMm)} mm · acumulado máximo {formatMmShort(ponto.chuvaP90)} mm
        </p>
      )}
      <div className="grid grid-cols-3 gap-1">
        <ClimaStat label="Mais provável" value={`${formatMmShort(ponto.precip24hMm)} mm`} />
        <ClimaStat label="Máximo" value={`${formatMmShort(ponto.chuvaP90)} mm`} />
        <ClimaStat label="Chance" value={ponto.prob24h != null ? `${Math.round(ponto.prob24h)}%` : "—"} />
      </div>
      <div className="grid grid-cols-2 gap-1">
        <ClimaStat label="Máxima" value={ponto.tempMaxC != null ? `${Math.round(ponto.tempMaxC)}°` : "—"} />
        <ClimaStat label="Mínima" value={ponto.tempMinC != null ? `${Math.round(ponto.tempMinC)}°` : "—"} />
      </div>
      {diaSerie?.ecmwf || diaSerie?.icon ? (
        <div className="grid gap-0.5 rounded-lg border border-border bg-bg/40 p-1.5">
          <LinhaModelo nome="ECMWF" modelo={diaSerie.ecmwf} />
          <LinhaModelo nome="ICON" modelo={diaSerie.icon} />
        </div>
      ) : null}
      <CemoaMeteograma dias={bruto?.dias ?? []} ativo={lote?.diaOperacional} compact />
      <p className="text-center text-[10px] leading-snug text-text-mute">
        {rain
          ? `Pluviômetro nas últimas 24 h: ${formatMm(rain.mm24h)}${rain.estacoes.length ? `, em ${rain.estacoes.length} ${rain.estacoes.length === 1 ? "estação" : "estações"}` : ""}.`
          : "Sem pluviômetro neste município."}
      </p>
      <p className={cn("text-center text-[10px] leading-snug", norte?.nivel === "confirmada" ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-text-mute")}>
        {norte?.texto}
      </p>
    </div>
  );
}

function LinhaModelo({ nome, modelo }: { nome: string; modelo?: ModeloChuva | null }) {
  if (!modelo) return null;
  return (
    <p className="flex items-baseline justify-between gap-2 px-1 text-[11px]">
      <span className="font-bold">{nome}</span>
      <span className="font-mono tabular-nums">
        {formatMm(modelo.p50)} · máx {formatMm(modelo.p90)} · {Math.round(modelo.prob)}%
        {modelo.tempMax != null ? ` · ${Math.round(modelo.tempMax)}°` : ""}
      </span>
    </p>
  );
}

let loteCemoa: Promise<PrevisaoLote> | null = null;

function lerLoteCemoa() {
  if (!loteCemoa) {
    loteCemoa = fetchJson<PrevisaoLote>("/api/meteorologia/previsao").catch((err: unknown) => {
      loteCemoa = null;
      throw err;
    });
  }
  return loteCemoa;
}

function SectionLabel({ icon, children }: { icon: React.ReactNode; children: string }) {
  return (
    <p className="mt-3 flex items-center justify-center gap-1.5 text-[10px] font-bold tracking-[0.12em] text-text-mute uppercase">
      <span className="text-focus">{icon}</span>
      {children}
    </p>
  );
}

function ClimaStat({
  label,
  value,
  title,
}: {
  label: string;
  value: string;
  title?: string;
}) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-md border border-border bg-panel/60 px-1 py-1.5 text-center"
      title={title}
    >
      <small className="block w-full text-[9px] font-bold tracking-wide text-text-mute uppercase">
        {label}
      </small>
      <strong className="break-words font-mono text-[11px] leading-tight tabular-nums sm:text-sm">{value}</strong>
    </div>
  );
}
