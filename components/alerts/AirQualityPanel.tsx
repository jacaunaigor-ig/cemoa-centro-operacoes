"use client";

import { ExternalLink, Wind } from "lucide-react";
import { RiskBadge } from "@/components/shared/RiskBadge";
import { AIR_LABELS, AIR_RANGES, airLevelFromPm25 } from "@/lib/alert-types";
import {
  AIR_NETWORK_LABELS,
  airApoio,
  formatUg,
  pm25ToUsAqi,
  PURPLEAIR_MAP_URL,
  purpleAirSensorUrl,
  SELVA_URL,
} from "@/lib/air-quality-display";
import { comorbidadeDo, CONDICOES_QAR, LACUNAS_QAR } from "@/lib/comorbidade";
import { sensorDesconsiderado } from "@/lib/sensor-defeito";
import type { AirQualityMunicipio } from "@/lib/types";
import { formatAmazonDateTime, formatRelative } from "@/lib/utils";

export function AirQualityPanel({ rec }: { rec: AirQualityMunicipio }) {
  const latest = rec.observedAt;
  const sensors = [...rec.sensors].sort((a, b) => {
    const aFora = sensorDesconsiderado(a.name) ? 1 : 0;
    const bFora = sensorDesconsiderado(b.name) ? 1 : 0;
    return aFora - bFora || b.pm25 - a.pm25;
  });
  const apoio = airApoio(rec);
  const comorb = comorbidadeDo(rec.id);
  const level = rec.level ?? (rec.pm25 != null ? airLevelFromPm25(rec.pm25) : null);

  return (
    <div className="mt-3 rounded-lg border border-border bg-bg/40 p-2.5">
      <div className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-md bg-focus/12 text-focus">
          <Wind className="size-4" />
        </span>
        <div className="min-w-0">
          <small className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
            App SELVA / PurpleAir
          </small>
          <p className="text-xs text-text-mute">
            {sensors.length} {sensors.length === 1 ? "monitor" : "monitores"}
            {latest ? ` · ${formatAmazonDateTime(latest)}` : ""}
          </p>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-md border border-border bg-panel/60 px-2 py-1.5">
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">
            Tempo real
          </small>
          <strong className="font-mono text-sm tabular-nums">
            {formatUg(rec.pm25)}
            {rec.pm25 != null ? ` · AQI ${pm25ToUsAqi(rec.pm25)}` : ""}
          </strong>
        </div>
        <div className="rounded-md border border-border bg-panel/60 px-2 py-1.5">
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">
            1 h
          </small>
          <strong className="font-mono text-sm tabular-nums">{formatUg(rec.pm25Hour)}</strong>
        </div>
        <div className="rounded-md border border-border bg-panel/60 px-2 py-1.5">
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">
            24 h
          </small>
          <strong className="font-mono text-sm tabular-nums">{formatUg(rec.pm25Day)}</strong>
        </div>
      </div>
      <div className="mt-1.5 rounded-md border border-border bg-panel/60 px-2 py-1.5 text-center">
        <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">
          Faixa · pior sensor agora
        </small>
        <strong className="text-sm">
          {level ? AIR_LABELS[level] : "—"}
          {level ? (
            <span className="ml-1 text-[10px] font-semibold text-text-mute">
              {AIR_RANGES[level]}
            </span>
          ) : null}
        </strong>
      </div>

      {apoio ? (
        <div className="mt-2 rounded-md border border-focus/30 bg-focus/8 px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
              Classificação automática
            </span>
            <RiskBadge level={apoio.level} />
          </div>
          <p className="mt-1 text-xs leading-snug text-text-dim">{apoio.motivo}</p>
        </div>
      ) : null}

      {comorb ? (
        <div className="mt-2 rounded-md border border-border bg-panel/60 px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
              Saúde · quem sofre mais com o ar ruim
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${comorb.baixaConfiabilidade ? "bg-risco-alto/20 text-risco-alto" : "bg-hover text-text-mute"}`}
              title="Confiabilidade da estimativa de prevalência no município"
            >
              Confiabilidade {comorb.confiabilidade.toLowerCase()}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center">
            <div>
              <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">1+ condição</small>
              <strong className="font-mono text-sm tabular-nums">{comorb.prev1MaisPct.toLocaleString("pt-BR")}%</strong>
              {comorb.pessoas1Mais != null ? (
                <span className="block text-[10px] text-text-mute">≈ {comorb.pessoas1Mais.toLocaleString("pt-BR")} pessoas</span>
              ) : null}
            </div>
            <div>
              <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">2+ condições</small>
              <strong className="font-mono text-sm tabular-nums">{comorb.prev2MaisPct.toLocaleString("pt-BR")}%</strong>
              {comorb.pessoas2Mais != null ? (
                <span className="block text-[10px] text-text-mute">≈ {comorb.pessoas2Mais.toLocaleString("pt-BR")} pessoas</span>
              ) : null}
            </div>
            <div>
              <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">IVS_QAr</small>
              <strong className="font-mono text-sm tabular-nums">{comorb.ivs.toLocaleString("pt-BR")}/100</strong>
              <span className="block text-[10px] text-text-mute">FE_QAr {comorb.fe.toLocaleString("pt-BR")}</span>
            </div>
          </div>
          <p className="mt-1.5 text-[10px] leading-snug text-text-mute">
            {comorb.baixaConfiabilidade ? "Confiabilidade baixa: use como ordem de grandeza. " : ""}
            Inclui {CONDICOES_QAR.join(", ").toLowerCase()}. Fora da base: {LACUNAS_QAR.join(" e ").toLowerCase()}. Estimativa PNS 2019 × população, não é contagem de pacientes.
          </p>
        </div>
      ) : null}

      <p className="mt-2 text-[10px] leading-snug text-text-mute">
        O App SELVA pinta o município com o pior sensor em tempo real (10 min / atual / 1 h), sem média de 24 h. Faixas iguais ao PurpleAir (US AQI): Boa 0–12, Moderada 12,1–35,4, Ruim 35,5–55,4, Muito ruim 55,5–150,4 e Péssima &gt;150,4 µg/m³. Boa permanece sem cor. A classificação do operador prevalece. Horários em Manaus (UTC-4). Leitura de baixo custo, não substitui estação regulatória.
      </p>

      <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs">
        <a href={SELVA_URL} target="_blank" rel="noreferrer" className="font-semibold text-focus hover:underline">
          App SELVA
        </a>
        <a
          href={PURPLEAIR_MAP_URL}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-focus hover:underline"
        >
          Mapa PurpleAir
        </a>
      </p>

      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[280px] text-left text-[11px]">
          <thead className="sticky top-0 bg-bg/95 text-[10px] font-semibold tracking-wide text-text-mute uppercase">
            <tr>
              <th className="py-1 pr-2 font-semibold">Monitor</th>
              <th className="py-1 pr-2 text-right font-semibold">MP2,5</th>
              <th className="py-1 pr-2 text-right font-semibold">°C</th>
              <th className="py-1 text-right font-semibold">
                <span className="sr-only">Mapa</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sensors.map((s) => (
              <tr key={s.sensorIndex} className="border-t border-border/70 hover:bg-hover">
                <td className="max-w-[14rem] py-1.5 pr-2">
                  <span className="block font-semibold break-words text-text">{s.name}</span>
                  <span className="block text-[10px] leading-snug break-words text-text-mute">
                    {AIR_NETWORK_LABELS[s.network]}
                    {s.indoor ? " · interno" : " · externo"}
                    {s.kmSede != null ? ` · ${s.kmSede.toLocaleString("pt-BR")} km` : ""}
                    {sensorDesconsiderado(s.name)
                      ? " · desconsiderado · sensor com defeito"
                      : s.anomalous
                        ? " · anômalo"
                        : ""}
                    {` · ${formatRelative(s.lastSeen)}`}
                  </span>
                </td>
                <td className="py-1 pr-2 text-right font-mono font-bold tabular-nums">
                  {formatUg(s.pm25)}
                </td>
                <td className="py-1 pr-2 text-right font-mono tabular-nums text-text-dim">
                  {s.temperatureC != null
                    ? s.temperatureC.toLocaleString("pt-BR", { maximumFractionDigits: 1 })
                    : "—"}
                </td>
                <td className="py-1 text-right">
                  {s.sensorIndex ? (
                    <a
                      href={purpleAirSensorUrl(s.sensorIndex)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex size-7 items-center justify-center text-focus hover:bg-hover"
                      title={`PurpleAir · ${s.name}`}
                      aria-label={`Abrir ${s.name} no mapa PurpleAir`}
                    >
                      <ExternalLink className="size-3.5" />
                    </a>
                  ) : (
                    <span className="text-text-mute">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
