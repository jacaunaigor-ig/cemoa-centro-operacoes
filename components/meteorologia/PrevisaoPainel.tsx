"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import Link from "next/link";
import { CloudRain, CloudSun, Download, Droplets, FileText, Flame, Gauge, Search, Siren, ThermometerSun } from "lucide-react";
import { BoletimDia } from "@/components/meteorologia/BoletimDia";
import { CemoaMeteograma } from "@/components/meteorologia/CemoaMeteograma";
import { PrevisaoMap } from "@/components/meteorologia/PrevisaoMap";
import { MapChromeBar } from "@/components/shared/MapChromeBar";
import { MapFocusButton } from "@/components/shared/MapFocusButton";
import { SalaSituacao, type SalaItem } from "@/components/shared/SalaSituacao";
import { TvFicha } from "@/components/alerts/TvFicha";
import { fetchJson } from "@/lib/client";
import { startVisiblePoll } from "@/lib/client-hooks";
import {
  filaEmissao,
  indicativoChuva,
  linhaDePonto,
  modelosDaRodada,
  montarBoletim,
  vulnerabilidadeDe,
} from "@/lib/boletim-chuva";
import { norteDe, nortePrioritario, vistaDoDia } from "@/lib/cemoa-norte";
import { getMunicipality } from "@/lib/municipalities";
import { BACIA_TO_CALHA } from "@/lib/hydrology";
import { exportPrevisao7dPng, exportPrevisaoConsensoPng } from "@/lib/export-previsao-png";
import {
  acumulado7d,
  comFonte,
  corAcumulado7d,
  FAIXAS_7D,
  janelaDaCamada,
  PREVISAO_METRICAS,
  textoMarcador,
  valorPrevisao,
  type FontePrevisao,
  type ModeloChuva,
  type PrevisaoLote,
  type PrevisaoMetrica,
  type PrevisaoPonto,
} from "@/lib/open-meteo";
import { formatMm, formatMmShort, rainHeatColor } from "@/lib/rainfall-display";
import { municipiosEmCalor } from "@/lib/onda-calor";
import { RISK_COLORS, RISK_LABELS } from "@/lib/risk";
import { useOpsMode } from "@/components/shared/OpsMode";
import { STATIC_DEPLOY } from "@/lib/site";
import type { RainfallPayload, RiskLevel } from "@/lib/types";
import { cn, formatAmazonDateTime } from "@/lib/utils";

const POLL_MS = 30 * 60_000;

const ICONE_METRICA = {
  precip24h: Droplets,
  p90: CloudRain,
  prob24h: Gauge,
  temp: ThermometerSun,
} as const;

export function PrevisaoPainel() {
  const { isMobile, mapFocus } = useOpsMode();
  const [lote, setLote] = useState<PrevisaoLote | null>(null);
  const [chuva, setChuva] = useState<RainfallPayload | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [metrica, setMetrica] = useState<PrevisaoMetrica>("precip24h");
  const [camada, setCamada] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [soNorte, setSoNorte] = useState(false);
  const [soEmissao, setSoEmissao] = useState(false);
  const [soChuva, setSoChuva] = useState(false);
  const [boletimAberto, setBoletimAberto] = useState(false);
  const [vista, setVista] = useState<"mapa" | "lista">("mapa");
  const [busca, setBusca] = useState("");
  const [gerandoPng, setGerandoPng] = useState(false);
  const [fonte, setFonte] = useState<FontePrevisao>("combinado");
  const [rodando, setRodando] = useState(false);
  const [avisoRodada, setAvisoRodada] = useState<string | null>(null);
  const painelRef = useRef<HTMLDivElement>(null);
  const fichaRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (STATIC_DEPLOY) return;
    let cancel = false;
    async function load() {
      try {
        const [data, pluvio] = await Promise.all([
          fetchJson<PrevisaoLote>("/api/meteorologia/previsao"),
          fetchJson<RainfallPayload>("/api/rainfall").catch(() => null),
        ]);
        if (cancel) return;
        setLote(data);
        setChuva(pluvio);
        setErro(data.error);
        setOffset((atual) => {
          if (atual !== 0) return atual;
          const serie = data.municipios.find((ponto) => ponto.dias?.length)?.dias ?? [];
          const hoje = serie.findIndex((dia) => dia.data === data.diaOperacional);
          return hoje >= 0 ? hoje : 0;
        });
      } catch (err) {
        if (!cancel) setErro(err instanceof Error ? err.message : "Falha ao ler a previsão do CEMOA.");
      }
    }
    const stop = startVisiblePoll(load, POLL_MS);
    return () => {
      cancel = true;
      stop();
    };
  }, []);

  async function rodarModelos() {
    setRodando(true);
    setAvisoRodada(null);
    try {
      const resposta = await fetch("/api/meteorologia/previsao/rodar", { method: "POST", cache: "no-store" });
      const corpo = (await resposta.json()) as { mensagem?: string };
      if (!resposta.ok) throw new Error(corpo.mensagem || "Não foi possível rodar ECMWF e ICON.");
      const data = await fetchJson<PrevisaoLote>(`/api/meteorologia/previsao?rodada=${Date.now()}`);
      setLote(data);
      setErro(data.error);
      const serie = data.municipios.find((ponto) => ponto.dias?.length)?.dias ?? [];
      const hoje = serie.findIndex((dia) => dia.data === data.diaOperacional);
      setOffset(hoje >= 0 ? hoje : 0);
      setAvisoRodada(corpo.mensagem ?? "Rodada atualizada a partir de hoje.");
    } catch (err) {
      setAvisoRodada(err instanceof Error ? err.message : "Não foi possível rodar ECMWF e ICON.");
    } finally {
      setRodando(false);
    }
  }

  const dias = lote?.municipios.find((ponto) => ponto.dias?.length)?.dias ?? [];
  const separaModelos = useMemo(
    () => (lote?.municipios ?? []).some((ponto) => ponto.dias?.some((dia) => dia.ecmwf || dia.icon)),
    [lote],
  );
  const serie = useMemo(
    () => (lote?.municipios ?? []).map((ponto) => comFonte(ponto, separaModelos ? fonte : "combinado")),
    [lote, fonte, separaModelos],
  );
  const pontos = useMemo(() => serie.map((ponto) => vistaDoDia(ponto, offset)), [serie, offset]);
  const pontosConsenso = useMemo(
    () => (lote?.municipios ?? []).map((ponto) => vistaDoDia(ponto, offset)),
    [lote, offset],
  );
  const diaAtual = dias[offset]?.data ?? lote?.diaOperacional ?? null;
  const picoDia = useMemo(
    () => dias.map((_, index) => Math.max(0, ...serie.map((ponto) => ponto.dias?.[index]?.chuvaP50 ?? 0))),
    [dias, serie],
  );
  const picoDiaMax = Math.max(1, ...picoDia);

  const comNorte = useMemo(() => {
    return pontos.filter((ponto) => {
      const obs = chuva?.byNome[ponto.nome] ?? chuva?.byId[ponto.id];
      return nortePrioritario(norteDe(ponto, obs, diaAtual).nivel);
    });
  }, [pontos, chuva, diaAtual]);

  const boletim = useMemo(() => {
    if (!diaAtual) return null;
    const leituraDeHoje = diaAtual === lote?.diaOperacional && lote?.vigente !== false;
    const picoObs = leituraDeHoje ? chuva?.coverage.picos.mm24h : null;
    return montarBoletim({
      dia: diaAtual,
      ciclo: lote?.ciclo ?? null,
      modelo: lote?.modelo ?? null,
      emissao: formatAmazonDateTime(Date.now()),
      linhas: pontosConsenso.map((ponto) => linhaDePonto(ponto, getMunicipality(ponto.nome)?.bacia ?? "Amazonas")),
      leituraDeHoje,
      observado: picoObs ? { nome: picoObs.nome, mm: picoObs.mm } : null,
    });
  }, [diaAtual, lote?.ciclo, lote?.modelo, lote?.diaOperacional, chuva, pontosConsenso]);

  const candidatosCalor = useMemo(() => municipiosEmCalor(lote?.municipios ?? []).filter((item) => item.candidato), [lote]);
  const fila = useMemo(() => filaEmissao(boletim?.destaques ?? []), [boletim]);
  const nomesEmissao = useMemo(() => new Set((boletim?.destaques ?? []).map((item) => item.nome)), [boletim]);

  const ordenados = useMemo(() => {
    const base = soEmissao
      ? pontos.filter((ponto) => nomesEmissao.has(ponto.nome))
      : soNorte
        ? comNorte
        : soChuva
          ? pontos.filter((ponto) => (ponto.precip24hMm ?? 0) >= 10)
          : pontos;
    return [...base].sort((a, b) => {
      const av = valorPrevisao(a, metrica);
      const bv = valorPrevisao(b, metrica);
      if (av == null && bv == null) return a.nome.localeCompare(b.nome, "pt-BR");
      if (av == null) return 1;
      if (bv == null) return -1;
      return bv - av || a.nome.localeCompare(b.nome, "pt-BR");
    });
  }, [pontos, comNorte, soNorte, soEmissao, soChuva, nomesEmissao, metrica]);

  const porCalha = useMemo(() => {
    const termo = semAcento(busca.trim());
    const base = termo ? ordenados.filter((ponto) => semAcento(ponto.nome).includes(termo)) : ordenados;
    const grupos = new Map<string, PrevisaoPonto[]>();
    for (const ponto of base) {
      const calha = calhaDe(ponto);
      const lista = grupos.get(calha);
      if (lista) lista.push(ponto);
      else grupos.set(calha, [ponto]);
    }
    const topo = (lista: PrevisaoPonto[]) => Math.max(-1, ...lista.map((ponto) => valorPrevisao(ponto, metrica) ?? -1));
    return {
      total: base.length,
      grupos: [...grupos.entries()]
        .map(([calha, itens]) => ({ calha, itens }))
        .sort((a, b) => topo(b.itens) - topo(a.itens) || a.calha.localeCompare(b.calha, "pt-BR")),
    };
  }, [ordenados, busca, metrica]);

  const foco = pontos.find((ponto) => ponto.nome === selected) ?? null;
  const comChuva = pontos.filter((ponto) => (ponto.precip24hMm ?? 0) >= 10).length;
  const picoChuva = maior(pontos, (ponto) => ponto.precip24hMm);
  const picoExtremo = maior(pontos, (ponto) => ponto.chuvaP90 ?? null);
  const janela = janelaDaCamada(metrica);
  const recorteAtivo = soNorte || soEmissao || soChuva;
  const maioresDia = useMemo(
    () =>
      [...pontos]
        .filter((ponto) => ponto.precip24hMm != null)
        .sort((a, b) => (b.precip24hMm ?? 0) - (a.precip24hMm ?? 0) || a.nome.localeCompare(b.nome, "pt-BR"))
        .slice(0, 5),
    [pontos],
  );
  const posicaoPorNome = useMemo(() => {
    const ranking = [...pontos]
      .filter((ponto) => ponto.precip24hMm != null)
      .sort((a, b) => (b.precip24hMm ?? 0) - (a.precip24hMm ?? 0) || (b.chuvaP90 ?? 0) - (a.chuvaP90 ?? 0) || a.nome.localeCompare(b.nome, "pt-BR"));
    return { total: ranking.length, ordem: new Map(ranking.map((ponto, indice) => [ponto.nome, indice + 1])) };
  }, [pontos]);
  const topoMaiores = Math.max(1, ...maioresDia.map((ponto) => ponto.chuvaP90 ?? ponto.precip24hMm ?? 0));
  const modelos = lote?.modelo ? modelosDaRodada(lote.modelo) : [];
  const acordo = useMemo(() => {
    if (modelos.length < 2) return null;
    return {
      alto: pontos.filter((ponto) => ponto.consensoNivel === 3).length,
      medio: pontos.filter((ponto) => ponto.consensoNivel === 2).length,
      baixo: pontos.filter((ponto) => ponto.consensoNivel === 1).length,
    };
  }, [modelos.length, pontos]);

  async function baixarPngConsenso() {
    if (!diaAtual || gerandoPng) return;
    setGerandoPng(true);
    try {
      await exportPrevisaoConsensoPng({ dia: diaAtual, ciclo: lote?.ciclo ?? null, modelos: modelos.map((m) => m.toUpperCase()), pontos: pontosConsenso });
      toast.success(`PNG da previsão em consenso de ${dataPainel(diaAtual)} exportado.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível gerar o PNG.");
    } finally {
      setGerandoPng(false);
    }
  }

  async function baixarPng7d() {
    if (gerandoPng) return;
    setGerandoPng(true);
    try {
      await exportPrevisao7dPng({ ciclo: lote?.ciclo ?? null, modelos: modelos.map((m) => m.toUpperCase()), pontos: pontosConsenso });
      toast.success("PNG da chuva mais provável em 7 dias exportado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível gerar o PNG.");
    } finally {
      setGerandoPng(false);
    }
  }

  const botaoPng7d = (
    <button
      type="button"
      disabled={gerandoPng || !pontosConsenso.some((ponto) => acumulado7d(ponto) != null)}
      onClick={() => void baixarPng7d()}
      title="Baixa um PNG do Amazonas com a chuva mais provável acumulada nos 7 dias da rodada (consenso)"
      className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-bg/40 px-2.5 text-[12px] font-bold hover:bg-hover disabled:opacity-50 max-md:min-h-11"
    >
      <Download className="size-3.5" aria-hidden />
      {gerandoPng ? "Gerando…" : "PNG 7 dias"}
    </button>
  );

  const botaoPng = (
    <button
      type="button"
      disabled={gerandoPng || !diaAtual || !pontosConsenso.length}
      onClick={() => void baixarPngConsenso()}
      title="Baixa um PNG do Amazonas com a previsão de chuva em consenso para o dia selecionado"
      className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-bg/40 px-2.5 text-[12px] font-bold hover:bg-hover disabled:opacity-50 max-md:min-h-11"
    >
      <Download className="size-3.5" aria-hidden />
      {gerandoPng ? "Gerando…" : "PNG consenso"}
    </button>
  );

  // Sala de situação: mapa em tela cheia, painel dos municípios com chuva relevante e ficha do município.
  if (mapFocus && !isMobile && !STATIC_DEPLOY) {
    const modo7d = metrica === "precip7d";
    const itensSala: SalaItem[] = pontos
      .filter((ponto) => (modo7d ? (acumulado7d(ponto) ?? 0) >= 25 : (ponto.precip24hMm ?? 0) >= 10) || nomesEmissao.has(ponto.nome))
      .sort((a, b) =>
        modo7d
          ? (acumulado7d(b) ?? 0) - (acumulado7d(a) ?? 0) || a.nome.localeCompare(b.nome, "pt-BR")
          : (b.chuvaP90 ?? b.precip24hMm ?? 0) - (a.chuvaP90 ?? a.precip24hMm ?? 0) || a.nome.localeCompare(b.nome, "pt-BR"),
      )
      .map((ponto) => {
        const sinal = indicativoChuva(ponto);
        const total = acumulado7d(ponto);
        return {
          id: ponto.id,
          nome: ponto.nome,
          rotulo: modo7d ? "7 dias" : sinal ? RISK_LABELS[sinal.nivel] : "Chuva",
          cor: modo7d ? corAcumulado7d(total) : rainHeatColor(ponto.precip24hMm),
          detalhe: modo7d
            ? `${formatMmShort(total)} mm em 7 dias · hoje ${formatMmShort(ponto.precip24hMm)} mm · ${calhaDe(ponto)}`
            : `${formatMmShort(ponto.precip24hMm)} mm · até ${formatMmShort(ponto.chuvaP90)} mm${ponto.prob24h != null ? ` · ${Math.round(ponto.prob24h)}%` : ""} · ${calhaDe(ponto)}`,
        };
      });
    const contagem7d = FAIXAS_7D.map((faixa, i) => {
      const teto = i === 0 ? Infinity : FAIXAS_7D[i - 1]!.min;
      return { ...faixa, n: pontos.filter((ponto) => { const v = acumulado7d(ponto); return v != null && v >= faixa.min && v < teto; }).length };
    });
    const sem7d = pontos.filter((ponto) => (acumulado7d(ponto) ?? 0) < FAIXAS_7D[FAIXAS_7D.length - 1]!.min).length;
    return (
      <section className="relative flex min-h-0 w-full min-w-0 flex-1">
        {pontos.length ? (
          <PrevisaoMap
            pontos={pontos}
            metrica={metrica}
            camada={camada}
            selected={selected}
            onSelect={setSelected}
            className="absolute! inset-0 h-full! min-h-0! rounded-none! border-0!"
          />
        ) : (
          <div className="grid flex-1 place-items-center px-6 text-center text-sm text-text-mute">
            {erro ?? "Lendo a rodada dos 62 municípios…"}
          </div>
        )}
        <MapChromeBar
          mapFocus
          status={
            <span className="font-semibold text-text">
              Previsão CEMOA · {modo7d ? "acumulado de 7 dias" : diaAtual ? dataPainel(diaAtual) : "—"}
              {lote?.ciclo ? ` · rodada ${lote.ciclo}` : ""}
            </span>
          }
        >
          <div className="flex gap-1" role="tablist" aria-label="O que o mapa mostra">
            {([
              ["precip24h", "Chuva mais provável"],
              ["precip7d", "Acumulado 7 dias"],
            ] as const).map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={metrica === id}
                onClick={() => setMetrica(id)}
                className={cn(
                  "min-h-8 rounded-lg border px-2 text-[11px] font-bold",
                  metrica === id ? "border-sky-600 bg-sky-700 text-white" : "border-border bg-bg/40",
                )}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <div className={cn("flex gap-1", modo7d && "opacity-50")} role="tablist" aria-label="Dia da rodada" title={modo7d ? "No acumulado de 7 dias o mapa soma todos os dias da rodada" : undefined}>
            {dias.map((dia, index) => (
              <button
                key={dia.data}
                type="button"
                role="tab"
                aria-selected={!modo7d && offset === index}
                disabled={modo7d}
                onClick={() => setOffset(index)}
                className={cn(
                  "min-h-8 rounded-lg border px-2 text-[11px] font-bold",
                  !modo7d && offset === index ? "border-sky-600 bg-sky-700 text-white" : "border-border bg-bg/40",
                )}
              >
                {dia.data === lote?.diaOperacional && lote?.vigente !== false ? "Hoje" : dia.rotulo}
              </button>
            ))}
          </div>
          {STATIC_DEPLOY ? null : botaoPng}
          {STATIC_DEPLOY ? null : botaoPng7d}
          <MapFocusButton />
        </MapChromeBar>
        <div className="pointer-events-none absolute bottom-6 left-2 z-[1100] rounded-xl border border-border bg-panel/90 px-2.5 py-2 text-[11px] shadow-[var(--shadow-card)] backdrop-blur-md">
          {modo7d ? (
            <>
              <p className="font-bold">Acumulado em 7 dias</p>
              <p className="mb-1 text-text-mute">Chuva mais provável somada nos dias da rodada</p>
              <ul className="grid gap-0.5">
                {contagem7d.map((faixa) => (
                  <li key={faixa.rotulo} className="flex items-center gap-1.5">
                    <span className="size-3 rounded-sm border border-black/10" style={{ background: faixa.cor }} />
                    <span className="flex-1">{faixa.rotulo}</span>
                    <span className="font-mono tabular-nums text-text-mute">{faixa.n} mun.</span>
                  </li>
                ))}
                <li className="flex items-center gap-1.5">
                  <span className="size-3 rounded-sm border border-black/10" style={{ background: rainHeatColor(0) }} />
                  <span className="flex-1">sem chuva relevante</span>
                  <span className="font-mono tabular-nums text-text-mute">{sem7d} mun.</span>
                </li>
              </ul>
              <p className="mt-1 text-text-mute">Mais escuro = mais chuva na semana</p>
            </>
          ) : (
            <>
              <p className="mb-1 font-bold">Chuva mais provável em 24 h</p>
              <ul className="grid gap-0.5">
                {([
                  ["≥ 50 mm", 50],
                  ["25 a 50 mm", 25],
                  ["12,5 a 25 mm", 12.5],
                  ["5 a 12,5 mm", 5],
                  ["< 5 mm", 1],
                ] as const).map(([rotulo, mm]) => (
                  <li key={rotulo} className="flex items-center gap-1.5">
                    <span className="size-3 rounded-sm border border-black/10" style={{ background: rainHeatColor(mm) }} />
                    {rotulo}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-text-mute">Mais escuro = mais chuva</p>
            </>
          )}
        </div>
        <SalaSituacao
          className="absolute top-2 left-2 z-[1100]"
          titulo="Previsão CEMOA"
          atualizadoEm={null}
          semPrevisao
          selecionado={selected}
          onSelecionar={(nome) => setSelected(nome)}
          vazio={lote?.vigente === false ? "Rodada vencida: rode o ECMWF e o ICON." : "Nenhum município com chuva relevante prevista."}
          itens={itensSala}
        />
        {foco ? (
          <TvFicha className="pointer-events-auto absolute top-14 right-2 bottom-2 z-[1200] flex min-h-0 w-[min(calc(100%-1rem),28rem)] flex-col">
            <section className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border border-border bg-panel p-3 shadow-[var(--shadow-card)] backdrop-blur-md">
              <Foco
                key={foco.nome}
                ponto={foco}
                posicao={posicaoPorNome.ordem.get(foco.nome) ?? null}
                totalRanking={posicaoPorNome.total}
                chuva={chuva}
                dia={diaAtual}
                fonte={fonte}
                onFonte={setFonte}
                onFechar={() => setSelected(null)}
                onDia={setOffset}
                onMetrica={setMetrica}
                rotuloFechar="Fechar"
                ampla
              />
            </section>
          </TvFicha>
        ) : null}
      </section>
    );
  }

  return (
    <section className={cn("grid gap-2", isMobile && "flex min-h-0 w-full min-w-0 flex-1 flex-col gap-1.5 overflow-hidden")}>
      <header className={cn("grid gap-2 rounded-2xl border border-border bg-panel px-3 py-2 shadow-[var(--shadow-card)]", isMobile && "min-w-0 shrink-0 gap-1.5 py-1.5")}>
        <div className="flex min-w-0 flex-wrap items-start gap-3">
          <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300", isMobile && "hidden")}>
            <CloudSun className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-black tracking-tight">Previsão CEMOA</h3>
              {modelos.length ? <CarimboConsenso texto={modelos.join(" · ")} /> : null}
            </span>
            <p className="text-[12px] text-text-mute">
              {diaAtual
                ? `${diaAtual === lote?.diaOperacional && lote?.vigente !== false ? "Hoje" : dias[offset]?.rotulo ?? "Dia"} · ${dataPainel(diaAtual)}`
                : "Sete dias à frente"}
              {lote?.ciclo ? ` · rodada ${lote.ciclo}` : ""}
              {lote?.diaRodada ? ` · a partir de ${dataPainel(lote.diaRodada)}` : ""}
            </p>
            {fonte !== "combinado" && separaModelos ? (
              <p className={cn("text-[12px] text-text-mute", isMobile && "line-clamp-1")}>
                Números só do {fonte === "ecmwf" ? "ECMWF" : "ICON"}. O consenso junta os dois.
              </p>
            ) : acordo ? (
              <p className={cn("text-[12px] text-text-mute", isMobile && "line-clamp-1")}>
                Consenso entre {modelos.join(" e ")}: alto em {acordo.alto}, médio em {acordo.medio}, baixo em {acordo.baixo}.
              </p>
            ) : lote ? (
              <p className="text-[12px] text-text-mute">Só o ECMWF está nesta rodada. O consenso entra quando o ICON roda junto.</p>
            ) : null}
            {avisoRodada ? <p className="text-[12px] font-semibold text-text">{avisoRodada}</p> : null}
            {lote && lote.vigente === false ? (
              <p role="alert" className="mt-1 rounded-lg border border-amber-500/60 bg-amber-500/15 px-2 py-1 text-[12px] font-semibold text-text">
                Rodada vencida: estes números são da rodada de {lote.diaRodada ? dataPainel(lote.diaRodada) : "data não informada"} e não cobrem hoje. Rode o ECMWF e o ICON para atualizar.
              </p>
            ) : null}
          </div>
          {isMobile || STATIC_DEPLOY ? null : <MapFocusButton />}
          {STATIC_DEPLOY ? null : <span className="ml-auto flex gap-1.5">{botaoPng}{botaoPng7d}</span>}
          {STATIC_DEPLOY ? null : (
            <button
              type="button"
              disabled={rodando}
              onClick={() => void rodarModelos()}
              className="min-h-11 shrink-0 rounded-lg border border-sky-700 bg-sky-700 px-3 text-[12px] font-bold text-white disabled:opacity-60"
            >
              {rodando ? "Rodando ECMWF e ICON…" : "Rodar ECMWF e ICON"}
            </button>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-1">
          {isMobile ? (
            <button
              type="button"
              aria-label="Dia anterior"
              disabled={offset <= 0}
              onClick={() => setOffset((atual) => Math.max(0, atual - 1))}
              className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-bg/40 text-lg font-black disabled:opacity-30"
            >
              ‹
            </button>
          ) : null}
        <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 pb-0.5 snap-x snap-mandatory" role="tablist" aria-label="Dia da rodada">
          {dias.map((dia, index) => (
            <button
              key={dia.data}
              type="button"
              role="tab"
              aria-selected={offset === index}
              onClick={() => setOffset(index)}
              className={cn(
                "flex shrink-0 snap-start flex-col justify-center rounded-xl border px-2 py-1 text-left",
                isMobile ? "min-h-10 min-w-[3.3rem]" : "min-h-11 min-w-[4.8rem] sm:min-w-[5.8rem]",
                offset === index ? "border-sky-600 bg-sky-700 text-white" : "border-border bg-bg/40",
              )}
            >
              <span className="text-[10px] font-bold tracking-wide uppercase">{dia.data === lote?.diaOperacional && lote?.vigente !== false ? "Hoje" : dia.rotulo}</span>
              <span className="font-mono text-[11px] tabular-nums">{dataCurta(dia.data)}</span>
              <span className={cn("mt-1 h-1 overflow-hidden rounded-full", offset === index ? "bg-white/25" : "bg-hover")}>
                <span className={cn("block h-full rounded-full", offset === index ? "bg-white" : "bg-sky-600")} style={{ width: `${Math.max(8, ((picoDia[index] ?? 0) / picoDiaMax) * 100)}%` }} />
              </span>
            </button>
          ))}
        </div>
          {isMobile ? (
            <button
              type="button"
              aria-label="Próximo dia"
              disabled={offset >= dias.length - 1}
              onClick={() => setOffset((atual) => Math.min(dias.length - 1, atual + 1))}
              className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-bg/40 text-lg font-black disabled:opacity-30"
            >
              ›
            </button>
          ) : null}
        </div>
        {separaModelos ? (
          <div className={cn("flex gap-1 rounded-xl border border-border bg-hover p-1", !isMobile && "w-fit")} role="tablist" aria-label="Modelo da previsão">
            {([
              ["combinado", "Consenso"],
              ["ecmwf", "ECMWF"],
              ["icon", "ICON"],
            ] as const).map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={fonte === id}
                onClick={() => setFonte(id)}
                className={cn(
                  "rounded-lg px-3 text-[12px] font-bold transition-colors",
                  isMobile ? "min-h-10 flex-1" : "min-h-8",
                  fonte === id ? "bg-sky-700 text-white shadow-sm" : "text-text-dim hover:bg-panel hover:text-text",
                )}
              >
                {rotulo}
              </button>
            ))}
          </div>
        ) : null}
      </header>

      {isMobile ? (
        <div className="grid shrink-0 grid-cols-2 gap-1 rounded-xl border border-border bg-panel p-1" role="tablist" aria-label="Vista da previsão">
          <button type="button" role="tab" aria-selected={vista === "mapa"} onClick={() => setVista("mapa")} className={cn("min-h-11 rounded-lg text-[13px] font-bold", vista === "mapa" ? "bg-sky-700 text-white" : "text-text")}>Mapa</button>
          <button type="button" role="tab" aria-selected={vista === "lista"} onClick={() => setVista("lista")} className={cn("min-h-11 rounded-lg text-[13px] font-bold", vista === "lista" ? "bg-sky-700 text-white" : "text-text")}>Lista</button>
        </div>
      ) : null}

      <div className={cn(isMobile ? (vista === "mapa" ? "hidden" : "-mx-1 flex shrink-0 snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1") : "grid grid-cols-2 gap-2 xl:grid-cols-5")}>
        <Resumo
          icon={<Droplets className="size-3.5" />}
          label={isMobile ? "≥ 10 mm" : "Mais provável ≥ 10 mm"}
          valor={lote ? String(comChuva) : "—"}
          detalhe={soChuva ? "Mostrando só esses municípios" : "Toque para ver no mapa"}
          tom="sky"
          ativo={soChuva}
          onClick={() => {
            setSoChuva((valor) => !valor);
            setSoNorte(false);
            setSoEmissao(false);
            if (!isMobile) painelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }}
        />
        <Resumo
          icon={<Droplets className="size-3.5" />}
          label={isMobile ? "Mais provável" : "Maior mais provável"}
          valor={picoChuva?.precip24hMm != null ? formatMmShort(picoChuva.precip24hMm) : "—"}
          detalhe={picoChuva ? `${picoChuva.nome} · até ${formatMmShort(picoChuva.chuvaP90)} mm` : "Aguardando a rodada"}
          tom="ink"
          ativo={selected != null && selected === picoChuva?.nome && metrica === "precip24h"}
          onClick={picoChuva ? () => {
            setMetrica("precip24h");
            setSelected(picoChuva.nome);
            if (!isMobile) painelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          } : undefined}
        />
        <Resumo
          icon={<CloudRain className="size-3.5" />}
          label={isMobile ? "Máximo" : "Acumulado máximo"}
          valor={picoExtremo?.chuvaP90 != null ? formatMmShort(picoExtremo.chuvaP90) : "—"}
          detalhe={picoExtremo ? picoExtremo.nome : "Aguardando a rodada"}
          tom="rose"
          ativo={selected != null && selected === picoExtremo?.nome && metrica === "p90"}
          onClick={picoExtremo ? () => {
            setMetrica("p90");
            setSelected(picoExtremo.nome);
            if (!isMobile) painelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          } : undefined}
        />
        <Resumo
          icon={<Siren className="size-3.5" />}
          label={isMobile ? "Alerta" : "Possível alerta"}
          valor={boletim ? String(boletim.destaques.length) : "—"}
          detalhe="no mais provável ou no acumulado máximo"
          tom="rose"
          ativo={soEmissao}
          onClick={() => {
            setSoEmissao((valor) => !valor);
            setSoNorte(false);
            setSoChuva(false);
          }}
        />
        <Resumo
          icon={<Gauge className="size-3.5" />}
          label={isMobile ? "Chovendo" : "Já chovendo"}
          valor={lote ? String(comNorte.length) : "—"}
          detalhe="previsão e pluviômetro no mesmo sentido"
          tom="amber"
          ativo={soNorte}
          onClick={() => {
            setSoNorte((valor) => !valor);
            setSoEmissao(false);
            setSoChuva(false);
          }}
        />
      </div>

      {candidatosCalor.length && !isMobile ? (
        <Link
          href="/meteorologia?painel=temperatura"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-red-500/50 bg-red-500/10 px-3 py-2 text-[12px] hover:bg-red-500/15"
        >
          <Flame className="size-4 shrink-0 text-red-600" />
          <strong>Possível onda de calor em {candidatosCalor.length} {candidatosCalor.length === 1 ? "município" : "municípios"}</strong>
          <span className="min-w-0 flex-1 truncate text-text-mute">
            {candidatosCalor.slice(0, 6).map((item) => item.nome).join(", ")}
            {candidatosCalor.length > 6 ? "…" : ""}
          </span>
          <span className="font-bold text-red-700 dark:text-red-300">Ver na aba Temperatura →</span>
        </Link>
      ) : null}

      {STATIC_DEPLOY ? (
        <p className="rounded-xl border border-border bg-panel p-4 text-sm text-text-mute">
          A previsão CEMOA fica indisponível na publicação estática.
        </p>
      ) : (
        <div ref={painelRef} className={cn(isMobile ? "flex min-h-0 flex-1 flex-col" : "grid gap-3 xl:grid-cols-[minmax(0,1.2fr)_minmax(36rem,44rem)] xl:items-start")}>
          <div className={cn("grid content-start gap-2", isMobile && vista === "mapa" && "flex min-h-0 flex-1 flex-col", isMobile && vista === "lista" && "shrink-0")}>
            <div className={cn("grid content-start gap-2", isMobile && (vista === "lista" ? "hidden" : "relative min-h-0 flex-1"))} inert={isMobile && vista === "lista" ? true : undefined}>
            {pontos.length && (recorteAtivo ? ordenados.length : true) ? (
              <PrevisaoMap
                pontos={recorteAtivo ? ordenados : pontos}
                metrica={metrica}
                camada={camada}
                selected={selected}
                onSelect={setSelected}
                ativo={!isMobile || vista === "mapa"}
                className={isMobile ? "meteo-map-stage" : undefined}
              />
            ) : (
              <div className={cn("meteo-map grid place-items-center rounded-2xl border border-border px-6 text-center", isMobile && "absolute inset-0 h-auto min-h-0")}>
                <div className="grid max-w-sm gap-3">
                  <p className="text-sm text-text-mute">
                    {pontos.length ? "Nenhum município neste recorte." : (erro ?? "Lendo a rodada dos 62 municípios…")}
                  </p>
                  {pontos.length ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSoChuva(false);
                        setSoNorte(false);
                        setSoEmissao(false);
                      }}
                      className="min-h-9 rounded-xl bg-sky-700 px-3 text-[12px] font-bold text-white"
                    >
                      Ver todos os municípios
                    </button>
                  ) : null}
                </div>
              </div>
            )}
            {isMobile && vista === "mapa" ? (
              <div className="pointer-events-none absolute inset-x-2 top-2 bottom-2 z-[500] flex flex-col justify-between gap-2">
                <div className="pointer-events-auto flex gap-1.5 overflow-x-auto">
                  <Pilha
                    label="Maior"
                    valor={picoChuva?.precip24hMm != null ? formatMmShort(picoChuva.precip24hMm) : "—"}
                    detalhe={picoChuva?.nome ?? "…"}
                    onClick={picoChuva ? () => { setMetrica("precip24h"); setSelected(picoChuva.nome); } : undefined}
                  />
                  <Pilha
                    label="Máximo"
                    valor={picoExtremo?.chuvaP90 != null ? formatMmShort(picoExtremo.chuvaP90) : "—"}
                    detalhe={picoExtremo?.nome ?? "…"}
                    onClick={picoExtremo ? () => { setMetrica("p90"); setSelected(picoExtremo.nome); } : undefined}
                  />
                  <Pilha
                    label="Alerta"
                    valor={boletim ? String(boletim.destaques.length) : "—"}
                    detalhe={boletim?.proximos[0] ? `perto: ${boletim.proximos[0].nome}` : "no limiar"}
                    onClick={() => { setSoEmissao((valor) => !valor); setSoNorte(false); setSoChuva(false); }}
                  />
                </div>
                <div className="pointer-events-auto grid gap-1">
                  {camada ? (
                    <p className="w-fit rounded-full bg-panel/90 px-2 py-1 text-[10px] font-semibold text-text-mute shadow-[var(--shadow-card)]">{metrica === "precip7d" ? "0 a 100 mm" : "0 a 50 mm"} · {janela}</p>
                  ) : null}
                  <div className="flex gap-1 overflow-x-auto rounded-2xl border border-border bg-panel/95 p-1 shadow-[var(--shadow-card)]" role="tablist" aria-label="Variável prevista">
                    {PREVISAO_METRICAS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={metrica === item.id}
                        onClick={() => setMetrica(item.id)}
                        className={cn("min-h-11 shrink-0 rounded-xl px-3 text-[12px] font-bold", metrica === item.id ? "bg-sky-700 text-white" : "text-text")}
                      >
                        {ROTULO_CURTO[item.id] ?? item.label}
                      </button>
                    ))}
                    <button type="button" onClick={() => setBoletimAberto(true)} disabled={!boletim} className="min-h-11 shrink-0 rounded-xl bg-sky-700 px-3 text-[12px] font-bold text-white disabled:opacity-50">
                      Boletim
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            {camada && !isMobile ? (
              <ul className="flex flex-wrap gap-2 text-[10px] text-text-mute">
                <Legenda cor="#e8eef5" texto={`0 mm · ${janela}`} />
                {metrica === "precip7d" ? (
                  [...FAIXAS_7D].reverse().map((faixa) => <Legenda key={faixa.rotulo} cor={faixa.cor} texto={faixa.rotulo} />)
                ) : (
                  <>
                    <Legenda cor="#c5ddf6" texto="< 5" />
                    <Legenda cor="#7eb6ea" texto="< 12,5" />
                    <Legenda cor="#3b82d6" texto="< 25" />
                    <Legenda cor="#1d4ed8" texto="< 50" />
                    <Legenda cor="#1e3a8a" texto="≥ 50 mm" />
                  </>
                )}
              </ul>
            ) : null}
            </div>
            <div className={cn("flex flex-wrap items-center gap-2", isMobile && vista === "mapa" && "hidden")}>
              <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-panel p-1" role="tablist" aria-label="Variável prevista">
                {PREVISAO_METRICAS.map((item) => {
                  const Icone = ICONE_METRICA[item.id as keyof typeof ICONE_METRICA] ?? Droplets;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={metrica === item.id}
                      onClick={() => setMetrica(item.id)}
                      className={cn(
                        "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12px] font-bold sm:min-h-8",
                        metrica === item.id ? "bg-sky-700 text-white" : "text-text hover:bg-hover",
                      )}
                    >
                      <Icone className="size-3.5" />
                      {isMobile ? ROTULO_CURTO[item.id] ?? item.label : item.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-pressed={camada}
                onClick={() => setCamada((valor) => !valor)}
                className={cn(
                  "rounded-xl border px-3 text-[12px] font-bold",
                  isMobile ? "hidden" : "min-h-8",
                  camada ? "border-sky-600/40 bg-sky-500/10" : "border-border bg-panel",
                )}
              >
                {camada ? "Cores no mapa" : "Mostrar cores no mapa"}
              </button>
              <button
                type="button"
                onClick={() => setBoletimAberto((valor) => !valor)}
                disabled={!boletim}
                className={cn("inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3 text-[12px] font-bold text-white disabled:opacity-50", isMobile ? "min-h-11" : "min-h-8")}
              >
                <FileText className="size-3.5" />
                {boletimAberto ? "Fechar boletim" : "Boletim do dia"}
              </button>
            </div>
            <p className={cn("text-[11px] text-text-mute", isMobile && "hidden")}>
              {lote ? `Atualizado ${formatAmazonDateTime(lote.generatedAt)}. ` : null}
              O pluviômetro mostra a chuva que já caiu hoje. Ele não antecipa os próximos dias.
              {erro ? <span className="text-risco-alto"> {erro}</span> : null}
            </p>
          </div>

          <aside ref={fichaRef} className={cn("flex min-h-0 flex-col rounded-2xl border border-border bg-panel shadow-[var(--shadow-card)]", isMobile ? (vista === "mapa" ? "hidden" : "min-h-0 flex-1 overflow-hidden") : "overflow-hidden xl:sticky xl:top-2 xl:h-[calc(100dvh-5.5rem)]")}>
            {isMobile ? null : (
            <div className={cn("min-h-0 shrink-0 overflow-y-auto border-b border-border xl:max-h-[46%]", foco ? "" : "xl:grid xl:grid-cols-2")}>
              {foco ? null : (
                <div className="border-b border-border px-3 py-2 xl:border-r xl:border-b-0">
                  <p className="text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">Maiores deste dia{diaAtual ? ` · ${dataPainel(diaAtual)}` : ""}</p>
                  <p className="text-[10px] text-text-mute">Clara: mais provável. Escura: máximo.</p>
                  <ul className="mt-1.5 grid gap-1">
                    {maioresDia.map((ponto) => {
                      const provavel = ponto.precip24hMm ?? 0;
                      const extremo = ponto.chuvaP90 ?? provavel;
                      return (
                        <li key={ponto.id}>
                          <button
                            type="button"
                            onClick={() => setSelected(ponto.nome)}
                            className={cn(
                              "grid w-full gap-0.5 rounded-lg px-1.5 py-2 text-left text-[12px] hover:bg-hover max-md:min-h-11",
                              selected === ponto.nome && "bg-sky-500/10",
                            )}
                          >
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="min-w-0 truncate font-semibold">{ponto.nome}</span>
                              <span className="shrink-0 font-mono text-[11px] tabular-nums">{formatMmShort(provavel)} <span className="text-text-mute">· {formatMmShort(extremo)}</span></span>
                            </span>
                            <span className="grid grid-cols-2 gap-1">
                              <span className="h-1.5 overflow-hidden rounded-full bg-hover">
                                <span className="block h-full rounded-full bg-sky-400" style={{ width: `${Math.max(provavel > 0 ? 8 : 0, (provavel / topoMaiores) * 100)}%` }} />
                              </span>
                              <span className="h-1.5 overflow-hidden rounded-full bg-hover">
                                <span className="block h-full rounded-full bg-sky-800" style={{ width: `${Math.max(extremo > 0 ? 8 : 0, (extremo / topoMaiores) * 100)}%` }} />
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              <div className="px-3 py-2">
                {foco ? (
                  <Foco
                    key={foco.nome}
                    ponto={foco}
                    posicao={posicaoPorNome.ordem.get(foco.nome) ?? null}
                    totalRanking={posicaoPorNome.total}
                    chuva={chuva}
                    dia={diaAtual}
                    fonte={fonte}
                    onFonte={setFonte}
                    onFechar={() => setSelected(null)}
                    onDia={setOffset}
                    onMetrica={setMetrica}
                  />
                ) : (
                  <Fila fila={fila} proximos={boletim?.proximos ?? []} total={boletim?.destaques.length ?? 0} onSelect={setSelected} />
                )}
              </div>
            </div>
            )}
            <div className={cn(isMobile ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "flex min-h-52 flex-1 flex-col")}>
              <div className="flex items-center gap-2 px-3 pt-2">
                <p className="shrink-0 text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">Municípios · {porCalha.total}</p>
                <label className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-text-mute" aria-hidden />
                  <input
                    type="search"
                    value={busca}
                    onChange={(evento) => setBusca(evento.target.value)}
                    placeholder="Buscar município…"
                    aria-label="Buscar município pelo nome"
                    className="h-8 w-full rounded-lg border border-border bg-bg/40 pr-2 pl-7 text-[12px] outline-none focus:border-sky-500"
                  />
                </label>
              </div>
              <div className={cn("grid content-start gap-1.5 p-2", isMobile ? "min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain" : "min-h-0 flex-1 overflow-auto")}>
                {porCalha.grupos.length === 0 ? (
                  <p className="px-2 py-6 text-center text-[12px] text-text-mute">Nenhum município encontrado{busca.trim() ? ` para “${busca.trim()}”` : ""}.</p>
                ) : null}
                {porCalha.grupos.map((grupo) => (
                  <section key={grupo.calha} aria-label={`Calha ${grupo.calha}`} className="grid content-start gap-1.5">
                    <div className="sticky top-0 z-10 flex items-center justify-between gap-2 rounded-lg bg-panel-2 px-2.5 py-1.5">
                      <span className="text-[11px] font-black tracking-[0.12em] text-text uppercase">{grupo.calha}</span>
                      <span className="rounded-full bg-hover px-2 py-0.5 font-mono text-[10px] font-bold text-text-dim">{grupo.itens.length}</span>
                    </div>
                    <ul className="grid content-start gap-1.5">
                      {grupo.itens.map((ponto) => {
                        const obs = chuva?.byNome[ponto.nome] ?? chuva?.byId[ponto.id];
                        const norte = norteDe(ponto, obs, diaAtual);
                        const sinal = indicativoChuva(ponto);
                        return (
                          <li key={ponto.id}>
                            <button
                              type="button"
                              onClick={() => setSelected((atual) => (atual === ponto.nome ? null : ponto.nome))}
                              className={cn(
                                "flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition hover:border-sky-500/40 hover:bg-hover max-md:min-h-11",
                                selected === ponto.nome ? "border-sky-600 bg-sky-500/10 shadow-[var(--shadow-card)]" : "border-border bg-bg/40",
                              )}
                            >
                              <span className={cn("size-2 shrink-0 rounded-full", corNorte(norte.nivel))} />
                              <span className="min-w-0 flex-1 truncate text-[13px] font-bold">{ponto.nome}</span>
                              {sinal ? <Marca nivel={sinal.nivel} /> : null}
                              {ponto.consensoNivel ? <Acordo nivel={ponto.consensoNivel} /> : null}
                              <span className="shrink-0 font-mono text-[12px] font-bold tabular-nums">{textoMarcador(ponto, metrica)}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {isMobile && foco ? (
        <FichaSheet nome={foco.nome} onFechar={() => setSelected(null)}>
          <Foco
            ponto={foco}
            posicao={posicaoPorNome.ordem.get(foco.nome) ?? null}
            totalRanking={posicaoPorNome.total}
            chuva={chuva}
            dia={diaAtual}
            fonte={fonte}
            onFonte={setFonte}
            onFechar={() => setSelected(null)}
            onDia={setOffset}
            onMetrica={setMetrica}
            rotuloFechar=""
          />
        </FichaSheet>
      ) : null}

      {boletimAberto && boletim && diaAtual ? (
        <BoletimPortal mobile={isMobile}>
        <BoletimDia
          dia={diaAtual}
          ciclo={lote?.ciclo ?? null}
          texto={boletim.texto}
          panorama={boletim.panorama}
          graves={boletim.graves}
          moderados={boletim.moderados}
          arte={{
            dia: diaAtual,
            emissao: formatAmazonDateTime(Date.now()),
            ciclo: lote?.ciclo ?? null,
            modelo: lote?.modelo ?? null,
            modelos: boletim.modelos,
            panorama: boletim.panorama,
            comChuva: boletim.comChuva,
            total: pontos.length,
            picoNome: boletim.pico?.nome ?? null,
            picoMm: boletim.pico?.p50 ?? null,
            extremoNome: boletim.extremo?.nome ?? null,
            extremoMm: boletim.extremo?.p90 ?? null,
            observadoNome: boletim.observado?.nome ?? null,
            observadoMm: boletim.observado?.mm ?? null,
            tmax: boletim.tmax,
            tmin: boletim.tmin,
            ondeMax: boletim.ondeMax,
            ondeMin: boletim.ondeMin,
            destaques: boletim.destaques,
            maiores: boletim.maiores,
            proximos: boletim.proximos,
            faixas: boletim.faixas,
            polos: boletim.polos,
          }}
          comChuva={boletim.comChuva}
          total={pontos.length}
          modelos={boletim.modelos}
          hoje={diaAtual === lote?.diaOperacional && lote?.vigente !== false}
          onFechar={() => setBoletimAberto(false)}
          onMunicipio={(nome) => {
            setSelected(nome);
            if (isMobile) setBoletimAberto(false);
          }}
        />
        </BoletimPortal>
      ) : null}
    </section>
  );
}

const ROTULO_CURTO: Partial<Record<PrevisaoMetrica, string>> = {
  precip24h: "Chuva",
  precip7d: "7 dias",
  p90: "Máximo",
  prob24h: "Chance",
  temp: "Temp.",
};

function semAcento(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function calhaDe(ponto: Pick<PrevisaoPonto, "id" | "nome">) {
  const bacia = (getMunicipality(ponto.id) ?? getMunicipality(ponto.nome))?.bacia;
  return (bacia && BACIA_TO_CALHA[bacia]) || bacia || "Outras";
}

function dataPainel(iso: string) {
  const [ano, mes, dia] = iso.split("-");
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}

function dataCurta(iso: string) {
  const partes = iso.split("-");
  if (partes.length < 3) return iso;
  return `${partes[2]}/${partes[1]}`;
}

function BoletimPortal({ mobile, children }: { mobile: boolean; children: ReactNode }) {
  const [noDom, setNoDom] = useState(false);
  useEffect(() => {
    setNoDom(true);
  }, []);
  if (!mobile) return children;
  if (!noDom) return null;
  return createPortal(
    <div className="fixed inset-0 z-[1200] overflow-y-auto overscroll-contain bg-bg p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      {children}
    </div>,
    document.body,
  );
}

function FichaSheet({ nome, onFechar, children }: { nome: string; onFechar: () => void; children: ReactNode }) {
  const [noDom, setNoDom] = useState(false);
  const [y, setY] = useState(420);
  const arraste = useRef({ ativo: false, y: 0, base: 420 });

  useEffect(() => {
    setNoDom(true);
    const id = window.requestAnimationFrame(() => setY(0));
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.cancelAnimationFrame(id);
      document.body.style.overflow = anterior;
    };
  }, []);

  function comecar(evento: PointerEvent<HTMLDivElement>) {
    arraste.current = { ativo: true, y: evento.clientY, base: y };
    evento.currentTarget.setPointerCapture(evento.pointerId);
  }

  function mover(evento: PointerEvent<HTMLDivElement>) {
    if (!arraste.current.ativo) return;
    setY(Math.max(0, arraste.current.base + evento.clientY - arraste.current.y));
  }

  function soltar() {
    if (!arraste.current.ativo) return;
    arraste.current.ativo = false;
    setY((atual) => {
      if (atual > 96) onFechar();
      return 0;
    });
  }

  if (!noDom) return null;
  return createPortal(
    <div className="fixed inset-0 z-[1200] flex items-end" role="dialog" aria-label={nome}>
      <button type="button" className="absolute inset-0 bg-slate-950/45" aria-label="Fechar município" onClick={onFechar} />
      <div
        className="relative grid max-h-[78dvh] w-full grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-t-3xl border border-border bg-panel shadow-[var(--shadow-card)]"
        style={{ transform: `translateY(${y}px)`, transition: arraste.current.ativo ? "none" : "transform 260ms ease-out" }}
      >
        <div className="flex items-center justify-between gap-3 px-3 pt-2">
          <div
            className="flex min-h-11 flex-1 touch-none items-center"
            onPointerDown={comecar}
            onPointerMove={mover}
            onPointerUp={soltar}
            onPointerCancel={soltar}
          >
            <span className="h-1.5 w-12 rounded-full bg-border" />
          </div>
          <button type="button" onClick={onFechar} className="min-h-11 px-2 text-[13px] font-bold text-sky-700 dark:text-sky-300">
            Fechar
          </button>
        </div>
        <div className="min-h-0 touch-pan-y overflow-y-auto overscroll-contain px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Fila({
  fila,
  proximos,
  total,
  onSelect,
}: {
  fila: ReturnType<typeof filaEmissao>;
  proximos: Array<{ nome: string; p50: number | null; p90: number; limiar: number; falta: number }>;
  total: number;
  onSelect: (nome: string) => void;
}) {
  return (
    <div>
      <p className="text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">Para acompanhar hoje</p>
      <p className="mt-0.5 text-[11px] text-text-mute">
        {total ? `${total} no limiar · área mapeada primeiro` : proximos.length ? "Ninguém no limiar. Os mais perto do primeiro grau." : "Nenhum município no limiar"}
      </p>
      {total ? null : (
        <ul className="mt-1.5 grid gap-1">
          {proximos.slice(0, 4).map((item) => {
            const parte = Math.max(4, Math.min(100, (item.p90 / item.limiar) * 100));
            return (
              <li key={item.nome}>
                <button type="button" onClick={() => onSelect(item.nome)} className="grid min-h-11 w-full gap-1 rounded-xl px-2 py-1.5 text-left hover:bg-hover">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-[13px] font-semibold">{item.nome}</span>
                    <span className="shrink-0 font-mono text-[12px] font-bold tabular-nums">{formatMmShort(item.p90)} mm</span>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-border">
                    <span className="block h-full rounded-full bg-sky-700" style={{ width: `${parte}%` }} />
                  </span>
                  <span className="text-[10px] text-text-mute">faltam {formatMmShort(item.falta)} para {formatMmShort(item.limiar)} mm</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <ul className="mt-1.5 grid gap-0.5">
        {fila.slice(0, 4).map((item) => (
          <li key={item.nome}>
            <button type="button" onClick={() => onSelect(item.nome)} className="grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-hover">
              <Marca nivel={item.nivel} />
              <span className="min-w-0 truncate text-[13px] font-semibold">{item.nome}</span>
              <span className="text-right">
                <span className="block text-[10px] text-text-mute">Provável</span>
                <span className="font-mono text-[12px] font-bold tabular-nums">{formatMmShort(item.p50)}</span>
              </span>
              <span className="text-right">
                <span className="block text-[10px] text-text-mute">Máximo</span>
                <span className="font-mono text-[12px] font-bold tabular-nums">{formatMmShort(item.p90)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Pilha({
  label,
  valor,
  detalhe,
  onClick,
}: {
  label: string;
  valor: string;
  detalhe: string;
  onClick?: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="min-w-[7.2rem] shrink-0 rounded-2xl border border-border bg-panel/95 px-2.5 py-1.5 text-left shadow-[var(--shadow-card)]">
      <span className="block text-[9px] font-bold tracking-[0.12em] text-text-mute uppercase">{label}</span>
      <span className="block font-mono text-base leading-none font-black tabular-nums">{valor}</span>
      <span className="mt-0.5 block truncate text-[10px] text-text-mute">{detalhe}</span>
    </button>
  );
}

function Resumo({
  icon,
  label,
  valor,
  detalhe,
  tom,
  ativo = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  valor: string;
  detalhe: string;
  tom: "sky" | "ink" | "rose" | "amber";
  ativo?: boolean;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick, "aria-pressed": ativo } : {})}
      className={cn(
        "rounded-2xl border bg-panel px-3 py-2 text-left shadow-[var(--shadow-card)] max-md:w-[11.5rem] max-md:shrink-0 max-md:snap-start",
        ativo ? "border-sky-600 ring-2 ring-sky-600/30" : "border-border",
        onClick && "cursor-pointer hover:bg-hover",
      )}
    >
      <span className={cn("inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.12em] uppercase", tomTexto(tom))}>
        {icon}
        {label}
      </span>
      <strong className="mt-1 block font-mono text-lg leading-none font-black tabular-nums md:text-xl">{valor}</strong>
      <span className="mt-1 block truncate text-[11px] text-text-mute">{detalhe}</span>
    </Tag>
  );
}

function tomTexto(tom: "sky" | "ink" | "rose" | "amber") {
  if (tom === "rose") return "text-rose-600 dark:text-rose-300";
  if (tom === "amber") return "text-amber-700 dark:text-amber-300";
  if (tom === "ink") return "text-text";
  return "text-sky-700 dark:text-sky-300";
}

function Acordo({ nivel }: { nivel: number }) {
  const chave = nivel >= 3 ? "alto" : nivel === 2 ? "medio" : "baixo";
  const nome = chave === "alto" ? "alto" : chave === "medio" ? "médio" : "baixo";
  const rotulo = `consenso ${nome}`;
  return (
    <span className="consenso-chip" data-nivel={chave} title="Consenso entre os modelos na chance de chuva.">
      <i aria-hidden />
      {rotulo}
    </span>
  );
}

function Marca({ nivel }: { nivel: RiskLevel }) {
  return (
    <span
      className="shrink-0 rounded px-1 py-0.5 text-[9px] font-black tracking-wide uppercase"
      style={{ color: RISK_COLORS[nivel], background: `${RISK_COLORS[nivel]}22` }}
    >
      {RISK_LABELS[nivel]}
    </span>
  );
}

function maior(pontos: PrevisaoPonto[], ler: (ponto: PrevisaoPonto) => number | null) {
  let escolhido: PrevisaoPonto | null = null;
  for (const ponto of pontos) {
    const valor = ler(ponto);
    if (valor == null) continue;
    if (!escolhido || valor > (ler(escolhido) ?? Number.NEGATIVE_INFINITY)) escolhido = ponto;
  }
  return escolhido;
}

function Legenda({ cor, texto }: { cor: string; texto: string }) {
  return (
    <li className="flex shrink-0 items-center gap-1 whitespace-nowrap">
      <span className="size-3 rounded-sm border border-border" style={{ background: cor }} />
      {texto}
    </li>
  );
}

function corNorte(nivel: string) {
  if (nivel === "confirmada") return "bg-emerald-500";
  if (nivel === "parcial") return "bg-amber-400";
  if (nivel === "ensemble") return "bg-sky-500";
  if (nivel === "sem_chuva") return "bg-rose-500";
  if (nivel === "seco") return "bg-slate-400";
  return "bg-slate-600";
}

function Foco({
  ponto,
  posicao = null,
  totalRanking = 0,
  chuva,
  dia,
  onFechar,
  onDia,
  onMetrica,
  fonte = "combinado",
  onFonte,
  rotuloFechar = "Voltar à lista",
  ampla = false,
}: {
  ponto: PrevisaoPonto;
  posicao?: number | null;
  totalRanking?: number;
  chuva: RainfallPayload | null;
  dia: string | null;
  onFechar: () => void;
  onDia: (indice: number) => void;
  onMetrica: (metrica: PrevisaoMetrica) => void;
  fonte?: FontePrevisao;
  onFonte?: (fonte: FontePrevisao) => void;
  rotuloFechar?: string;
  /** Ficha da sala de situação: usa a altura toda com tabela de 7 dias, pluviômetros e exposição. */
  ampla?: boolean;
}) {
  const obs = chuva?.byNome[ponto.nome] ?? chuva?.byId[ponto.id];
  const norte = norteDe(ponto, obs, dia);
  const diaSerie = ponto.dias?.find((item) => item.data === dia);
  const sinal = indicativoChuva(ponto);
  const calha = calhaDe(ponto);
  const probabilidade = ponto.prob24h;

  return (
    <div className="grid gap-2.5 text-[12px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {rotuloFechar ? (
            <button type="button" onClick={onFechar} className="text-[10px] font-bold tracking-[0.14em] text-sky-700 uppercase hover:underline dark:text-sky-300">
              {rotuloFechar}
            </button>
          ) : null}
          <span className="flex flex-wrap items-center gap-2">
            <p className="truncate text-lg font-black tracking-tight">{ponto.nome}</p>
            <CarimboConsenso texto={ponto.consenso} fonte={fonte} onFonte={onFonte} />
          </span>
          <p className="text-text-mute">Calha {calha} · {ponto.categoria || "tempo variável"}{ponto.periodo ? `, ${ponto.periodo.toLowerCase()}` : ""}</p>
          {posicao ? (
            <p className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-border bg-bg/50 px-2 py-0.5 text-[10px] font-bold text-text-dim">
              {posicao}º de {totalRanking} em chuva mais provável{probabilidade != null ? ` · chance ${Math.round(probabilidade)}%` : ""}
            </p>
          ) : null}
        </div>
        <button type="button" onClick={() => onMetrica("temp")} className="rounded-2xl bg-orange-500/10 px-3 py-1.5 text-right hover:bg-orange-500/20">
          <p className="font-mono text-2xl leading-none font-black text-orange-500">{ponto.tempMaxC != null ? `${Math.round(ponto.tempMaxC)}°` : "—"}</p>
          <p className="mt-1 text-[11px] text-cyan-600 dark:text-cyan-300">mín {ponto.tempMinC != null ? `${Math.round(ponto.tempMinC)}°` : "—"}</p>
        </button>
      </div>
      {sinal ? (
        <p className="rounded-xl border border-border px-2.5 py-2 leading-snug" style={{ background: `${RISK_COLORS[sinal.nivel]}18` }}>
          <Marca nivel={sinal.nivel} /> <span className="align-middle">{sinal.texto}</span>
        </p>
      ) : null}
      <div className="grid grid-cols-3 gap-1.5">
        <Mini label="Mais provável" valor={formatMm(ponto.precip24hMm)} onClick={() => onMetrica("precip24h")} />
        <Mini label="Acumulado máximo" valor={formatMm(ponto.chuvaP90)} onClick={() => onMetrica("p90")} />
        <Mini label="Chance de chuva" valor={ponto.prob24h != null ? `${Math.round(ponto.prob24h)}%` : "—"} onClick={() => onMetrica("prob24h")} />
      </div>
      {diaSerie?.ecmwf || diaSerie?.icon ? (
        <div className="grid gap-1 rounded-xl border border-border bg-bg/40 p-1.5" role="tablist" aria-label="Modelo neste município">
          <button
            type="button"
            role="tab"
            aria-selected={fonte === "combinado"}
            onClick={() => onFonte?.("combinado")}
            className={cn(
              "min-h-9 rounded-lg px-2 text-left text-[12px] font-bold",
              fonte === "combinado" ? "bg-sky-700 text-white" : "hover:bg-hover",
            )}
          >
            Consenso
          </button>
          <LinhaModelo nome="ECMWF" modelo={diaSerie?.ecmwf} ativo={fonte === "ecmwf"} onEscolher={() => onFonte?.("ecmwf")} />
          <LinhaModelo nome="ICON" modelo={diaSerie?.icon} ativo={fonte === "icon"} onEscolher={() => onFonte?.("icon")} />
        </div>
      ) : null}
      <CemoaMeteograma dias={ponto.dias ?? []} ativo={dia} compact onSelecionar={onDia} />
      {ampla ? <FichaAmpla ponto={ponto} dia={dia} onDia={onDia} obs={obs} /> : null}
      <p className="leading-snug text-text-mute">
        {obs
          ? `Pluviômetro nas últimas 24 h: ${formatMm(obs.mm24h)}${obs.estacoes.length ? `, em ${obs.estacoes.length} ${obs.estacoes.length === 1 ? "estação" : "estações"}` : ""}.`
          : "Sem pluviômetro neste município."}
      </p>
      <p className={cn("leading-snug", norte.nivel === "confirmada" ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-text-mute")}>
        {norte.texto}
      </p>
    </div>
  );
}

function FichaAmpla({
  ponto,
  dia,
  onDia,
  obs,
}: {
  ponto: PrevisaoPonto;
  dia: string | null;
  onDia: (indice: number) => void;
  obs?: RainfallPayload["byNome"][string];
}) {
  const dias = ponto.dias ?? [];
  const total = acumulado7d(ponto);
  const topo = Math.max(1, ...dias.map((item) => item.chuvaP90));
  const pico = [...dias].sort((a, b) => b.chuvaP50 - a.chuvaP50)[0];
  const diasChuva = dias.filter((item) => item.chuvaP50 >= 10).length;
  const vuln = vulnerabilidadeDe(ponto.id);
  const estacoes = [...(obs?.estacoes ?? [])].sort((a, b) => (b.mm24h ?? -1) - (a.mm24h ?? -1)).slice(0, 4);
  const curta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return (
    <div className="grid gap-3">
      {dias.length ? (
        <section className="grid gap-1.5" aria-label="Previsão dia a dia">
          <p className="text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">Dia a dia · consenso</p>
          <div className="grid grid-cols-3 gap-1.5">
            <Mini label={`${dias.length} dias`} valor={total != null ? formatMm(total) : "—"} />
            <Mini label="Pico" valor={pico && pico.chuvaP50 >= 0.1 ? `${curta(pico.data)} · ${formatMmShort(pico.chuvaP50)}` : "sem chuva"} />
            <Mini label="Dias ≥ 10 mm" valor={String(diasChuva)} />
          </div>
          <ul className="grid gap-1">
            {dias.map((item, indice) => (
              <li key={item.data}>
                <button
                  type="button"
                  onClick={() => onDia(indice)}
                  className={cn(
                    "grid w-full grid-cols-[3.4rem_1fr_auto] items-center gap-2 rounded-lg border px-2 py-1.5 text-left hover:bg-hover",
                    item.data === dia ? "border-sky-600 bg-sky-500/10" : "border-border bg-bg/40",
                  )}
                >
                  <span className="leading-tight">
                    <span className="block text-[11px] font-black uppercase">{item.rotulo}</span>
                    <span className="block font-mono text-[10px] text-text-mute">{curta(item.data)}</span>
                  </span>
                  <span className="grid gap-0.5">
                    <span className="h-1.5 overflow-hidden rounded-full bg-hover">
                      <span className="block h-full rounded-full bg-sky-400" style={{ width: `${Math.max(item.chuvaP50 > 0 ? 6 : 0, (item.chuvaP50 / topo) * 100)}%` }} />
                    </span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-hover">
                      <span className="block h-full rounded-full bg-sky-800" style={{ width: `${Math.max(item.chuvaP90 > 0 ? 6 : 0, (item.chuvaP90 / topo) * 100)}%` }} />
                    </span>
                    <span className="truncate text-[10px] text-text-mute">{item.categoria || "tempo variável"}</span>
                  </span>
                  <span className="text-right font-mono text-[11px] leading-tight tabular-nums">
                    <span className="block font-bold">{formatMmShort(item.chuvaP50)} <span className="font-normal text-text-mute">· {formatMmShort(item.chuvaP90)}</span></span>
                    <span className="block text-text-mute">{Math.round(item.prob)}% · {item.tempMax != null ? `${Math.round(item.tempMax)}°` : "—"}/{item.tempMin != null ? `${Math.round(item.tempMin)}°` : "—"}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-[10px] text-text-mute">Barra clara: mais provável. Escura: acumulado máximo. Clique para ver o dia.</p>
        </section>
      ) : null}
      <section className="grid gap-1.5" aria-label="Pluviômetros">
        <p className="text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">Pluviômetros · CEMADEN</p>
        {obs ? (
          <>
            <div className="grid grid-cols-4 gap-1.5">
              <Mini label="1 h" valor={formatMm(obs.mm1h)} />
              <Mini label="6 h" valor={formatMm(obs.mm6h)} />
              <Mini label="24 h" valor={formatMm(obs.mm24h)} />
              <Mini label="72 h" valor={formatMm(obs.mm72h)} />
            </div>
            {estacoes.length ? (
              <ul className="grid gap-0.5 text-[11px]">
                {estacoes.map((est) => (
                  <li key={est.id} className="flex items-baseline justify-between gap-2 rounded-md px-1.5 py-0.5 odd:bg-hover/50">
                    <span className="min-w-0 truncate">{est.nome}</span>
                    <span className="shrink-0 font-mono tabular-nums">1 h {formatMmShort(est.mm1h)} · 24 h {formatMmShort(est.mm24h)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="text-[11px] text-text-mute">Sem pluviômetro neste município.</p>
        )}
      </section>
      <section className="grid gap-1.5" aria-label="Exposição">
        <p className="text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">Exposição do município</p>
        <div className="grid grid-cols-2 gap-1.5">
          <Mini label="Setores mapeados" valor={vuln.mapeada ? String(vuln.setores) : "sem área mapeada"} />
          <Mini label="Pessoas em risco" valor={vuln.pessoas != null ? vuln.pessoas.toLocaleString("pt-BR") : "—"} />
          <Mini label="IVM" valor={vuln.ivm != null ? `${vuln.ivm.toLocaleString("pt-BR")}${vuln.classeIvm ? ` · ${vuln.classeIvm}` : ""}` : "—"} />
          <Mini label="Densidade" valor={vuln.habKm2 != null ? `${vuln.habKm2.toLocaleString("pt-BR", { maximumFractionDigits: vuln.habKm2 >= 10 ? 0 : 1 })} hab/km²` : "—"} />
        </div>
        <p className="text-[11px] leading-snug text-text-mute">{vuln.exposicao}.</p>
      </section>
    </div>
  );
}

function CarimboConsenso({
  texto,
  fonte,
  onFonte,
}: {
  texto?: string | null;
  fonte?: FontePrevisao;
  onFonte?: (fonte: FontePrevisao) => void;
}) {
  const partes = (texto ?? "").replace(/^somente\s+/i, "").split("·").map((parte) => parte.trim()).filter(Boolean);
  const modelos = partes.filter((parte) => /^(ecmwf|icon|gfs)$/i.test(parte));
  const nivel = partes.map((parte) => parte.toLowerCase().replace("é", "e")).find((parte) => parte === "alto" || parte === "medio" || parte === "baixo");
  if (!modelos.length && !nivel) return null;
  const tituloModelos = modelos.length > 1 ? `Modelos desta rodada: ${modelos.join(" e ")}.` : `Previsão do ${modelos[0]}.`;
  return (
    <span className="flex shrink-0 flex-wrap justify-end gap-1">
      {modelos.map((modelo) => {
        const id: FontePrevisao | null = /^ecmwf$/i.test(modelo) ? "ecmwf" : /^icon$/i.test(modelo) ? "icon" : null;
        const ativo = id != null && fonte === id;
        if (onFonte && id) {
          return (
            <button
              key={modelo}
              type="button"
              aria-pressed={ativo}
              onClick={() => onFonte(ativo ? "combinado" : id)}
              className={cn("consenso-chip cursor-pointer border-0", ativo && "ring-2 ring-sky-700")}
              data-nivel="modelo"
              title={`Ver só o ${modelo.toUpperCase()} neste município.`}
            >
              <i aria-hidden />
              {modelo.toUpperCase()}
            </button>
          );
        }
        return (
          <span key={modelo} className="consenso-chip" data-nivel="modelo" title={tituloModelos}>
            <i aria-hidden />
            {modelo.toUpperCase()}
          </span>
        );
      })}
      {nivel ? (
        onFonte ? (
          <button
            type="button"
            onClick={() => onFonte("combinado")}
            className={cn("consenso-chip cursor-pointer border-0", fonte === "combinado" && "ring-2 ring-sky-700")}
            data-nivel={nivel === "medio" ? "medio" : nivel}
            title="Voltar ao consenso dos dois modelos."
            aria-pressed={fonte === "combinado"}
          >
            <i aria-hidden />
            {nivel === "alto" ? "consenso alto" : nivel === "medio" ? "consenso médio" : "consenso baixo"}
          </button>
        ) : (
          <span className="consenso-chip" data-nivel={nivel === "medio" ? "medio" : nivel} title="Consenso entre os modelos na chance de chuva.">
            <i aria-hidden />
            {nivel === "alto" ? "consenso alto" : nivel === "medio" ? "consenso médio" : "consenso baixo"}
          </span>
        )
      ) : null}
    </span>
  );
}

function LinhaModelo({
  nome,
  modelo,
  ativo,
  onEscolher,
}: {
  nome: string;
  modelo?: ModeloChuva | null;
  ativo: boolean;
  onEscolher?: () => void;
}) {
  if (!modelo) return null;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={ativo}
      onClick={onEscolher}
      className={cn(
        "flex min-h-9 items-baseline justify-between gap-2 rounded-lg px-2 text-left text-[12px]",
        ativo ? "bg-sky-700 font-bold text-white" : "hover:bg-hover",
      )}
    >
      <span>{nome}</span>
      <span className="font-mono tabular-nums">
        {formatMm(modelo.p50)} · máx {formatMm(modelo.p90)} · {Math.round(modelo.prob)}%
        {modelo.tempMax != null ? ` · ${Math.round(modelo.tempMax)}°` : ""}
      </span>
    </button>
  );
}

function Mini({ label, valor, onClick }: { label: string; valor: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl border border-border bg-bg/50 px-2 py-1.5 text-center hover:border-sky-500/40 hover:bg-hover">
      <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">{label}</small>
      <strong className="font-mono text-[12px] tabular-nums">{valor}</strong>
    </button>
  );
}
