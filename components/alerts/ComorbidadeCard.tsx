import { comorbidadeDo, CONDICOES_QAR, LACUNAS_QAR } from "@/lib/comorbidade";

/** Comorbidades mais sensíveis ao ar ruim (IVS_QAr). Mostra também confiabilidade baixa, com aviso. */
export function ComorbidadeCard({ codigo }: { codigo: string | null | undefined }) {
  const comorb = comorbidadeDo(codigo);
  if (!comorb) return null;
  return (
    <div className="mt-3 rounded-md border border-border bg-panel/60 px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold tracking-wide text-text-mute uppercase">
              Saúde · quem sofre mais com o ar ruim
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${comorb.baixaConfiabilidade ? "bg-risco-alto/20 text-risco-alto" : "bg-hover text-text-mute"}`}
              title="Confiabilidade da estimativa de prevalência no município"
            >
              Confiabilidade {comorb.confiabilidade.toLowerCase()}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center">
            <div>
              <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">1+ condição</small>
              <strong className="font-mono text-sm tabular-nums">{comorb.prev1MaisPct.toLocaleString("pt-BR")}%</strong>
              {comorb.pessoas1Mais != null ? (
                <span className="block text-[10px] text-text-mute">≈ {comorb.pessoas1Mais.toLocaleString("pt-BR")} pessoas</span>
              ) : null}
            </div>
            <div>
              <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">2+ condições</small>
              <strong className="font-mono text-sm tabular-nums">{comorb.prev2MaisPct.toLocaleString("pt-BR")}%</strong>
              {comorb.pessoas2Mais != null ? (
                <span className="block text-[10px] text-text-mute">≈ {comorb.pessoas2Mais.toLocaleString("pt-BR")} pessoas</span>
              ) : null}
            </div>
            <div>
              <small className="block text-[9px] font-bold tracking-wide text-text-mute uppercase">IVS_QAr</small>
              <strong className="font-mono text-sm tabular-nums">{comorb.ivs.toLocaleString("pt-BR")}/100</strong>
              <span className="block text-[10px] text-text-mute">FE_QAr {comorb.fe.toLocaleString("pt-BR")}</span>
            </div>
          </div>
          <p className="mt-1.5 text-[10px] leading-snug text-text-mute">
            {comorb.baixaConfiabilidade ? "Confiabilidade baixa: use como ordem de grandeza. " : ""}
            Inclui {CONDICOES_QAR.join(", ").toLowerCase()}. Fora da base: {LACUNAS_QAR.join(" e ").toLowerCase()}. Estimativa PNS 2019 × população, não é contagem de pacientes.
          </p>
        </div>
  );
}
