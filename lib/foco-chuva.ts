import { linhasAcumuladoAlto, type AcumuladoLinha } from "@/lib/chuva-acumulada";
import type { RainfallPayload, RiskLevel } from "@/lib/types";

export const MANAUS_ID = "1302603";
export const MANAUS_CENTRO: [number, number] = [-3.1, -60.02];

export type FocoChuva = {
  id: string;
  nome: string;
  lat: number;
  lon: number;
  level: RiskLevel;
  mm1h: number | null;
  mm24h: number | null;
  /** IRG da metodologia (0-60), quando conhecido: mede o potencial de desastre do território. */
  irg: number | null;
  score: number;
};

type Alvo = { id: string; nome: string; lat: number; lon: number };

const PESO: Record<string, number> = { EXTREMO: 3, SEVERO: 2, ALTO: 1 };

/**
 * Municípios com chuva intensa agora, ordenados por prioridade operacional:
 * nível da chuva primeiro, depois o IRG (potencial de desastre) e a lâmina.
 * Manaus entra na frente de qualquer município de mesmo nível por concentrar a maior exposição.
 */
export function focosDeChuva(
  payload: RainfallPayload | null | undefined,
  alvos: Alvo[],
  irgPorId: Record<string, number> = {},
): FocoChuva[] {
  const linhas = linhasAcumuladoAlto(payload);
  if (!linhas.length) return [];
  const porId = new Map<string, AcumuladoLinha[]>();
  for (const linha of linhas) porId.set(linha.id, [...(porId.get(linha.id) ?? []), linha]);
  const focos: FocoChuva[] = [];
  for (const alvo of alvos) {
    const grupo = porId.get(alvo.id);
    if (!grupo) continue;
    const pior = grupo.reduce((a, b) => ((PESO[b.level] ?? 0) > (PESO[a.level] ?? 0) ? b : a));
    const rec = payload?.byId[alvo.id];
    const irg = irgPorId[alvo.id] ?? null;
    focos.push({
      ...alvo,
      level: pior.level,
      mm1h: rec?.mm1h ?? null,
      mm24h: rec?.mm24h ?? null,
      irg,
      score: (PESO[pior.level] ?? 0) * 100 + (irg ?? 0) + (alvo.id === MANAUS_ID ? 5 : 0),
    });
  }
  return focos.sort((a, b) => b.score - a.score || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function assinaturaFocos(focos: FocoChuva[]) {
  return focos.map((f) => `${f.id}:${f.level}`).sort().join("|");
}

/** Há foco novo (ou agravado) em relação à leitura anterior? */
export function focoMudou(anterior: FocoChuva[], atual: FocoChuva[]) {
  const antes = new Map(anterior.map((f) => [f.id, PESO[f.level] ?? 0]));
  return atual.some((f) => (PESO[f.level] ?? 0) > (antes.get(f.id) ?? 0));
}
