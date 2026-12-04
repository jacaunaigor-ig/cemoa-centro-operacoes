import { History } from "lucide-react";
import { analisarMunicipio } from "@/lib/air-analise";
import { corFaixa24h, FAIXAS_24H, OMS_PM25_24H } from "@/lib/qar-faixas";
import { dataBr, percentilNoHistorico, qarHistoricoDo, tendenciaHistorica, type DiaQar } from "@/lib/qar-historico";
import type { AirQualityMunicipio } from "@/lib/types";

const fmt = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function Spark({ dias }: { dias: DiaQar[] }) {
  if (dias.length < 2) return null;
  const W = 300;
  const H = 56;
  const max = Math.max(OMS_PM25_24H * 1.5, ...dias.map((d) => d.m));
  const x = (i: number) => (i / (dias.length - 1)) * W;
  const y = (v: number) => H - (Math.min(v, max) / max) * (H - 4) - 2;
  const linha = dias.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.m).toFixed(1)}`).join(" ");
  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-14 w-full" role="img" aria-label="Média diária de MP2,5 no período">
      <line x1="0" x2={W} y1={y(OMS_PM25_24H)} y2={y(OMS_PM25_24H)} stroke="currentColor" strokeDasharray="3 3" className="text-text-mute" opacity="0.6" />
      <path d={`${linha} L${W},${H} L0,${H} Z`} fill="currentColor" className="text-focus" opacity="0.12" />
      <path d={linha} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-focus" />
      <text x="2" y="9" className="fill-current text-text-mute" style={{ fontSize: 8 }}>{Math.round(max)} µg/m³</text>
    </svg>
    <div className="flex justify-between text-[9px] text-text-mute">
      <span>{dataBr(dias[0]!.d).slice(0, 5)}</span>
      <span>data (dia/mês)</span>
      <span>{dataBr(dias[dias.length - 1]!.d).slice(0, 5)}</span>
    </div>
    </>
  );
}

/**
 * Histórico de MP2,5 da pasta QAr_24h para os municípios que têm série (médias diárias, sensores SEMA/UEA).
 * É um arquivo do período indicado, não um fluxo ao vivo.
 */
export function QarHistoricoCard({ codigo, air }: { codigo: string | null | undefined; air?: AirQualityMunicipio | null }) {
  const h = qarHistoricoDo(codigo);
  if (!h) return null;
  const e = h.estatisticas;
  const hoje = air ? analisarMunicipio(air.sensors).media24h : null;
  const pct = hoje != null ? percentilNoHistorico(h.diario, hoje) : null;
  const tend = tendenciaHistorica(e);
  const total = Object.values(e.porFaixa).reduce((a, b) => a + b, 0) || 1;
  const sensoresManaus = (h.porSensor ?? []).filter((s) => s.estatisticas);

  return (
    <div className="mt-3 rounded-lg border border-border bg-panel/60 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-text-mute uppercase">
          <History className="size-3.5 text-focus" aria-hidden /> Histórico de MP2,5 · médias diárias
        </span>
        <span className="rounded bg-hover px-1.5 py-0.5 text-[9px] font-bold uppercase text-text-mute">
          {dataBr(h.periodo.inicio)} a {dataBr(h.periodo.fim)} · {e.dias} dias
        </span>
      </div>

      <Spark dias={h.diario} />
      <p className="text-[9px] text-text-mute">Tracejado: limite diário da OMS ({OMS_PM25_24H} µg/m³).</p>

      <div className="mt-1.5 grid grid-cols-3 gap-2">
        <div>
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Média do período</small>
          <strong className="font-mono text-sm tabular-nums">{fmt(e.media)}</strong>
          <span className="block text-[10px] text-text-mute">mediana {fmt(e.mediana)}</span>
        </div>
        <div>
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Pior dia</small>
          <strong className="font-mono text-sm tabular-nums">{fmt(e.piorDia.valor)}</strong>
          <span className="block text-[10px] text-text-mute">{dataBr(e.piorDia.data)}</span>
        </div>
        <div>
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Acima da OMS</small>
          <strong className="font-mono text-sm tabular-nums">{e.diasAcimaOms} de {e.dias}</strong>
          <span className="block text-[10px] text-text-mute">{Math.round((e.diasAcimaOms / e.dias) * 100)}% dos dias</span>
        </div>
      </div>

      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-border" role="img" aria-label="Dias por faixa de qualidade do ar">
        {FAIXAS_24H.map((f) => {
          const n = e.porFaixa[f.nome] ?? 0;
          return n ? <span key={f.nome} style={{ width: `${(n / total) * 100}%`, background: f.cor }} title={`${f.nome}: ${n} dias`} /> : null;
        })}
      </div>
      <p className="mt-1 text-[10px] text-text-mute">
        {FAIXAS_24H.filter((f) => (e.porFaixa[f.nome] ?? 0) > 0).map((f) => `${f.nome} ${e.porFaixa[f.nome]}`).join(" · ")} dias.
      </p>

      {pct != null && hoje != null ? (
        <p className="mt-1.5 text-[11px] leading-snug text-text-dim">
          A média de 24 h de agora (<strong className="text-text">{fmt(hoje)}</strong> µg/m³) ficou acima de <strong className="text-text">{pct}%</strong> dos dias deste histórico.
        </p>
      ) : null}
      {tend ? (
        <p className="text-[11px] text-text-dim">
          Últimos 7 dias do período: {fmt(e.ultimos7)} contra {fmt(e.anteriores7)} nos 7 anteriores ({tend === "subindo" ? "▲ subindo" : tend === "caindo" ? "▼ caindo" : "● estável"}).
        </p>
      ) : null}

      {h.horario ? (
        <p className="text-[11px] text-text-dim">
          Pico horário: <strong className="text-text">{fmt(h.horario.picoHorario.valor)}</strong> µg/m³ em {dataBr(h.horario.picoHorario.quando)}, {h.horario.picoHorario.quando.slice(11, 16)}. Pior hora do dia em média: {(() => {
            const p = h.horario!.perfil24h;
            const v = Math.max(...p.map((x) => x ?? -1));
            return `${String(p.indexOf(v)).padStart(2, "0")}h (${fmt(v)})`;
          })()}.
        </p>
      ) : null}

      {h.mensal && h.mensal.length > 1 ? (
        <div className="mt-2">
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Média por mês · dias acima da OMS</small>
          <ul className="mt-1 grid grid-cols-3 gap-x-2 gap-y-1">
            {h.mensal.map((m) => (
              <li key={m.mes} className="text-[10px] text-text-mute">
                <span className="text-text">{MESES[Number(m.mes.slice(5, 7)) - 1]}/{m.mes.slice(2, 4)}</span>{" "}
                <span className="font-mono tabular-nums" style={{ color: corFaixa24h(m.media <= 15 ? "Boa" : m.media <= 50 ? "Moderada" : m.media <= 75 ? "Ruim" : m.media <= 125 ? "Muito Ruim" : "Péssima") }}>{fmt(m.media)}</span>{" "}
                · {m.diasAcimaOms}/{m.dias}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {sensoresManaus.length > 1 ? (
        <div className="mt-2">
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Por sensor e zona · mesma série</small>
          <ul className="mt-1 grid gap-0.5">
            {[...sensoresManaus]
              .sort((a, b) => (b.estatisticas?.media ?? 0) - (a.estatisticas?.media ?? 0))
              .map((s) => (
                <li key={s.sensor} className="flex items-baseline justify-between gap-2 text-[11px] text-text-dim">
                  <span className="min-w-0 break-words">
                    <strong className="text-text">{s.zona ?? "sem posição"}</strong>
                    {s.bairro ? ` · ${s.bairro}` : ""}
                    <span className="ml-1 text-[10px] text-text-mute">{s.sensor}{s.descartes ? ` · ${s.descartes} leituras defeituosas descartadas` : ""}</span>
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-text">{fmt(s.estatisticas?.media)} <span className="text-[10px] text-text-mute">({s.estatisticas?.diasAcimaOms} dias &gt; OMS)</span></span>
                </li>
              ))}
          </ul>
        </div>
      ) : null}

      <p className="mt-2 text-[10px] leading-snug text-text-mute">
        Fonte: pasta QAr_24h (sensores {h.sensores.join(", ")}). {h.resolucao === "horaria" ? "Média diária de leituras horárias, só dias com 20 h ou mais." : "Médias diárias."}
        {h.descartes ? ` ${h.descartes} leituras acima de 500 µg/m³ foram descartadas.` : ""} Arquivo do período indicado, não atualiza sozinho.
      </p>
    </div>
  );
}
