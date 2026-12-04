import { analisarMunicipio } from "@/lib/air-analise";
import { AIR_RANGES_24H, nivel24h } from "@/lib/qar-faixas";
import type { AirQualityMunicipio, AirQualityPayload } from "@/lib/types";

export { AIR_RANGES_24H, nivel24h };

/** Só há visão de 24 h se algum sensor trouxe a média de 24 h (exige a chave do PurpleAir). */
export function temDados24h(p: AirQualityPayload | null | undefined): boolean {
  return Boolean(p?.sensors.some((s) => s.pm25Day != null));
}

/**
 * Versão do payload para a visão de 24 h: cada município mostra a média de 24 h dos sensores que operam
 * bem (e a faixa de 24 h), o mapa mostra a média de 24 h de cada sensor, e os totais da faixa são refeitos.
 * `sensors` de cada município fica intacto (as fichas continuam mostrando os dois tempos). Município sem
 * média de 24 h confiável fica sem leitura.
 */
export function aplicarVisao24h(p: AirQualityPayload): AirQualityPayload {
  const byId: Record<string, AirQualityMunicipio> = {};
  const byNome: Record<string, AirQualityMunicipio> = {};
  let comLeitura = 0;
  let atencao = 0;
  let ruim = 0;
  let pessima = 0;
  let pico: { nome: string; pm25: number } | null = null;

  for (const [id, rec] of Object.entries(p.byId)) {
    const media = analisarMunicipio(rec.sensors).media24h;
    const nivel = media == null ? null : nivel24h(media);
    const nova: AirQualityMunicipio = { ...rec, visao: "24h", pm25: media, level: nivel };
    byId[id] = nova;
    byNome[rec.nome] = nova;
    if (media == null || nivel == null) continue;
    comLeitura += 1;
    if (nivel !== "BOA") atencao += 1;
    if (nivel === "RUIM" || nivel === "MUITO_RUIM" || nivel === "PESSIMA") ruim += 1;
    if (nivel === "PESSIMA") pessima += 1;
    if (!pico || media > pico.pm25) pico = { nome: rec.nome, pm25: media };
  }

  return {
    ...p,
    visao: "24h",
    byId,
    byNome,
    sensors: p.sensors
      .filter((s) => s.pm25Day != null && s.qualidade !== "reprovado" && !s.anomalous)
      .map((s) => ({ ...s, pm25: s.pm25Day!, visao: "24h" as const })),
    coverage: { ...p.coverage, comLeitura, atencao, ruim, pessima, pico },
  };
}
