"use client";

import { Droplets, X } from "lucide-react";
import { CigarrosCard } from "@/components/alerts/CigarrosCard";
import { ComorbidadeCard } from "@/components/alerts/ComorbidadeCard";
import { AlertCountdown } from "@/components/alerts/AlertCountdown";
import { RiskBadge } from "@/components/shared/RiskBadge";
import { Button } from "@/components/ui/button";
import {
  AIR_COLORS,
  AIR_LABELS,
  airLevelFromPm25,
  classificationByline,
  type AlertType,
} from "@/lib/alert-types";
import { analisarMunicipio, analisarPorZona, duasClassificacoes } from "@/lib/air-analise";
import { corFaixa24h } from "@/lib/qar-faixas";
import { dataBr, qarHistoricoDo } from "@/lib/qar-historico";
import { formatUg } from "@/lib/air-quality-display";
import { formatHab } from "@/lib/demografia";
import { MASS_TIPO_LABEL, massRiskDo, pessoasRiscoDo } from "@/lib/mass-risk";
import { chartMarkMm, formatMmShort, rainBand, rainBandColor } from "@/lib/rainfall-display";
import type { AirQualityMunicipio, HydroStation, RainfallMunicipio } from "@/lib/types";
import { formatAmazonDateTime } from "@/lib/utils";

type Janela = { chave: "mm1h" | "mm6h" | "mm24h" | "mm72h"; rotulo: string; marca: "1h" | "6h" | "24h" | null };

/** Só as janelas de chuva que decidem cada risco. */
const JANELAS: Partial<Record<AlertType, Janela[]>> = {
  CHUVA: [
    { chave: "mm1h", rotulo: "1 h", marca: "1h" },
    { chave: "mm6h", rotulo: "6 h", marca: "6h" },
    { chave: "mm24h", rotulo: "24 h", marca: "24h" },
  ],
  ALAGAMENTO: [
    { chave: "mm1h", rotulo: "1 h", marca: "1h" },
    { chave: "mm6h", rotulo: "6 h", marca: "6h" },
    { chave: "mm24h", rotulo: "24 h", marca: "24h" },
  ],
  MOVIMENTO: [
    { chave: "mm6h", rotulo: "6 h", marca: "6h" },
    { chave: "mm24h", rotulo: "24 h", marca: "24h" },
    { chave: "mm72h", rotulo: "72 h", marca: null },
  ],
};

function Painel({ titulo, children, destaque }: { titulo: string; children: React.ReactNode; destaque?: boolean }) {
  return (
    <div className={destaque ? "rounded-xl border border-risco-alto/50 bg-risco-alto/8 p-3" : "rounded-xl border border-border bg-bg/40 p-3"}>
      <small className="block text-[11px] font-bold tracking-[0.12em] text-text-mute uppercase">{titulo}</small>
      {children}
    </div>
  );
}

/**
 * Card do município no modo TV: só o que decide o risco em foco (chuva contra o limiar, área de risco,
 * cota do rio ou qualidade do ar). Demografia, temperatura, previsão e histórico ficam fora para
 * ler à distância; o card completo continua no modo normal.
 */
export function FichaTvRisco({
  municipioId,
  nome,
  bacia,
  risco,
  fonte,
  classifiedBy,
  expiresAt,
  hydro,
  rain,
  air,
  productLabel,
  tipo,
  headline,
  riscos,
  onClose,
}: {
  municipioId?: string;
  nome: string;
  bacia: string;
  risco: string;
  fonte: "admin" | "monitor";
  classifiedBy?: string | null;
  expiresAt?: number | null;
  hydro: HydroStation | null;
  rain?: RainfallMunicipio | null;
  air?: AirQualityMunicipio | null;
  productLabel: string;
  tipo?: AlertType;
  headline: string;
  riscos: string[];
  onClose: () => void;
}) {
  const janelas = tipo ? JANELAS[tipo] : undefined;
  const mostraArea = tipo === "MOVIMENTO" || tipo === "EROSAO";
  const mostraCota = (tipo === "ALAGAMENTO" || tipo === "EROSAO") && hydro;
  const massa = mostraArea ? massRiskDo(municipioId) : null;
  const pessoas = mostraArea && municipioId ? pessoasRiscoDo(municipioId) : null;
  const nivelAr = air?.pm25 != null ? (air.level ?? airLevelFromPm25(air.pm25)) : null;

  return (
    <section className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border border-border bg-panel p-3 shadow-[var(--shadow-card)] backdrop-blur-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[0.12em] text-text-mute uppercase">{productLabel}</p>
          <h3 className="text-xl leading-tight font-black tracking-tight break-words">{nome}</h3>
          <p className="text-sm text-text-mute break-words">{bacia}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar detalhe">
          <X />
        </Button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <RiskBadge level={risco} showAction strong />
        <span className="text-xs text-text-mute">{classificationByline(fonte, classifiedBy)}</span>
        <AlertCountdown variant="row" expiresAt={expiresAt} label="Cronômetro do alerta" />
      </div>

      <p className="mt-2 rounded-xl border border-border bg-bg/40 px-3 py-2 text-[15px] leading-snug font-semibold text-text">
        {headline}
      </p>
      {riscos.length ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {riscos.map((item) => (
            <li key={item} className="rounded-full border border-border bg-hover px-2.5 py-0.5 text-[12px] font-bold text-text">
              {item}
            </li>
          ))}
        </ul>
      ) : null}

      {janelas ? (
        <div className="mt-3">
          <Painel titulo={`Chuva observada · mm${rain && rain.estacoes.length ? ` · ${rain.estacoes.length} est.` : ""}`}>
            {rain ? (
              <>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {janelas.map((janela) => {
                    const mm = rain[janela.chave];
                    const limiar = janela.marca ? chartMarkMm(tipo, janela.marca) : null;
                    const estourou = limiar != null && mm != null && mm >= limiar;
                    return (
                      <div
                        key={janela.chave}
                        className="rounded-lg border bg-bg/50 px-2 py-2 text-center"
                        style={{ borderColor: estourou ? "var(--risco-severo, #ef4444)" : "var(--border)" }}
                      >
                        <span className="block text-[11px] font-bold tracking-wide text-text-mute uppercase">{janela.rotulo}</span>
                        <span
                          className="block font-mono text-3xl leading-tight font-black tabular-nums"
                          style={{ color: rainBandColor(rainBand(mm)) }}
                        >
                          {formatMmShort(mm)}
                        </span>
                        <span className="block text-[11px] text-text-mute">
                          {limiar != null ? `${estourou ? "acima do" : "limiar"} ${limiar} mm` : "\u00a0"}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {rain.observedAt ? (
                  <p className="mt-1.5 text-[11px] text-text-mute">Leitura de {formatAmazonDateTime(rain.observedAt)}</p>
                ) : null}
              </>
            ) : (
              <p className="mt-1 text-sm font-semibold text-text-mute">Sem pluviômetro neste município.</p>
            )}
          </Painel>
        </div>
      ) : null}

      {massa ? (
        <div className="mt-3">
          <Painel titulo={tipo === "EROSAO" ? "Área de risco · erosão e movimento de massa" : "Área de risco · movimento de massa"} destaque={massa.setores > 0}>
            {massa.setores > 0 ? (
              <>
                <p className="mt-1 text-[15px] font-bold text-text">
                  {massa.setores} setor{massa.setores === 1 ? "" : "es"} mapeados · susceptibilidade {massa.susceptibilidade}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {massa.tipos.map((item) => (
                    <span key={item} className="rounded-full border border-border bg-hover px-2.5 py-0.5 text-[12px] font-bold text-text">
                      {MASS_TIPO_LABEL[item]}
                    </span>
                  ))}
                </div>
                {typeof pessoas === "number" ? (
                  <p className="mt-2 font-mono text-2xl font-black tabular-nums text-text">
                    {formatHab(pessoas)}
                    <span className="ml-1.5 text-sm font-semibold text-text-mute">pessoas em área de risco</span>
                  </p>
                ) : null}
              </>
            ) : (
              <p className="mt-1 text-sm font-semibold text-text-mute">Sem área mapeada neste recorte.</p>
            )}
          </Painel>
        </div>
      ) : null}

      {mostraCota ? (
        <div className="mt-3">
          <Painel titulo={`Cota do rio${hydro.rio ? ` · ${hydro.rio}` : ""}`}>
            <p className="mt-1 flex items-center gap-2 font-mono text-2xl font-black tabular-nums text-text">
              <Droplets className="size-5 text-focus" aria-hidden />
              {hydro.semLeitura || hydro.cota == null ? "sem leitura" : `${hydro.cota.toFixed(2)} m`}
            </p>
          </Painel>
        </div>
      ) : null}

      {tipo === "INCENDIO" ? (
        <div className="mt-3">
          <Painel titulo={air?.visao === "24h" ? "Qualidade do ar · média de 24 h" : "Qualidade do ar · MP2,5"}>
            {air && air.pm25 != null && nivelAr ? (
              <>
                <p className="mt-1 font-mono text-4xl leading-tight font-black tabular-nums" style={{ color: AIR_COLORS[nivelAr] }}>
                  {formatUg(air.pm25)}
                </p>
                <p className="text-[15px] font-bold text-text">
                  {AIR_LABELS[nivelAr]} · {air.sensors.length} sensor{air.sensors.length === 1 ? "" : "es"}
                </p>
                {air.observedAt ? (
                  <p className="mt-1 text-[11px] text-text-mute">Leitura de {formatAmazonDateTime(air.observedAt)}</p>
                ) : null}
              </>
            ) : (
              <p className="mt-1 text-sm font-semibold text-text-mute">Sem monitor de qualidade do ar neste município.</p>
            )}
          </Painel>
        </div>
      ) : null}

      {tipo === "INCENDIO" && air && air.sensors.length ? (
        <div className="mt-3">
          <Painel titulo="Análise de 24 h · sensores operantes">
            {(() => {
              const a = analisarMunicipio(air.sensors);
              const duas = duasClassificacoes(air.sensors);
              const hist = qarHistoricoDo(municipioId);
              const zonas = air.id === "1302603" ? analisarPorZona(air.sensors) : [];
              if (a.media24h == null) {
                return <p className="mt-1 text-sm font-semibold text-text-mute">{air.nota24h ?? "Sem sensor operante com média de 24 h."}</p>;
              }
              return (
                <>
                  <p className="mt-1 font-mono text-4xl leading-tight font-black tabular-nums" style={{ color: a.faixa24h ? corFaixa24h(a.faixa24h) : undefined }}>
                    {a.media24h.toLocaleString("pt-BR")}
                    <span className="ml-2 text-sm font-semibold text-text-mute">µg/m³ · {a.faixa24h}</span>
                  </p>
                  {duas.agora && duas.dia ? (
                    <p className="mt-1 text-[13px] font-bold text-text">
                      Agora {duas.agora.rotulo} ({duas.agora.valor.toLocaleString("pt-BR")}) · 24 h {duas.dia.rotulo} ({duas.dia.valor.toLocaleString("pt-BR")})
                    </p>
                  ) : null}
                  <p className="text-[13px] font-semibold text-text-dim">
                    {a.xOms != null ? `${a.xOms.toLocaleString("pt-BR")}× o limite da OMS · ` : ""}
                    {a.usados} de {a.total} sensores
                    {a.tendencia ? ` · ${a.tendencia === "subindo" ? "▲ subindo" : a.tendencia === "caindo" ? "▼ caindo" : "● estável"} nas últimas 6 h` : ""}
                  </p>
                  {zonas.length > 1 ? (
                    <p className="mt-1 text-[12px] text-text-dim">
                      {zonas.map((z) => `${z.zona} ${z.media24h.toLocaleString("pt-BR")}`).join(" · ")}
                    </p>
                  ) : null}
                  {hist ? (
                    <p className="mt-1 text-[11px] text-text-mute">
                      Histórico {dataBr(hist.periodo.inicio)} a {dataBr(hist.periodo.fim)}: {hist.estatisticas.diasAcimaOms} de {hist.estatisticas.dias} dias acima da OMS, média {hist.estatisticas.media.toLocaleString("pt-BR")}.
                    </p>
                  ) : null}
                  {a.reprovados > 0 ? <p className="mt-1 text-[11px] font-semibold text-risco-moderado">{a.reprovados} sensor(es) fora da análise por falha.</p> : null}
                </>
              );
            })()}
          </Painel>
        </div>
      ) : null}

      {tipo === "INCENDIO" && air ? (
        <div className="mt-3">
          <CigarrosCard air={air} tv />
        </div>
      ) : null}

      {tipo === "INCENDIO" && municipioId ? (
        <div className="mt-3">
          <ComorbidadeCard codigo={municipioId} tv />
        </div>
      ) : null}
    </section>
  );
}
