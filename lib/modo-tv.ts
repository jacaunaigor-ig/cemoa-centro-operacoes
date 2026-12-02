"use client";

import { useSyncExternalStore } from "react";

/**
 * Modo TV: amplia os painéis flutuantes da Sala de situação (lista, ficha e barra do rodízio)
 * para leitura à distância. A preferência fica no navegador da TV e vale para todas as páginas.
 */
const CHAVE = "cemoa_tv";
export const ESCALAS_TV = [1, 1.35, 1.7, 2] as const;
export type EscalaTv = (typeof ESCALAS_TV)[number];

const ouvintes = new Set<() => void>();

function ler(): string {
  try {
    return localStorage.getItem(CHAVE) ?? "1";
  } catch {
    return "1";
  }
}

export function definirEscalaTv(escala: EscalaTv) {
  try {
    localStorage.setItem(CHAVE, String(escala));
  } catch {
    /* sem armazenamento: vale até recarregar */
  }
  aplicar(escala);
  for (const ouvinte of ouvintes) ouvinte();
}

function aplicar(escala: number) {
  const raiz = document.documentElement;
  raiz.style.setProperty("--tv-zoom", String(escala));
  if (escala > 1) raiz.dataset.tv = "1";
  else delete raiz.dataset.tv;
}

function assinar(cb: () => void) {
  aplicar(Number(ler()) || 1);
  ouvintes.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    ouvintes.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function useEscalaTv(): EscalaTv {
  const bruto = useSyncExternalStore(assinar, ler, () => "1");
  const valor = Number(bruto);
  return (ESCALAS_TV as readonly number[]).includes(valor) ? (valor as EscalaTv) : 1;
}

export function proximaEscalaTv(atual: EscalaTv): EscalaTv {
  return ESCALAS_TV[(ESCALAS_TV.indexOf(atual) + 1) % ESCALAS_TV.length]!;
}
