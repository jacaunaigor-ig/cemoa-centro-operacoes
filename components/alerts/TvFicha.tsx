"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { useEscalaTv } from "@/lib/modo-tv";
import { cn } from "@/lib/utils";

/** Largura (em rem, na escala do próprio painel) da ficha com 1, 2 e 3 colunas. */
const LARGURAS = [30, 46, 62] as const;
/** A ficha não pode cobrir mais que isso da largura livre da tela (o resto é mapa). */
const FRACAO_MAX = 0.94;

/**
 * Ficha do município no modo TV, sem rolagem: testa combinações de colunas e ampliação e fica com a maior
 * ampliação em que todo o conteúdo cabe. Se nem a menor combinação couber, volta a rolar.
 */
export function TvFicha({ className, ajustar = true, children }: { className?: string; ajustar?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const escala = useEscalaTv();

  const executar = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const secao = el.querySelector("section");
    const limpar = () => {
      el.style.removeProperty("zoom");
      el.style.removeProperty("width");
      el.style.removeProperty("--tv-cols");
      delete el.dataset.tvFit;
    };
    if (escala <= 1 || !ajustar || !secao) {
      limpar();
      return;
    }
    const sala = document.querySelector("aside[aria-label^='Sala de situação']");
    const livre = window.innerWidth - (sala ? Math.max(0, sala.getBoundingClientRect().right) : 0) - 16;
    const maximo = Math.max(320, livre * FRACAO_MAX);
    for (let zoom = escala; zoom >= 1 - 1e-6; zoom = Math.round((zoom - 0.05) * 100) / 100) {
      for (let colunas = 1; colunas <= 3; colunas += 1) {
        const largura = LARGURAS[colunas - 1]!;
        if (largura * 16 * zoom > maximo) continue;
        el.style.zoom = String(zoom);
        el.style.width = `${largura}rem`;
        el.style.setProperty("--tv-cols", String(colunas));
        el.dataset.tvFit = "1";
        if (secao.scrollWidth <= secao.clientWidth + 2 && secao.scrollHeight <= secao.clientHeight + 2) return;
      }
    }
    // Não coube: mantém a maior ficha possível, em duas colunas, e deixa rolar.
    el.style.zoom = "1";
    el.style.width = `${LARGURAS[1]}rem`;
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
    <div ref={ref} className={cn("tv-zoom", className)}>
      {children}
    </div>
  );
}
