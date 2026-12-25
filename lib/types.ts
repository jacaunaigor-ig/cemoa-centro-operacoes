import type { AlertStain } from "@/lib/stains";

export const RISK_LEVELS = [
  "BAIXO",
  "MODERADO",
  "ALTO",
  "SEVERO",
  "EXTREMO",
] as const;

export type RiskLevel = (typeof RISK_LEVELS)[number];

export type TimeWindow = "1h" | "6h" | "hoje" | "24h";

export type AlertProductId = "CHUVA" | "ALAGAMENTO" | "MOVIMENTO" | "EROSAO" | "INCENDIO";

export type AirLevel = "BOA" | "MODERADO" | "RUIM" | "MUITO_RUIM" | "PESSIMA";

export type AlertLevel = RiskLevel | AirLevel;

export type Trend = "subida" | "descida" | "estavel";

export type Municipality = {
  id: string;
  nome: string;
  codigoIbge: string;
  areaKm2: number;
  lon: number;
  lat: number;
  bacia: string;
  rio: string;
  riscoChuvaBase: RiskLevel;
  cotaAtencao: number;
  cotaAlerta: number;
  cotaEmergencia: number;
  cotaExtrema: number;
  semLeituraBase: boolean;
  estacao: string;
};

export type RainAlert = {
  id: string;
  municipioId: string;
  municipio: string;
  bacia: string;
  risco: AlertLevel;
  issuedAt: number;
  expiresAt: number | null;
  updatedAt: number;
  previousRisco: AlertLevel;
  agravado: boolean;
  novo: boolean;
  tipo: AlertProductId;
  resumo: string;
};

export type AlertsPayload = {
  generatedAt: number;
  /** O servidor lê as classificações do banco, então uma remoção vista aqui é real. */
  persistente?: boolean;
  source: string;
  cache: "HIT" | "MISS";
  tipo: AlertProductId;
  stats: {
    ativos: number;
    municipiosEmAlerta: number;
    maiorRisco: AlertLevel;
    agravamentos: number;
    novos: number;
  };
  alerts: RainAlert[];
  municipios: Array<{
    id: string;
    nome: string;
    bacia: string;
    lon: number;
    lat: number;
    risco: AlertLevel;
    issuedAt: number | null;
    expiresAt: number | null;
    fonte: "admin" | "monitor";
    classifiedBy?: string | null;
    classifiedAt?: number | null;
  }>;
  stains: AlertStain[];
};

export type HydroMode = "vazante" | "enchente";

export type HydroStatus = "NORMAL" | "MODERADO" | "ALTO" | "SEVERO";

export type HydroStatusFilter = "Todos" | HydroStatus | "SL" | "COM_LEITURA";

export type HydroTendencia = "SUBINDO" | "BAIXANDO" | "PARADO" | "VAZANTE" | "SL";

export type HydroLimites = {
  alto: number | null;
  moderado: number | null;
};

export type HydroChange = {
  municipio: string;
  modo: HydroMode;
  de: string | null;
  para: HydroStatus | "NORMAL";
  nota?: string;
};

export type HydroRiver = {
  id: string;
  nome: string;
  cor: string;
  velocidade: number;
  municipios: string[];
};

export type HydroExtremo = {
  data: string | null;
  cota: number;
};

export type HydroStation = {
  id: string;
  municipio: string;
  municipioBoletim: string;
  calha: string;
  bacia: string;
  rio: string;
  lat: number;
  lon: number;
  estacao: string;
  fonte: string;
  cota: number | null;
  variacao: number | null;
  cotas: Array<number | null>;
  dias: string[];
  referencia?: string;
  tendencia: HydroTendencia;
  statusVazante: HydroStatus;
  statusEnchente: HydroStatus;
  limitesVazante: HydroLimites;
  limitesEnchente: HydroLimites;
  semLeitura: boolean;
  semEstacao: boolean;
  editadoPorOperador?: boolean;
  /** Sob situação de emergência por estiagem. É outra coisa que o risco (Baixo a Severo): `decreto` diz se o decreto já foi reconhecido no cadastro. */
  emergenciaEstiagem?: { decreto: boolean; municipal: boolean } | null;
  cotaFonte?: "snapshot" | "ANA" | "fabric" | "operador";
  cotaLidaEm?: number | null;
  cotaAnaLidaEm?: number | null;
  cotaFabricLidaEm?: number | null;
  maximaHistorica?: HydroExtremo | null;
  minimaHistorica?: HydroExtremo | null;
};

export type HydrologyPayload = {
  generatedAt: number;
  source: string;
  cache: "HIT" | "MISS";
  referencia: string;
  dias: string[];
  calhas: string[];
  mudancas24h: HydroChange[];
  rios: HydroRiver[];
  stations: HydroStation[];
  ana?: {
    automaticas: number;
    atualizadas: number;
    pending: boolean;
    fetchedAt: number | null;
  };
};

export type FrontLog = {
  id: string;
  at: number;
  level: "error" | "warn" | "info";
  message: string;
  context?: string;
};

export type RainFilter = "TODOS" | "COM_LEITURA" | "COM_CHUVA" | "INTENSO";

export type RainBand = "sem_leitura" | "sem_chuva" | "fraca" | "moderada" | "forte" | "intensa";

export type RainfallStation = {
  id: string;
  nome: string;
  uf: string;
  mm1h: number | null;
  mm6h: number | null;
  mm24h: number | null;
  mm72h: number | null;
  mm96h: number | null;
  ultimoMm: number | null;
  observedAt: number | null;
};

export type RainfallWindows = {
  mm1h: number | null;
  mm6h: number | null;
  mm24h: number | null;
  mm72h: number | null;
  mm96h: number | null;
};

export type RainfallMunicipio = RainfallWindows & {
  id: string;
  nome: string;
  codigoIbge: string;
  bacia: string;
  ultimoMm: number | null;
  observedAt: number | null;
  estacoes: RainfallStation[];
};

export type RainfallPico = { nome: string; mm: number };

export type RainfallPayload = {
  generatedAt: number;
  source: string;
  cache: "HIT" | "MISS";
  error: string | null;
  coverage: {
    municipiosCemoa: number;
    comEstacao: number;
    comLeitura: number;
    comAcumulado24h: number;
    comChuva: number;
    intenso1h: number;
    estacoes: number;
    semEstacao: string[];
    picos: {
      mm1h: RainfallPico | null;
      mm6h: RainfallPico | null;
      mm24h: RainfallPico | null;
      mm72h: RainfallPico | null;
    };
  };
  maior: (RainfallWindows & { nome: string }) | null;
  byId: Record<string, RainfallMunicipio>;
  byNome: Record<string, RainfallMunicipio>;
};

export type AirNetwork = "SEMA_DCAM" | "UEA_EDUCAIR" | "OUTRO";

export type AirFilter = "TODOS" | "COM_SENSOR" | "ATENCAO" | "RUIM";

export type AirQualitySensor = {
  sensorIndex: number;
  name: string;
  lat: number;
  lon: number;
  /** MP2,5 em tempo real para classificar (atual / 10 min / 1 h — não usa 24 h). */
  pm25: number;
  pm25Hour: number | null;
  pm25Day: number | null;
  /** Referência CF=1, se a API enviar. */
  pm25Cf1: number | null;
  /** Referência ATM, se a API enviar — comparar se o 24 h parecer alto. */
  pm25Atm: number | null;
  temperatureC: number | null;
  lastSeen: number;
  municipioId: string | null;
  municipioNome: string | null;
  kmSede: number | null;
  anomalous: boolean;
  indoor: boolean;
  network: AirNetwork;
  /** MP2,5 médio das últimas 6 h e da última semana (API do PurpleAir), se houver chave. */
  pm25Hour6?: number | null;
  pm25Week?: number | null;
  /** Teste de operação (canais A/B, confiança, idade); não altera a classificação do município. */
  qualidade?: "ok" | "atencao" | "reprovado" | "sem-dados";
  motivos?: string[];
  confianca?: number | null;
  canalA?: number | null;
  canalB?: number | null;
  /** "24h" quando pm25 é a média de 24 h do sensor (visão de 24 h). */
  visao?: "24h";
  /** Só em Manaus: zona e bairro do sensor. */
  zona?: string | null;
  bairro?: string | null;
};

export type AirQualityMunicipio = {
  id: string;
  nome: string;
  bacia: string;
  /** Pior sensor do município, MP2,5 em tempo real (10 min / atual / 1 h — não usa 24 h). */
  pm25: number | null;
  pm25Hour: number | null;
  pm25Day: number | null;
  pm25Cf1: number | null;
  pm25Atm: number | null;
  level: AirLevel | null;
  sensors: AirQualitySensor[];
  observedAt: number | null;
  /** "24h" quando pm25/level são a média de 24 h dos sensores operantes (visão de 24 h). */
  visao?: "24h";
  /** Motivo de não haver média de 24 h neste momento (copiado do payload). */
  nota24h?: string | null;
};

export type AirQualityPayload = {
  /** "24h" na visão derivada de 24 h. */
  visao?: "24h";
  /** Por que não há média de 24 h (chave do PurpleAir ausente ou fora do ar); nulo quando há. */
  nota24h?: string | null;
  generatedAt: number;
  source: string;
  cache: "HIT" | "MISS";
  error: string | null;
  coverage: {
    municipiosCemoa: number;
    sensores: number;
    comSensor: number;
    comLeitura: number;
    anomolos: number;
    semaDcam: number;
    ueaEducair: number;
    atencao: number;
    ruim: number;
    pessima: number;
    pico: { nome: string; pm25: number } | null;
  };
  byId: Record<string, AirQualityMunicipio>;
  byNome: Record<string, AirQualityMunicipio>;
  sensors: AirQualitySensor[];
};

export type WeatherPeriod = "manha" | "tarde" | "noite";

export type WeatherPeriodSnap = {
  resumo: string | null;
  tempMax: number | null;
  tempMin: number | null;
  ventoDir: string | null;
  ventoInt: string | null;
  umidadeMax: number | null;
  umidadeMin: number | null;
};

export type WeatherForecastDay = {
  dateLabel: string;
  weekday: string | null;
  resumo: string | null;
  tempMax: number | null;
  tempMin: number | null;
  nascer: string | null;
  ocaso: string | null;
  periods: Record<WeatherPeriod, WeatherPeriodSnap | null>;
};

export type WeatherForecast = {
  generatedAt: number;
  source: string;
  cache: "HIT" | "MISS";
  error: string | null;
  ibge: string;
  nome: string;
  today: WeatherForecastDay | null;
  now: {
    period: WeatherPeriod;
    resumo: string | null;
    tempMax: number | null;
    tempMin: number | null;
    ventoDir: string | null;
    ventoInt: string | null;
  } | null;
  station: {
    codigo: string;
    nome: string;
    km: number | null;
    tempNow: number | null;
    tempMaxObs: number | null;
    tempMinObs: number | null;
    chuva: number | null;
    observedAt: number | null;
  } | null;
  horizons: Array<{
    id: "24h" | "48h" | "72h" | "5d";
    label: string;
    dateLabel: string | null;
    weekday: string | null;
    resumo: string | null;
    tempMax: number | null;
    tempMin: number | null;
  }>;
  days: WeatherForecastDay[];
};
