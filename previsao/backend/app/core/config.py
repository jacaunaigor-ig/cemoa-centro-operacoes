import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent
PROJECT_ROOT = BASE_DIR.parent
ROOT_WORKSPACE = PROJECT_ROOT.parent

class Settings:
    PROJECT_NAME: str = "Plataforma Inteligente de Previsão Meteorológica do Amazonas — CEMOA"
    PROJECT_VERSION: str = "1.0.0"
    API_V1_STR: str = "/api"
    TIMEZONE: str = "America/Manaus"
    
    # Diretórios
    DATA_DIR: Path = PROJECT_ROOT / "data"
    OUTPUTS_DIR: Path = PROJECT_ROOT / "outputs"
    ORIGINAL_SCRIPTS_DIR: Path = PROJECT_ROOT / "scripts_originais"
    GEOJSON_PATH: Path = ROOT_WORKSPACE / "municipios_am.geojson"
    
    # Banco de Dados SQLite / PostgreSQL
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{PROJECT_ROOT / 'cemoa_database.sqlite'}")
    
    # Configurações de Automação das Previsões (Horários no fuso America/Manaus)
    MORNING_RUN_TIME: str = os.getenv("MORNING_RUN_TIME", "06:30")
    EVENING_RUN_TIME: str = os.getenv("EVENING_RUN_TIME", "18:30")
    CHECK_INTERVAL_MINUTES: int = 15
    MAX_RETRY_COUNT: int = 5
    
    # Limiares de Atenção Meteorológica
    THRESHOLD_RAIN_ATTENTION_MM: float = 10.0      # Chuva moderada
    THRESHOLD_RAIN_ALERT_MM: float = 30.0          # Chuva forte
    THRESHOLD_RAIN_EMERGENCY_MM: float = 50.0      # Chuva torrencial
    THRESHOLD_TEMP_MAX_ATTENTION: float = 35.0     # Calor intenso
    THRESHOLD_TEMP_MAX_ALERT: float = 38.0         # Calor extremo
    THRESHOLD_WIND_GUST_ALERT_KMH: float = 40.0    # Rajadas
    THRESHOLD_HUMIDITY_LOW_ALERT: float = 40.0     # Umidade baixa

settings = Settings()

settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
settings.OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
