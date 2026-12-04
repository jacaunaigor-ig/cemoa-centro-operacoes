"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HydroStatusBadge } from "@/components/hydrology/HydroStatusBadge";
import { EMERGENCIA_CONTORNO } from "@/lib/situacao-emergencia";
import { DecretosLista } from "@/components/shared/DecretosLista";
import { CotaChart } from "@/components/hydrology/CotaChart";
import {
  HYDRO_STATUS_LABELS,
  limitesDoModo,
  formatHydroRef,
  hydroBoletimDiaIso,
  rotuloSituacao,
  situacaoLeitura,
  statusAtivo,
  tendenciaTexto,
} from "@/lib/hydrology";
import type { HydroPatch } from "@/lib/hydro-overrides";
import type { HydroMode, HydroStation, HydroStatus } from "@/lib/types";
import { cotaOnIso, hydroTodayIso } from "@/lib/hydro-series";
import { cn } from "@/lib/utils";
import { FichaTerritorio } from "@/components/shared/FichaTerritorio";
import { buildHydroFichaLinha } from "@/lib/alert-briefing";

export function HydroDetail({
  station,
  modo,
  admin = false,
  compact = false,
  onClose,
  onSave,
}: {
  station: HydroStation;
  modo: HydroMode;
  admin?: boolean;
  compact?: boolean;
  onClose: () => void;
  onSave?: (patch: HydroPatch) => void;
}) {
  const rec = rotuloSituacao(station);
  const sit = situacaoLeitura(station);
  const vazante = limitesDoModo(station, "vazante");
  const enchente = limitesDoModo(station, "enchente");
  const leituraDoDia = sit.atual;
  const fonteCurta =
    station.cotaFonte === "ANA"
      ? "ANA"
      : station.cotaFonte === "fabric"
        ? "Fabric"
        : station.cotaFonte === "operador"
          ? "Operador"
          : station.fonte;

  if (compact) {
    const limites = modo === "vazante" ? vazante : enchente;
    return (
      <section className="flex min-h-0 max-h-full min-w-0 max-w-full flex-1 flex-col overflow-y-auto overscroll-contain rounded-xl border border-border bg-panel/95 px-3 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-black break-words">{station.municipio}</h3>
            <p className="text-xs text-text-dim break-words">
              {station.calha} · {station.rio}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar detalhe">
            <X />
          </Button>
        </div>

        <p className="mt-1 text-xs font-semibold text-text">{tendenciaTexto(station.tendencia)}</p>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <Metric
            label={leituraDoDia ? "Cota atual" : "Cota recente"}
            value={sit.cotaRecente != null ? `${sit.cotaRecente.toFixed(2)} m` : "Sem leitura"}
          />
          <Metric
            label="Variação 24h"
            value={
              station.variacao != null
                ? `${station.variacao >= 0 ? "+" : ""}${station.variacao.toFixed(2)} m`
                : "—"
            }
          />
        </div>
        <p className="mt-2 text-[11px] font-semibold text-text-dim">
          {station.estacao} · {fonteCurta}
        </p>

        <div className="mt-2">
          <RiskCard
            title={modo === "vazante" ? "Estiagem" : "Inundação"}
            status={modo === "vazante" ? station.statusVazante : station.statusEnchente}
            missing={station.semLeitura}
            moderado={limites.moderado}
            alto={limites.alto}
            active
            slim
            emergencia={modo === "vazante" ? station.emergenciaEstiagem : null}
          />
        </div>

        <div className="mt-2 min-w-0 max-w-full">
          <CotaChart
            station={station}
            status={statusAtivo(station, modo)}
            compact
            limites={[
              { label: "Moderado", value: limites.moderado ?? NaN, color: "#FFEB3B" },
              { label: "Alto", value: limites.alto ?? NaN, color: "#FF9800" },
            ].filter((l) => Number.isFinite(l.value))}
          />
        </div>

        <DecretosLista
          className="mt-2"
          codigo={station.id}
          evento={modo === "vazante" ? "Estiagem" : "Inundação"}
          titulo={modo === "vazante" ? "Decretos de estiagem 2026" : "Decretos de inundação 2026"}
        />

        <Link
          href={`/?municipio=${encodeURIComponent(station.municipio)}&bacia=${encodeURIComponent(station.bacia)}&calha=${encodeURIComponent(station.calha)}`}
          className="mt-2 inline-block text-xs font-bold text-focus hover:underline"
        >
          Chuva no painel de alertas
        </Link>
      </section>
    );
  }

  return (
    <section
      className={cn(
        "min-w-0 max-w-full overflow-y-auto overscroll-contain bg-panel/95 px-4 py-3",
        compact
          ? "min-h-0 max-h-full flex-1 rounded-xl border border-border pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          : "min-h-0 max-h-[min(50%,36rem)] shrink-0 border-t border-border",
      )}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.12em] text-text-mute uppercase">
            Detalhe hidrológico
          </p>
          <h3 className="text-base font-black break-words">{station.municipio}</h3>
          <p className="text-xs text-text-mute break-words">
            {station.calha} · {station.rio}
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar detalhe">
          <X />
        </Button>
      </div>

      <p className="mt-2 font-mono text-[11px] leading-snug break-words text-text-dim">
        {buildHydroFichaLinha(station)}
      </p>
      <p className="mt-2 text-sm font-semibold">{tendenciaTexto(station.tendencia)}</p>
      <FichaTerritorio municipioId={station.id} />

      {admin && onSave ? (
        <HydroAdminForm key={station.id} station={station} onSave={onSave} />
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric
          label={leituraDoDia ? "Cota atual" : "Cota mais recente"}
          value={
            sit.cotaRecente != null ? `${sit.cotaRecente.toFixed(2)} m` : "Sem leitura"
          }
          hint={leituraDoDia ? undefined : sit.data || undefined}
        />
        <Metric
          label="Variação 24h"
          value={
            station.variacao != null
              ? `${station.variacao >= 0 ? "+" : ""}${station.variacao.toFixed(2)} m`
              : "—"
          }
        />
        <Metric label="Estação / código" value={station.estacao} />
        <Metric
          label="Fonte da cota"
          value={
            station.cotaFonte === "ANA"
              ? "ANA · telemetria"
              : station.cotaFonte === "fabric"
                ? "Fabric · monitoramento"
              : station.cotaFonte === "operador"
                ? "Operador"
                : station.fonte
          }
          hint={
            station.cotaFonte === "ANA" && station.cotaLidaEm
              ? new Intl.DateTimeFormat("pt-BR", {
                  timeZone: "America/Manaus",
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                }).format(new Date(station.cotaLidaEm))
              : station.cotaFonte === "fabric" && station.cotaLidaEm
                ? new Intl.DateTimeFormat("pt-BR", {
                    timeZone: "America/Manaus",
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date(station.cotaLidaEm))
              : station.cotaFonte === "ANA"
                ? "Estação automática"
                : station.cotaFonte === "fabric"
                  ? "Painel hidrometeorológico CEMOA"
                : station.fonte === "Defesa Civil AM"
                  ? `Boletim CEMOA · ${formatHydroRef(hydroBoletimDiaIso())}`
                  : undefined
          }
        />
      </div>

      {modo === "enchente" ? (
        <HistoricoCard
          titulo="Máxima histórica"
          extremo={station.maximaHistorica}
          atual={sit.cotaRecente}
          sentido="enchente"
        />
      ) : (
        <HistoricoCard
          titulo="Mínima histórica"
          extremo={station.minimaHistorica}
          atual={sit.cotaRecente}
          sentido="vazante"
        />
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <RiskCard
          title="Estiagem"
          status={station.statusVazante}
          missing={station.semLeitura && modo === "vazante"}
          moderado={vazante.moderado}
          alto={vazante.alto}
          active={modo === "vazante"}
          emergencia={station.emergenciaEstiagem}
        />
        <RiskCard
          title="Inundação"
          status={station.statusEnchente}
          missing={station.semLeitura && modo === "enchente"}
          moderado={enchente.moderado}
          alto={enchente.alto}
          active={modo === "enchente"}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span
          className={
            rec.classe === "atualizado"
              ? "text-xs font-semibold text-live"
              : rec.classe === "sem-leitura"
                ? "text-xs font-semibold text-risco-alto"
                : "text-xs font-semibold text-text-mute"
          }
        >
          {rec.texto}
        </span>
      </div>

      <div className="mt-2 min-w-0 max-w-full">
        <CotaChart
          station={station}
          status={statusAtivo(station, modo)}
          compact={compact}
          limites={[
            {
              label: modo === "vazante" ? "Moderado" : "Moderado",
              value: (modo === "vazante" ? vazante.moderado : enchente.moderado) ?? NaN,
              color: "#FFEB3B",
            },
            {
              label: "Alto",
              value: (modo === "vazante" ? vazante.alto : enchente.alto) ?? NaN,
              color: "#FF9800",
            },
          ].filter((l) => Number.isFinite(l.value))}
        />
      </div>

      <div className="mt-3 min-w-0 max-w-full overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] tracking-wide text-text-mute uppercase">
              <tr>
                <th className="py-1 pr-2">Dia</th>
                {station.dias.slice(Math.max(0, station.dias.length - (compact ? 7 : 14))).map((d, i) => (
                  <th key={`${d}-${i}`} className="py-1 pr-2 font-mono whitespace-nowrap">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="py-1 pr-2 whitespace-nowrap text-text-mute">Cota (m)</td>
                {station.cotas.slice(Math.max(0, station.dias.length - (compact ? 7 : 14))).map((c, i) => (
                  <td key={`${station.dias[Math.max(0, station.dias.length - (compact ? 7 : 14)) + i] ?? i}`} className="py-1 pr-2 font-mono whitespace-nowrap">
                    {c == null ? "—" : c.toFixed(2)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          {station.dias.length > (compact ? 7 : 14) ? (
            <p className="mt-1 text-[10px] text-text-mute">
              {compact ? "Últimos 7 dias da série." : "Últimos 14 dias da série."} Leituras mais antigas entram no gráfico.
            </p>
          ) : null}
      </div>

      <DecretosLista className="mt-3" codigo={station.id} />

      <Link
        href={`/?municipio=${encodeURIComponent(station.municipio)}&bacia=${encodeURIComponent(station.bacia)}&calha=${encodeURIComponent(station.calha)}`}
        className="mt-3 inline-block text-xs font-bold text-focus hover:underline"
      >
        Chuva no painel de alertas
      </Link>
    </section>
  );
}

function HydroAdminForm({
  station,
  onSave,
}: {
  station: HydroStation;
  onSave: (patch: HydroPatch) => void;
}) {
  const today = hydroTodayIso();
  const [cotaData, setCotaData] = useState(today);
  const [cota, setCota] = useState("");
  const [vazante, setVazante] = useState<HydroStatus>(station.statusVazante);
  const [enchente, setEnchente] = useState<HydroStatus>(station.statusEnchente);
  const [semCota, setSemCota] = useState(false);

  const seriesKey = `${station.id}|${station.referencia ?? ""}|${station.cotas.join(",")}`;
  useEffect(() => {
    const v = cotaOnIso(station, cotaData);
    setCota(v != null ? String(v) : "");
    setSemCota(v == null && cotaData === today);
    setVazante(station.statusVazante);
    setEnchente(station.statusEnchente);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seriesKey captures the cota timeline
  }, [seriesKey, cotaData, today, station.statusVazante, station.statusEnchente]);

  return (
    <form
      className="mt-3 rounded-xl border border-brand/35 bg-brand/8 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(cota.replace(",", "."));
        const empty = semCota || !cota.trim();
        onSave({
          cota: empty || !Number.isFinite(n) ? null : n,
          cotaData,
          semLeitura: empty && cotaData === today,
          statusVazante: vazante,
          statusEnchente: enchente,
        });
      }}
    >
      <p className="text-[10px] font-black tracking-[0.12em] text-brand-2 uppercase">
        Atualizar cota e status
      </p>
      <p className="mt-1 text-[11px] text-text-dim">
        Escolha a data da medição — município que fica semanas sem enviar não precisa usar o dia de
        hoje.
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-4">
        <label className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
          Data da cota
          <Input
            type="date"
            value={cotaData}
            max={today}
            onChange={(e) => setCotaData(e.target.value || today)}
            className="mt-1"
            aria-label="Data da cota"
          />
        </label>
        <label className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
          Cota (m)
          <Input
            value={cota}
            onChange={(e) => {
              setCota(e.target.value);
              setSemCota(e.target.value.trim() === "" && cotaData === today);
            }}
            inputMode="decimal"
            disabled={semCota}
            className="mt-1"
            aria-label="Cota em metros"
          />
        </label>
        <label className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
          Estiagem
          <select
            className="hydro-select mt-1"
            value={vazante}
            onChange={(e) => setVazante(e.target.value as HydroStatus)}
          >
            {(["NORMAL", "MODERADO", "ALTO", "SEVERO"] as const).map((s) => (
              <option key={s} value={s}>
                {HYDRO_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
          Inundação
          <select
            className="hydro-select mt-1"
            value={enchente}
            onChange={(e) => setEnchente(e.target.value as HydroStatus)}
          >
            {(["NORMAL", "MODERADO", "ALTO", "SEVERO"] as const).map((s) => (
              <option key={s} value={s}>
                {HYDRO_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="mt-2 flex items-center gap-2 text-xs text-text-dim">
        <input
          type="checkbox"
          checked={semCota}
          onChange={(e) => setSemCota(e.target.checked)}
        />
        Sem cota nesta data (o grau permanece no mapa)
      </label>
      <Button type="submit" size="sm" className="mt-2">
        Salvar cota e status
      </Button>
    </form>
  );
}

function HistoricoCard({
  titulo,
  extremo,
  atual,
  sentido,
}: {
  titulo: string;
  extremo?: { data: string | null; cota: number } | null;
  atual: number | null;
  sentido: "enchente" | "vazante";
}) {
  const delta =
    extremo && atual != null ? Math.round((atual - extremo.cota) * 100) / 100 : null;
  return (
    <div className="mt-3 rounded-lg border border-border bg-bg/40 px-3 py-2.5">
      <small className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
        {titulo}
      </small>
      {extremo ? (
        <>
          <p className="font-mono text-lg font-black tabular-nums">
            {extremo.cota.toFixed(2)}
            <span className="ml-1 text-[11px] font-semibold text-text-mute">m</span>
          </p>
          <p className="text-[11px] text-text-dim">
            {extremo.data ? `Registrada em ${extremo.data}` : "Data não informada no boletim"}
            {delta != null
              ? sentido === "enchente"
                ? ` · ${delta >= 0 ? `${delta.toFixed(2)} m acima` : `${Math.abs(delta).toFixed(2)} m abaixo`} da máxima`
                : ` · ${delta <= 0 ? `${Math.abs(delta).toFixed(2)} m abaixo` : `${delta.toFixed(2)} m acima`} da mínima`
              : ""}
          </p>
        </>
      ) : (
        <p className="mt-0.5 text-[13px] font-semibold text-text">
          Sem {sentido === "enchente" ? "máxima" : "mínima"} histórica neste recorte.
        </p>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-bg/40 px-3 py-2">
      <small className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
        {label}
      </small>
      <p className="font-mono text-sm font-bold break-words">{value}</p>
      {hint ? <p className="text-[10px] leading-snug break-words text-text-mute">{hint}</p> : null}
    </div>
  );
}

function RiskCard({
  title,
  status,
  missing,
  moderado,
  alto,
  active,
  slim = false,
  emergencia = null,
}: {
  title: string;
  status: HydroStation["statusVazante"];
  missing: boolean;
  moderado: number | null;
  alto: number | null;
  active: boolean;
  slim?: boolean;
  emergencia?: { decreto: boolean; municipal: boolean } | null;
}) {
  return (
    <div
      className={
        active
          ? "rounded-lg border border-brand/40 bg-brand/8 px-3 py-2"
          : "rounded-lg border border-border px-3 py-2"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold">{title}</span>
        <HydroStatusBadge status={status} missing={missing} />
      </div>
      {emergencia ? (
        <p className="mt-1.5 rounded-md border border-dashed px-2 py-1 text-[11px] font-bold" style={{ borderColor: EMERGENCIA_CONTORNO, color: EMERGENCIA_CONTORNO }}>
          Sob situação de emergência por estiagem
          <span className="block text-[10px] font-semibold text-text-mute">
            {emergencia.decreto
              ? "Decreto de estiagem reconhecido (estadual e/ou federal)"
              : emergencia.municipal
                ? "Decreto municipal de estiagem, sem reconhecimento ainda"
                : "Sem decreto de estiagem registrado no COP"}{" "}
            · independe do risco acima
          </span>
        </p>
      ) : null}
      {slim ? null : <p className="mt-1 text-[10px] text-text-mute">Grau · Defesa Civil AM</p>}
      <div className={cn("grid grid-cols-2 gap-2 text-[11px] text-text-mute", slim ? "mt-1.5" : "mt-2")}>
        <div>
          Moderado{" "}
          <b className="block font-mono text-text">
            {moderado != null ? `${moderado.toFixed(2)} m` : "—"}
          </b>
        </div>
        <div>
          Alto{" "}
          <b className="block font-mono text-text">
            {alto != null ? `${alto.toFixed(2)} m` : "—"}
          </b>
        </div>
      </div>
      {slim ? null : <p className="mt-1.5 text-[10px] text-text-mute">Limiar de cota · ANA</p>}
    </div>
  );
}
