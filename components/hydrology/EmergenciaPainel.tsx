"use client";

import { useMemo, useState } from "react";
import { Siren } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cenarioComEmergencia, fonteDoCenario, SITUACAO_COR, SITUACAO_ROTULO, separarPorSituacao, type SituacaoOficial } from "@/lib/situacao-emergencia";
import type { HydroMode, HydroStation } from "@/lib/types";
import { cn } from "@/lib/utils";

function dataBr(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("pt-BR", { timeZone: "America/Manaus", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Municípios em situação de emergência no cenário oficial; o Alerta do painel de origem aparece como Risco alto. */
export function EmergenciaPainel({
  modo,
  stations,
  selected,
  onSelect,
}: {
  modo: HydroMode;
  stations: HydroStation[];
  selected: string | null;
  onSelect: (station: HydroStation) => void;
}) {
  const [busca, setBusca] = useState("");
  const cenario = modo === "enchente" ? "inundacao" : "estiagem";
  const grupos = useMemo(() => separarPorSituacao(stations, cenario), [stations, cenario]);
  const info = fonteDoCenario(cenario);
  if (!cenarioComEmergencia(cenario)) return null;
  const termo = busca.trim().toLowerCase();
  const filtra = (lista: HydroStation[]) => (termo ? lista.filter((s) => s.municipio.toLowerCase().includes(termo)) : lista);

  const grupo = (titulo: string, lista: HydroStation[], cor: string) => (
    <section>
      <h4 className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-text">
        <span className="size-2.5 rounded-sm" style={{ background: cor }} />
        {titulo} · {lista.length}
      </h4>
      <ul className="flex flex-wrap gap-1">
        {lista.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onSelect(s)}
              className={cn(
                "rounded-md border px-1.5 py-0.5 text-[11px] font-semibold hover:bg-hover",
                selected === s.municipio ? "border-brand bg-brand/15" : "border-border bg-panel-2",
              )}
            >
              {s.municipio}
            </button>
          </li>
        ))}
        {lista.length === 0 ? <li className="text-[11px] text-text-mute">Nenhum no recorte.</li> : null}
      </ul>
    </section>
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-full border border-risco-severo/60 bg-risco-severo/10 px-2.5 py-1 text-[11px] font-bold text-risco-severo hover:bg-risco-severo/20"
          title="Municípios em situação de emergência (cenário oficial de estiagem)"
        >
          <Siren className="size-3.5" aria-hidden />
          Municípios em situação de emergência · {grupos.EMERGENCIA.length}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-[min(26rem,calc(100vw-1rem))] space-y-3 overflow-y-auto">
        <div>
          <p className="text-xs font-bold text-text">Situação oficial · {cenario === "inundacao" ? "inundação" : "estiagem"}</p>
          <p className="text-[10px] text-text-mute">
            {info.fonte}.{info.atualizadoEm ? ` Lido em ${dataBr(info.atualizadoEm)} (Manaus).` : ""} Alerta = risco alto, Atenção = risco moderado, Normalidade = risco baixo.
          </p>
        </div>
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar município"
          aria-label="Buscar município na lista de situação oficial"
          className="w-full rounded-lg border border-border bg-panel-2 px-2 py-1 text-[12px]"
        />
        {(["EMERGENCIA", "RISCO_ALTO", "RISCO_MODERADO", "RISCO_BAIXO"] as SituacaoOficial[])
          .filter((k) => k === "EMERGENCIA" || grupos[k].length > 0)
          .map((k) => <div key={k}>{grupo(SITUACAO_ROTULO[k], filtra(grupos[k]), SITUACAO_COR[k])}</div>)}
      </PopoverContent>
    </Popover>
  );
}
