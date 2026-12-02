"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ALERT_TYPES,
  ALERT_PRODUCTS,
  LEVEL_COLORS,
  LEVEL_LABELS,
  isAlertActive,
  levelRank,
  type AlertType,
} from "@/lib/alert-types";
import { applyAirClassification } from "@/lib/air-quality-display";
import { applyRainClassification } from "@/lib/rainfall-display";
import { fetchJson } from "@/lib/client";
import { buildAlertsPayload } from "@/lib/live-state";
import { STATIC_DEPLOY } from "@/lib/site";
import type { SalaItem, SalaResumo } from "@/components/shared/SalaSituacao";
import type { AirQualityPayload, AlertsPayload, RainfallPayload } from "@/lib/types";

type Municipios = AlertsPayload["municipios"];

const CURTO: Record<AlertType, string> = {
  CHUVA: "Chuva",
  ALAGAMENTO: "Alagamento",
  MOVIMENTO: "Mov. massa",
  EROSAO: "Erosão",
  INCENDIO: "Ar/Incêndio",
};

const POLL_MS = 60_000;

/** Carrega os outros produtos de alerta (alagamento, movimento de massa, erosão, ar) para a Sala de situação. */
export function useMunicipiosDosOutrosTipos(ativo: boolean, tipoAtual: AlertType) {
  const [porTipo, setPorTipo] = useState<Partial<Record<AlertType, Municipios>>>({});

  useEffect(() => {
    if (!ativo) return;
    let cancelado = false;
    const carregar = async () => {
      const resultados = await Promise.all(
        ALERT_TYPES.filter((tipo) => tipo !== tipoAtual).map(async (tipo) => {
          try {
            const payload = STATIC_DEPLOY
              ? buildAlertsPayload(Date.now(), tipo)
              : await fetchJson<AlertsPayload>(`/api/alerts?tipo=${tipo}`);
            return [tipo, payload.municipios] as const;
          } catch {
            return [tipo, undefined] as const;
          }
        }),
      );
      if (cancelado) return;
      setPorTipo((anterior) => {
        const proximo = { ...anterior };
        for (const [tipo, linhas] of resultados) if (linhas) proximo[tipo] = linhas;
        return proximo;
      });
    };
    void carregar();
    const timer = window.setInterval(() => {
      if (!document.hidden) void carregar();
    }, POLL_MS);
    return () => {
      cancelado = true;
      window.clearInterval(timer);
    };
  }, [ativo, tipoAtual]);

  return porTipo;
}

function gravidade(tipo: AlertType, nivel: string) {
  const niveis = ALERT_PRODUCTS[tipo].levels;
  return niveis.length > 1 ? levelRank(tipo, nivel) / (niveis.length - 1) : 0;
}

function numero(valor: number, casas = 1) {
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: casas });
}

/** Junta, por município, todos os produtos de alerta em grau ativo (o do mapa atual usa o catálogo já classificado). */
export function useSalaMultirisco({
  ativo,
  tipoAtual,
  catalogoAtual,
  rain,
  air,
}: {
  ativo: boolean;
  tipoAtual: AlertType;
  catalogoAtual: Municipios;
  rain: RainfallPayload | null;
  air: AirQualityPayload | null;
}): { itens: SalaItem[]; resumo: SalaResumo[] } {
  const outros = useMunicipiosDosOutrosTipos(ativo, tipoAtual);

  return useMemo(() => {
    const porMunicipio = new Map<string, SalaItem & { _pior: number }>();
    const contagem = new Map<AlertType, number>();

    for (const tipo of ALERT_TYPES) {
      let linhas: Municipios | undefined;
      if (tipo === tipoAtual) linhas = catalogoAtual;
      else if (outros[tipo]) {
        linhas =
          tipo === "ALAGAMENTO" || tipo === "MOVIMENTO"
            ? applyRainClassification(outros[tipo]!, rain, tipo)
            : tipo === "INCENDIO"
              ? applyAirClassification(outros[tipo]!, air)
              : outros[tipo];
      }
      if (!linhas) continue;
      for (const m of linhas) {
        if (!isAlertActive(tipo, m.risco)) continue;
        contagem.set(tipo, (contagem.get(tipo) ?? 0) + 1);
        const peso = gravidade(tipo, m.risco);
        const detalhe =
          tipo === "INCENDIO"
            ? air?.byId[m.id]?.pm25 != null
              ? `MP2,5 ${numero(air.byId[m.id]!.pm25!)} µg/m³`
              : undefined
            : rain?.byId[m.id]?.mm24h != null
              ? `${numero(rain.byId[m.id]!.mm24h!)} mm em 24 h`
              : undefined;
        const risco = {
          tipo,
          curto: CURTO[tipo],
          nivel: LEVEL_LABELS[m.risco] ?? m.risco,
          cor: LEVEL_COLORS[m.risco] ?? "#7c8fab",
          peso,
        };
        const item = porMunicipio.get(m.id);
        if (item) {
          item.riscos!.push(risco);
          if (detalhe && tipo !== tipoAtual) item.detalhe ??= detalhe;
          if (peso > item._pior) {
            item._pior = peso;
            item.rotulo = risco.nivel;
            item.cor = risco.cor;
          }
        } else {
          porMunicipio.set(m.id, {
            id: m.id,
            nome: m.nome,
            rotulo: risco.nivel,
            cor: risco.cor,
            detalhe,
            riscos: [risco],
            _pior: peso,
          });
        }
      }
    }

    const itens = [...porMunicipio.values()]
      .map(({ _pior, ...item }) => {
        void _pior;
        return { ...item, riscos: [...item.riscos!].sort((a, b) => b.peso - a.peso) };
      })
      .sort(
        (a, b) =>
          b.riscos[0]!.peso - a.riscos[0]!.peso ||
          b.riscos.length - a.riscos.length ||
          a.nome.localeCompare(b.nome, "pt-BR"),
      );
    const resumo: SalaResumo[] = ALERT_TYPES.map((tipo) => ({
      tipo,
      curto: CURTO[tipo],
      total: contagem.get(tipo) ?? 0,
      carregado: tipo === tipoAtual || Boolean(outros[tipo]),
    }));
    return { itens, resumo };
  }, [tipoAtual, catalogoAtual, outros, rain, air]);
}
