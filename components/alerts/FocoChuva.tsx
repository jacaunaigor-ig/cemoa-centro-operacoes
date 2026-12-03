"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CloudRain, Crosshair, LocateFixed } from "lucide-react";
import { assinaturaFocos, focoMudou, focosDeChuva, MANAUS_CENTRO, type FocoChuva } from "@/lib/foco-chuva";
import { buildMetodologiaPayload } from "@/lib/metodologia-build";
import { RISK_LABELS } from "@/lib/risk";
import { cn } from "@/lib/utils";
import type { RainfallPayload } from "@/lib/types";

const AUTO_KEY = "cemoa_foco_chuva_auto_v1";
const MAX_CHIPS = 5;

type Alvo = { id: string; nome: string; lat: number; lon: number };

const COR: Record<string, string> = {
  ALTO: "border-risco-alto/60 bg-risco-alto/15",
  SEVERO: "border-risco-severo/60 bg-risco-severo/15",
  EXTREMO: "border-risco-extremo/70 bg-risco-extremo/20",
};

/**
 * Faixa sobre o mapa: lista os municípios com chuva intensa (ordenados por nível e IRG),
 * leva o mapa até eles e, com o foco automático ligado, reenquadra sozinha quando surge
 * um foco novo ou mais grave. Manaus tem atalho próprio, com ou sem chuva.
 */
export function FocoChuvaMapa({
  rain,
  alvos,
  bloqueado,
  onPontos,
  onAbrir,
  className,
}: {
  rain: RainfallPayload | null;
  alvos: Alvo[];
  /** Há município aberto, edição ou desenho: o foco automático não puxa o mapa. */
  bloqueado: boolean;
  onPontos: (pontos: Array<[number, number]>, maxZoom?: number) => void;
  onAbrir: (nome: string) => void;
  className?: string;
}) {
  const [auto, setAuto] = useState(true);
  const [lido, setLido] = useState(false);
  const anterior = useRef<FocoChuva[]>([]);

  useEffect(() => {
    try {
      if (localStorage.getItem(AUTO_KEY) === "0") setAuto(false);
    } catch {
      /* sem storage: mantém ligado nesta sessão */
    }
    setLido(true);
  }, []);

  const irgPorId = useMemo(() => {
    const mapa: Record<string, number> = {};
    for (const row of buildMetodologiaPayload().municipios) mapa[row.codigo] = row.irg;
    return mapa;
  }, []);

  const focos = useMemo(() => focosDeChuva(rain, alvos, irgPorId), [rain, alvos, irgPorId]);
  const assinatura = assinaturaFocos(focos);

  useEffect(() => {
    if (!lido) return;
    const mudou = focoMudou(anterior.current, focos);
    anterior.current = focos;
    if (!auto || bloqueado || !mudou || !focos.length) return;
    const [primeiro] = focos;
    const prioritarios = focos.slice(0, 4).map((f) => [f.lat, f.lon] as [number, number]);
    const pontos = focos.length === 1 ? ([[primeiro.lat, primeiro.lon]] as Array<[number, number]>) : prioritarios;
    // O mapa carrega e se ajusta ao Amazonas depois da montagem: reaplica o foco até assentar.
    const timers = [0, 1200, 2800].map((ms) => window.setTimeout(() => onPontos(pontos, 10), ms));
    return () => timers.forEach((t) => window.clearTimeout(t));
    // assinatura resume o conteúdo de focos; evita reenquadrar a cada nova leitura igual.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assinatura, auto, bloqueado, lido]);

  function alternar() {
    const proximo = !auto;
    setAuto(proximo);
    try {
      localStorage.setItem(AUTO_KEY, proximo ? "1" : "0");
    } catch {
      /* preferência vale só nesta sessão */
    }
    if (proximo && focos.length) onPontos(focos.slice(0, 4).map((f) => [f.lat, f.lon]), 10);
  }

  const manaus = alvos.find((a) => a.nome === "Manaus");
  const chips = focos.slice(0, MAX_CHIPS);

  return (
    <div className={cn("flex items-center gap-1.5 overflow-x-auto pb-1", className)}>
      <button
        type="button"
        onClick={() => onPontos([manaus ? [manaus.lat, manaus.lon] : MANAUS_CENTRO], 11)}
        title="Centralizar o mapa em Manaus"
        className="inline-flex min-h-8 shrink-0 items-center whitespace-nowrap gap-1 rounded-lg border border-border bg-panel/95 px-2.5 text-[11px] font-bold shadow hover:bg-hover"
      >
        <LocateFixed className="size-3.5" aria-hidden /> Manaus
      </button>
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
      <button
        type="button"
        aria-pressed={auto}
        onClick={alternar}
        title={auto ? "Foco automático ligado: o mapa vai aos municípios com chuva intensa" : "Ligar o foco automático em chuva intensa"}
        className={cn(
          "inline-flex min-h-8 shrink-0 items-center whitespace-nowrap gap-1 rounded-lg border px-2 text-[11px] font-bold shadow",
          auto ? "border-brand bg-brand text-white" : "border-border bg-panel/95 hover:bg-hover",
        )}
      >
        <Crosshair className="size-3.5" aria-hidden /> Auto
      </button>
    </div>
  );
}
