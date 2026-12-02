"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, CloudRain, Play, Square, Tv, TriangleAlert } from "lucide-react";
import { fetchJson } from "@/lib/client";
import { useNow } from "@/lib/client-hooks";
import { STATIC_DEPLOY } from "@/lib/site";
import type { PrevisaoLote, PrevisaoPonto } from "@/lib/open-meteo";
import { rainHeatColor } from "@/lib/rainfall-display";
import { cn } from "@/lib/utils";
import { definirEscalaTv, fatorTela, proximaEscalaTv, useEscalaTv } from "@/lib/modo-tv";
import {
  CENAS,
  avancarRodizio,
  estenderCenaRodizio,
  iniciarRodizio,
  pararRodizio,
  useRodizioEstado,
} from "@/components/shared/Rodizio";

/** Um produto de risco em que o município está em grau ativo (chuva, alagamento, movimento de massa, ar...). */
export type SalaRisco = { tipo: string; curto: string; nivel: string; cor: string; peso: number };

export type SalaItem = {
  id: string;
  nome: string;
  rotulo: string;
  cor: string;
  detalhe?: string;
  riscos?: SalaRisco[];
};

/** Leituras reais mostradas quando não há município em risco (ex.: maiores chuvas em 24 h). */
export type SalaObservacao = { titulo: string; linhas: { nome: string; valor: string }[] };

export type SalaResumo = { tipo: string; curto: string; total: number; carregado: boolean };

/** Fichas por volta do rodízio: as mais graves primeiro; o resto fica na lista. */
const MAX_FICHAS_RODIZIO = 12;
const PREVISAO_POLL_MS = 10 * 60_000;
const MAX_ITENS = 20;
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
  tipoAtivo,
  resumo,
  observacao,
  atualizadoEm,
  vazio = "Nenhum município em atenção.",
  semPrevisao = false,
  className,
}: {
  titulo: string;
  itens: SalaItem[];
  selecionado: string | null;
  /** Segundo argumento: o produto de risco que o mapa deve mostrar para esse município. */
  onSelecionar: (nome: string | null, tipo?: string) => void;
  tipoAtivo?: string;
  resumo?: SalaResumo[];
  observacao?: SalaObservacao | null;
  atualizadoEm?: number | null;
  vazio?: string;
  /** Esconde a aba "Previsão CEMOA" (a própria tela já é a previsão). */
  semPrevisao?: boolean;
  className?: string;
}) {
  const now = useNow();
  const [aberto, setAberto] = useState(true);
  const [abaEscolhida, setAba] = useState<"atencao" | "previsao">("atencao");
  const aba = semPrevisao ? "atencao" : abaEscolhida;
  const router = useRouter();
  const asideRef = useRef<HTMLElement>(null);
  const estadoRodizio = useRodizioEstado();
  const escalaTv = useEscalaTv();
  const rodizio = estadoRodizio !== null;
  const emSala = Boolean(estadoRodizio && CENAS[estadoRodizio.i]?.sala);
  const baseRodizio = estadoRodizio?.base ?? 30;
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

  // Cada risco ativo é uma "cena" do rodízio: o município com três riscos aparece três vezes, um por produto.
  const cenas = useMemo(
    () =>
      itens.flatMap((item) =>
        item.riscos?.length
          ? item.riscos.map((risco) => ({ nome: item.nome, tipo: risco.tipo as string | undefined }))
          : [{ nome: item.nome, tipo: undefined as string | undefined }],
      ),
    [itens],
  );
  const cenasRef = useRef(cenas);
  const selecionadoRef = useRef(selecionado);
  const tipoAtivoRef = useRef(tipoAtivo);
  const onSelecionarRef = useRef(onSelecionar);
  useEffect(() => {
    cenasRef.current = cenas;
    selecionadoRef.current = selecionado;
    tipoAtivoRef.current = tipoAtivo;
    onSelecionarRef.current = onSelecionar;
  });

  const [passoRodizio, setPassoRodizio] = useState<{ atual: number; total: number; inicio: number } | null>(null);
  const pausadoRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    pausadoRef.current = () => Boolean(estadoRodizio && Date.now() < estadoRodizio.pausaAte);
  });

  // O botão liga o rodízio geral do painel. Nesta cena, a Sala abre uma ficha por vez (um passo por risco ativo)
  // e, ao terminar a volta, chama a próxima cena (boletim, meteorologia, gestão de risco...).
  const temCenas = cenas.length > 0;
  useEffect(() => {
    if (!emSala || !temCenas) return;
    let passo = 0;
    const tempo = Math.max(10, baseRodizio) * 1000;
    const total = Math.min(MAX_FICHAS_RODIZIO, cenasRef.current.length);
    estenderCenaRodizio(total * tempo + 4000);
    const abrir = () => {
      if (document.hidden) return;
      if (pausadoRef.current()) return;
      if (passo >= total) {
        avancarRodizio();
        return;
      }
      const cena = cenasRef.current[passo]!;
      passo += 1;
      setPassoRodizio({ atual: passo, total, inicio: Date.now() });
      onSelecionarRef.current(cena.nome, cena.tipo);
    };
    abrir();
    const timer = window.setInterval(abrir, tempo);
    return () => window.clearInterval(timer);
  }, [emSala, temCenas, baseRodizio]);

  const alternarRodizio = useCallback(() => {
    if (rodizio) {
      pararRodizio();
      setPassoRodizio(null);
    } else {
      iniciarRodizio(router, 30);
    }
  }, [rodizio, router]);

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
      .sort((a, b) => b.dia.chuvaP50 - a.dia.chuvaP50 || b.dia.chuvaP90 - a.dia.chuvaP90)
      .slice(0, MAX_PREVISAO);
  }, [lote, vigente, indiceHoje]);

  const pontoSelecionado = useMemo(
    () => (selecionado ? (lote?.municipios.find((ponto) => ponto.nome === selecionado) ?? null) : null),
    [lote, selecionado],
  );

  const visiveis = itens.slice(0, MAX_ITENS);

  // Modo TV: a Sala usa no máximo ~27% da largura (o resto é mapa e ficha) e a ampliação acompanha a tela.
  useLayoutEffect(() => {
    const raiz = asideRef.current;
    if (!raiz) return;
    const aplicar = () => {
      if (escalaTv === 1) {
        raiz.style.removeProperty("zoom");
        raiz.style.removeProperty("width");
        return;
      }
      const larguraRem = 22;
      const pai = raiz.offsetParent as HTMLElement | null;
      const larguraPai = pai?.clientWidth ?? window.innerWidth;
      const zoom = Math.max(0.8, Math.min(escalaTv * fatorTela(), (larguraPai * 0.27) / (larguraRem * 16)));
      raiz.style.zoom = String(Math.round(zoom * 100) / 100);
      raiz.style.width = `${larguraRem}rem`;
    };
    aplicar();
    window.addEventListener("resize", aplicar);
    return () => window.removeEventListener("resize", aplicar);
  }, [escalaTv]);

  // Modo TV: a lista não rola. Esconde, do fim para o começo, os municípios que não cabem na altura da tela
  // (o rodízio continua passando por todos) e informa quantos ficaram de fora.
  useLayoutEffect(() => {
    const raiz = asideRef.current;
    if (!raiz) return;
    const ajustar = () => {
      const linhas = [...raiz.querySelectorAll<HTMLElement>("[data-sala-item]")];
      const aviso = raiz.querySelector<HTMLElement>("[data-sala-resto]");
      for (const linha of linhas) linha.hidden = false;
      if (aviso) aviso.hidden = true;
      if (escalaTv === 1) return;
      const limite = window.innerHeight - 12;
      let escondidas = 0;
      while (raiz.getBoundingClientRect().bottom > limite && escondidas < linhas.length - 1) {
        escondidas += 1;
        linhas[linhas.length - escondidas]!.hidden = true;
        if (aviso) aviso.hidden = false;
      }
      if (aviso) aviso.textContent = escondidas ? `+ ${escondidas + (itens.length - linhas.length)} no rodízio e no mapa` : "";
    };
    ajustar();
    window.addEventListener("resize", ajustar);
    return () => window.removeEventListener("resize", ajustar);
  });
  const nowTs = now || 0;

  return (
    <aside
      ref={asideRef}
      aria-label={`Sala de situação — ${titulo}`}
      className={cn(
        "tv-zoom pointer-events-auto flex w-[min(19rem,calc(100%-1rem))] flex-col overflow-hidden rounded-xl border border-border bg-panel/95 shadow-[var(--shadow-card)] backdrop-blur-sm",
        className,
      )}
    >
      <div className="flex items-center gap-2 border-b border-border px-2.5 py-1.5">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-base leading-none font-black tabular-nums" suppressHydrationWarning>
            {nowTs ? formatarRelogio(nowTs) : "--:--:--"}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-text-mute" suppressHydrationWarning>
            {nowTs ? formatarData(nowTs) : ""} · Manaus
            {atualizadoEm && nowTs ? ` · dados ${idade(nowTs - atualizadoEm)}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={alternarRodizio}
          aria-pressed={rodizio}
          title={rodizio ? "Parar o rodízio" : "Rodízio automático: abre as fichas dos municípios em risco e passa pelo boletim, meteorologia e gestão de risco"}
          className={cn(
            "inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-[12px] font-bold disabled:opacity-40",
            rodizio ? "border-brand bg-brand text-white" : "border-border bg-panel-2/80 hover:border-border-strong",
          )}
        >
          {rodizio ? <Square className="size-3" /> : <Play className="size-3" />}
          {rodizio && emSala && passoRodizio ? `${passoRodizio.atual}/${passoRodizio.total}` : "Rodízio"}
        </button>
        <button
          type="button"
          onClick={() => definirEscalaTv(proximaEscalaTv(escalaTv))}
          aria-label={`Tamanho das letras para TV: ${escalaTv === 1 ? "normal" : `${escalaTv} vezes`}. Alterar`}
          title="Modo TV: aumenta lista, ficha e barra do rodízio"
          className={cn(
            "inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-[12px] font-bold",
            escalaTv > 1 ? "border-brand bg-brand text-white" : "border-border bg-panel-2/80 hover:border-border-strong",
          )}
        >
          <Tv className="size-3.5" />
          {escalaTv === 1 ? "TV" : `×${escalaTv}`}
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

      {rodizio && emSala && passoRodizio && nowTs ? (
        <div className="h-1 bg-border/60" role="progressbar" aria-label="Tempo até a próxima ficha" aria-valuemin={0} aria-valuemax={100}>
          <div
            className="h-full bg-brand transition-[width] duration-1000 ease-linear"
            style={{ width: `${Math.min(100, Math.max(0, ((nowTs - passoRodizio.inicio) / (Math.max(10, baseRodizio) * 1000)) * 100))}%` }}
          />
        </div>
      ) : null}

      {aberto ? (
        <>
          <div className="flex gap-1 border-b border-border p-1" role="tablist" aria-label="Seção da sala de situação">
            {(
              [
                ["atencao", `Em atenção · ${itens.length}`],
                ...(semPrevisao ? [] : [["previsao", "Previsão CEMOA"] as const]),
              ] as const
            ).map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={aba === id}
                onClick={() => setAba(id)}
                className={cn(
                  "min-h-8 flex-1 rounded-lg px-2 text-[12px] font-bold",
                  aba === id ? "bg-brand text-white" : "text-text-dim hover:bg-hover",
                )}
              >
                {rotulo}
              </button>
            ))}
          </div>

          <div className={cn("min-h-0 p-1.5", escalaTv === 1 && "overflow-y-auto")} style={escalaTv === 1 ? { maxHeight: "min(46dvh, 26rem)" } : undefined}>
            {aba === "atencao" ? (
              visiveis.length || resumo?.length ? (
                <>
                {resumo?.length ? (
                  <ul className="mb-1.5 flex flex-wrap gap-1" aria-label="Municípios em risco por produto">
                    {resumo.map((r) => (
                      <li key={r.tipo}>
                        <button
                          type="button"
                          aria-pressed={tipoAtivo === r.tipo}
                          onClick={() => onSelecionar(null, r.tipo)}
                          title={`Ver o mapa de ${r.curto.toLowerCase()}`}
                          className={cn(
                            "inline-flex min-h-7 items-center gap-1 rounded-full border px-2 text-[11px] font-bold",
                            tipoAtivo === r.tipo ? "border-brand bg-brand text-white" : "border-border bg-bg/50 hover:border-border-strong",
                          )}
                        >
                          {r.curto}
                          <span className="font-mono tabular-nums">{r.carregado ? r.total : "…"}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {visiveis.length ? (
                <ol className="grid gap-0.5">
                  {visiveis.map((item, indice) => (
                    <li key={item.id} data-sala-item>
                      <button
                        type="button"
                        aria-pressed={selecionado === item.nome}
                        onClick={() =>
                          selecionado === item.nome
                            ? onSelecionar(null)
                            : onSelecionar(
                                item.nome,
                                item.riscos?.some((r) => r.tipo === tipoAtivo) ? tipoAtivo : item.riscos?.[0]?.tipo,
                              )
                        }
                        className={cn(
                          "flex min-h-9 w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-hover",
                          selecionado === item.nome && "bg-hover ring-1 ring-border-strong",
                        )}
                      >
                        <span className="w-4 shrink-0 text-right font-mono text-[11px] text-text-mute">{indice + 1}</span>
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: item.cor }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-bold">{item.nome}</span>
                          {item.detalhe ? <span className="block truncate text-[11px] text-text-mute">{item.detalhe}</span> : null}
                          {item.riscos && item.riscos.length > 1 ? (
                            <span className="mt-0.5 flex flex-wrap gap-1">
                              {item.riscos.map((risco) => (
                                <span
                                  key={risco.tipo}
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full border px-1.5 text-[10px] font-bold",
                                    risco.tipo === tipoAtivo ? "border-border-strong bg-bg" : "border-border",
                                  )}
                                >
                                  <span className="size-1.5 rounded-full" style={{ background: risco.cor }} />
                                  {risco.curto} · {risco.nivel}
                                </span>
                              ))}
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 text-[11px] font-bold tracking-wide text-text-dim uppercase">
                          {item.riscos && item.riscos.length === 1 ? `${item.riscos[0]!.curto} · ${item.rotulo}` : item.rotulo}
                        </span>
                      </button>
                    </li>
                  ))}
                  <li data-sala-resto hidden className="px-1.5 pt-1 text-[12px] font-bold text-text-mute" />
                  {itens.length > visiveis.length ? (
                    <li className="px-1.5 pt-1 text-[11px] text-text-mute">+ {itens.length - visiveis.length} fora da lista (use os filtros do mapa).</li>
                  ) : null}
                </ol>
                ) : (
                  <div className="rounded-lg border border-border bg-bg/50 p-2">
                    <p className="flex items-center gap-1.5 text-[14px] font-black">
                      <span className="size-2.5 rounded-full bg-live" aria-hidden />
                      Sem município em risco ativo
                    </p>
                    <p className="mt-0.5 text-[12px] leading-snug text-text-mute">{vazio}</p>
                    {observacao?.linhas.length ? (
                      <>
                        <p className="mt-2 text-[11px] font-bold tracking-wide text-text-mute uppercase">{observacao.titulo}</p>
                        <ol className="mt-1 grid gap-0.5">
                          {observacao.linhas.map((linha, i) => (
                            <li key={linha.nome} className="flex items-baseline gap-2 text-[13px]">
                              <span className="w-4 text-right font-mono text-[11px] text-text-mute">{i + 1}</span>
                              <span className="min-w-0 flex-1 truncate font-bold">{linha.nome}</span>
                              <span className="font-mono font-bold tabular-nums">{linha.valor}</span>
                            </li>
                          ))}
                        </ol>
                      </>
                    ) : null}
                  </div>
                )}
                </>
              ) : (
                <p className="px-1.5 py-2 text-[13px] text-text-mute">{vazio}</p>
              )
            ) : STATIC_DEPLOY ? (
              <p className="px-1.5 py-2 text-[13px] text-text-mute">Previsão indisponível no modo estático.</p>
            ) : !lote ? (
              <p className="px-1.5 py-2 text-[13px] text-text-mute">{falhaPrevisao ?? "Lendo a rodada CEMOA…"}</p>
            ) : !vigente ? (
              <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-amber-500/60 bg-amber-500/15 px-2 py-1.5 text-[12px] leading-snug font-semibold">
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
                    <p className="truncate text-[13px] font-black">{pontoSelecionado.nome}</p>
                    <ol className="mt-1 grid grid-cols-4 gap-1">
                      {pontoSelecionado.dias.slice(Math.max(0, indiceHoje), Math.max(0, indiceHoje) + 4).map((dia) => (
                        <li key={dia.data} className="rounded-md bg-hover px-1 py-0.5 text-center">
                          <span className="block text-[10px] font-bold text-text-mute uppercase">
                            {dia.data === lote.diaOperacional ? "Hoje" : dia.rotulo}
                          </span>
                          <span className="block font-mono text-[12px] font-bold tabular-nums">{mm(dia.chuvaP50)} mm</span>
                          <span className="block font-mono text-[10px] text-text-mute tabular-nums">{dia.prob}%</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : null}
                <p className="flex items-center gap-1 px-0.5 text-[11px] font-bold tracking-wide text-text-mute uppercase">
                  <CloudRain className="size-3" /> Chuva mais provável hoje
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
                        <span className="h-5 w-1.5 shrink-0 rounded-full" style={{ background: rainHeatColor(dia.chuvaP50) }} />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-bold">{ponto.nome}</span>
                        <span className="font-mono text-[12px] font-bold tabular-nums">{mm(dia.chuvaP50)} mm</span>
                        <span className="font-mono text-[11px] text-text-mute tabular-nums">até {mm(dia.chuvaP90)}</span>
                        <span className="w-9 text-right font-mono text-[11px] text-text-mute tabular-nums">{dia.prob}%</span>
                      </button>
                    </li>
                  ))}
                </ol>
                <p className="px-0.5 text-[11px] leading-snug text-text-mute">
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
