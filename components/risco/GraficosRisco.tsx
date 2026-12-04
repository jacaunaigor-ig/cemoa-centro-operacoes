"use client";

import { useMemo, useState } from "react";
import { EVENTOS_ORDEM, MET_NIVEIS, nivelDe } from "@/lib/metodologia";
import type { MetodologiaRow } from "@/lib/metodologia-build";
import { concentracaoPopulacional, desviosDaTendencia, exposicaoComorbidade, leituras, resumoPorCalha } from "@/lib/analise-risco";
import { cn } from "@/lib/utils";
import { QarAnalise } from "@/components/risco/QarAnalise";

type Props = { rows: MetodologiaRow[]; onPick: (row: MetodologiaRow) => void };

const COR_EVENTO: Record<string, string> = {
  Estiagem: "#b91c1c",
  "Inundação": "#1d4ed8",
  Erosão: "#b45309",
  "Incêndio/QAr": "#ea580c",
  "Mov. Massa": "#7c3aed",
  Chuvas: "#0f766e",
};

const f1 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

function quantil(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const resto = pos - base;
  return sorted[base + 1] !== undefined ? sorted[base] + resto * (sorted[base + 1] - sorted[base]) : sorted[base];
}

function Bloco({ titulo, nota, children, className }: { titulo: string; nota?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl border border-border bg-panel p-3", className)}>
      <h3 className="text-[11px] font-bold tracking-wide text-text-mute uppercase">{titulo}</h3>
      {nota ? <p className="mt-0.5 mb-2 text-[11px] leading-snug text-text-mute">{nota}</p> : <div className="mb-2" />}
      {children}
    </section>
  );
}

function Kpi({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border bg-panel px-3 py-2">
      <div className="text-[10px] font-bold tracking-wide text-text-mute uppercase">{k}</div>
      <div className="font-mono text-xl font-bold tabular-nums">{v}</div>
      {sub ? <div className="text-[11px] text-text-mute">{sub}</div> : null}
    </div>
  );
}

/** Histograma do IRG com as faixas oficiais da metodologia ao fundo. */
function Histograma({ rows }: { rows: MetodologiaRow[] }) {
  const W = 520;
  const H = 190;
  const m = { l: 28, r: 8, t: 8, b: 26 };
  const passo = 5;
  const bins = Array.from({ length: 12 }, (_, i) => ({ de: i * passo, qtd: 0 }));
  for (const row of rows) bins[Math.min(11, Math.floor(row.irg / passo))].qtd++;
  const max = Math.max(1, ...bins.map((b) => b.qtd));
  const x = (v: number) => m.l + (v / 60) * (W - m.l - m.r);
  const y = (v: number) => H - m.b - (v / max) * (H - m.t - m.b);
  const faixas = [...MET_NIVEIS].reverse();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Histograma do IRG">
      {faixas.map((nivel, i) => {
        const fim = faixas[i + 1]?.piso ?? 60;
        return <rect key={nivel.n} x={x(nivel.piso)} y={m.t} width={x(fim) - x(nivel.piso)} height={H - m.t - m.b} fill={nivel.cor} opacity={0.09} />;
      })}
      {bins.map((b) => (
        <g key={b.de}>
          <rect x={x(b.de) + 1} y={y(b.qtd)} width={x(b.de + passo) - x(b.de) - 2} height={H - m.b - y(b.qtd)} rx={2} fill={nivelDe(b.de + passo / 2).cor}>
            <title>{`IRG ${b.de}–${b.de + passo}: ${b.qtd} município(s)`}</title>
          </rect>
          {b.qtd > 0 ? (
            <text x={(x(b.de) + x(b.de + passo)) / 2} y={y(b.qtd) - 3} textAnchor="middle" fontSize={9} className="fill-current text-text-dim">
              {b.qtd}
            </text>
          ) : null}
        </g>
      ))}
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke="currentColor" opacity={0.3} />
      {[0, 10, 20, 30, 40, 50, 60].map((t) => (
        <text key={t} x={x(t)} y={H - 10} textAnchor="middle" fontSize={9} className="fill-current text-text-mute">
          {t}
        </text>
      ))}
    </svg>
  );
}

/** Dispersão IVM × IRG; área da bolha proporcional à população (raiz quadrada). */
function Dispersao({ rows, onPick }: Props) {
  const W = 520;
  const H = 280;
  const m = { l: 34, r: 10, t: 10, b: 30 };
  const [hover, setHover] = useState<MetodologiaRow | null>(null);
  const ivmMax = Math.max(20, ...rows.map((r) => r.ivm)) * 1.05;
  const popMax = Math.max(1, ...rows.map((r) => r.pop));
  const x = (v: number) => m.l + (v / ivmMax) * (W - m.l - m.r);
  const y = (v: number) => H - m.b - (v / 60) * (H - m.t - m.b);
  const raio = (pop: number) => 3 + 13 * Math.sqrt(pop / popMax);
  const ordenadas = [...rows].sort((a, b) => b.pop - a.pop);
  const mediaIvm = rows.reduce((s, r) => s + r.ivm, 0) / (rows.length || 1);
  const mediaIrg = rows.reduce((s, r) => s + r.irg, 0) / (rows.length || 1);
  const reg = useMemo(() => desviosDaTendencia(rows).reg, [rows]);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Dispersão entre IVM e IRG">
        {[0, 20, 40, 60].map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke="currentColor" opacity={0.12} />
            <text x={m.l - 5} y={y(t) + 3} textAnchor="end" fontSize={9} className="fill-current text-text-mute">
              {t}
            </text>
          </g>
        ))}
        {[58, 50, 40, 30, 20].map((t) => (
          <line key={t} x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke="currentColor" strokeDasharray="3 4" opacity={0.18} />
        ))}
        <line x1={x(mediaIvm)} x2={x(mediaIvm)} y1={m.t} y2={H - m.b} stroke="currentColor" strokeDasharray="4 3" opacity={0.35} />
        <line x1={m.l} x2={W - m.r} y1={y(mediaIrg)} y2={y(mediaIrg)} stroke="currentColor" strokeDasharray="4 3" opacity={0.35} />
        <text x={W - m.r} y={y(mediaIrg) - 3} textAnchor="end" fontSize={9} className="fill-current text-text-mute">
          média IRG {f1(mediaIrg)}
        </text>
        {reg ? (
          <line
            x1={x(0)}
            y1={y(Math.max(0, Math.min(60, reg.intercept)))}
            x2={x(ivmMax)}
            y2={y(Math.max(0, Math.min(60, reg.intercept + reg.slope * ivmMax)))}
            stroke="currentColor"
            strokeWidth={1.5}
            opacity={0.55}
          >
            <title>{`Tendência: IRG = ${f1(reg.intercept)} + ${f1(reg.slope)} × IVM · r = ${reg.r.toFixed(2)}`}</title>
          </line>
        ) : null}
        {ordenadas.map((row) => (
          <circle
            key={row.codigo}
            cx={x(row.ivm)}
            cy={y(row.irg)}
            r={raio(row.pop)}
            fill={row.cor}
            fillOpacity={hover?.codigo === row.codigo ? 0.95 : 0.55}
            stroke={row.cor}
            strokeWidth={hover?.codigo === row.codigo ? 2 : 1}
            className="cursor-pointer"
            onMouseEnter={() => setHover(row)}
            onMouseLeave={() => setHover(null)}
            onClick={() => onPick(row)}
          >
            <title>{`${row.nome} · IVM ${f1(row.ivm)} · IRG ${f1(row.irg)} · ${row.pop.toLocaleString("pt-BR")} hab.`}</title>
          </circle>
        ))}
        {[0, 5, 10, 15, 20, 25, 30]
          .filter((t) => t <= ivmMax)
          .map((t) => (
            <text key={t} x={x(t)} y={H - 16} textAnchor="middle" fontSize={9} className="fill-current text-text-mute">
              {t}
            </text>
          ))}
        <text x={(m.l + W - m.r) / 2} y={H - 3} textAnchor="middle" fontSize={10} className="fill-current text-text-dim">
          IVM (vulnerabilidade)
        </text>
        <text transform={`translate(9 ${(m.t + H - m.b) / 2}) rotate(-90)`} textAnchor="middle" fontSize={10} className="fill-current text-text-dim">
          IRG
        </text>
      </svg>
      <p className="min-h-4 text-[11px] text-text-mute">
        {hover
          ? `${hover.nome} · IVM ${f1(hover.ivm)} · IRG ${f1(hover.irg)} · ${hover.pop.toLocaleString("pt-BR")} hab.`
          : "Tamanho = população · cor = nível do IRG · linha cheia = tendência (regressão) · tracejadas = médias do recorte · clique para abrir a ficha."}
      </p>
    </div>
  );
}

/** Mapa de calor município × evento com o IRE colorido pela faixa de nível. */
function MapaCalor({ rows, onPick }: Props) {
  const topo = useMemo(() => [...rows].sort((a, b) => b.irg - a.irg).slice(0, 20), [rows]);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] border-separate border-spacing-0.5 text-[11px]">
        <thead>
          <tr className="text-[10px] text-text-mute">
            <th className="text-left font-bold">Município</th>
            {EVENTOS_ORDEM.map((ev) => (
              <th key={ev} className="px-1 text-center font-bold">
                {ev}
              </th>
            ))}
            <th className="px-1 text-center font-bold">IRG</th>
          </tr>
        </thead>
        <tbody>
          {topo.map((row) => (
            <tr key={row.codigo}>
              <td className="pr-2">
                <button type="button" onClick={() => onPick(row)} className="max-w-[9rem] truncate text-left font-semibold hover:underline">
                  {row.nome}
                </button>
              </td>
              {EVENTOS_ORDEM.map((ev) => {
                const v = row.ire[ev];
                const maior = row.eventoCritico === ev;
                return (
                  <td
                    key={ev}
                    title={`${row.nome} · ${ev}: IRE ${f1(v)} (${nivelDe(v).nome})`}
                    className={cn("rounded px-1 py-1 text-center font-mono text-white tabular-nums", maior && "ring-2 ring-current")}
                    style={{ background: nivelDe(v).cor, opacity: 0.35 + 0.65 * Math.min(1, v / 60) }}
                  >
                    {f1(v)}
                  </td>
                );
              })}
              <td className="px-1 text-center font-mono font-bold tabular-nums">{f1(row.irg)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1.5 text-[11px] text-text-mute">Top 20 por IRG. Anel = evento crítico do município. Intensidade e cor seguem as faixas da metodologia.</p>
    </div>
  );
}

/** Lollipop: IRG de cada município contra o maior IRE (o IRG nunca passa do pior evento). */
function Lollipop({ rows, onPick }: Props) {
  const topo = useMemo(() => [...rows].sort((a, b) => b.irg - a.irg).slice(0, 15), [rows]);
  const W = 520;
  const linha = 20;
  const H = topo.length * linha + 26;
  const l = 110;
  const x = (v: number) => l + (v / 60) * (W - l - 16);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="IRG e maior IRE dos 15 municípios de maior risco">
      {[0, 20, 30, 40, 50, 58].map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={0} y2={H - 18} stroke="currentColor" opacity={0.12} strokeDasharray={t ? "3 4" : undefined} />
          <text x={x(t)} y={H - 6} textAnchor="middle" fontSize={9} className="fill-current text-text-mute">
            {t}
          </text>
        </g>
      ))}
      {topo.map((row, i) => {
        const cy = i * linha + 11;
        return (
          <g key={row.codigo} className="cursor-pointer" onClick={() => onPick(row)}>
            <text x={l - 6} y={cy + 3} textAnchor="end" fontSize={10.5} className="fill-current font-semibold">
              {row.nome.length > 16 ? `${row.nome.slice(0, 15)}…` : row.nome}
            </text>
            <line x1={x(row.irg)} x2={x(row.maiorIRE)} y1={cy} y2={cy} stroke="currentColor" opacity={0.35} strokeWidth={2} />
            <circle cx={x(row.maiorIRE)} cy={cy} r={3.5} fill="none" stroke={COR_EVENTO[row.eventoCritico]} strokeWidth={2}>
              <title>{`Maior IRE: ${f1(row.maiorIRE)} (${row.eventoCritico})`}</title>
            </circle>
            <circle cx={x(row.irg)} cy={cy} r={5.5} fill={row.cor}>
              <title>{`${row.nome} · IRG ${f1(row.irg)}`}</title>
            </circle>
            <text x={Math.max(x(row.irg), x(row.maiorIRE)) + 9} y={cy + 3} fontSize={10} className="fill-current font-mono text-text-dim">
              {f1(row.irg)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Barras 100% empilhadas: para cada nível, quais eventos são críticos. */
function EmpilhadoEvento({ rows }: { rows: MetodologiaRow[] }) {
  const linhas = [...MET_NIVEIS].map((nivel) => {
    const grupo = rows.filter((r) => r.nivel === nivel.n);
    return {
      nivel,
      total: grupo.length,
      partes: EVENTOS_ORDEM.map((ev) => ({ ev, qtd: grupo.filter((r) => r.eventoCritico === ev).length })),
    };
  });
  return (
    <div>
      <ul className="grid gap-2">
        {linhas.map(({ nivel, total, partes }) => (
          <li key={nivel.n} className="grid grid-cols-[7.5rem_1fr_2.2rem] items-center gap-2 text-[12px]">
            <span className="flex items-center gap-1.5 truncate">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: nivel.cor }} />N{nivel.n} {nivel.nome}
            </span>
            <span className="flex h-4 overflow-hidden rounded bg-border">
              {total
                ? partes
                    .filter((p) => p.qtd > 0)
                    .map((p) => (
                      <span key={p.ev} title={`${p.ev}: ${p.qtd} de ${total}`} style={{ width: `${(p.qtd / total) * 100}%`, background: COR_EVENTO[p.ev] }} />
                    ))
                : null}
            </span>
            <span className="text-right font-mono tabular-nums">{total}</span>
          </li>
        ))}
      </ul>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-text-dim">
        {EVENTOS_ORDEM.map((ev) => (
          <li key={ev} className="flex items-center gap-1">
            <span className="size-2.5 rounded-sm" style={{ background: COR_EVENTO[ev] }} />
            {ev}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Resíduo do IRG contra a vulnerabilidade: quem está pior (ou melhor) do que o esperado. */
function Desvios({ rows, onPick }: Props) {
  const { reg, itens } = useMemo(() => desviosDaTendencia(rows), [rows]);
  if (!reg) return <p className="text-[11px] text-text-mute">Recorte pequeno demais para estimar a tendência.</p>;
  const exibir = [...itens.slice(0, 7), ...itens.slice(-3)].filter((it, i, arr) => arr.findIndex((o) => o.row.codigo === it.row.codigo) === i);
  const max = Math.max(1, ...exibir.map((it) => Math.abs(it.residuo)));
  return (
    <div>
      <ul className="grid gap-1">
        {exibir.map(({ row, residuo, esperado }) => (
          <li key={row.codigo} className="grid grid-cols-[8rem_1fr_3.6rem] items-center gap-2 text-[11px]">
            <button type="button" onClick={() => onPick(row)} className="truncate text-left font-semibold hover:underline">
              {row.nome}
            </button>
            <span className="relative h-3.5 rounded bg-border/50" title={`IRG ${f1(row.irg)} · esperado ${f1(esperado)} para IVM ${f1(row.ivm)}`}>
              <span className="absolute inset-y-0 left-1/2 w-px bg-current opacity-30" />
              <span
                className="absolute inset-y-0 rounded"
                style={{
                  background: residuo >= 0 ? "#dc2626" : "#2563eb",
                  width: `${(Math.abs(residuo) / max) * 50}%`,
                  left: residuo >= 0 ? "50%" : `${50 - (Math.abs(residuo) / max) * 50}%`,
                }}
              />
            </span>
            <span className="text-right font-mono tabular-nums">{residuo > 0 ? "+" : ""}{f1(residuo)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[11px] text-text-mute">
        Vermelho = IRG acima do esperado para a vulnerabilidade (ameaça pesa mais que o perfil social); azul = abaixo. r = {reg.r.toFixed(2)}, R² = {f1(reg.r ** 2 * 100)}%.
      </p>
    </div>
  );
}

/** Pareto da população em N4+: poucos municípios concentram a exposição. */
function Concentracao({ rows, onPick }: Props) {
  const { pontos, total, paraMetade } = useMemo(() => concentracaoPopulacional(rows), [rows]);
  if (!total) return <p className="text-[11px] text-text-mute">Nenhum município em N4+ no recorte.</p>;
  const mostrar = pontos.slice(0, 10);
  return (
    <div>
      <ul className="grid gap-1">
        {mostrar.map(({ row, acumuladoPct }) => (
          <li key={row.codigo} className="grid grid-cols-[8rem_1fr_3.2rem] items-center gap-2 text-[11px]">
            <button type="button" onClick={() => onPick(row)} className="truncate text-left font-semibold hover:underline">
              {row.nome}
            </button>
            <span className="relative h-3.5 rounded bg-border/50" title={`${row.pop.toLocaleString("pt-BR")} hab. · acumulado ${f1(acumuladoPct)}%`}>
              <span className="absolute inset-y-0 left-0 rounded opacity-35" style={{ background: row.cor, width: `${acumuladoPct}%` }} />
              <span className="absolute inset-y-0 left-0 rounded" style={{ background: row.cor, width: `${(row.pop / total) * 100}%` }} />
            </span>
            <span className="text-right font-mono tabular-nums">{f1(acumuladoPct)}%</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[11px] text-text-mute">
        Barra escura = fatia do município; clara = acumulado. {paraMetade} município(s) passam de 50% das {total.toLocaleString("pt-BR")} pessoas em N4+.
      </p>
    </div>
  );
}

/** Faixa mín–máx e média do IRG por calha. */
function PorCalha({ rows }: { rows: MetodologiaRow[] }) {
  const calhas = useMemo(() => resumoPorCalha(rows), [rows]);
  const W = 520;
  const l = 110;
  const linha = 24;
  const H = calhas.length * linha + 22;
  const x = (v: number) => l + (v / 60) * (W - l - 16);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="IRG por calha: mínimo, média e máximo">
      {[0, 20, 40, 58].map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={0} y2={H - 16} stroke="currentColor" opacity={0.12} strokeDasharray="3 4" />
          <text x={x(t)} y={H - 4} textAnchor="middle" fontSize={9} className="fill-current text-text-mute">{t}</text>
        </g>
      ))}
      {calhas.map((c, i) => {
        const cy = i * linha + 12;
        return (
          <g key={c.calha}>
            <text x={l - 6} y={cy + 3} textAnchor="end" fontSize={10.5} className="fill-current font-semibold">
              {c.calha.length > 16 ? `${c.calha.slice(0, 15)}…` : c.calha} ({c.n})
            </text>
            <line x1={x(c.irgMin)} x2={x(c.irgMax)} y1={cy} y2={cy} stroke="currentColor" opacity={0.4} strokeWidth={3} strokeLinecap="round">
              <title>{`${c.calha}: IRG ${f1(c.irgMin)}–${f1(c.irgMax)} · ${c.emN4} em N4+ · pior: ${c.pior.nome}`}</title>
            </line>
            <circle cx={x(c.irgMedio)} cy={cy} r={5.5} fill={nivelDe(c.irgMedio).cor}>
              <title>{`Média ${f1(c.irgMedio)}`}</title>
            </circle>
            <text x={x(c.irgMax) + 8} y={cy + 3} fontSize={10} className="fill-current font-mono text-text-dim">{f1(c.irgMedio)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Saúde × risco: pessoas com comorbidade, em todos os municípios ou só nos de risco N3+. */
function SaudeRisco({ rows, onPick }: Props) {
  const exp = useMemo(() => exposicaoComorbidade(rows), [rows]);
  const [visao, setVisao] = useState<"todos" | "elevado">("todos");
  if (!exp.totalPessoas) return <p className="text-[11px] text-text-mute">Sem dado de comorbidade no recorte.</p>;
  const lista = visao === "elevado" ? exp.ranking.filter((r) => r.nivel >= 3) : exp.ranking;
  const topo = lista.slice(0, 8);
  const max = Math.max(1, ...topo.map((r) => r.ivsQar?.pessoas1Mais ?? 0));
  return (
    <div>
      <div className="mb-2 flex w-fit rounded-lg border border-border bg-hover p-0.5" role="group" aria-label="Município no ranking de comorbidade">
        {([
          ["todos", "Todos os municípios"],
          ["elevado", "Risco elevado ou pior"],
        ] as const).map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            aria-pressed={visao === id}
            onClick={() => setVisao(id)}
            className={cn("rounded-md px-2.5 py-1 text-[11px] font-bold", visao === id ? "bg-brand text-white" : "text-text-dim hover:text-text")}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {topo.length === 0 ? <p className="text-[11px] text-text-mute">Nenhum município de risco elevado ou pior no recorte.</p> : null}
      <ul className="grid gap-1">
        {topo.map((row) => {
          const p1 = row.ivsQar?.pessoas1Mais ?? 0;
          const p2 = row.ivsQar?.pessoas2Mais ?? 0;
          return (
            <li key={row.codigo} className="grid grid-cols-[8rem_1fr_4.4rem] items-center gap-2 text-[11px]">
              <button type="button" onClick={() => onPick(row)} className="flex min-w-0 items-center gap-1.5 text-left font-semibold hover:underline">
                <span className="truncate">{row.nome}</span>
                <span className="shrink-0 rounded px-1 font-mono text-[9px] text-white" style={{ background: row.cor }} title={`N${row.nivel} ${row.nomeNivel} · IRG ${f1(row.irg)}`}>
                  N{row.nivel}
                </span>
              </button>
              <span className="relative h-3.5 rounded bg-border/50" title={`1+ condição: ${p1.toLocaleString("pt-BR")} · 2+: ${p2.toLocaleString("pt-BR")} · IRG ${f1(row.irg)}`}>
                <span className="absolute inset-y-0 left-0 rounded opacity-40" style={{ background: row.cor, width: `${(p1 / max) * 100}%` }} />
                <span className="absolute inset-y-0 left-0 rounded" style={{ background: row.cor, width: `${(p2 / max) * 100}%` }} />
              </span>
              <span className="text-right font-mono tabular-nums">{p1.toLocaleString("pt-BR")}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1.5 text-[11px] text-text-mute">
        {visao === "elevado" ? "Só municípios N3+ (Elevado ou pior)" : "Todos os municípios do recorte"}, por pessoas com 1+ condição crônica (barra clara) e 2+ (escura); a etiqueta mostra o nível de risco (N1 Baixo a N6 Extremo). {exp.lider ? `${exp.lider.nome} reúne ≈ ${f1(exp.pctLider)}% das pessoas com comorbidade do recorte${exp.lider.nivel < 3 ? `, mesmo com risco territorial ${exp.lider.nomeNivel.toLowerCase()} (IRG ${f1(exp.lider.irg)})` : ""}. ` : ""}≈ {f1(exp.pct)}% estão em municípios N3+ (Elevado ou pior). Estimativa PNS 2019 × população.
      </p>
    </div>
  );
}

export function GraficosRisco({ rows, onPick }: Props) {
  const resumo = useMemo(() => {
    const irgs = rows.map((r) => r.irg).sort((a, b) => a - b);
    const media = irgs.reduce((s, v) => s + v, 0) / (irgs.length || 1);
    const popTotal = rows.reduce((s, r) => s + r.pop, 0);
    const popAltoRisco = rows.filter((r) => r.nivel >= 4).reduce((s, r) => s + r.pop, 0);
    return {
      n: rows.length,
      media,
      mediana: quantil(irgs, 0.5),
      p90: quantil(irgs, 0.9),
      p1: rows.filter((r) => r.prioridade === "P1").length,
      pctPop: popTotal ? (popAltoRisco / popTotal) * 100 : 0,
    };
  }, [rows]);

  const frases = useMemo(() => leituras(rows), [rows]);

  if (!rows.length) return <p className="rounded-xl border border-border bg-panel p-4 text-[12px] text-text-mute">Nenhum município no recorte.</p>;

  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Kpi k="Municípios" v={String(resumo.n)} />
        <Kpi k="IRG médio" v={f1(resumo.media)} sub={`mediana ${f1(resumo.mediana)}`} />
        <Kpi k="IRG P90" v={f1(resumo.p90)} sub="10% mais críticos acima" />
        <Kpi k="Em P1" v={String(resumo.p1)} sub="prioridade confirmada" />
        <Kpi k="População em N4+" v={`${f1(resumo.pctPop)}%`} sub="Alto, Crítico ou Extremo" />
      </div>
      {frases.length ? (
        <Bloco titulo="Leituras do recorte" nota="Resumo automático dos números abaixo; muda com os filtros.">
          <ul className="grid gap-1 text-[12px] leading-snug text-text">
            {frases.map((frase) => (
              <li key={frase} className="flex gap-2">
                <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" />
                {frase}
              </li>
            ))}
          </ul>
        </Bloco>
      ) : null}
      <div className="grid gap-2 lg:grid-cols-2">
        <Bloco titulo="IRG × IVM" nota="Quem está acima da tendência combina ameaça alta com vulnerabilidade — e o tamanho mostra quantas pessoas isso afeta.">
          <Dispersao rows={rows} onPick={onPick} />
        </Bloco>
        <Bloco titulo="Distribuição do IRG" nota="Frequência por faixa de 5 pontos; o fundo marca as classes oficiais (Baixo → Extremo).">
          <Histograma rows={rows} />
        </Bloco>
        <Bloco titulo="IRE por município e evento" nota="Onde o risco se concentra e qual evento o puxa." className="lg:col-span-2">
          <MapaCalor rows={rows} onPick={onPick} />
        </Bloco>
        <Bloco titulo="Top 15 — IRG e pior evento" nota="Ponto cheio = IRG; anel = maior IRE (cor do evento). A distância entre eles mostra o quanto um único evento domina.">
          <Lollipop rows={rows} onPick={onPick} />
        </Bloco>
        <Bloco titulo="Evento crítico por nível" nota="Composição de cada nível: qual evento sustenta o risco.">
          <EmpilhadoEvento rows={rows} />
        </Bloco>
        <Bloco titulo="Ameaça acima do esperado" nota="Distância do IRG até a reta de tendência com a vulnerabilidade. Aponta onde a ameaça, e não o perfil social, puxa o risco.">
          <Desvios rows={rows} onPick={onPick} />
        </Bloco>
        <Bloco titulo="Concentração da população em N4+" nota="Quantos municípios reúnem a exposição Alto, Crítico ou Extremo.">
          <Concentracao rows={rows} onPick={onPick} />
        </Bloco>
        <Bloco titulo="IRG por calha" nota="Faixa mínimo–máximo e média (ponto). Entre parênteses, o número de municípios.">
          <PorCalha rows={rows} />
        </Bloco>
        <Bloco titulo="Saúde × risco: pessoas com comorbidade" nota="Quem sofre mais com fumaça e ar ruim, onde estão as pessoas e qual o risco territorial do município.">
          <SaudeRisco rows={rows} onPick={onPick} />
        </Bloco>
        <QarAnalise rows={rows} onPick={onPick} />
      </div>
    </div>
  );
}
