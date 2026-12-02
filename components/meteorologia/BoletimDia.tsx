"use client";

import { useState, type ReactNode } from "react";
import { baixarArteBoletim, baixarPdfBoletim, type ArteBoletim } from "@/lib/boletim-arte";
import { dataBoletim, type DestaqueChuva } from "@/lib/boletim-chuva";
import { formatMmShort } from "@/lib/rainfall-display";
import { RISK_COLORS, RISK_LABELS } from "@/lib/risk";
import type { RiskLevel } from "@/lib/types";
import { cn } from "@/lib/utils";

export function BoletimDia({
  dia,
  ciclo,
  texto,
  panorama,
  graves,
  moderados,
  arte,
  comChuva,
  total,
  modelos,
  hoje = false,
  onFechar,
  onMunicipio,
}: {
  dia: string;
  ciclo: string | null;
  texto: string;
  panorama: string;
  graves: DestaqueChuva[];
  moderados: DestaqueChuva[];
  arte: ArteBoletim;
  comChuva: number;
  total: number;
  modelos: string[];
  hoje?: boolean;
  onFechar: () => void;
  onMunicipio: (nome: string) => void;
}) {
  const [copiado, setCopiado] = useState(false);
  const [arteUrl, setArteUrl] = useState<string | null>(null);
  const [despacho, setDespacho] = useState(false);
  const noProvavel = [...graves, ...moderados].filter((item) => item.cenario === "provavel");
  const noExtremo = [...graves, ...moderados].filter((item) => item.cenario === "extremo");
  const comArea = noExtremo.filter((item) => item.vulnerabilidade.mapeada);
  const semArea = noExtremo.filter((item) => !item.vulnerabilidade.mapeada);
  const maiorEscala = Math.max(1, ...arte.maiores.map((item) => item.p90 ?? item.p50 ?? 0));

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2200);
    } catch {
      setCopiado(false);
    }
  }

  function baixar() {
    const blob = new Blob([texto], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `boletim_cemoa_${dia}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="boletim-claro overflow-hidden rounded-2xl border border-border bg-panel text-text shadow-[var(--shadow-card)]" aria-label="Boletim do dia">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.16em] text-text-mute uppercase">Previsão CEMOA</p>
          <h3 className="text-lg font-black tracking-tight">{hoje ? "Boletim de hoje" : "Boletim do dia"}, {dataBoletim(dia)}</h3>
          <p className="text-[12px] text-text-mute">
            {diaSemana(dia)}
            {ciclo ? ` · ciclo ${ciclo}` : ""}
            {` · ${comChuva} de ${total} com pelo menos 10 mm no mais provável`}
          </p>
          <span className="mt-2 flex flex-wrap gap-1">
            {modelos.map((modelo) => (
              <span key={modelo} className="consenso-chip" data-nivel="modelo" title={modelos.length > 1 ? `Modelos desta rodada: ${modelos.join(" e ")}.` : `Previsão do ${modelo}.`}>
                <i aria-hidden />
                {modelo}
              </span>
            ))}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Acao onClick={() => setArteUrl(baixarArteBoletim(arte) || null)} label="JPG" />
          <Acao onClick={() => baixarPdfBoletim(arte)} label="PDF" />
          <Acao onClick={() => void copiar()} label={copiado ? "Copiado" : "Copiar"} />
          <Acao onClick={baixar} label="Texto" />
          <Acao onClick={() => setDespacho((valor) => !valor)} label={despacho ? "Ocultar despacho" : "Despacho"} />
          <Acao onClick={onFechar} label="Fechar" />
        </div>
      </header>

      <div className="grid gap-4 px-4 py-4">
        <p className="rounded-2xl border border-border bg-bg/40 px-3 py-3 text-[13px] leading-relaxed">{panorama}</p>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Fato rotulo="Mais provável" valor={arte.picoMm != null ? `${formatMmShort(arte.picoMm)} mm` : "—"} detalhe={arte.picoNome ?? "sem leitura"} />
          <Fato rotulo="Acumulado máximo" valor={arte.extremoMm != null ? `${formatMmShort(arte.extremoMm)} mm` : "—"} detalhe={arte.extremoNome ?? "sem leitura"} />
          <Fato
            rotulo="Pluviômetro 24 h"
            valor={arte.observadoMm != null ? `${formatMmShort(arte.observadoMm)} mm` : "—"}
            detalhe={arte.observadoNome ?? "medição só de hoje"}
          />
          <Fato
            rotulo="Temperatura"
            valor={arte.tmin != null || arte.tmax != null ? `${arte.tmin != null ? Math.round(arte.tmin) : "—"}–${arte.tmax != null ? Math.round(arte.tmax) : "—"}°` : "—"}
            detalhe={arte.ondeMax ? `máxima em ${arte.ondeMax}` : "mínima e máxima do estado"}
          />
        </div>

        {noProvavel.length ? (
          <Bloco
            titulo="No mais provável"
            nota="O valor mais provável já está em Moderado, Alto ou Severo."
            quantidade={noProvavel.length}
            vazio=""
          >
            {noProvavel.slice(0, 4).map((item) => (
              <li key={`${item.nivel}-${item.nome}`}>
                <CartaoEmissao item={item} onMunicipio={onMunicipio} />
              </li>
            ))}
          </Bloco>
        ) : (
          <p className="text-[12px] text-text-mute">Nenhum município chega ao limiar no valor mais provável.</p>
        )}

        {comArea.length || noExtremo.length ? (
          <Bloco
            titulo="Acumulado Máximo Previsto"
            nota="O mais provável ainda fica abaixo do limiar. O grau sobe um passo com área mapeada, IVM muito alto ou densidade urbana."
            quantidade={comArea.length}
            vazio="Nenhum município com área mapeada entra só pelo acumulado máximo."
            colunas
          >
            {comArea.slice(0, 6).map((item) => (
              <li key={`${item.nivel}-${item.nome}`}>
                <LinhaAlerta item={item} onMunicipio={onMunicipio} />
              </li>
            ))}
          </Bloco>
        ) : (
          <Proximos itens={arte.proximos ?? []} onMunicipio={onMunicipio} />
        )}
        {semArea.length ? (
          <p className="text-[12px] leading-snug text-text-mute">
            {`Sem área mapeada, o grau permanece o do limiar: ${semArea.slice(0, 3).map((item) => `${item.nome} ${formatMmShort(item.p90)} mm`).join(", ")}${semArea.length > 3 ? ` e mais ${semArea.length - 3}` : ""}.`}
          </p>
        ) : null}
        {noProvavel.length > 4 || comArea.length > 6 ? (
          <p className="text-[11px] text-text-mute">A lista completa está no despacho.</p>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <p className="text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">Municípios por grau</p>
            <ul className="mt-2 grid gap-2">
              {arte.faixas.map((faixa) => {
                const topo = Math.max(1, ...arte.faixas.map((item) => item.quantidade));
                return (
                  <li key={faixa.nivel} className="grid grid-cols-[5.2rem_minmax(0,1fr)_2rem] items-center gap-2">
                    <span className="text-[11px] font-semibold" style={{ color: RISK_COLORS[faixa.nivel] }}>{RISK_LABELS[faixa.nivel]}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-border">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${Math.max(faixa.quantidade > 0 ? 4 : 0, (faixa.quantidade / topo) * 100)}%`, background: RISK_COLORS[faixa.nivel] }}
                      />
                    </span>
                    <span className="text-right font-mono text-[12px] tabular-nums">{faixa.quantidade}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">Maiores deste dia</p>
              <p className="text-[11px] text-text-mute">Clara: mais provável. Escura: máximo.</p>
            </div>
            <ul className="mt-2 grid gap-2">
              {arte.maiores.slice(0, 5).map((item) => (
                <li key={item.nome}>
                  <button type="button" onClick={() => onMunicipio(item.nome)} className="grid w-full gap-1 rounded-xl px-1 py-1 text-left hover:bg-hover">
                    <span className="truncate text-[13px] font-semibold">{item.nome}</span>
                    <FaixaChuva rotulo="Provável" mm={item.p50} cor="bg-sky-400" escala={maiorEscala} />
                    <FaixaChuva rotulo="Máximo" mm={item.p90} cor="bg-sky-800" escala={maiorEscala} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {arteUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={arteUrl} alt="Arte do boletim diário" className="w-full rounded-xl border border-border" />
        ) : null}

        {despacho ? (
          <textarea
            readOnly
            value={texto}
            aria-label="Texto do boletim"
            className="min-h-72 w-full resize-y rounded-xl border border-border bg-bg/60 p-3 font-mono text-[11px] leading-relaxed text-text"
          />
        ) : null}
      </div>
    </section>
  );
}

function Proximos({
  itens,
  onMunicipio,
}: {
  itens: NonNullable<ArteBoletim["proximos"]>;
  onMunicipio: (nome: string) => void;
}) {
  return (
    <div>
      <p className="text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">Acumulado Máximo Previsto · 0</p>
      <p className="mt-1 text-[12px] leading-snug text-text-mute">
        {itens.length
          ? "Nenhum município chega ao limiar. A barra mostra quanto do primeiro grau o acumulado máximo já cobre."
          : "Sem chuva prevista acima de 0 mm neste dia."}
      </p>
      {itens.length ? (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {itens.slice(0, 6).map((item) => {
            const parte = Math.max(0, Math.min(100, (item.p90 / item.limiar) * 100));
            return (
              <li key={item.nome}>
                <button type="button" onClick={() => onMunicipio(item.nome)} className="grid w-full gap-1 rounded-xl border border-border bg-bg/40 px-2.5 py-2 text-left hover:bg-hover">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px] font-bold">{item.nome}</span>
                    <span className="shrink-0 font-mono text-[12px] font-bold tabular-nums">{formatMmShort(item.p90)} mm</span>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-border">
                    <span className="block h-full rounded-full bg-sky-700" style={{ width: `${Math.max(parte > 0 ? 4 : 0, parte)}%` }} />
                  </span>
                  <span className="text-[11px] text-text-mute">
                    faltam {formatMmShort(item.falta)} para {formatMmShort(item.limiar)} mm · provável {formatMmShort(item.p50)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function CartaoEmissao({ item, onMunicipio }: { item: DestaqueChuva; onMunicipio: (nome: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onMunicipio(item.nome)}
      className="grid gap-2 rounded-2xl border border-border bg-bg/40 p-3 text-left hover:bg-hover"
    >
      <span className="flex items-center gap-2">
        <Selo nivel={item.nivel} />
        <span className="min-w-0 flex-1 truncate text-[14px] font-bold">{item.nome}</span>
        <span className="truncate text-[11px] text-text-mute">{item.bacia}</span>
      </span>
      <span className="grid grid-cols-2 gap-2">
        <span className="rounded-xl bg-panel px-2.5 py-1.5">
          <span className="block text-[10px] text-text-mute">Mais provável</span>
          <span className="font-mono text-[14px] font-bold tabular-nums">{formatMmShort(item.p50)} mm</span>
        </span>
        <span className={cn("rounded-xl px-2.5 py-1.5", item.cenario === "extremo" ? "bg-rose-500/10" : "bg-panel")}>
          <span className="block text-[10px] text-text-mute">Acumulado máximo</span>
          <span className="font-mono text-[14px] font-bold tabular-nums">{formatMmShort(item.p90)} mm</span>
        </span>
      </span>
      <span className="text-[12px] text-text-mute">{item.vulnerabilidade.exposicao}</span>
    </button>
  );
}

function FaixaChuva({ rotulo, mm, cor, escala }: { rotulo: string; mm: number | null; cor: string; escala: number }) {
  const valor = mm ?? 0;
  return (
    <span className="grid grid-cols-[4.4rem_minmax(0,1fr)_4.4rem] items-center gap-2">
      <span className="text-[10px] text-text-mute">{rotulo}</span>
      <span className="h-1.5 overflow-hidden rounded-full bg-border">
        <span className={cn("block h-full rounded-full", cor)} style={{ width: `${Math.max(valor > 0 ? 4 : 0, (valor / escala) * 100)}%` }} />
      </span>
      <span className="text-right font-mono text-[12px] tabular-nums">{formatMmShort(mm)} mm</span>
    </span>
  );
}

function LinhaAlerta({ item, onMunicipio }: { item: DestaqueChuva; onMunicipio: (nome: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onMunicipio(item.nome)}
      className="flex h-full w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left"
      style={estiloPolo(item.nivel)}
    >
      <span className="w-[4.6rem] shrink-0 text-[10px] font-black tracking-wide uppercase" style={{ color: RISK_COLORS[item.nivel] }}>
        {RISK_LABELS[item.nivel]}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-bold">{item.nome}</span>
        <span className="block truncate text-[11px] text-text-mute">
          {item.nivel !== item.grauChuva ? `limiar ${RISK_LABELS[item.grauChuva]} · ` : ""}
          {item.vulnerabilidade.exposicao}
        </span>
      </span>
      <span className="shrink-0 text-right font-mono text-[12px] leading-tight tabular-nums">
        <span className="block">{formatMmShort(item.p50)} mm</span>
        <span className="block text-text-mute">até {formatMmShort(item.p90)}</span>
      </span>
    </button>
  );
}

function estiloPolo(nivel: RiskLevel | null) {
  if (!nivel) return undefined;
  return {
    background: `${RISK_COLORS[nivel]}22`,
    borderColor: `${RISK_COLORS[nivel]}88`,
  };
}

function Bloco({
  titulo,
  nota,
  quantidade,
  vazio,
  colunas = false,
  children,
}: {
  titulo: string;
  nota: string;
  quantidade: number;
  vazio: string;
  colunas?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="text-[10px] font-bold tracking-[0.14em] text-text-mute uppercase">
        {titulo} · {quantidade}
      </p>
      <p className="mt-1 text-[12px] leading-snug text-text-mute">{nota}</p>
      {quantidade === 0 ? (
        <p className="mt-1.5 text-[12px] text-text-mute">{vazio}</p>
      ) : (
        <ul className={cn("mt-2 grid gap-2", colunas ? "sm:grid-cols-2 xl:grid-cols-3" : "lg:grid-cols-2")}>{children}</ul>
      )}
    </div>
  );
}

function Fato({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe: string }) {
  return (
    <div className="rounded-2xl border border-border bg-bg/40 px-3 py-2.5">
      <p className="text-[10px] font-bold tracking-[0.12em] text-text-mute uppercase">{rotulo}</p>
      <p className="mt-1 font-mono text-2xl leading-none font-black tabular-nums">{valor}</p>
      <p className="mt-1 truncate text-[12px] text-text-mute">{detalhe}</p>
    </div>
  );
}

function Selo({ nivel }: { nivel: RiskLevel }) {
  return (
    <span
      className="rounded-md px-1.5 py-1 text-[9px] font-black tracking-wide uppercase"
      style={{ color: RISK_COLORS[nivel], background: `${RISK_COLORS[nivel]}22` }}
    >
      {RISK_LABELS[nivel]}
    </span>
  );
}

function Acao({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-9 items-center rounded-lg border border-border bg-bg/50 px-2.5 text-[12px] font-bold hover:bg-hover"
    >
      {label}
    </button>
  );
}

function diaSemana(iso: string) {
  const data = new Date(`${iso}T12:00:00-04:00`);
  if (Number.isNaN(data.getTime())) return iso;
  const nome = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "America/Manaus" }).format(data);
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}
