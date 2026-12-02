from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from datetime import date, datetime

class RodadaResponse(BaseModel):
    id: int
    modelo: str
    tipo: str
    ciclo_referencia: str
    data_execucao: str
    data_referencia_utc: str
    municipios_processados: int
    status: str
    tempo_processamento_s: float
    observacoes: Optional[str] = None

class PrevisaoDiariaItem(BaseModel):
    data_previsao: str
    dia_semana: str
    chuva_p50: float
    chuva_p90: float
    prob_chuva: float
    categoria_chuva: Optional[str]
    periodo_chuva: Optional[str]
    temp_max: Optional[float]
    temp_min: Optional[float]
    sensacao_termica: Optional[float]
    ur_min: Optional[float]
    ur_max: Optional[float]
    vento_vel: Optional[float]
    vento_dir: Optional[float]
    vento_rajada: Optional[float]
    consenso_nivel: int
    consenso_texto: Optional[str]

class MunicipioResumo(BaseModel):
    codigo: str
    municipio: str
    regiao: str
    lat: float
    lon: float
    fuso: str
    chuva_7dias_p50: float
    chuva_7dias_p90: float
    prob_chuva_hoje: float
    temp_max_hoje: Optional[float]
    temp_min_hoje: Optional[float]
    categoria_hoje: Optional[str]
    nivel_alerta: str

class MunicipioDetalhe(BaseModel):
    codigo: str
    municipio: str
    regiao: str
    lat: float
    lon: float
    fuso: str
    ultima_atualizacao: Optional[str]
    modelo: str
    ciclo: str
    frase_boletim: str
    previsoes_7dias: List[PrevisaoDiariaItem]
    series_horarias: Optional[List[Dict[str, Any]]] = []

class AlertaItem(BaseModel):
    id: int
    codigo_ibge: str
    municipio: str
    data_evento: str
    tipo_alerta: str
    nivel_severidade: str
    valor_previsto: float
    unidade: str
    descricao: str

class DashboardOverview(BaseModel):
    status_sistema: str
    ultima_atualizacao_sucesso: Optional[str]
    modelo_referencia: str
    ciclo_referencia: str
    total_municipios: int
    municipios_com_chuva_significativa: int
    municipio_maior_acumulado: Dict[str, Any]
    municipio_maior_temperatura: Dict[str, Any]
    municipio_menor_temperatura: Dict[str, Any]
    total_alertas_ativos: int
    proxima_execucao_agendada: str
    alertas_recentes: List[AlertaItem]
    top_chuva: List[Dict[str, Any]]
    top_calor: List[Dict[str, Any]]

class ConfiguracaoUpdate(BaseModel):
    horario_manha: Optional[str] = None
    horario_tarde: Optional[str] = None
    limiar_chuva_atencao: Optional[float] = None
    limiar_chuva_alerta: Optional[float] = None
    limiar_temp_alerta: Optional[float] = None
    limiar_vento_alerta: Optional[float] = None
    automacao_ativa: Optional[bool] = None
