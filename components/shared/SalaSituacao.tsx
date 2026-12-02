"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, CloudRain, Play, Square, TriangleAlert } from "lucide-react";
import { fetchJson } from "@/lib/client";
import { useNow } from "@/lib/client-hooks";
import { STATIC_DEPLOY } from "@/lib/site";
import type { PrevisaoLote, PrevisaoPonto } from "@/lib/open-meteo";
import { cn } from "@/lib/utils";

export type SalaItem = {
  id: string;
  nome: string;
  rotulo: string;
  cor: string;
  detalhe?: string;
};

const RODIZIO_MS = 15_000;
const PREVISAO_POLL_MS = 10 * 60_000;
const MAX_ITENS = 12;
const MAX_PREVISAO = 8;

function formatarRelogio(ts: number) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Manaus",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(ts);
}

function formatarData(ts: number) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Manaus",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  }).format(ts);
}

function idade(ms: number) {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return `há ${h} h ${String(min % 60).padStart(2, "0")} min`;
}

function dataCurta(iso: string | null | undefined) {
  if (!iso) return "—";
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

function mm(valor: number | null | undefined) {
  return valor == null ? "—" : valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

/**
 * Painel lateral da "Sala de situação": relógio de Manaus, itens em atenção,
 * previsão CEMOA do dia (sempre rotulada como previsão, nunca como alerta) e
 * rodízio automático para exibição em telão.
 */
export function SalaSituacao({
  titulo,
  itens,
  selecionado,
  onSelecionar,
  atualizadoEm,
  vazio = "Nenhum município em atenção.",
  className,
}: {
  titulo: string;
  itens: SalaItem[];
  selecionado: string | null;
  onSelecionar: (nome: string | null) => void;
  atualizadoEm?: number | null;
  vazio?: string;
  className?: string;
}) {
  const now = useNow();
  const [aberto, setAberto] = useState(true);
  const [aba, setAba] = useState<"atencao" | "previsao">("atencao");
  const [rodizio, setRodizio] = useState(false);
  const [lote, setLote] = useState<PrevisaoLote | null>(null);
  const [falhaPrevisao, setFalhaPrevisao] = useState<string | null>(null);

  useEffect(() => {
    if (STATIC_DEPLOY) return;
    let cancelado = false;
    const carregar = () =>
      fetchJson<PrevisaoLote>("/api/meteorologia/previsao")
        .then((data) => {
          if (cancelado) return;
          setLote(data);
          setFalhaPrevisao(data.error);
        })
        .catch((erro: unknown) => {
          if (!cancelado) setFalhaPrevisao(erro instanceof Error ? erro.message : "Previsão indisponível.");
        });
    void carregar();
    const timer = window.setInterval(() => {
      if (!document.hidden) void carregar();
    }, PREVISAO_POLL_MS);
    return () => {
      cancelado = true;
      window.clearInterval(timer);
    };
  }, []);

  const itensRef = useRef(itens);
  const selecionadoRef = useRef(selecionado);
  const onSelecionarRef = useRef(onSelecionar);
  useEffect(() => {
    itensRef.current = itens;
    selecionadoRef.current = selecionado;
    onSelecionarRef.current = onSelecionar;
  });

  // Rodízio: percorre os itens em atenção; pausa com a aba em segundo plano.
  useEffect(() => {
    if (!rodizio) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const lista = itensRef.current;
      if (!lista.length) return;
      const atual = lista.findIndex((item) => item.nome === selecionadoRef.current);
      onSelecionarRef.current(lista[(atual + 1) % lista.length]!.nome);
    }, RODIZIO_MS);
    return () => window.clearInterval(timer);
  }, [rodizio]);

  const alternarRodizio = useCallback(() => {
    setRodizio((ativo) => {
      if (!ativo && itensRef.current.length && !selecionadoRef.current) {
        onSelecionarRef.current(itensRef.current[0]!.nome);
      }
      return !ativo;
    });
  }, []);

  const vigente = lote ? lote.vigente !== false : false;
  const indiceHoje = useMemo(() => {
    const serie = lote?.municipios.find((ponto) => ponto.dias?.length)?.dias ?? [];
    return serie.findIndex((dia) => dia.data === lote?.diaOperacional);
  }, [lote]);

  const previsaoHoje = useMemo(() => {
    if (!lote || !vigente || indiceHoje < 0) return [];
    return lote.municipios
      .map((ponto) => ({ ponto, dia: ponto.dias?.[indiceHoje] }))
      .filter((item): item is { ponto: PrevisaoPonto; dia: NonNullable<typeof item.dia> } => Boolean(item.dia))
      .sort((a, b) => b.dia.chuvaP90 - a.dia.chuvaP90 || b.dia.prob - a.dia.prob)
      .slice(0, MAX_PREVISAO);
  }, [lote, vigente, indiceHoje]);

  const pontoSelecionado = useMemo(
    () => (selecionado ? (lote?.municipios.find((ponto) => ponto.nome === selecionado) ?? null) : null),
    [lote, selecionado],
  );

  const visiveis = itens.slice(0, MAX_ITENS);
  const nowTs = now || 0;

  return (
    <aside
      aria-label={`Sala de situação — ${titulo}`}
      className={cn(
        "pointer-events-auto flex w-[min(19rem,calc(100%-1rem))] flex-col overflow-hidden rounded-xl border border-border bg-panel/95 shadow-[var(--shadow-card)] backdrop-blur-sm",
        className,
      )}
    >
      <div className="flex items-center gap-2 border-b border-border px-2.5 py-1.5">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-base leading-none font-black tabular-nums" suppressHydrationWarning>
            {nowTs ? formatarRelogio(nowTs) : "--:--:--"}
          </p>
          <p className="mt-0.5 truncate text-[10px] text-text-mute" suppressHydrationWarning>
            {nowTs ? formatarData(nowTs) : ""} · Manaus
            {atualizadoEm && nowTs ? ` · dados ${idade(nowTs - atualizadoEm)}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={alternarRodizio}
          disabled={!itens.length}
          aria-pressed={rodizio}
          title={rodizio ? "Parar rodízio" : "Rodízio automático dos municípios em atenção (telão)"}
          className={cn(
            "inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold disabled:opacity-40",
            rodizio ? "border-brand bg-brand text-white" : "border-border bg-panel-2/80 hover:border-border-strong",
          )}
        >
          {rodizio ? <Square className="size-3" /> : <Play className="size-3" />}
          Rodízio
        </button>
        <button
          type="button"
          onClick={() => setAberto((valor) => !valor)}
          aria-expanded={aberto}
          aria-label={aberto ? "Recolher painel" : "Expandir painel"}
          className="grid size-8 place-items-center rounded-lg border border-border bg-panel-2/80 hover:border-border-strong"
        >
          {aberto ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
      </div>

      {aberto ? (
        <>
          <div className="flex gap-1 border-b border-border p-1" role="tablist" aria-label="Seção da sala de situação">
            {(
              [
                ["atencao", `Em atenção · ${itens.length}`],
                ["previsao", "Previsão CEMOA"],
              ] as const
            ).map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={aba === id}
                onClick={() => setAba(id)}
                className={cn(
                  "min-h-8 flex-1 rounded-lg px-2 text-[11px] font-bold",
                  aba === id ? "bg-brand text-white" : "text-text-dim hover:bg-hover",
                )}
              >
                {rotulo}
              </button>
            ))}
          </div>

          <div className="max-h-[min(46dvh,26rem)] min-h-0 overflow-y-auto p-1.5">
            {aba === "atencao" ? (
              visiveis.length ? (
                <ol className="grid gap-0.5">
                  {visiveis.map((item, indice) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-pressed={selecionado === item.nome}
                        onClick={() => onSelecionar(selecionado === item.nome ? null : item.nome)}
                        className={cn(
                          "flex min-h-9 w-full items-center gap-2 rounded-lg px-1.5 text-left hover:bg-hover",
                          selecionado === item.nome && "bg-hover ring-1 ring-border-strong",
                        )}
                      >
                        <span className="w-4 shrink-0 text-right font-mono text-[10px] text-text-mute">{indice + 1}</span>
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: item.cor }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-bold">{item.nome}</span>
                          {item.detalhe ? <span className="block truncate text-[10px] text-text-mute">{item.detalhe}</span> : null}
                        </span>
                        <span className="shrink-0 text-[10px] font-bold tracking-wide text-text-dim uppercase">{item.rotulo}</span>
                      </button>
                    </li>
                  ))}
                  {itens.length > visiveis.length ? (
                    <li className="px-1.5 pt-1 text-[10px] text-text-mute">+ {itens.length - visiveis.length} fora da lista (use os filtros do mapa).</li>
                  ) : null}
                </ol>
              ) : (
                <p className="px-1.5 py-2 text-[12px] text-text-mute">{vazio}</p>
              )
            ) : STATIC_DEPLOY ? (
              <p className="px-1.5 py-2 text-[12px] text-text-mute">Previsão indisponível no modo estático.</p>
            ) : !lote ? (
              <p className="px-1.5 py-2 text-[12px] text-text-mute">{falhaPrevisao ?? "Lendo a rodada CEMOA…"}</p>
            ) : !vigente ? (
              <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-amber-500/60 bg-amber-500/15 px-2 py-1.5 text-[11px] leading-snug font-semibold">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  Sem previsão vigente para hoje. A última rodada CEMOA é de {dataCurta(lote.diaRodada)}
                  {lote.ciclo ? ` (ciclo ${lote.ciclo})` : ""}.
                </span>
              </p>
            ) : (
              <div className="grid gap-1.5">
                {pontoSelecionado?.dias?.length ? (
                  <div className="rounded-lg border border-border bg-bg/50 p-1.5">
                    <p className="truncate text-[12px] font-black">{pontoSelecionado.nome}</p>
                    <ol className="mt-1 grid grid-cols-4 gap-1">
                      {pontoSelecionado.dias.slice(Math.max(0, indiceHoje), Math.max(0, indiceHoje) + 4).map((dia) => (
                        <li key={dia.data} className="rounded-md bg-hover px-1 py-0.5 text-center">
                          <span className="block text-[9px] font-bold text-text-mute uppercase">
                            {dia.data === lote.diaOperacional ? "Hoje" : dia.rotulo}
                          </span>
                          <span className="block font-mono text-[11px] font-bold tabular-nums">{mm(dia.chuvaP50)} mm</span>
                          <span className="block font-mono text-[9px] text-text-mute tabular-nums">{dia.prob}%</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : null}
                <p className="flex items-center gap-1 px-0.5 text-[10px] font-bold tracking-wide text-text-mute uppercase">
                  <CloudRain className="size-3" /> Maior chuva prevista hoje
                </p>
                <ol className="grid gap-0.5">
                  {previsaoHoje.map(({ ponto, dia }) => (
                    <li key={ponto.id}>
                      <button
                        type="button"
                        aria-pressed={selecionado === ponto.nome}
                        onClick={() => onSelecionar(selecionado === ponto.nome ? null : ponto.nome)}
                        className={cn(
                          "flex min-h-9 w-full items-center gap-2 rounded-lg px-1.5 text-left hover:bg-hover",
                          selecionado === ponto.nome && "bg-hover ring-1 ring-border-strong",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate text-[12px] font-bold">{ponto.nome}</span>
                        <span className="font-mono text-[11px] tabular-nums">{mm(dia.chuvaP90)} mm</span>
                        <span className="w-9 text-right font-mono text-[10px] text-text-mute tabular-nums">{dia.prob}%</span>
                      </button>
                    </li>
                  ))}
                </ol>
                <p className="px-0.5 text-[10px] leading-snug text-text-mute">
                  Acumulado máximo (P90) e chance de chuva da rodada {lote.ciclo ?? "—"}. É previsão: não é observação nem alerta emitido.
                </p>
              </div>
            )}
          </div>
        </>
      ) : null}
    </aside>
  );
}
