"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { fatorTela, useEscalaTv } from "@/lib/modo-tv";
import { cn } from "@/lib/utils";

/** Largura (em rem, na escala do próprio painel) da ficha com 1, 2 e 3 colunas. */
const LARGURAS = [26, 42, 58] as const;
/** A ficha usa no máximo esta fração da largura do mapa; o resto fica para a Sala e para o mapa. */
const FRACAO_MAX = 0.36;
const ZOOM_MIN = 0.8;

/**
 * Ficha do município no modo TV: tem a altura do próprio conteúdo (sem espaço vazio) e testa colunas e
 * ampliação até achar a maior que cabe na fração de largura reservada e na altura da tela, deixando sempre
 * uma faixa de mapa visível. Se nem a menor combinação couber, volta a rolar.
 */
export function TvFicha({ className, ajustar = true, children }: { className?: string; ajustar?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const escala = useEscalaTv();

  const executar = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const secao = el.querySelector("section");
    const limpar = () => {
      for (const prop of ["zoom", "width", "--tv-cols", "bottom", "height", "max-height", "top"]) el.style.removeProperty(prop);
      delete el.dataset.tvFit;
    };
    if (escala <= 1 || !ajustar || !secao) {
      limpar();
      return;
    }
    const pai = el.offsetParent as HTMLElement | null;
    const largPai = pai?.clientWidth ?? window.innerWidth;
    const altPai = pai?.clientHeight ?? window.innerHeight;
    const maximo = largPai * FRACAO_MAX;
    // Fica sempre abaixo da barra de botões do mapa (canto superior direito).
    const barra = document.querySelector<HTMLElement>("[data-mapa-barra]");
    const topoPai = pai?.getBoundingClientRect().top ?? 0;
    const topoPx = Math.max(8, (barra ? barra.getBoundingClientRect().bottom : topoPai) + 8 - topoPai);
    const zoomMax = escala * fatorTela();
    el.style.bottom = "auto";
    el.style.height = "auto";
    el.dataset.tvFit = "1";
    for (let zoom = zoomMax; zoom >= ZOOM_MIN - 1e-6; zoom = Math.round((zoom - 0.05) * 100) / 100) {
      for (let colunas = 1; colunas <= 3; colunas += 1) {
        const largura = LARGURAS[colunas - 1]!;
        if (largura * 16 * zoom > maximo) continue;
        el.style.zoom = String(zoom);
        el.style.width = `${largura}rem`;
        el.style.top = `${topoPx / zoom}px`;
        el.style.maxHeight = `${(altPai - topoPx - 8) / zoom}px`;
        el.style.setProperty("--tv-cols", String(colunas));
        if (secao.scrollWidth <= secao.clientWidth + 2 && secao.scrollHeight <= secao.clientHeight + 2) return;
      }
    }
    // Não coube: usa a largura de duas colunas, ampliação 1 e deixa rolar.
    el.style.zoom = "1";
    el.style.width = `${LARGURAS[1]}rem`;
    el.style.top = `${topoPx}px`;
    el.style.maxHeight = `${altPai - topoPx - 8}px`;
    el.style.setProperty("--tv-cols", "1");
    el.dataset.tvFit = "0";
  }, [escala, ajustar]);

  useLayoutEffect(() => {
    executar();
    const el = ref.current;
    let timer = 0;
    const agendar = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(executar, 250);
    };
    const observador = new MutationObserver(agendar);
    if (el) observador.observe(el, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", agendar);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", agendar);
      window.clearTimeout(timer);
    };
  }, [executar]);

  return (
    <div ref={ref} data-tv-ficha className={cn("tv-zoom", className)}>
      {children}
    </div>
  );
}
