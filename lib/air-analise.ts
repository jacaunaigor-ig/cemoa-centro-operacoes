import { AIR_LABELS, airLevelFromPm25, type AirLevel } from "@/lib/alert-types";
import { OMS_PM25_24H, faixaConama24h, nivel24h, type FaixaConama24h } from "@/lib/qar-faixas";
import type { QualidadeSensor } from "@/lib/sensor-qualidade";

export type SensorParaAnalise = {
  name: string;
  anomalous: boolean;
  pm25Day: number | null;
  pm25Week?: number | null;
  pm25Hour6?: number | null;
  qualidade?: QualidadeSensor;
  motivos?: string[];
  zona?: string | null;
  bairro?: string | null;
};

export type AnaliseMunicipio = {
  total: number;
  ok: number;
  atencao: number;
  reprovados: number;
  /** Quais sensores entram nas médias: os que operam bem; se não houver, os em atenção. */
  base: "ok" | "atencao" | "nenhuma";
  usados: number;
  media24h: number | null;
  mediana24h: number | null;
  pior24h: { name: string; valor: number } | null;
  media6h: number | null;
  mediaSemana: number | null;
  /** 6 h contra 24 h: sobe/cai mais de 20 %. */
  tendencia: "subindo" | "estavel" | "caindo" | null;
  /** Média de 24 h ÷ média da semana. */
  razaoSemana: number | null;
  xOms: number | null;
  faixa24h: FaixaConama24h | null;
};

const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const mediana = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
const validos = (xs: Array<number | null | undefined>) => xs.filter((x): x is number => x != null && Number.isFinite(x));

/** Sem a chave do PurpleAir o teste de qualidade não existe ("sem-dados"): nesse caso entram todos os não anômalos. */
function usaveis(s: SensorParaAnalise) {
  return !s.anomalous && s.qualidade !== "reprovado";
}

export function analisarMunicipio(sensores: SensorParaAnalise[]): AnaliseMunicipio {
  const nao = sensores.filter((s) => !s.anomalous);
  const reprovados = sensores.filter((s) => !usaveis(s)).length;
  const ok = nao.filter((s) => s.qualidade === "ok" || s.qualidade === "sem-dados" || s.qualidade == null);
  const atencao = nao.filter((s) => s.qualidade === "atencao");
  const usadosLista = ok.length ? ok : atencao;
  const base: AnaliseMunicipio["base"] = ok.length ? "ok" : atencao.length ? "atencao" : "nenhuma";

  const dias = validos(usadosLista.map((s) => s.pm25Day));
  const m24 = media(dias);
  const m6 = media(validos(usadosLista.map((s) => s.pm25Hour6)));
  const sem = media(validos(usadosLista.map((s) => s.pm25Week)));
  const pior = usadosLista
    .filter((s) => s.pm25Day != null)
    .reduce<{ name: string; valor: number } | null>(
      (acc, s) => (acc == null || s.pm25Day! > acc.valor ? { name: s.name, valor: s.pm25Day! } : acc),
      null,
    );
  let tendencia: AnaliseMunicipio["tendencia"] = null;
  if (m6 != null && m24 != null && m24 > 0) {
    const r = m6 / m24;
    tendencia = r > 1.2 ? "subindo" : r < 0.8 ? "caindo" : "estavel";
  }
  return {
    total: sensores.length,
    ok: ok.length,
    atencao: atencao.length,
    reprovados,
    base,
    usados: usadosLista.length,
    media24h: r1(m24),
    mediana24h: r1(mediana(dias)),
    pior24h: pior ? { name: pior.name, valor: pior.valor } : null,
    media6h: r1(m6),
    mediaSemana: r1(sem),
    tendencia,
    razaoSemana: m24 != null && sem != null && sem > 0 ? Math.round((m24 / sem) * 10) / 10 : null,
    xOms: m24 != null ? Math.round((m24 / OMS_PM25_24H) * 10) / 10 : null,
    faixa24h: m24 != null ? faixaConama24h(m24) : null,
  };
}

export type LinhaZona = {
  zona: string;
  sensores: number;
  media24h: number;
  pior: { name: string; valor: number; bairro: string | null };
  faixa: FaixaConama24h;
};

/** Manaus: média de 24 h por zona, só com sensores que operam bem. Zonas sem sensor não aparecem. */
export function analisarPorZona(sensores: SensorParaAnalise[]): LinhaZona[] {
  const grupos = new Map<string, SensorParaAnalise[]>();
  for (const s of sensores) {
    if (!usaveis(s) || s.pm25Day == null || !s.zona) continue;
    const g = grupos.get(s.zona) ?? [];
    g.push(s);
    grupos.set(s.zona, g);
  }
  return [...grupos]
    .map(([zona, lista]) => {
      const m = media(lista.map((s) => s.pm25Day!))!;
      const pior = lista.reduce((a, b) => (b.pm25Day! > a.pm25Day! ? b : a));
      return {
        zona,
        sensores: lista.length,
        media24h: Math.round(m * 10) / 10,
        pior: { name: pior.name, valor: pior.pm25Day!, bairro: pior.bairro ?? null },
        faixa: faixaConama24h(m),
      };
    })
    .sort((a, b) => b.media24h - a.media24h);
}

export type DuasClassificacoes = {
  /** Pior sensor agora (tempo real, faixas US AQI do painel). */
  agora: { valor: number; nivel: AirLevel; rotulo: string; sensor: string } | null;
  /** Média de 24 h dos sensores operantes (faixas de 24 h). */
  dia: { valor: number; nivel: AirLevel; rotulo: string; sensores: number } | null;
};

/** As duas leituras do município, independentes do modo escolhido no painel. */
export function duasClassificacoes(sensores: Array<SensorParaAnalise & { pm25: number }>): DuasClassificacoes {
  const validos = sensores.filter((s) => !s.anomalous);
  const pior = validos.reduce<(typeof validos)[number] | null>((a, s) => (a == null || s.pm25 > a.pm25 ? s : a), null);
  const a = analisarMunicipio(sensores);
  const agoraNivel = pior ? airLevelFromPm25(pior.pm25) : null;
  return {
    agora: pior && agoraNivel ? { valor: pior.pm25, nivel: agoraNivel, rotulo: AIR_LABELS[agoraNivel], sensor: pior.name } : null,
    dia: a.media24h != null ? { valor: a.media24h, nivel: nivel24h(a.media24h), rotulo: AIR_LABELS[nivel24h(a.media24h)], sensores: a.usados } : null,
  };
}
