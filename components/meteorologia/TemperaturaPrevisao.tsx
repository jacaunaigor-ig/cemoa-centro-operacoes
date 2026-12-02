"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Flame, Thermometer } from "lucide-react";
import { toast } from "sonner";
import { PrevisaoMap } from "@/components/meteorologia/PrevisaoMap";
import { MapChromeBar } from "@/components/shared/MapChromeBar";
import { MapFocusButton } from "@/components/shared/MapFocusButton";
import { SalaSituacao, type SalaItem } from "@/components/shared/SalaSituacao";
import { fetchJson } from "@/lib/client";
import { startVisiblePoll } from "@/lib/client-hooks";
import { vistaDoDia } from "@/lib/cemoa-norte";
import { corTemperatura } from "@/lib/inmet-temperatura";
import {
  ACIMA_DA_MEDIA_C,
  DIAS_SEGUIDOS,
  LIMIAR_ACIMA_C,
  LIMIAR_MUITO_ACIMA_C,
  MEDIA_REFERENCIA_C,
  analisarCalor,
  municipiosEmCalor,
  textoAlertaCalor,
  type CalorMunicipio,
} from "@/lib/onda-calor";
import type { PrevisaoLote, PrevisaoPonto } from "@/lib/open-meteo";
import { STATIC_DEPLOY } from "@/lib/site";
import { cn } from "@/lib/utils";

const POLL_MS = 30 * 60_000;

function dataCurta(iso: string) {
  const partes = iso.split("-");
  return partes.length < 3 ? iso : `${partes[2]}/${partes[1]}`;
}

function graus(valor: number | null | undefined) {
  return valor == null ? "—" : `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} °C`;
}

export function TemperaturaPrevisao({ isMobile, mapFocus }: { isMobile: boolean; mapFocus: boolean }) {
  const [lote, setLote] = useState<PrevisaoLote | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [soCalor, setSoCalor] = useState(false);

  useEffect(() => {
    if (STATIC_DEPLOY) return;
    let cancel = false;
    async function load() {
      try {
        const data = await fetchJson<PrevisaoLote>("/api/meteorologia/previsao");
        if (cancel) return;
        setLote(data);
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

  const dias = lote?.municipios.find((ponto) => ponto.dias?.length)?.dias ?? [];
  const pontos = useMemo(() => (lote?.municipios ?? []).map((ponto) => vistaDoDia(ponto, offset)), [lote, offset]);
  const calor = useMemo(() => municipiosEmCalor(lote?.municipios ?? []), [lote]);
  const candidatos = calor.filter((item) => item.candidato);
  const emObservacao = calor.filter((item) => !item.candidato);
  const calorPorNome = useMemo(() => new Map(calor.map((item) => [item.nome, item])), [calor]);
  const nomesCalor = useMemo(() => new Set(candidatos.map((item) => item.nome)), [candidatos]);
  const mostrados = soCalor ? pontos.filter((ponto) => nomesCalor.has(ponto.nome)) : pontos;
  const ordenados = useMemo(
    () =>
      [...mostrados].sort(
        (a, b) => (b.tempMaxC ?? -99) - (a.tempMaxC ?? -99) || a.nome.localeCompare(b.nome, "pt-BR"),
      ),
    [mostrados],
  );
  const foco = pontos.find((ponto) => ponto.nome === selected) ?? null;
  const diaAtual = dias[offset];
  const maior = ordenados[0];
  const vigente = lote?.vigente !== false;

  async function copiarAlerta() {
    const texto = textoAlertaCalor(candidatos);
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Texto do alerta copiado. Revise antes de enviar.");
    } catch {
      toast.error("Não foi possível copiar o texto.");
    }
  }

  if (STATIC_DEPLOY) {
    return <p className="rounded-xl border border-border bg-panel p-4 text-sm text-text-mute">A previsão de temperatura fica indisponível na publicação estática.</p>;
  }

  const seletorDia = (
    <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Dia da previsão de temperatura">
      {dias.map((dia, index) => (
        <button
          key={dia.data}
          type="button"
          role="tab"
          aria-selected={offset === index}
          onClick={() => setOffset(index)}
          className={cn(
            "min-h-8 shrink-0 rounded-lg border px-2 text-left text-[11px] font-bold",
            offset === index ? "border-orange-600 bg-orange-600 text-white" : "border-border bg-bg/40",
          )}
        >
          {dia.data === lote?.diaOperacional && vigente ? "Hoje" : dia.rotulo} · {dataCurta(dia.data)}
        </button>
      ))}
    </div>
  );

  if (mapFocus && !isMobile) {
    const itensSala: SalaItem[] = calor.map((item) => ({
      id: item.id,
      nome: item.nome,
      rotulo: item.candidato ? "Onda de calor" : "Acima da média",
      cor: item.candidato ? (item.intenso ? "#b91c1c" : "#ea580c") : "#eab308",
      detalhe: `${item.sequencia.length} ${item.sequencia.length === 1 ? "dia" : "dias"} · até ${graus(item.pico)}`,
    }));
    return (
      <section className="relative flex min-h-0 w-full min-w-0 flex-1">
        {pontos.length ? (
          <PrevisaoMap
            pontos={pontos}
            metrica="temp"
            camada={false}
            selected={selected}
            onSelect={setSelected}
            className="absolute! inset-0 h-full! min-h-0! rounded-none! border-0!"
          />
        ) : (
          <div className="grid flex-1 place-items-center px-6 text-center text-sm text-text-mute">{erro ?? "Lendo a previsão de temperatura…"}</div>
        )}
        <MapChromeBar mapFocus status={<span className="font-semibold text-text">Temperatura máxima · {diaAtual ? dataCurta(diaAtual.data) : "—"}</span>}>
          {seletorDia}
          <MapFocusButton />
        </MapChromeBar>
        <LegendaTemperatura className="absolute bottom-6 left-2 z-[1100]" />
        <SalaSituacao
          className="absolute top-2 left-2 z-[1100]"
          titulo="Temperatura"
          atualizadoEm={null}
          semPrevisao
          selecionado={selected}
          onSelecionar={(nome) => setSelected(nome)}
          vazio={`Nenhum município com máxima de ${LIMIAR_ACIMA_C} °C ou mais na rodada.`}
          itens={itensSala}
        />
        {foco ? (
          <div className="pointer-events-auto absolute top-14 right-2 z-[1200] w-[min(calc(100%-1rem),24rem)] rounded-xl border border-border bg-panel p-3 shadow-[var(--shadow-card)]">
            <FichaCalor ponto={foco} calor={calorPorNome.get(foco.nome) ?? null} dias={lote?.municipios.find((p) => p.nome === foco.nome)} onFechar={() => setSelected(null)} />
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-panel px-3 py-2 shadow-[var(--shadow-card)]">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-orange-500/15 text-orange-700 dark:text-orange-300">
          <Thermometer className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-black tracking-tight">Previsão CEMOA · temperatura máxima</h3>
          <p className="text-[12px] text-text-mute">
            {diaAtual ? `${dataCurta(diaAtual.data)} · ` : ""}
            {lote?.ciclo ? `rodada ${lote.ciclo}` : "lendo a rodada…"}
            {!vigente ? " · rodada vencida" : ""}
          </p>
        </div>
        {isMobile ? null : <MapFocusButton />}
      </div>
      {seletorDia}

      <div
        className={cn(
          "grid gap-2 rounded-2xl border p-3 shadow-[var(--shadow-card)]",
          candidatos.length ? "border-red-500/50 bg-red-500/10" : "border-border bg-panel",
        )}
        role={candidatos.length ? "alert" : undefined}
      >
        <div className="flex flex-wrap items-start gap-2">
          <Flame className={cn("mt-0.5 size-5 shrink-0", candidatos.length ? "text-red-600" : "text-text-mute")} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black">
              {!lote
                ? "Lendo a previsão…"
                : candidatos.length
                  ? `Possível onda de calor em ${candidatos.length} ${candidatos.length === 1 ? "município" : "municípios"}`
                  : "Nenhum município com onda de calor prevista"}
            </p>
            <p className="text-[12px] text-text-mute">
              Critério: máxima prevista de {LIMIAR_ACIMA_C} °C ou mais ({ACIMA_DA_MEDIA_C} °C acima da média de referência de {MEDIA_REFERENCIA_C} °C) por {DIAS_SEGUIDOS} dias seguidos ou mais. A média é uma referência única do estado, não a climatologia de cada município.
            </p>
          </div>
          {candidatos.length ? (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSoCalor((valor) => !valor)}
                className={cn("min-h-9 rounded-lg border px-3 text-[12px] font-bold", soCalor ? "border-red-700 bg-red-700 text-white" : "border-border bg-panel")}
              >
                {soCalor ? "Ver todos" : "Ver só no mapa"}
              </button>
              <button
                type="button"
                onClick={() => void copiarAlerta()}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-700 bg-red-700 px-3 text-[12px] font-bold text-white"
              >
                <Copy className="size-3.5" />
                Copiar texto do alerta
              </button>
            </div>
          ) : null}
        </div>
        {candidatos.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {candidatos.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setSelected(item.nome)}
                  className={cn("rounded-full border px-2.5 py-1 text-[12px] font-bold", selected === item.nome ? "border-red-700 bg-red-700 text-white" : "border-red-500/50 bg-panel")}
                >
                  {item.nome} · {item.sequencia.length} dias · até {graus(item.pico)}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {emObservacao.length ? (
          <p className="text-[12px] text-text-mute">
            Em observação (acima da média, mas menos de {DIAS_SEGUIDOS} dias seguidos): {emObservacao.slice(0, 8).map((item) => item.nome).join(", ")}
            {emObservacao.length > 8 ? ` e mais ${emObservacao.length - 8}` : ""}.
          </p>
        ) : null}
      </div>

      <div className={cn("grid gap-3", !isMobile && "xl:grid-cols-[minmax(0,1.2fr)_minmax(22rem,30rem)] xl:items-start")}>
        <div className="grid content-start gap-2">
          {pontos.length ? (
            <PrevisaoMap pontos={mostrados.length ? mostrados : pontos} metrica="temp" camada={false} selected={selected} onSelect={setSelected} />
          ) : (
            <div className="meteo-map grid place-items-center rounded-2xl border border-border px-6 text-center text-sm text-text-mute">
              {erro ?? "Lendo a previsão de temperatura…"}
            </div>
          )}
          <LegendaTemperatura />
        </div>
        <aside className="flex max-h-[min(78vh,46rem)] min-h-[20rem] flex-col overflow-hidden rounded-2xl border border-border bg-panel shadow-[var(--shadow-card)]">
          {foco ? (
            <div className="shrink-0 border-b border-border bg-hover/40 p-3">
              <FichaCalor ponto={foco} calor={calorPorNome.get(foco.nome) ?? null} dias={lote?.municipios.find((p) => p.nome === foco.nome)} onFechar={() => setSelected(null)} />
            </div>
          ) : (
            <p className="shrink-0 border-b border-border px-3 py-2 text-[12px] text-text-mute">
              Maior máxima do dia: {maior ? `${maior.nome} · ${graus(maior.tempMaxC)}` : "—"}. Toque um município para ver os 7 dias.
            </p>
          )}
          <ul className="min-h-0 flex-1 overflow-auto">
            {ordenados.map((ponto, index) => {
              const item = calorPorNome.get(ponto.nome);
              return (
                <li key={ponto.id} className="border-b border-border/50 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setSelected((atual) => (atual === ponto.nome ? null : ponto.nome))}
                    className={cn("flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-hover", selected === ponto.nome && "bg-hover")}
                  >
                    <span className="w-5 shrink-0 text-right font-mono text-[10px] text-text-mute tabular-nums">{index + 1}</span>
                    <span className="size-2.5 shrink-0 rounded-sm" style={{ background: ponto.tempMaxC == null ? "#9aa3b2" : corTemperatura(ponto.tempMaxC) }} />
                    <span className={cn("min-w-0 flex-1 truncate", selected === ponto.nome && "font-bold")}>{ponto.nome}</span>
                    {item ? (
                      <span className={cn("shrink-0 rounded px-1 text-[10px] font-bold text-white", item.candidato ? "bg-red-600" : "bg-amber-500")}>
                        {item.sequencia.length} {item.sequencia.length === 1 ? "dia" : "dias"}
                      </span>
                    ) : null}
                    <span className="shrink-0 font-mono text-[12px] tabular-nums text-text-mute">{ponto.tempMinC == null ? "" : `${Math.round(ponto.tempMinC)}°`}</span>
                    <span className="w-12 shrink-0 text-right font-mono text-[13px] font-bold tabular-nums">{graus(ponto.tempMaxC).replace(" °C", "°")}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </section>
  );
}

function LegendaTemperatura({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-panel/90 px-2.5 py-1.5 text-[11px] text-text-mute backdrop-blur-md", className)}>
      <span className="font-bold text-text">Máxima prevista</span>
      {[
        ["< 26", 25],
        ["26–30", 28],
        ["30–33", 31],
        ["33–36", 34.5],
        ["≥ 36", 37],
      ].map(([rotulo, valor]) => (
        <span key={String(rotulo)} className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-full" style={{ background: corTemperatura(Number(valor)) }} />
          {rotulo}
        </span>
      ))}
      <span>acima da média: ≥ {LIMIAR_ACIMA_C} °C · muito acima: ≥ {LIMIAR_MUITO_ACIMA_C} °C</span>
    </div>
  );
}

function FichaCalor({
  ponto,
  calor,
  dias,
  onFechar,
}: {
  ponto: PrevisaoPonto;
  calor: CalorMunicipio | null;
  dias: PrevisaoPonto | undefined;
  onFechar: () => void;
}) {
  const serie = dias?.dias ?? [];
  const analise = calor ?? analisarCalor({ id: ponto.id, nome: ponto.nome, dias: serie });
  const topo = Math.max(LIMIAR_MUITO_ACIMA_C + MEDIA_REFERENCIA_C, ...serie.map((dia) => dia.tempMax ?? 0));
  const datasCalor = new Set(analise.sequencia.map((dia) => dia.data));
  return (
    <div>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <strong className="block text-sm leading-tight">{ponto.nome}</strong>
          <p className="text-[11px] text-text-mute">
            {analise.candidato
              ? `Possível onda de calor: ${analise.sequencia.length} dias seguidos acima da média`
              : analise.sequencia.length
                ? `${analise.sequencia.length} ${analise.sequencia.length === 1 ? "dia" : "dias"} acima da média (menos de ${DIAS_SEGUIDOS} seguidos)`
                : "Sem dias acima da média na rodada"}
          </p>
        </div>
        <button type="button" onClick={onFechar} aria-label="Fechar município" className="grid size-7 shrink-0 place-items-center rounded-md text-text-mute hover:bg-hover">
          ×
        </button>
      </div>
      <ul className="mt-2 grid gap-1">
        {serie.map((dia) => (
          <li key={dia.data} className="grid grid-cols-[3.2rem_1fr_6.5rem] items-center gap-2 text-[12px]">
            <span className={cn("font-mono tabular-nums", datasCalor.has(dia.data) && "font-bold text-red-700 dark:text-red-300")}>{dataCurta(dia.data)}</span>
            <span className="h-2 overflow-hidden rounded-full bg-hover">
              <span
                className="block h-full rounded-full"
                style={{ width: `${dia.tempMax ? Math.max(6, (dia.tempMax / topo) * 100) : 0}%`, background: dia.tempMax == null ? "#9aa3b2" : corTemperatura(dia.tempMax) }}
              />
            </span>
            <span className="text-right font-mono tabular-nums">
              <span className="text-text-mute">{dia.tempMin == null ? "—" : `${Math.round(dia.tempMin)}°`}</span>{" "}
              <strong>{dia.tempMax == null ? "—" : `${Math.round(dia.tempMax)}°`}</strong>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
