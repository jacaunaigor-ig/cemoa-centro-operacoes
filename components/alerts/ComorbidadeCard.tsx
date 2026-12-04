import { HeartPulse } from "lucide-react";
import { comorbidadeDo, CONDICOES_QAR, LACUNAS_QAR, type ComorbidadeMunicipio } from "@/lib/comorbidade";

const pct = (n: number) => `${n.toLocaleString("pt-BR")}%`;
const num = (n: number) => n.toLocaleString("pt-BR");

function Barra({ valor, max = 100, cor }: { valor: number; max?: number; cor: string }) {
  const w = Math.max(2, Math.min(100, (valor / max) * 100));
  return (
    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
      <span className="block h-full rounded-full" style={{ width: `${w}%`, background: cor }} />
    </span>
  );
}

function Selo({ c, tv }: { c: ComorbidadeMunicipio; tv?: boolean }) {
  return (
    <span
      className={`rounded px-1.5 py-0.5 font-bold uppercase ${tv ? "text-[11px]" : "text-[9px]"} ${c.baixaConfiabilidade ? "bg-risco-alto/20 text-risco-alto" : "bg-hover text-text-mute"}`}
      title="Confiabilidade da estimativa de prevalência no município"
    >
      Confiabilidade {c.confiabilidade.toLowerCase()}
    </span>
  );
}

/**
 * Comorbidades mais sensíveis ao ar ruim (IVS_QAr). Mostra também confiabilidade baixa, com aviso.
 * `tv` é a versão grande e enxuta para o modo TV.
 */
export function ComorbidadeCard({ codigo, tv = false }: { codigo: string | null | undefined; tv?: boolean }) {
  const c = comorbidadeDo(codigo);
  if (!c) return null;

  if (tv) {
    return (
      <div className="rounded-xl border border-border bg-bg/40 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <small className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.12em] text-text-mute uppercase">
            <HeartPulse className="size-3.5" aria-hidden /> Saúde · mais sensíveis ao ar ruim
          </small>
          <Selo c={c} tv />
        </div>
        {c.pessoas1Mais != null ? (
          <p className="mt-1 font-mono text-4xl leading-tight font-black tabular-nums text-text">
            {num(c.pessoas1Mais)}
            <span className="ml-2 text-sm font-semibold text-text-mute">pessoas com 1+ condição crônica</span>
          </p>
        ) : null}
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-border bg-bg/50 px-2 py-1.5">
            <span className="block text-[11px] font-bold tracking-wide text-text-mute uppercase">1+ condição</span>
            <span className="block font-mono text-2xl font-black tabular-nums">{pct(c.prev1MaisPct)}</span>
          </div>
          <div className="rounded-lg border border-border bg-bg/50 px-2 py-1.5">
            <span className="block text-[11px] font-bold tracking-wide text-text-mute uppercase">2+ condições</span>
            <span className="block font-mono text-2xl font-black tabular-nums">{pct(c.prev2MaisPct)}</span>
            {c.pessoas2Mais != null ? <span className="block text-[11px] text-text-mute">≈ {num(c.pessoas2Mais)}</span> : null}
          </div>
          <div className="rounded-lg border border-border bg-bg/50 px-2 py-1.5">
            <span className="block text-[11px] font-bold tracking-wide text-text-mute uppercase">IVS_QAr</span>
            <span className="block font-mono text-2xl font-black tabular-nums">{c.ivs.toLocaleString("pt-BR")}</span>
            <span className="block text-[11px] text-text-mute">{c.posicaoIvs}º de {c.totalMunicipios}</span>
          </div>
        </div>
        {c.baixaConfiabilidade ? (
          <p className="mt-1.5 text-[12px] font-semibold text-risco-alto">Confiabilidade baixa: usar como ordem de grandeza.</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-border bg-panel/60 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-text-mute uppercase">
          <HeartPulse className="size-3.5 text-risco-alto" aria-hidden /> Saúde · quem sofre mais com o ar ruim
        </span>
        <Selo c={c} />
      </div>

      {c.pessoas1Mais != null ? (
        <p className="mt-1.5 font-mono text-2xl leading-none font-black tabular-nums text-text">
          {num(c.pessoas1Mais)}
          <span className="ml-1.5 font-sans text-[11px] font-semibold text-text-mute">pessoas com 1+ condição crônica</span>
        </p>
      ) : null}

      <div className="mt-2 grid grid-cols-3 gap-2">
        <div>
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">1+ condição</small>
          <strong className="font-mono text-sm tabular-nums">{pct(c.prev1MaisPct)}</strong>
          <Barra valor={c.prev1MaisPct} max={60} cor="var(--risco-moderado, #eab308)" />
        </div>
        <div>
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">2+ condições</small>
          <strong className="font-mono text-sm tabular-nums">{pct(c.prev2MaisPct)}</strong>
          <Barra valor={c.prev2MaisPct} max={60} cor="var(--risco-alto, #f97316)" />
          {c.pessoas2Mais != null ? <span className="mt-0.5 block text-[10px] text-text-mute">≈ {num(c.pessoas2Mais)} pessoas</span> : null}
        </div>
        <div>
          <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">IVS_QAr</small>
          <strong className="font-mono text-sm tabular-nums">{c.ivs.toLocaleString("pt-BR")}/100</strong>
          <Barra valor={c.ivs} cor="var(--risco-severo, #ef4444)" />
          <span className="mt-0.5 block text-[10px] text-text-mute">{c.posicaoIvs}º de {c.totalMunicipios}</span>
        </div>
      </div>

      <p className="mt-2 text-[10px] leading-snug text-text-mute">
        {c.posicaoPessoas != null ? `${c.posicaoPessoas}º em número de pessoas no estado. ` : ""}
        FE_QAr {c.fe.toLocaleString("pt-BR")} no índice de risco.
        {c.baixaConfiabilidade ? " Confiabilidade baixa: use como ordem de grandeza." : ""}
      </p>
      <details className="mt-1 text-[10px] leading-snug text-text-mute">
        <summary className="cursor-pointer font-semibold">O que entra na conta</summary>
        <p className="mt-1">
          Inclui {CONDICOES_QAR.join(", ").toLowerCase()}. Fora da base: {LACUNAS_QAR.join(" e ").toLowerCase()}. Estimativa PNS 2019 × população, não é contagem de pacientes.
        </p>
      </details>
    </div>
  );
}
