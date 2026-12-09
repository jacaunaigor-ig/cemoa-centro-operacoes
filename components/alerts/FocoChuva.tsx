"use client";

import { useMemo } from "react";
import { CloudRain } from "lucide-react";
import { focosDeChuva } from "@/lib/foco-chuva";
import { buildMetodologiaPayload } from "@/lib/metodologia-build";
import { RISK_LABELS } from "@/lib/risk";
import { cn } from "@/lib/utils";
import type { RainfallPayload } from "@/lib/types";

const MAX_CHIPS = 5;

type Alvo = { id: string; nome: string; lat: number; lon: number };

const COR: Record<string, string> = {
  ALTO: "border-risco-alto/60 bg-risco-alto/15",
  SEVERO: "border-risco-severo/60 bg-risco-severo/15",
  EXTREMO: "border-risco-extremo/70 bg-risco-extremo/20",
};

/**
 * Faixa sobre o mapa: lista os municípios com chuva intensa (ordenados por nível e IRG),
 * e leva o mapa até eles quando o operador clica (sem reenquadrar sozinha).
 */
export function FocoChuvaMapa({
  rain,
  alvos,
  onPontos,
  onAbrir,
  className,
}: {
  rain: RainfallPayload | null;
  alvos: Alvo[];
  onPontos: (pontos: Array<[number, number]>, maxZoom?: number) => void;
  onAbrir: (nome: string) => void;
  className?: string;
}) {
  const irgPorId = useMemo(() => {
    const mapa: Record<string, number> = {};
    for (const row of buildMetodologiaPayload().municipios) mapa[row.codigo] = row.irg;
    return mapa;
  }, []);

  const focos = useMemo(() => focosDeChuva(rain, alvos, irgPorId), [rain, alvos, irgPorId]);
  const chips = focos.slice(0, MAX_CHIPS);

  return (
    <div className={cn("flex items-center gap-1.5 overflow-x-auto pb-1", className)}>
      {focos.length ? (
        <>
          <button
            type="button"
            onClick={() => onPontos(focos.slice(0, 6).map((f) => [f.lat, f.lon]), 9)}
            title="Enquadrar todos os municípios com chuva intensa"
            className="inline-flex min-h-8 shrink-0 items-center whitespace-nowrap gap-1 rounded-lg border border-risco-alto/60 bg-panel/95 px-2.5 text-[11px] font-bold text-risco-alto shadow hover:bg-hover"
          >
            <CloudRain className="size-3.5" aria-hidden /> {focos.length} em chuva intensa
          </button>
          {chips.map((foco) => (
            <button
              key={foco.id}
              type="button"
              onClick={() => {
                onPontos([[foco.lat, foco.lon]], 11);
                onAbrir(foco.nome);
              }}
              title={`${foco.nome} · ${RISK_LABELS[foco.level]}${foco.irg != null ? ` · IRG ${foco.irg.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}` : ""}`}
              className={cn("inline-flex min-h-8 shrink-0 items-center whitespace-nowrap gap-1 rounded-lg border px-2 text-[11px] font-semibold shadow backdrop-blur", COR[foco.level] ?? "border-border bg-panel/95")}
            >
              {foco.nome}
              <span className="font-mono tabular-nums">
                {foco.mm24h != null ? `${foco.mm24h.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mm` : ""}
              </span>
            </button>
          ))}
        </>
      ) : null}
    </div>
  );
}
