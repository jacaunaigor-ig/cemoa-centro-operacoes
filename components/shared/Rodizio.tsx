"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, MonitorPlay, Square } from "lucide-react";
import { useNow } from "@/lib/client-hooks";
import { cn } from "@/lib/utils";

/**
 * Rodízio automático: o painel passa sozinho pelos produtos (alertas por tipo, boletim
 * hidrológico, meteorologia e gestão de risco) para mostrar o cenário geral do estado.
 * Qualquer toque, clique ou tecla pausa por 90 s; sem uso, ele retoma sozinho.
 */
export type Cena = { href: string; rotulo: string; detalhe: string; peso: number; sala?: boolean };

export const CENAS: readonly Cena[] = [
  { href: "/", rotulo: "Alertas · Sala de situação", detalhe: "Municípios em risco, produto a produto", peso: 1, sala: true },
  { href: "/boletim", rotulo: "Boletim hidrológico", detalhe: "Cotas dos rios e situação por calha", peso: 1.4 },
  { href: "/meteorologia?painel=previsao", rotulo: "Meteorologia · Previsão CEMOA", detalhe: "ECMWF + ICON, sete dias", peso: 1.1 },
  { href: "/meteorologia?painel=radar", rotulo: "Meteorologia · Radar Manaus", detalhe: "Quadros do radar e pluviômetros", peso: 0.8 },
  { href: "/meteorologia?painel=chuva", rotulo: "Meteorologia · Chuva observada", detalhe: "Acumulados medidos agora", peso: 0.9 },
  { href: "/risco", rotulo: "Gestão de risco", detalhe: "Áreas de risco e logística", peso: 1.1 },
];

export const TEMPOS = [15, 30, 45, 60] as const;
const IDLE_MS = 90_000;
const CHAVE = "cemoa_rodizio";

type Estado = { on: boolean; i: number; ate: number; base: number; pausaAte: number };

const ouvintes = new Set<() => void>();

function ler(): string {
  try {
    return sessionStorage.getItem(CHAVE) ?? "";
  } catch {
    return "";
  }
}

function gravar(estado: Estado | null) {
  try {
    if (estado) sessionStorage.setItem(CHAVE, JSON.stringify(estado));
    else sessionStorage.removeItem(CHAVE);
  } catch {
    /* o rodízio vale só enquanto a página estiver aberta */
  }
  for (const ouvinte of ouvintes) ouvinte();
}

function assinar(cb: () => void) {
  ouvintes.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    ouvintes.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function useEstado(): Estado | null {
  const bruto = useSyncExternalStore(assinar, ler, () => "");
  return useMemo(() => {
    if (!bruto) return null;
    try {
      const valor = JSON.parse(bruto) as Estado;
      return valor.on ? valor : null;
    } catch {
      return null;
    }
  }, [bruto]);
}

function duracao(cena: Cena, base: number) {
  return Math.round(base * cena.peso) * 1000;
}

function ir(router: ReturnType<typeof useRouter>, indice: number, base: number, agora: number) {
  const proximo = ((indice % CENAS.length) + CENAS.length) % CENAS.length;
  gravar({ on: true, i: proximo, base, ate: agora + duracao(CENAS[proximo]!, base), pausaAte: 0 });
  router.push(CENAS[proximo]!.href);
}

export function useRodizioEstado() {
  return useEstado();
}

export function pararRodizio() {
  gravar(null);
}

export function iniciarRodizio(router: ReturnType<typeof useRouter>, base = 30) {
  ir(router, 0, base, Date.now());
}

/** A cena atual acabou antes do tempo (a Sala percorreu todas as fichas): o motor passa para a próxima. */
export function avancarRodizio() {
  const atual = ler();
  if (!atual) return;
  try {
    const estado = JSON.parse(atual) as Estado;
    if (estado.on) gravar({ ...estado, ate: 1, pausaAte: 0 });
  } catch {
    /* estado inválido: ignora */
  }
}

/** A cena da Sala dura o tempo de percorrer todas as fichas; sem a Sala montada vale o tempo normal. */
export function estenderCenaRodizio(ms: number) {
  const atual = ler();
  if (!atual) return;
  try {
    const estado = JSON.parse(atual) as Estado;
    if (estado.on) gravar({ ...estado, ate: Date.now() + ms });
  } catch {
    /* estado inválido: ignora */
  }
}

export function RodizioBotao({ compact }: { compact?: boolean }) {
  const router = useRouter();
  const estado = useEstado();
  const ligado = estado !== null;
  return (
    <button
      type="button"
      aria-pressed={ligado}
      title={ligado ? "Parar o rodízio automático" : "Rodízio automático: passa sozinho pelos painéis do estado"}
      onClick={() => {
        if (ligado) gravar(null);
        else ir(router, 0, 30, Date.now());
      }}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border text-xs font-bold transition-colors",
        compact ? "size-9 justify-center" : "min-h-9 px-2",
        ligado
          ? "border-sky-700 bg-sky-700 text-white"
          : "border-border bg-panel-2 text-text-mute hover:border-border-strong hover:text-text",
      )}
    >
      <MonitorPlay className="size-4" aria-hidden />
      {compact ? <span className="sr-only">Rodízio automático</span> : <span className="hidden 2xl:inline">{ligado ? "Rodízio ligado" : "Rodízio"}</span>}
    </button>
  );
}

/** Motor + barra de status. Fica no AppShell, que existe em todas as páginas, e retoma de onde parou ao trocar de página. */
export function RodizioAutomatico() {
  const router = useRouter();
  const estado = useEstado();
  const agora = useNow();

  // Qualquer uso do painel pausa o rodízio; ele volta sozinho depois de 90 s parado.
  const ligado = estado !== null;
  useEffect(() => {
    if (!ligado) return;
    const pausar = (evento: Event) => {
      if (evento.target instanceof Element && evento.target.closest("[data-rodizio-hud]")) return;
      const atual = (() => {
        try {
          return JSON.parse(ler()) as Estado;
        } catch {
          return null;
        }
      })();
      if (!atual?.on) return;
      const ate = Date.now() + IDLE_MS;
      if (ate - atual.pausaAte < 2000) return;
      gravar({ ...atual, pausaAte: ate });
    };
    const tipos = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const tipo of tipos) window.addEventListener(tipo, pausar, { passive: true });
    return () => {
      for (const tipo of tipos) window.removeEventListener(tipo, pausar);
    };
  }, [ligado]);

  // Mantém a tela acesa enquanto o rodízio roda (painel em TV).
  useEffect(() => {
    if (!ligado) return;
    let trava: { release: () => Promise<void> } | null = null;
    let cancelado = false;
    const nav = navigator as Navigator & { wakeLock?: { request: (tipo: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock
      ?.request("screen")
      .then((lock) => {
        if (cancelado) void lock.release();
        else trava = lock;
      })
      .catch(() => {});
    return () => {
      cancelado = true;
      void trava?.release().catch(() => {});
    };
  }, [ligado]);

  const agoraMs = agora || 0;
  const pausado = estado ? agoraMs < estado.pausaAte : false;
  const vencido = estado ? agoraMs > 0 && agoraMs >= Math.max(estado.ate, estado.pausaAte) : false;
  useEffect(() => {
    if (!estado || !vencido) return;
    ir(router, estado.i + 1, estado.base, Date.now());
  }, [estado, vencido, router]);

  if (!estado || agoraMs === 0) return null;
  const cena = CENAS[estado.i] ?? CENAS[0]!;
  const total = duracao(cena, estado.base);
  const restante = Math.max(0, estado.ate - agoraMs);
  const progresso = pausado ? 0 : Math.min(100, Math.max(0, ((total - restante) / total) * 100));
  const retoma = Math.max(0, Math.ceil((estado.pausaAte - agoraMs) / 1000));

  return (
    <div
      data-rodizio-hud
      role="status"
      aria-live="off"
      className="tv-zoom fixed bottom-3 left-1/2 z-[3000] w-[min(34rem,calc(100vw-1rem))] -translate-x-1/2 overflow-hidden rounded-2xl border border-border-strong bg-panel/95 shadow-[var(--shadow-card)] backdrop-blur-xl max-lg:bottom-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <MonitorPlay className="size-4 shrink-0 text-sky-700 dark:text-sky-300" aria-hidden />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[13px] font-black">{cena.rotulo}</p>
          <p className="truncate text-[11px] text-text-mute">
            {pausado ? `Em pausa por uso do painel · retoma em ${retoma} s` : cena.detalhe}
            <span className="font-mono"> · {estado.i + 1}/{CENAS.length}</span>
          </p>
        </div>
        <button
          type="button"
          aria-label="Cena anterior"
          onClick={() => ir(router, estado.i - 1, estado.base, Date.now())}
          className="grid size-9 place-items-center rounded-lg border border-border bg-bg/40"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Próxima cena"
          onClick={() => ir(router, estado.i + 1, estado.base, Date.now())}
          className="grid size-9 place-items-center rounded-lg border border-border bg-bg/40"
        >
          <ChevronRight className="size-4" />
        </button>
        <button
          type="button"
          aria-label={`Tempo por cena: ${estado.base} segundos. Alterar`}
          title="Tempo por cena"
          onClick={() => {
            const proximo = TEMPOS[(TEMPOS.indexOf(estado.base as (typeof TEMPOS)[number]) + 1) % TEMPOS.length]!;
            gravar({ ...estado, base: proximo, ate: Date.now() + duracao(cena, proximo), pausaAte: 0 });
          }}
          className="min-h-9 rounded-lg border border-border bg-bg/40 px-2 font-mono text-[12px] font-bold"
        >
          {estado.base}s
        </button>
        <button
          type="button"
          aria-label="Parar rodízio"
          onClick={() => gravar(null)}
          className="grid size-9 place-items-center rounded-lg border border-red-600/50 bg-red-500/10 text-red-700 dark:text-red-300"
        >
          <Square className="size-3.5" />
        </button>
      </div>
      <div className="h-1 bg-border/60" aria-hidden>
        <div className="h-full bg-sky-600 transition-[width] duration-1000 ease-linear" style={{ width: `${progresso}%` }} />
      </div>
    </div>
  );
}
