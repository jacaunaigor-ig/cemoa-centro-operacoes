"use client";

import { Wind } from "lucide-react";
import { airLevelFromPm25, airUiInk, type AirLevel } from "@/lib/alert-types";
import { formatUg, formatUgShort } from "@/lib/air-quality-display";
import type { AirFilter, AirQualityPayload } from "@/lib/types";
import { cn } from "@/lib/utils";

export function AirQualityStrip({
  air,
  loading,
  filter,
  onFilter,
  modo24h,
  podeVer24h,
  onModo,
  className,
}: {
  air: AirQualityPayload | null;
  loading: boolean;
  filter: AirFilter;
  onFilter: (next: AirFilter) => void;
  modo24h?: boolean;
  podeVer24h?: boolean;
  onModo?: (modo24h: boolean) => void;
  className?: string;
}) {
  const cov = air?.coverage;
  const pico = cov?.pico;
  const fonte = air && /selva/i.test(air.source) ? "App SELVA" : "PurpleAir";

  return (
    <div
      className={cn(
        "flex flex-nowrap items-center gap-2 overflow-hidden rounded-xl border border-border bg-panel px-2 py-1 shadow-[var(--shadow-card)]",
        className,
      )}
    >
      <Wind className="size-4 shrink-0 text-focus" aria-hidden />
      {onModo ? <AirModoToggle modo24h={modo24h} podeVer24h={podeVer24h} motivo={air?.nota24h} onModo={onModo} /> : null}
      <p className="w-[58%] shrink-0 truncate text-[11px] leading-none text-text">
        <span className="font-bold tracking-wide text-text-mute uppercase">{fonte}</span>
        {loading && !air ? (
          <span className="text-text-mute"> · consultando</span>
        ) : air?.error && !cov?.sensores ? (
          <span className="text-risco-alto"> · monitores indisponíveis</span>
        ) : (
          <>
            {" "}
            · {cov?.comSensor ?? 0}/{cov?.municipiosCemoa ?? 62}
            {pico ? (
              <span className="text-text-mute"> · pico {pico.nome} {formatUg(pico.pm25)}{modo24h ? " (24 h)" : ""}</span>
            ) : (
              <span className="text-text-mute"> · sem leitura válida</span>
            )}
          </>
        )}
      </p>
      <div className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <AirChip active={filter === "TODOS"} onClick={() => onFilter("TODOS")}>
          Todos
        </AirChip>
        <AirChip active={filter === "COM_SENSOR"} onClick={() => onFilter("COM_SENSOR")}>
          Sensor ({cov?.comSensor ?? 0})
        </AirChip>
        <AirChip active={filter === "ATENCAO"} onClick={() => onFilter("ATENCAO")}>
          {modo24h ? "≥15,1" : "≥12,1"} ({cov?.atencao ?? 0})
        </AirChip>
        <AirChip active={filter === "RUIM"} onClick={() => onFilter("RUIM")}>
          {modo24h ? "≥50,1" : "≥35,5"} ({cov?.ruim ?? 0})
        </AirChip>
      </div>
    </div>
  );
}

/** Alternador Tempo real | 24 h da qualidade do ar. Usado na faixa da lista e sobre o mapa. */
export function AirModoToggle({
  modo24h,
  podeVer24h,
  motivo,
  onModo,
  className,
}: {
  modo24h?: boolean;
  podeVer24h?: boolean;
  /** Por que o 24 h está indisponível (aparece como dica do botão). */
  motivo?: string | null;
  onModo: (modo24h: boolean) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Dados em tempo real ou média de 24 h"
      className={cn("flex shrink-0 overflow-hidden rounded-full border border-border text-[10px] font-bold", className)}
    >
      <button
        type="button"
        aria-pressed={!modo24h}
        onClick={() => onModo(false)}
        className={cn("px-2.5 py-1 transition-colors", !modo24h ? "bg-focus/25 text-text" : "bg-hover text-text-mute hover:text-text")}
      >
        Tempo real
      </button>
      <button
        type="button"
        aria-pressed={Boolean(modo24h)}
        disabled={!podeVer24h}
        title={podeVer24h ? "Média de 24 h dos sensores que operam bem" : (motivo ?? "Sem média de 24 h disponível")}
        onClick={() => onModo(true)}
        className={cn("px-2.5 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40", modo24h ? "bg-focus/25 text-text" : "bg-hover text-text-mute hover:text-text")}
      >
        Média 24 h
      </button>
    </div>
  );
}

function AirChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-7 shrink-0 items-center rounded-full border px-2 text-[10px] font-bold transition-colors duration-150 active:scale-[0.97]",
        active
          ? "border-focus/50 bg-focus/20 text-text"
          : "border-border bg-hover text-text-mute hover:text-text",
      )}
    >
      {children}
    </button>
  );
}

export function AirPmBadge({
  rec,
}: {
  rec?: { pm25: number | null; sensors: unknown[]; level?: AirLevel | null; visao?: "24h" } | null;
}) {
  if (!rec || !rec.sensors.length) {
    return <span className="font-mono text-[10px] text-text-mute">s/ sensor</span>;
  }
  if (rec.pm25 == null) {
    return <span className="font-mono text-[10px] text-text-mute">s/ leitura</span>;
  }
  const level = rec.level ?? airLevelFromPm25(rec.pm25);
  return (
    <span
      className="inline-flex items-center gap-1 font-mono text-[10px] font-bold tabular-nums"
      style={{ color: airUiInk(level) }}
      title={rec.visao === "24h" ? `Média de 24 h dos sensores operantes: ${formatUg(rec.pm25)}` : `MP2,5 do pior sensor agora: ${formatUg(rec.pm25)}`}
    >
      <Wind className="size-3.5" />
      {formatUgShort(rec.pm25)}
    </span>
  );
}
