import type { PrevisaoPonto } from "@/lib/open-meteo";
import type { RainfallMunicipio } from "@/lib/types";

export type NorteNivel =
  | "confirmada"
  | "parcial"
  | "ensemble"
  | "sem_chuva"
  | "seco"
  | "sem_estacao"
  | "rodada_anterior";

export function dataManaus(now = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Manaus",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

export function vistaDoDia(ponto: PrevisaoPonto, offset: number): PrevisaoPonto {
  const dia = ponto.dias?.[offset];
  if (!dia) return ponto;
  return {
    ...ponto,
    precip24hMm: dia.chuvaP50,
    chuvaP90: dia.chuvaP90,
    prob24h: dia.prob,
    prob6h: null,
    precip6hMm: null,
    tempC: dia.tempMax,
    tempMaxC: dia.tempMax,
    tempMinC: dia.tempMin,
    categoria: dia.categoria,
    periodo: dia.periodo,
    consenso: dia.consenso,
    consensoNivel: dia.consensoNivel,
  };
}

export function norteDe(
  ponto: PrevisaoPonto,
  chuva: RainfallMunicipio | null | undefined,
  dia: string | null,
  now = Date.now(),
): { nivel: NorteNivel; texto: string } {
  const obs = chuva?.mm24h ?? chuva?.mm6h ?? 0;
  const p50 = ponto.precip24hMm ?? 0;
  const prob = ponto.prob24h ?? 0;
  const consenso = ponto.consensoNivel ?? 0;
  if (!dia || dia !== dataManaus(now)) {
    if (consenso >= 2 && prob >= 70) {
      return {
        nivel: "ensemble",
        texto: `Os cenários do modelo concordam: ${prob}% de chance de chuva. O pluviômetro de hoje ainda não mede esse dia.`,
      };
    }
    return {
      nivel: "rodada_anterior",
      texto: "Esse dia ainda não chegou. A chuva medida no pluviômetro vale só para hoje.",
    };
  }
  if (!chuva || chuva.estacoes.length === 0) {
    return {
      nivel: "sem_estacao",
      texto: "Não há pluviômetro neste município. A leitura fica só na previsão.",
    };
  }
  if (p50 >= 10 && obs >= 5) {
    return {
      nivel: "confirmada",
      texto: `Já caíram ${obs.toLocaleString("pt-BR")} mm nas últimas 24 h, em linha com os ${p50.toLocaleString("pt-BR")} mm mais prováveis.`,
    };
  }
  if (p50 >= 5 && obs >= 1) {
    return {
      nivel: "parcial",
      texto: `O pluviômetro já marcou ${obs.toLocaleString("pt-BR")} mm. O dia ainda pode chegar perto de ${p50.toLocaleString("pt-BR")} mm.`,
    };
  }
  if (p50 < 2 && obs < 0.5) {
    return {
      nivel: "seco",
      texto: "Modelo e pluviômetro apontam pouca chuva neste dia.",
    };
  }
  if (p50 >= 10 && obs < 0.2) {
    return {
      nivel: "sem_chuva",
      texto: "A previsão espera chuva, mas o pluviômetro ainda está seco.",
    };
  }
  if (consenso >= 2 && prob >= 70) {
    return {
      nivel: "ensemble",
      texto: `Os cenários concordam, com ${prob}% de chance. A chuva ainda não apareceu no pluviômetro.`,
    };
  }
  return {
    nivel: "seco",
    texto: "Ainda sem um sinal claro entre a previsão e o pluviômetro.",
  };
}

export function nortePrioritario(nivel: NorteNivel) {
  return nivel === "confirmada" || nivel === "parcial" || nivel === "ensemble";
}
