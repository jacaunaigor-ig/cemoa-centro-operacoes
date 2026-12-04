import { Cigarette } from "lucide-react";
import { analisarMunicipio } from "@/lib/air-analise";
import {
  baseEquivalencia,
  CITACAO_ATIVO,
  CITACAO_CARDIO,
  CITACAO_PASSIVO,
  equivalenciaCigarros,
  formatCigarros,
  RESSALVA_COMPLETA,
  RESSALVA_CURTA,
} from "@/lib/cigarros";
import type { AirQualityMunicipio } from "@/lib/types";

/**
 * Equivalência do PM2,5 em cigarros (comunicação de risco). `tv` é a versão grande e enxuta.
 * Só PM2,5: o painel não mede NO₂ nem O₃, e outros poluentes não têm fórmula na base.
 */
export function CigarrosCard({ air, tv = false }: { air: AirQualityMunicipio | null | undefined; tv?: boolean }) {
  // A média de 24 h usa só sensores que operam direito. Sem ela, projeta a leitura atual; se nenhum sensor
  // passa no teste de operação, não calcula (não vale usar leitura de sensor com falha).
  const analise = air ? analisarMunicipio(air.sensors) : null;
  const base =
    !air || !analise
      ? null
      : analise.media24h != null
        ? { valor: analise.media24h, media24h: true }
        : analise.base === "nenhuma"
          ? null
          : baseEquivalencia({ pm25: air.pm25, pm25Day: null });
  const eq = base ? equivalenciaCigarros(base.valor) : null;
  if (!base || !eq) return null;
  const fonteBase = base.media24h ? "média de 24 h" : "leitura atual (pior sensor) mantida por 24 h";

  if (tv) {
    return (
      <div className="rounded-xl border border-border bg-bg/40 p-3">
        <small className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.12em] text-text-mute uppercase">
          <Cigarette className="size-3.5" aria-hidden /> Equivalência em cigarros
        </small>
        <p className="mt-1 font-mono text-4xl leading-tight font-black tabular-nums text-text">
          {formatCigarros(eq.ativos)}
          <span className="ml-2 text-sm font-semibold text-text-mute">cigarros ativos/dia</span>
        </p>
        <p className="text-[13px] font-semibold text-text-dim">
          ou {formatCigarros(eq.passivos)} passivos/dia · {fonteBase}
        </p>
        <p className="mt-1 text-[11px] leading-snug text-text-mute">{RESSALVA_CURTA}</p>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-border bg-panel/60 p-2.5">
      <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-text-mute uppercase">
        <Cigarette className="size-3.5 text-risco-alto" aria-hidden /> Equivalência em cigarros
      </span>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        <div>
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Tabagismo ativo</small>
          <strong className="font-mono text-lg tabular-nums">{formatCigarros(eq.ativos)}</strong>
          <span className="ml-1 text-[10px] text-text-mute">cigarros/dia</span>
        </div>
        <div>
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">Tabagismo passivo</small>
          <strong className="font-mono text-lg tabular-nums">{formatCigarros(eq.passivos)}</strong>
          <span className="ml-1 text-[10px] text-text-mute">cigarros/dia</span>
        </div>
      </div>
      <p className="mt-1 text-[10px] leading-snug text-text-mute">
        Base: {eq.pm25.toLocaleString("pt-BR")} µg/m³, {fonteBase}. {RESSALVA_CURTA}
      </p>
      <details className="mt-1 text-[10px] leading-snug text-text-mute">
        <summary className="cursor-pointer font-semibold">Memória de cálculo e fontes</summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          <li>
            Ativo = PM2,5 ÷ 22 = {eq.pm25.toLocaleString("pt-BR")} ÷ 22 = <strong>{formatCigarros(eq.ativos)}</strong> ({CITACAO_ATIVO}: 22 µg/m³ em média de 24 h ≈ 1 cigarro/dia).
          </li>
          <li>
            Passivo = (PM2,5 ÷ 10) × 5,5 = ({eq.pm25.toLocaleString("pt-BR")} ÷ 10) × 5,5 = <strong>{formatCigarros(eq.passivos)}</strong> ({CITACAO_PASSIVO}: +10 µg/m³ ≈ 5,5 cigarros passivos/dia), tomando o aumento em relação ao ar limpo.
          </li>
          <li>Contexto cardiovascular: relação dose-resposta entre partículas finas e fumaça de tabaco em {CITACAO_CARDIO}.</li>
        </ul>
        <p className="mt-1">{RESSALVA_COMPLETA}</p>
      </details>
    </div>
  );
}
