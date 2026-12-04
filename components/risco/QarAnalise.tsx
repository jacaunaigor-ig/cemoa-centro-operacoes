"use client";

import { useMemo, useState } from "react";
import { QarHistoricoCard } from "@/components/alerts/QarHistoricoCard";
import type { MetodologiaRow } from "@/lib/metodologia-build";
import { corFaixa24h, faixaConama24h, FAIXAS_24H, OMS_PM25_24H } from "@/lib/qar-faixas";
import { boletimSemanal, informeDiario, RECOMENDACOES, textoBoletim } from "@/lib/qar-boletins";
import { dataBr, municipiosComHistorico, qarHistoricoDo, type DiaQar, type QarMunicipio } from "@/lib/qar-historico";

type Props = { rows: MetodologiaRow[]; onPick: (row: MetodologiaRow) => void };

const dm = (iso: string) => dataBr(iso).slice(0, 5);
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


/** Marcas "redondas" do eixo (no máximo ~6). */
function marcasEixo(max: number): number[] {
  const passos = [5, 10, 20, 25, 50, 100, 200, 250, 500];
  const passo = passos.find((p) => max / p <= 6) ?? 500;
  const out: number[] = [];
  for (let v = 0; v <= max; v += passo) out.push(v);
  return out;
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
  const marcas = marcasEixo(max);
  const topo = marcas[marcas.length - 1]! < max ? max : marcas[marcas.length - 1]!;
  const pct = (v: number) => `${Math.min(100, (v / topo) * 100)}%`;
  return (
    <div>
      <div className="grid grid-cols-[7.5rem_1fr_4.5rem] gap-2 text-[9px] font-bold tracking-wide text-text-mute uppercase">
        <span>Município (eixo y)</span>
        <span>Média de 24 h, µg/m³ (eixo x)</span>
        <span className="text-right">Valor</span>
      </div>
      <ul className="mt-1 grid gap-1">
        {lista.map((r) => {
          const v = r.arValor!;
          const faixa = faixaConama24h(v);
          return (
            <li key={r.codigo}>
              <button type="button" onClick={() => onPick(r)} className="grid w-full grid-cols-[7.5rem_1fr_4.5rem] items-center gap-2 text-left text-[11px] hover:opacity-80">
                <span className="truncate text-text">{r.nome}</span>
                <span className="relative h-3.5 rounded bg-border/40">
                  {marcas.map((m) => (
                    <span key={m} className="absolute inset-y-0 w-px bg-border" style={{ left: pct(m) }} />
                  ))}
                  <span className="absolute inset-y-0 left-0 rounded" style={{ width: pct(v), background: corFaixa24h(faixa) }} />
                  <span className="absolute inset-y-[-2px] w-0.5 bg-text" style={{ left: pct(OMS_PM25_24H) }} title={`Limite diário da OMS: ${OMS_PM25_24H} µg/m³`} />
                </span>
                <span className="text-right font-mono tabular-nums text-text-dim">{f1(v)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-1 grid grid-cols-[7.5rem_1fr_4.5rem] gap-2">
        <span />
        <span className="relative block h-4 text-[9px] font-mono text-text-mute">
          {marcas.map((m) => (
            <span key={m} className="absolute -translate-x-1/2" style={{ left: pct(m) }}>
              {m}
            </span>
          ))}
        </span>
        <span />
      </div>
    </div>
  );
}

/** Série diária: média (linha) e pico horário do dia (pontos), com eixos, escala e faixas coloridas. */
function SerieDiaria({ dias }: { dias: DiaQar[] }) {
  if (dias.length < 2) return null;
  const W = 640;
  const H = 200;
  const m = { l: 46, r: 14, t: 10, b: 38 };
  const max = Math.max(OMS_PM25_24H * 2, ...dias.map((d) => d.max ?? d.m));
  const marcasY = marcasEixo(max);
  const topo = marcasY[marcasY.length - 1]! < max ? max : marcasY[marcasY.length - 1]!;
  const x = (i: number) => m.l + (i / (dias.length - 1)) * (W - m.l - m.r);
  const y = (v: number) => m.t + (1 - Math.min(v, topo) / topo) * (H - m.t - m.b);
  const linha = dias.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.m).toFixed(1)}`).join(" ");
  const nX = Math.min(7, dias.length);
  const idxX = Array.from({ length: nX }, (_, k) => Math.round((k / (nX - 1)) * (dias.length - 1)));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-52 w-full" role="img" aria-label="Média diária e pico de MP2,5 ao longo do período, em µg/m³ por data">
      {FAIXAS_24H.slice(0, 4).map((f, i) => {
        const base = i === 0 ? 0 : FAIXAS_24H[i - 1]!.ate;
        const t = Math.min(f.ate, topo);
        if (base >= topo) return null;
        return <rect key={f.nome} x={m.l} width={W - m.l - m.r} y={y(t)} height={y(base) - y(t)} fill={f.cor} opacity="0.08" />;
      })}
      {marcasY.map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} stroke="currentColor" className="text-border" strokeWidth="0.6" />
          <text x={m.l - 5} y={y(v) + 3} textAnchor="end" className="fill-current text-text-mute" style={{ fontSize: 10 }}>{v}</text>
        </g>
      ))}
      <line x1={m.l} x2={m.l} y1={m.t} y2={H - m.b} stroke="currentColor" className="text-text-mute" strokeWidth="0.8" />
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke="currentColor" className="text-text-mute" strokeWidth="0.8" />
      <line x1={m.l} x2={W - m.r} y1={y(OMS_PM25_24H)} y2={y(OMS_PM25_24H)} stroke="#1E8E3E" strokeDasharray="4 3" strokeWidth="1.2" />
      <text x={W - m.r} y={y(OMS_PM25_24H) - 3} textAnchor="end" fill="#1E8E3E" style={{ fontSize: 9, fontWeight: 700 }}>OMS 15</text>
      {dias.map((d, i) => (d.max != null ? <circle key={d.d} cx={x(i)} cy={y(d.max)} r="1.8" className="fill-text-mute" opacity="0.6" /> : null))}
      <path d={linha} fill="none" stroke="currentColor" strokeWidth="1.8" className="text-focus" />
      {idxX.map((i) => (
        <g key={i}>
          <line x1={x(i)} x2={x(i)} y1={H - m.b} y2={H - m.b + 4} stroke="currentColor" className="text-text-mute" />
          <text x={x(i)} y={H - m.b + 15} textAnchor="middle" className="fill-current text-text-mute" style={{ fontSize: 10 }}>{dm(dias[i]!.d)}</text>
        </g>
      ))}
      <text x={(m.l + W - m.r) / 2} y={H - 4} textAnchor="middle" className="fill-current text-text-dim" style={{ fontSize: 10, fontWeight: 600 }}>Data (dia/mês)</text>
      <text transform={`translate(11 ${(m.t + H - m.b) / 2}) rotate(-90)`} textAnchor="middle" className="fill-current text-text-dim" style={{ fontSize: 10, fontWeight: 600 }}>MP2,5 (µg/m³)</text>
    </svg>
  );
}

/** Calendário de fumaça: um quadrado por dia, agrupado por mês, na cor da faixa de 24 h. */
const NOME_MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
function CalendarioFumaca({ dias }: { dias: DiaQar[] }) {
  const meses = useMemo(() => {
    const mapa = new Map<string, DiaQar[]>();
    for (const d of dias) {
      const k = d.d.slice(0, 7);
      mapa.set(k, [...(mapa.get(k) ?? []), d]);
    }
    return [...mapa];
  }, [dias]);
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-2" role="img" aria-label="Faixa de qualidade do ar de cada dia, por mês">
      {meses.map(([k, lista]) => (
        <div key={k}>
          <small className="mb-0.5 block text-[9px] font-bold uppercase text-text-mute">
            {NOME_MES[Number(k.slice(5, 7)) - 1]}/{k.slice(2, 4)}
          </small>
          <div className="grid grid-cols-7 gap-[2px]">
            {lista.map((d) => (
              <span key={d.d} className="size-3 rounded-[3px]" style={{ background: corFaixa24h(faixaConama24h(d.m)) }} title={`${dataBr(d.d)} · ${f1(d.m)} µg/m³ · ${faixaConama24h(d.m)}`} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

type Fatia = { nome: string; n: number; cor: string };

/** Donut por faixa (como donut_risco.png da pasta QAr_24h): % dentro de cada fatia, total no centro e legenda com contagem. */
function Donut({ fatias, tamanho = 150, centro, unidade = "d", rotuloCentro }: { fatias: Fatia[]; tamanho?: number; centro?: string; unidade?: string; rotuloCentro?: string }) {
  const total = fatias.reduce((a, f) => a + f.n, 0);
  if (!total) return null;
  const R = 46;
  const r = 27;
  const pt = (ang: number, raio: number) => [50 + raio * Math.cos(ang), 50 + raio * Math.sin(ang)] as const;
  let ang = -Math.PI / 2;
  const visiveis = fatias.filter((f) => f.n > 0);
  const arcos = visiveis.map((f) => {
    const frac = f.n / total;
    const a0 = ang;
    const a1 = ang + (frac >= 0.9999 ? 2 * Math.PI - 0.001 : frac * 2 * Math.PI);
    ang = a1;
    const [x0, y0] = pt(a0, R);
    const [x1, y1] = pt(a1, R);
    const [x2, y2] = pt(a1, r);
    const [x3, y3] = pt(a0, r);
    const grande = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M${x0},${y0} A${R},${R} 0 ${grande} 1 ${x1},${y1} L${x2},${y2} A${r},${r} 0 ${grande} 0 ${x3},${y3} Z`;
    const [lx, ly] = pt((a0 + a1) / 2, (R + r) / 2);
    return { f, frac, d, lx, ly };
  });
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 100 100" width={tamanho} height={tamanho} role="img" aria-label="Proporção por faixa de qualidade do ar" className="shrink-0">
        {arcos.map(({ f, frac, d }) => (
          <path key={f.nome} d={d} fill={f.cor} stroke="var(--panel)" strokeWidth="0.8">
            <title>{`${f.nome}: ${f.n} ${unidade} (${Math.round(frac * 100)}%)`}</title>
          </path>
        ))}
        {arcos
          .filter(({ frac }) => frac >= 0.07)
          .map(({ f, frac, lx, ly }) => (
            <text key={`l-${f.nome}`} x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fill="#fff" stroke="rgba(0,0,0,0.45)" strokeWidth="0.6" paintOrder="stroke" style={{ fontSize: 6.5, fontWeight: 700 }}>
              {Math.round(frac * 100)}%
            </text>
          ))}
        {centro ? (
          <>
            <text x="50" y={rotuloCentro ? 47 : 50} textAnchor="middle" dominantBaseline="middle" className="fill-current text-text" style={{ fontSize: 12, fontWeight: 800 }}>{centro}</text>
            {rotuloCentro ? <text x="50" y="58" textAnchor="middle" className="fill-current text-text-mute" style={{ fontSize: 5.5 }}>{rotuloCentro}</text> : null}
          </>
        ) : null}
      </svg>
      <ul className="grid gap-1 text-[11px]">
        {visiveis.map((f) => (
          <li key={f.nome} className="grid grid-cols-[0.75rem_5.5rem_auto] items-center gap-1.5">
            <span className="size-3 rounded-sm" style={{ background: f.cor }} />
            <span className="font-semibold text-text">{f.nome}</span>
            <span className="font-mono tabular-nums text-text-dim">{Math.round((f.n / total) * 100)}% · {f.n.toLocaleString("pt-BR")} {unidade}</span>
          </li>
        ))}
        <li className="mt-0.5 text-[10px] text-text-mute">Total: {total.toLocaleString("pt-BR")} {unidade}</li>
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
            <Donut fatias={fatiasDe(z.porFaixa)} tamanho={110} unidade={z.sensores.length > 1 ? "dias-sensor" : "d"} />
          </div>
        ))}
      </div>
    </div>
  );
}


function KpiBol({ k, v, sub, cor }: { k: string; v: string; sub: string; cor: string }) {
  return (
    <div className="rounded-lg border border-border bg-bg/40 p-2" style={{ borderLeft: `3px solid ${cor}` }}>
      <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">{k}</small>
      <strong className="font-mono text-lg tabular-nums" style={{ color: cor }}>{v}</strong>
      <span className="block text-[10px] text-text-mute">{sub}</span>
    </div>
  );
}

/** Barras diárias com valor em cima, eixos e linha da OMS (como o gráfico do boletim semanal). */
function BarrasDiarias({ dias }: { dias: DiaQar[] }) {
  const W = 560;
  const H = 190;
  const m = { l: 46, r: 12, t: 14, b: 38 };
  const max = Math.max(OMS_PM25_24H * 1.6, ...dias.map((d) => d.m)) * 1.12;
  const marcas = marcasEixo(max);
  const topo = marcas[marcas.length - 1]! < max ? max : marcas[marcas.length - 1]!;
  const y = (v: number) => m.t + (1 - v / topo) * (H - m.t - m.b);
  const larg = (W - m.l - m.r) / dias.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full" role="img" aria-label="Média diária de MP2,5 dos últimos dias, em µg/m³ por data">
      {marcas.map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} stroke="currentColor" className="text-border" strokeWidth="0.6" />
          <text x={m.l - 5} y={y(v) + 3} textAnchor="end" className="fill-current text-text-mute" style={{ fontSize: 10 }}>{v}</text>
        </g>
      ))}
      <line x1={m.l} x2={m.l} y1={m.t} y2={H - m.b} stroke="currentColor" className="text-text-mute" strokeWidth="0.8" />
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke="currentColor" className="text-text-mute" strokeWidth="0.8" />
      {dias.map((d, i) => {
        const x0 = m.l + i * larg + larg * 0.15;
        return (
          <g key={d.d}>
            <rect x={x0} y={y(d.m)} width={larg * 0.7} height={H - m.b - y(d.m)} rx="2" fill={corFaixa24h(faixaConama24h(d.m))}>
              <title>{`${dataBr(d.d)}: ${f1(d.m)} µg/m³ · ${faixaConama24h(d.m)}`}</title>
            </rect>
            <text x={x0 + larg * 0.35} y={y(d.m) - 3} textAnchor="middle" className="fill-current text-text" style={{ fontSize: 10, fontWeight: 700 }}>{Math.round(d.m)}</text>
            <text x={x0 + larg * 0.35} y={H - m.b + 14} textAnchor="middle" className="fill-current text-text-mute" style={{ fontSize: 10 }}>{dm(d.d)}</text>
          </g>
        );
      })}
      <line x1={m.l} x2={W - m.r} y1={y(OMS_PM25_24H)} y2={y(OMS_PM25_24H)} stroke="#1E8E3E" strokeDasharray="4 3" strokeWidth="1.3" />
      <text x={W - m.r} y={y(OMS_PM25_24H) - 3} textAnchor="end" fill="#1E8E3E" style={{ fontSize: 9, fontWeight: 700 }}>OMS 15</text>
      <text x={(m.l + W - m.r) / 2} y={H - 4} textAnchor="middle" className="fill-current text-text-dim" style={{ fontSize: 10, fontWeight: 600 }}>Data (dia/mês)</text>
      <text transform={`translate(11 ${(m.t + H - m.b) / 2}) rotate(-90)`} textAnchor="middle" className="fill-current text-text-dim" style={{ fontSize: 10, fontWeight: 600 }}>Média de 24 h (µg/m³)</text>
    </svg>
  );
}

/** Informe diário e boletim semanal (gerar_boletins.py da pasta QAr_24h) calculados no painel. */
function BoletinsQar({ h }: { h: QarMunicipio }) {
  const [tipo, setTipo] = useState<"diario" | "semanal">("semanal");
  const [copiado, setCopiado] = useState(false);
  const diario = useMemo(() => informeDiario(h), [h]);
  const semanal = useMemo(() => boletimSemanal(h), [h]);
  const faixaAtual = tipo === "diario" ? diario?.faixa : semanal?.faixa;
  if (!diario || !semanal) return null;
  return (
    <div className="mt-3 border-t border-border pt-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[10px] font-bold tracking-wide text-text-mute uppercase">Boletins de qualidade do ar · {h.nome}</h4>
        <div className="flex gap-1" role="tablist" aria-label="Tipo de boletim">
          {(["diario", "semanal"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tipo === t} onClick={() => setTipo(t)} className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${tipo === t ? "border-brand bg-brand text-white" : "border-border bg-hover text-text-dim hover:text-text"}`}>
              {t === "diario" ? "Informe diário" : "Boletim semanal"}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(textoBoletim(tipo, h)).then(() => {
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2000);
              });
            }}
            className="rounded-lg border border-border bg-hover px-2 py-1 text-[11px] font-semibold text-text-dim hover:text-text"
          >
            {copiado ? "Copiado" : "Copiar texto"}
          </button>
        </div>
      </div>

      {tipo === "diario" ? (
        <>
          <p className="mb-2 text-[11px] text-text-mute">Informe de {dataBr(diario.data)} · última data do arquivo de {h.nome}.</p>
          <div className="mb-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <KpiBol k="Média do dia" v={f1(diario.media)} sub="µg/m³ · média de 24 h" cor={corFaixa24h(diario.faixa)} />
            <KpiBol k="Dia anterior" v={diario.anterior ? f1(diario.anterior.valor) : "—"} sub={diario.anterior ? `${dm(diario.anterior.data)} · ${diario.anterior.delta > 0 ? "+" : ""}${f1(diario.anterior.delta)}` : "sem dado anterior"} cor="#1E8E3E" />
            <KpiBol k="Pico do dia" v={diario.pico != null ? f1(diario.pico) : "—"} sub={diario.pico != null ? "µg/m³ · maior valor horário" : "arquivo com 1 leitura por dia"} cor="#C0392B" />
            <KpiBol k="Vezes a OMS" v={`${f1(diario.vezesOms)}×`} sub={`limite diário ${OMS_PM25_24H} µg/m³`} cor="#E67E22" />
          </div>
          <BarrasDiarias dias={h.diario.slice(-7)} />
          <div className="mt-2 rounded-lg border border-border bg-bg/40 p-2 text-[12px] leading-snug text-text">
            <strong className="block text-[10px] tracking-wide text-risco-moderado uppercase">Atenção à qualidade do ar</strong>
            {diario.atencao}
          </div>
        </>
      ) : (
        <>
          <p className="mb-2 text-[11px] text-text-mute">Período {semanal.semana} · últimos {semanal.dias.length} dias do arquivo de {h.nome}.</p>
          <div className="mb-2 rounded-lg border border-border bg-bg/40 p-2 text-[12px] leading-snug text-text">
            <strong className="block text-[10px] tracking-wide text-text-mute uppercase">Resumo do período</strong>
            {semanal.resumo}
          </div>
          <div className="mb-2 grid grid-cols-2 gap-2 lg:grid-cols-5">
            <KpiBol k="Mínima diária" v={f1(semanal.minima.v)} sub={`${dm(semanal.minima.d)} · µg/m³`} cor="#1E8E3E" />
            <KpiBol k="Média do período" v={f1(semanal.media)} sub={`µg/m³ · ${semanal.dias.length} dias`} cor="#0E4D8B" />
            <KpiBol k="Máxima diária" v={f1(semanal.maxima.v)} sub={`${dm(semanal.maxima.d)} · µg/m³`} cor="#E67E22" />
            <KpiBol k="Dias acima da OMS" v={String(semanal.diasAcimaOms)} sub={`de ${semanal.dias.length} dias`} cor="#C0392B" />
            <KpiBol k="Classificação" v={semanal.faixa} sub="média do período" cor={corFaixa24h(semanal.faixa)} />
          </div>
          <BarrasDiarias dias={semanal.dias} />
        </>
      )}

      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {RECOMENDACOES.map((r) => (
          <div key={r.titulo} className="rounded-lg border border-border bg-bg/40 p-2">
            <strong className="block text-[9px] tracking-wide text-brand-2 uppercase">{r.titulo}</strong>
            <span className="text-[11px] leading-snug text-text-dim">{r.texto}</span>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[10px] text-text-mute">
        Faixas CONAMA 2024 (média de 24 h). Classificação atual: {faixaAtual}. Fonte: arquivo QAr_24h ({h.diario.length} dias); não é leitura ao vivo.
      </p>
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
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
          <RankingAr24h rows={rows} onPick={onPick} />
          <div>
            <h4 className="mb-1 text-[10px] font-bold tracking-wide text-text-mute uppercase">Municípios por faixa de 24 h</h4>
            <Donut fatias={fatiasDe(resumo.porFaixa)} tamanho={130} centro={String(resumo.com24)} rotuloCentro="municípios" unidade="mun." />
          </div>
        </div>
        <p className="mt-1.5 text-[10px] text-text-mute">Barra preta: limite diário da OMS (15 µg/m³). Top 15 do recorte; clique para abrir a ficha.</p>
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
              <p className="text-[10px] text-text-mute">Linha: média do dia. Pontos cinza: pico do dia. Tracejado verde: limite da OMS ({OMS_PM25_24H} µg/m³). Fundo: faixas de qualidade.</p>
              <h4 className="mt-3 mb-1 text-[10px] font-bold tracking-wide text-text-mute uppercase">Dias por faixa · {h.nome}</h4>
              <Donut fatias={fatiasDe(h.estatisticas.porFaixa)} tamanho={160} centro={String(h.estatisticas.dias)} rotuloCentro="dias" />
              <h4 className="mt-3 mb-1 text-[10px] font-bold tracking-wide text-text-mute uppercase">Calendário de fumaça</h4>
              <CalendarioFumaca dias={h.diario} />
              <p className="mt-1 text-[10px] text-text-mute">
                Cada quadrado é um dia; cor = faixa da média de 24 h (verde Boa → roxo Péssima).
              </p>
            </div>
            <QarHistoricoCard codigo={codigo} />
          </div>
        ) : null}
        {h ? <BoletinsQar h={h} /> : null}
        {h ? <ManausPorZona h={h} /> : null}
      </Bloco>
    </>
  );
}
