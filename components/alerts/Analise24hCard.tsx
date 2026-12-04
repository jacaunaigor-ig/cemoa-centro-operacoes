import { Activity, TriangleAlert } from "lucide-react";
import { analisarMunicipio, analisarPorZona, duasClassificacoes } from "@/lib/air-analise";
import { AIR_COLORS } from "@/lib/alert-types";
import { corFaixa24h, OMS_PM25_24H } from "@/lib/qar-faixas";
import { ROTULO_QUALIDADE } from "@/lib/sensor-qualidade";
import type { AirQualityMunicipio } from "@/lib/types";

const fmt = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const SETA = { subindo: "▲ subindo", estavel: "● estável", caindo: "▼ caindo" } as const;
const COR_STATUS = { ok: "text-emerald-500", atencao: "text-risco-moderado", reprovado: "text-risco-severo", "sem-dados": "text-text-mute" } as const;

/** O pior sensor de agora (que define a faixa do município) está fora da análise? Vale um aviso. */
function classificacaoDependeDeSensorRuim(air: AirQualityMunicipio) {
  const validos = air.sensors.filter((s) => !s.anomalous);
  if (!validos.length) return null;
  const pior = validos.reduce((a, b) => (b.pm25 > a.pm25 ? b : a));
  return pior.qualidade === "reprovado" ? pior : null;
}

/**
 * Análise de 24 h do município com os sensores que operam direito (canais A/B, confiança, idade).
 * Não muda a classificação do município: ela segue o pior sensor agora.
 */
export function Analise24hCard({ air }: { air: AirQualityMunicipio | null | undefined }) {
  if (!air || !air.sensors.length) return null;
  const a = analisarMunicipio(air.sensors);
  const zonas = air.id === "1302603" ? analisarPorZona(air.sensors) : [];
  const dependente = classificacaoDependeDeSensorRuim(air);
  const cor = a.faixa24h ? corFaixa24h(a.faixa24h) : undefined;
  const duas = duasClassificacoes(air.sensors);

  return (
    <div className="mt-3 rounded-lg border border-border bg-panel/60 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-text-mute uppercase">
          <Activity className="size-3.5 text-focus" aria-hidden /> Análise de 24 h · sensores operantes
        </span>
        <span className="rounded bg-hover px-1.5 py-0.5 text-[9px] font-bold uppercase text-text-mute" title="Sensores que entram nas médias, do total no município">
          {a.usados} de {a.total} {a.total === 1 ? "sensor" : "sensores"}
        </span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <div className="rounded-md border border-border bg-bg/40 px-2 py-1.5">
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Agora · pior sensor</small>
          {duas.agora ? (
            <>
              <strong className="text-sm" style={{ color: AIR_COLORS[duas.agora.nivel] }}>{duas.agora.rotulo}</strong>
              <span className="block font-mono text-[11px] tabular-nums text-text-dim">{fmt(duas.agora.valor)} µg/m³</span>
            </>
          ) : (
            <span className="text-[11px] text-text-mute">sem leitura</span>
          )}
        </div>
        <div className="rounded-md border border-border bg-bg/40 px-2 py-1.5">
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">24 h · média operantes</small>
          {duas.dia ? (
            <>
              <strong className="text-sm" style={{ color: AIR_COLORS[duas.dia.nivel] }}>{duas.dia.rotulo}</strong>
              <span className="block font-mono text-[11px] tabular-nums text-text-dim">{fmt(duas.dia.valor)} µg/m³</span>
            </>
          ) : (
            <span className="text-[11px] leading-snug text-text-mute">{air.nota24h ?? "indisponível"}</span>
          )}
        </div>
      </div>

      {a.media24h == null ? (
        <p className="mt-1.5 text-[11px] leading-snug text-text-mute">
          {a.base === "nenhuma"
            ? "Nenhum sensor deste município passa no teste de operação, então não há média de 24 h confiável."
            : "Sem média de 24 h disponível para os sensores deste município."}
        </p>
      ) : (
        <>
          <p className="mt-1.5 font-mono text-2xl leading-none font-black tabular-nums" style={{ color: cor }}>
            {fmt(a.media24h)}
            <span className="ml-1 font-sans text-[11px] font-semibold text-text-mute">µg/m³ · média de 24 h · {a.faixa24h}</span>
          </p>
          <p className="mt-1 text-[11px] text-text-dim">
            {a.xOms != null ? `${fmt(a.xOms)}× o limite diário da OMS (${OMS_PM25_24H} µg/m³)` : null}
            {a.base === "atencao" ? " · só sensores em atenção" : ""}
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <div>
              <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Pior sensor 24 h</small>
              <strong className="font-mono text-sm tabular-nums">{fmt(a.pior24h?.valor)}</strong>
              {a.pior24h && a.total > 1 ? <span className="block truncate text-[10px] text-text-mute" title={a.pior24h.name}>{a.pior24h.name}</span> : null}
            </div>
            <div>
              <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Últimas 6 h</small>
              <strong className="font-mono text-sm tabular-nums">{fmt(a.media6h)}</strong>
              {a.tendencia ? <span className="block text-[10px] text-text-mute">{SETA[a.tendencia]}</span> : null}
            </div>
            <div>
              <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">1 semana</small>
              <strong className="font-mono text-sm tabular-nums">{fmt(a.mediaSemana)}</strong>
              {a.razaoSemana != null ? <span className="block text-[10px] text-text-mute">24 h = {fmt(a.razaoSemana)}× a semana</span> : null}
            </div>
          </div>
        </>
      )}

      {a.reprovados > 0 || dependente ? (
        <p className="mt-2 flex items-start gap-1.5 rounded-md border border-risco-moderado/40 bg-risco-moderado/10 px-2 py-1 text-[10px] leading-snug text-text-dim">
          <TriangleAlert className="mt-px size-3 shrink-0 text-risco-moderado" aria-hidden />
          <span>
            {a.reprovados} {a.reprovados === 1 ? "sensor fora" : "sensores fora"} da análise por falha de operação.
            {dependente
              ? ` A faixa atual do município (pior sensor agora) vem de ${dependente.name}, que está fora da análise: ${dependente.motivos?.[0] ?? "falha de operação"}. Conferir antes de agir.`
              : ""}
          </span>
        </p>
      ) : null}

      {zonas.length > 1 ? (
        <div className="mt-2">
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Manaus por zona · média de 24 h</small>
          <ul className="mt-1 grid gap-1">
            {zonas.map((z) => (
              <li key={z.zona} className="text-[11px] text-text-dim">
                <span className="flex items-baseline justify-between gap-2">
                  <span>
                    <strong className="text-text">{z.zona}</strong>
                    <span className="ml-1 text-[10px] text-text-mute">{z.sensores} {z.sensores === 1 ? "sensor" : "sensores"} · maior em {z.pior.bairro ?? z.pior.name}</span>
                  </span>
                  <span className="font-mono tabular-nums text-text">{fmt(z.media24h)}</span>
                </span>
                <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
                  <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (z.media24h / Math.max(60, zonas[0]!.media24h)) * 100)}%`, background: corFaixa24h(z.faixa) }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <details className="mt-2 text-[10px] leading-snug text-text-mute">
        <summary className="cursor-pointer font-semibold">Sensores e teste de operação</summary>
        <ul className="mt-1 grid gap-0.5">
          {[...air.sensors]
            .sort((x, y) => (y.pm25Day ?? -1) - (x.pm25Day ?? -1))
            .map((s) => (
              <li key={s.sensorIndex || s.name} className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 break-words">
                  <span className={COR_STATUS[s.qualidade ?? "sem-dados"]}>●</span> {s.name}
                  {s.bairro ? ` · ${s.bairro}` : ""}
                  {s.motivos?.length ? <span className="block text-[9px]">{s.motivos.join("; ")}</span> : null}
                </span>
                <span className="shrink-0 text-right">
                  <span className="font-mono text-text">{fmt(s.pm25Day)}</span>
                  <span className="block text-[9px]">{ROTULO_QUALIDADE[s.qualidade ?? "sem-dados"]}</span>
                </span>
              </li>
            ))}
        </ul>
        <p className="mt-1">
          Teste: canais A e B ativos, sem rebaixamento do PurpleAir, confiança de 70 ou mais, leitura de até 2 h e A/B sem discordância grande (≥ 5 µg/m³ e ≥ 61 %, critério Barkjohn/EPA). Faixas de 24 h do informe de referência (CONAMA 2024); a faixa do tempo real continua a do pior sensor agora.
        </p>
      </details>
    </div>
  );
}
