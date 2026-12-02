"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, CloudRain, Flame, Mountain, Waves, Wind } from "lucide-react";
import {
  ALERT_PRODUCTS,
  levelColor,
  levelLabel,
  levelRank,
  type AlertType,
} from "@/lib/alert-types";
import type { AlertsPayload } from "@/lib/types";

const RISCOS: Array<{ tipo: AlertType; icon: typeof CloudRain }> = [
  { tipo: "CHUVA", icon: CloudRain },
  { tipo: "ALAGAMENTO", icon: Waves },
  { tipo: "MOVIMENTO", icon: Mountain },
  { tipo: "EROSAO", icon: Wind },
  { tipo: "INCENDIO", icon: Flame },
];

function urlDoRisco(tipo: AlertType) {
  return `/?tipo=${tipo}`;
}

export function SalaRiscos() {
  const [dados, setDados] = useState<Partial<Record<AlertType, AlertsPayload>>>({});
  const [selecionado, setSelecionado] = useState<AlertType>("CHUVA");
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function carregar() {
      try {
        const respostas = await Promise.all(
          RISCOS.map(async ({ tipo }) => {
            const response = await fetch(`/api/alerts?tipo=${tipo}`, { signal: controller.signal, cache: "no-store" });
            if (!response.ok) throw new Error(`Não foi possível consultar ${ALERT_PRODUCTS[tipo].short}.`);
            return [tipo, (await response.json()) as AlertsPayload] as const;
          }),
        );
        if (!controller.signal.aborted) {
          setDados(Object.fromEntries(respostas) as Partial<Record<AlertType, AlertsPayload>>);
          setErro(null);
        }
      } catch (cause) {
        if (!controller.signal.aborted) setErro(cause instanceof Error ? cause.message : "Falha ao consultar os riscos.");
      }
    }
    void carregar();
    const interval = window.setInterval(carregar, 30_000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, []);

  const ativo = dados[selecionado];
  const municipios = useMemo(
    () =>
      [...(ativo?.municipios ?? [])]
        .filter((municipio) => municipio.risco !== ALERT_PRODUCTS[selecionado].low)
        .sort((a, b) => levelRank(selecionado, b.risco) - levelRank(selecionado, a.risco) || a.nome.localeCompare(b.nome, "pt-BR")),
    [ativo, selecionado],
  );

  return (
    <section className="border-b border-border bg-panel px-4 py-3" aria-label="Panorama integrado de riscos">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-text-mute uppercase">Panorama operacional</p>
          <h2 className="text-base font-bold">Todos os riscos no mesmo recorte</h2>
        </div>
        <Link href={urlDoRisco(selecionado)} className="inline-flex items-center gap-1 text-xs font-bold text-focus hover:underline">
          Abrir painel completo <ChevronRight className="size-3.5" />
        </Link>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {RISCOS.map(({ tipo, icon: Icon }) => {
          const produto = ALERT_PRODUCTS[tipo];
          const item = dados[tipo];
          const isSelected = selecionado === tipo;
          const cor = levelColor(item?.stats.maiorRisco ?? produto.low);
          return (
            <button
              key={tipo}
              type="button"
              onClick={() => setSelecionado(tipo)}
              aria-pressed={isSelected}
              className={`min-h-24 rounded-xl border p-3 text-left transition hover:bg-hover ${isSelected ? "border-brand ring-1 ring-brand/30" : "border-border"}`}
            >
              <span className="flex items-start justify-between gap-2">
                <Icon className="size-4" style={{ color: cor }} />
                <span className="text-[11px] font-bold" style={{ color: cor }}>
                  {item ? levelLabel(item.stats.maiorRisco) : "Consultando"}
                </span>
              </span>
              <span className="mt-2 block text-sm font-bold leading-tight">{produto.short}</span>
              <span className="mt-1 block text-xs text-text-mute">
                {item ? `${item.stats.municipiosEmAlerta} município${item.stats.municipiosEmAlerta === 1 ? "" : "s"} em alerta` : "Carregando situação…"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 rounded-xl border border-border bg-panel-2 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-text-mute uppercase">Em foco</p>
            <h3 className="text-sm font-bold">{ALERT_PRODUCTS[selecionado].label}</h3>
          </div>
          {ativo ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold" style={{ color: levelColor(ativo.stats.maiorRisco) }}>
              <AlertTriangle className="size-3.5" /> {levelLabel(ativo.stats.maiorRisco)}
            </span>
          ) : null}
        </div>
        {erro ? <p className="mt-2 text-sm text-text-mute">{erro}</p> : null}
        {!erro && !ativo ? <p className="mt-2 text-sm text-text-mute">Atualizando a leitura operacional…</p> : null}
        {ativo && !municipios.length ? <p className="mt-2 text-sm text-text-mute">Nenhum município classificado em alerta neste produto.</p> : null}
        {municipios.length ? (
          <ul className="mt-2 grid gap-1 md:grid-cols-2 xl:grid-cols-3">
            {municipios.slice(0, 6).map((municipio) => (
              <li key={municipio.id}>
                <Link
                  href={`${urlDoRisco(selecionado)}&municipio=${encodeURIComponent(municipio.nome)}`}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-hover"
                >
                  <span className="min-w-0 truncate font-medium">{municipio.nome}</span>
                  <span className="shrink-0 text-xs font-bold" style={{ color: levelColor(municipio.risco) }}>
                    {levelLabel(municipio.risco)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
