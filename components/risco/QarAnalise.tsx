"use client";

import { useMemo, useState } from "react";
import { QarHistoricoCard } from "@/components/alerts/QarHistoricoCard";
import type { MetodologiaRow } from "@/lib/metodologia-build";
import { corFaixa24h, faixaConama24h, FAIXAS_24H, OMS_PM25_24H } from "@/lib/qar-faixas";
import { dataBr, municipiosComHistorico, qarHistoricoDo, type DiaQar, type QarMunicipio } from "@/lib/qar-historico";

type Props = { rows: MetodologiaRow[]; onPick: (row: MetodologiaRow) => void };

const f1 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

function Bloco({ titulo, nota, children, className = "" }: { titulo: string; nota?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-border bg-panel p-3 ${className}`}>
      <h3 className="text-[11px] font-bold tracking-wide text-text-mute uppercase">{titulo}</h3>
      {nota ? <p className="mt-0.5 mb-2 text-[11px] leading-snug text-text-mute">{nota}</p> : <div className="mb-2" />}
      {children}
    </section>
  );
}

function Kpi({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border bg-panel p-2.5">
      <small className="block text-[10px] font-bold tracking-wide text-text-mute uppercase">{k}</small>
      <strong className="font-mono text-lg tabular-nums">{v}</strong>
      {sub ? <span className="block text-[10px] text-text-mute">{sub}</span> : null}
    </div>
  );
}

/** Ranking: média de 24 h dos sensores operantes por município (a base do fator de risco de Incêndio/QAr). */
function RankingAr24h({ rows, onPick }: Props) {
  const lista = useMemo(
    () =>
      rows
        .filter((r) => r.arBase === "24h" && r.arValor != null)
        .sort((a, b) => b.arValor! - a.arValor!)
        .slice(0, 15),
    [rows],
  );
  if (!lista.length) return <p className="text-[12px] text-text-mute">Sem média de 24 h neste momento.</p>;
  const max = Math.max(OMS_PM25_24H * 2, ...lista.map((r) => r.arValor!));
  return (
    <ul className="grid gap-1">
      {lista.map((r) => {
        const v = r.arValor!;
        const faixa = faixaConama24h(v);
        return (
          <li key={r.codigo}>
            <button type="button" onClick={() => onPick(r)} className="grid w-full grid-cols-[7.5rem_1fr_4.5rem] items-center gap-2 text-left text-[11px] hover:opacity-80">
              <span className="truncate text-text">{r.nome}</span>
              <span className="relative h-3 rounded bg-border/60">
                <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.min(100, (v / max) * 100)}%`, background: corFaixa24h(faixa) }} />
                <span className="absolute inset-y-[-2px] w-px bg-text-mute" style={{ left: `${(OMS_PM25_24H / max) * 100}%` }} title={`Limite diário da OMS: ${OMS_PM25_24H} µg/m³`} />
              </span>
              <span className="text-right font-mono tabular-nums text-text-dim">{f1(v)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Série diária: média (linha) e pico horário do dia (pontos), com a faixa da OMS. */
function SerieDiaria({ dias }: { dias: DiaQar[] }) {
  if (dias.length < 2) return null;
  const W = 640;
  const H = 150;
  const max = Math.max(OMS_PM25_24H * 2, ...dias.map((d) => d.max ?? d.m));
  const x = (i: number) => 6 + (i / (dias.length - 1)) * (W - 12);
  const y = (v: number) => H - 6 - (Math.min(v, max) / max) * (H - 14);
  const linha = dias.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.m).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full" role="img" aria-label="Média diária e pico de MP2,5">
      {FAIXAS_24H.slice(0, 4).map((f, i) => {
        const base = i === 0 ? 0 : FAIXAS_24H[i - 1]!.ate;
        const topo = Math.min(f.ate, max);
        if (base >= max) return null;
        return <rect key={f.nome} x="0" width={W} y={y(topo)} height={y(base) - y(topo)} fill={f.cor} opacity="0.07" />;
      })}
      <line x1="0" x2={W} y1={y(OMS_PM25_24H)} y2={y(OMS_PM25_24H)} stroke="currentColor" strokeDasharray="3 3" className="text-text-mute" />
      {dias.map((d, i) => (d.max != null ? <circle key={d.d} cx={x(i)} cy={y(d.max)} r="1.4" className="fill-text-mute" opacity="0.55" /> : null))}
      <path d={linha} fill="none" stroke="currentColor" strokeWidth="1.6" className="text-focus" />
    </svg>
  );
}

/** Calendário de fumaça: um quadrado por dia, na cor da faixa de 24 h. */
function CalendarioFumaca({ dias }: { dias: DiaQar[] }) {
  return (
    <div className="flex flex-wrap gap-[3px]" role="img" aria-label="Faixa de qualidade do ar de cada dia">
      {dias.map((d) => (
        <span key={d.d} className="size-3 rounded-[3px]" style={{ background: corFaixa24h(faixaConama24h(d.m)) }} title={`${dataBr(d.d)} · ${f1(d.m)} µg/m³ · ${faixaConama24h(d.m)}`} />
      ))}
    </div>
  );
}


type Fatia = { nome: string; n: number; cor: string };

/** Donut de dias por faixa (como donut_risco.png da pasta QAr_24h). */
function Donut({ fatias, tamanho = 120, centro, unidade = "d" }: { fatias: Fatia[]; tamanho?: number; centro?: string; unidade?: string }) {
  const total = fatias.reduce((a, f) => a + f.n, 0);
  if (!total) return null;
  const r = 40;
  const c = 2 * Math.PI * r;
  let acumulado = 0;
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 100 100" width={tamanho} height={tamanho} role="img" aria-label="Proporção por faixa de qualidade do ar" className="shrink-0 -rotate-90">
        {fatias
          .filter((f) => f.n > 0)
          .map((f) => {
            const len = (f.n / total) * c;
            const el = (
              <circle key={f.nome} cx="50" cy="50" r={r} fill="none" stroke={f.cor} strokeWidth="16" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acumulado}>
                <title>{`${f.nome}: ${f.n} ${unidade} (${Math.round((f.n / total) * 100)}%)`}</title>
              </circle>
            );
            acumulado += len;
            return el;
          })}
        {centro ? (
          <text x="50" y="50" textAnchor="middle" dominantBaseline="middle" className="rotate-90 origin-center fill-current text-text" style={{ fontSize: 13, fontWeight: 700 }}>
            {centro}
          </text>
        ) : null}
      </svg>
      <ul className="grid gap-0.5 text-[11px]">
        {fatias
          .filter((f) => f.n > 0)
          .map((f) => (
            <li key={f.nome} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: f.cor }} />
              <span className="text-text">{f.nome}</span>
              <span className="font-mono tabular-nums text-text-mute">{Math.round((f.n / total) * 100)}% · {f.n} {unidade}</span>
            </li>
          ))}
      </ul>
    </div>
  );
}

const fatiasDe = (porFaixa: Record<string, number>): Fatia[] => FAIXAS_24H.map((f) => ({ nome: f.nome, n: porFaixa[f.nome] ?? 0, cor: f.cor }));

/** Manaus: dias por faixa e média, agrupados pela zona do sensor. */
function ManausPorZona({ h }: { h: QarMunicipio }) {
  const zonas = useMemo(() => {
    const mapa = new Map<string, { sensores: string[]; bairros: Set<string>; porFaixa: Record<string, number>; soma: number; dias: number; pior: { v: number; data: string } }>();
    for (const s of h.porSensor ?? []) {
      const e = s.estatisticas;
      if (!e || !s.zona) continue;
      const z = mapa.get(s.zona) ?? { sensores: [], bairros: new Set<string>(), porFaixa: {}, soma: 0, dias: 0, pior: { v: 0, data: "" } };
      z.sensores.push(s.sensor);
      if (s.bairro) z.bairros.add(s.bairro);
      for (const [k, v] of Object.entries(e.porFaixa)) z.porFaixa[k] = (z.porFaixa[k] ?? 0) + v;
      z.soma += e.media * e.dias;
      z.dias += e.dias;
      if (e.piorDia.valor > z.pior.v) z.pior = { v: e.piorDia.valor, data: e.piorDia.data };
      mapa.set(s.zona, z);
    }
    return [...mapa]
      .map(([zona, z]) => ({ zona, ...z, media: z.dias ? z.soma / z.dias : 0 }))
      .sort((a, b) => b.media - a.media);
  }, [h]);
  if (!zonas.length) return null;
  return (
    <div className="mt-3 border-t border-border pt-3">
      <h4 className="text-[10px] font-bold tracking-wide text-text-mute uppercase">Manaus por zona</h4>
      <p className="mb-2 text-[10px] text-text-mute">Só os sensores com posição conhecida entram; zonas sem sensor não aparecem. Cada donut soma os dias por faixa dos sensores da zona.</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {zonas.map((z) => (
          <div key={z.zona} className="rounded-lg border border-border bg-bg/40 p-2">
            <div className="flex items-baseline justify-between">
              <strong className="text-[12px] text-text">Zona {z.zona}</strong>
              <span className="font-mono text-[11px] tabular-nums text-text-dim">média {f1(z.media)} µg/m³</span>
            </div>
            <p className="mb-1 text-[10px] text-text-mute">
              {z.sensores.length} {z.sensores.length === 1 ? "sensor" : "sensores"}
              {z.bairros.size ? ` · ${[...z.bairros].join(", ")}` : ""} · pior dia {f1(z.pior.v)} ({dataBr(z.pior.data)})
            </p>
            <Donut fatias={fatiasDe(z.porFaixa)} tamanho={84} unidade={z.sensores.length > 1 ? "dias-sensor" : "d"} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function QarAnalise({ rows, onPick }: Props) {
  const [codigo, setCodigo] = useState(() => municipiosComHistorico()[0]?.codigo ?? "");
  const opcoes = useMemo(() => municipiosComHistorico(), []);
  const resumo = useMemo(() => {
    const com24 = rows.filter((r) => r.arBase === "24h" && r.arValor != null);
    return {
      com24: com24.length,
      agora: rows.filter((r) => r.arBase === "agora").length,
      acimaOms: com24.filter((r) => r.arValor! > OMS_PM25_24H).length,
      ruim: com24.filter((r) => r.arValor! > 50).length,
      porFaixa: com24.reduce<Record<string, number>>((acc, r) => {
        const f = faixaConama24h(r.arValor!);
        acc[f] = (acc[f] ?? 0) + 1;
        return acc;
      }, {}),
    };
  }, [rows]);
  const h = qarHistoricoDo(codigo);

  return (
    <>
      <Bloco
        titulo="Qualidade do ar em 24 h · base do risco de Incêndio/QAr"
        nota="O fator de risco de Incêndio/QAr usa a média de 24 h dos sensores que operam bem (faixas de 24 h). Sem média de 24 h, cai na leitura atual do pior sensor."
        className="lg:col-span-2"
      >
        <div className="mb-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Kpi k="Com média de 24 h" v={String(resumo.com24)} sub={resumo.agora ? `${resumo.agora} só com leitura atual` : "no recorte"} />
          <Kpi k="Acima da OMS" v={String(resumo.acimaOms)} sub={`média de 24 h > ${OMS_PM25_24H} µg/m³`} />
          <Kpi k="Ruim ou pior" v={String(resumo.ruim)} sub="média de 24 h > 50 µg/m³" />
          <Kpi k="Limite diário OMS" v={`${OMS_PM25_24H}`} sub="µg/m³ de MP2,5" />
        </div>
        <div className="grid gap-3 lg:grid-cols-[1fr_16rem]">
          <RankingAr24h rows={rows} onPick={onPick} />
          <div>
            <h4 className="mb-1 text-[10px] font-bold tracking-wide text-text-mute uppercase">Municípios por faixa de 24 h</h4>
            <Donut fatias={fatiasDe(resumo.porFaixa)} tamanho={96} centro={String(resumo.com24)} unidade="mun." />
          </div>
        </div>
        <p className="mt-1.5 text-[10px] text-text-mute">Risca vertical: limite diário da OMS. Top 15 do recorte; clique para abrir a ficha.</p>
      </Bloco>

      <Bloco titulo="Histórico de MP2,5 (QAr_24h)" nota="Séries diárias dos municípios com arquivo na pasta QAr_24h. É histórico do período indicado, não leitura ao vivo." className="lg:col-span-2">
        <div className="mb-2 flex flex-wrap gap-1" role="tablist" aria-label="Município do histórico">
          {opcoes.map((o) => (
            <button
              key={o.codigo}
              type="button"
              role="tab"
              aria-selected={codigo === o.codigo}
              onClick={() => setCodigo(o.codigo)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${codigo === o.codigo ? "border-brand bg-brand text-white" : "border-border bg-hover text-text-dim hover:text-text"}`}
            >
              {o.nome}
            </button>
          ))}
        </div>
        {h ? (
          <div className="grid gap-3 lg:grid-cols-2">
            <div>
              <h4 className="text-[10px] font-bold tracking-wide text-text-mute uppercase">Média diária e pico</h4>
              <SerieDiaria dias={h.diario} />
              <p className="text-[10px] text-text-mute">Linha: média do dia. Pontos: pico do dia. Tracejado: OMS ({OMS_PM25_24H} µg/m³).</p>
              <h4 className="mt-3 mb-1 text-[10px] font-bold tracking-wide text-text-mute uppercase">Dias por faixa · {h.nome}</h4>
              <Donut fatias={fatiasDe(h.estatisticas.porFaixa)} centro={`${h.estatisticas.dias} d`} />
              <h4 className="mt-3 mb-1 text-[10px] font-bold tracking-wide text-text-mute uppercase">Calendário de fumaça</h4>
              <CalendarioFumaca dias={h.diario} />
              <p className="mt-1 text-[10px] text-text-mute">
                {FAIXAS_24H.map((f) => f.nome).join(" · ")} (do verde ao roxo). Cada quadrado é um dia.
              </p>
            </div>
            <QarHistoricoCard codigo={codigo} />
          </div>
        ) : null}
        {h ? <ManausPorZona h={h} /> : null}
      </Bloco>
    </>
  );
}
