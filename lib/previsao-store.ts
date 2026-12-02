/**
 * Guarda a última rodada CEMOA (ECMWF + ICON) fora do disco local, para a Vercel:
 * tabela `previsao_lotes` no Supabase, com cópia em memória como reserva.
 * Tabela (SQL): previsao_lotes(id, criado_em, ciclo, modelo, municipios_processados, origem, lote jsonb).
 */
import { nodeJsonRequest } from "@/lib/node-json-request";
import { supabaseKey, supabaseUrl } from "@/lib/supabase-ops";
import type { DiaPrevisto } from "@/lib/previsao-motor";

export type RodadaGuardada = {
  criadoEm: string;
  ciclo: string;
  modelo: string;
  municipiosProcessados: number;
  dias: DiaPrevisto[];
};

export const MODELO_RODADA = "ECMWF ENS/HRES + ICON (Consenso Combinado)";

let memoria: RodadaGuardada | null = null;

function cabecalho(extra: Record<string, string> = {}) {
  const key = supabaseKey();
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra };
}

export async function guardarRodada(
  rodada: Omit<RodadaGuardada, "criadoEm">,
  origem: string,
): Promise<{ persistida: boolean; aviso: string | null }> {
  memoria = { ...rodada, criadoEm: new Date().toISOString() };
  const url = supabaseUrl();
  if (!url || !supabaseKey()) {
    return { persistida: false, aviso: "Supabase não configurado: a rodada vale só nesta instância do servidor." };
  }
  try {
    const res = await nodeJsonRequest({
      url: `${url}/rest/v1/previsao_lotes`,
      method: "POST",
      headers: cabecalho({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        ciclo: rodada.ciclo,
        modelo: rodada.modelo,
        municipios_processados: rodada.municipiosProcessados,
        origem,
        lote: rodada.dias,
      }),
      timeoutMs: 30_000,
    });
    if (res.ok) return { persistida: true, aviso: null };
    const detalhe = String(res.json.message ?? res.json.hint ?? res.text).slice(0, 160);
    return { persistida: false, aviso: `Não consegui gravar a rodada no Supabase (${res.status}): ${detalhe}` };
  } catch (falha) {
    return { persistida: false, aviso: `Não consegui gravar a rodada no Supabase: ${falha instanceof Error ? falha.message : "erro"}` };
  }
}

export async function lerUltimaRodada(): Promise<RodadaGuardada | null> {
  const url = supabaseUrl();
  if (url && supabaseKey()) {
    try {
      const res = await nodeJsonRequest({
        url:
          `${url}/rest/v1/previsao_lotes?select=criado_em,ciclo,modelo,municipios_processados,lote` +
          `&municipios_processados=gt.0&order=criado_em.desc&limit=1`,
        headers: cabecalho(),
        timeoutMs: 20_000,
      });
      const linhas = (res.ok ? (res.json as unknown as Array<Record<string, unknown>>) : []) ?? [];
      const linha = Array.isArray(linhas) ? linhas[0] : null;
      if (linha && Array.isArray(linha.lote)) {
        return {
          criadoEm: String(linha.criado_em),
          ciclo: String(linha.ciclo ?? ""),
          modelo: String(linha.modelo ?? MODELO_RODADA),
          municipiosProcessados: Number(linha.municipios_processados ?? 0),
          dias: linha.lote as DiaPrevisto[],
        };
      }
    } catch {
      /* cai na cópia em memória */
    }
  }
  return memoria;
}
