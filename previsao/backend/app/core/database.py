import sqlite3
import json
import logging
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, List, Optional
from app.core.config import settings

logger = logging.getLogger("cemoa.database")

DB_FILE = Path(settings.DATABASE_URL.replace("sqlite:///", ""))

def get_connection():
    DB_FILE.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_FILE))
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_connection()
    cursor = conn.cursor()
    
    # 1. Tabela de Rodadas de Previsão
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS rodadas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        modelo TEXT NOT NULL,                -- 'ECMWF', 'ICON', 'ENSEMBLE_COMBINADO'
        tipo TEXT NOT NULL,                  -- 'ESTADUAL_GRADE' ou 'MUNICIPAL_HORARIO'
        ciclo_referencia TEXT NOT NULL,      -- '2026111800', '2026111812', etc.
        data_execucao TIMESTAMP NOT NULL,
        data_referencia_utc TIMESTAMP NOT NULL,
        municipios_processados INTEGER DEFAULT 0,
        status TEXT NOT NULL,                -- 'CONCLUIDO', 'EM_PROCESSAMENTO', 'FALHA', 'AGUARDANDO_DADOS'
        tempo_processamento_s REAL DEFAULT 0.0,
        observacoes TEXT
    );
    """)

    # 2. Tabela de Previsões Municipais Diárias
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS previsoes_diarias (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rodada_id INTEGER,
        codigo_ibge TEXT NOT NULL,
        municipio TEXT NOT NULL,
        regiao TEXT NOT NULL,
        data_previsao DATE NOT NULL,
        dia_semana TEXT NOT NULL,
        chuva_p50 REAL DEFAULT 0.0,
        chuva_p90 REAL DEFAULT 0.0,
        prob_chuva REAL DEFAULT 0.0,
        categoria_chuva TEXT,
        periodo_chuva TEXT,
        temp_max REAL,
        temp_min REAL,
        sensacao_termica REAL,
        ur_min REAL,
        ur_max REAL,
        vento_vel REAL,
        vento_dir REAL,
        vento_rajada REAL,
        consenso_nivel INTEGER DEFAULT 0,
        consenso_texto TEXT,
        chuva_p50_ecmwf REAL,
        chuva_p90_ecmwf REAL,
        prob_ecmwf REAL,
        temp_max_ecmwf REAL,
        temp_min_ecmwf REAL,
        chuva_p50_icon REAL,
        chuva_p90_icon REAL,
        prob_icon REAL,
        temp_max_icon REAL,
        temp_min_icon REAL,
        FOREIGN KEY (rodada_id) REFERENCES rodadas (id)
    );
    """)

    # 3. Tabela de Previsões Horárias por Município (para gráficos detalhados)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS previsoes_horarias (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rodada_id INTEGER,
        codigo_ibge TEXT NOT NULL,
        timestamp_local TIMESTAMP NOT NULL,
        temperatura REAL,
        umidade REAL,
        precipitacao REAL,
        prob_chuva_3h REAL,
        FOREIGN KEY (rodada_id) REFERENCES rodadas (id)
    );
    """)

    # 4. Tabela de Alertas e Atenção Meteorológica
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS alertas_meteorologicos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rodada_id INTEGER,
        codigo_ibge TEXT NOT NULL,
        municipio TEXT NOT NULL,
        data_evento DATE NOT NULL,
        tipo_alerta TEXT NOT NULL,          -- 'CHUVA_INTENSA', 'CALOR_EXTREMO', 'RAJADA_VENTO', 'AR_SECO'
        nivel_severidade TEXT NOT NULL,     -- 'ATENCAO', 'ALERTA', 'EMERGENCIA'
        valor_previsto REAL NOT NULL,
        unidade TEXT NOT NULL,
        descricao TEXT NOT NULL,
        criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (rodada_id) REFERENCES rodadas (id)
    );
    """)

    # 5. Tabela de Configurações do Sistema e Automação
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS configuracoes (
        chave TEXT PRIMARY KEY,
        valor TEXT NOT NULL,
        descricao TEXT,
        atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 6. Tabela de Logs de Auditoria e Execuções
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS logs_sistema (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nivel TEXT NOT NULL,
        modulo TEXT NOT NULL,
        mensagem TEXT NOT NULL,
        detalhes TEXT,
        criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # Configurações padrão iniciais
    configs_default = [
        ("horario_manha", settings.MORNING_RUN_TIME, "Horário de execução automática matutina (Manaus)"),
        ("horario_tarde", settings.EVENING_RUN_TIME, "Horário de execução automática vespertina (Manaus)"),
        ("limiar_chuva_atencao", str(settings.THRESHOLD_RAIN_ATTENTION_MM), "Limiar mm/dia para nível Atenção"),
        ("limiar_chuva_alerta", str(settings.THRESHOLD_RAIN_ALERT_MM), "Limiar mm/dia para nível Alerta"),
        ("limiar_temp_alerta", str(settings.THRESHOLD_TEMP_MAX_ALERT), "Limiar temperatura máxima °C para Alerta"),
        ("limiar_vento_alerta", str(settings.THRESHOLD_WIND_GUST_ALERT_KMH), "Limiar rajada km/h para Alerta"),
        ("automacao_ativa", "true", "Status do agendador automático"),
    ]
    for k, v, d in configs_default:
        cursor.execute("INSERT OR IGNORE INTO configuracoes (chave, valor, descricao) VALUES (?, ?, ?);", (k, v, d))

    colunas = {row[1] for row in cursor.execute("PRAGMA table_info(previsoes_diarias)")}
    for nome, tipo in (
        ("chuva_p50_ecmwf", "REAL"), ("chuva_p90_ecmwf", "REAL"), ("prob_ecmwf", "REAL"),
        ("temp_max_ecmwf", "REAL"), ("temp_min_ecmwf", "REAL"),
        ("chuva_p50_icon", "REAL"), ("chuva_p90_icon", "REAL"), ("prob_icon", "REAL"),
        ("temp_max_icon", "REAL"), ("temp_min_icon", "REAL"),
    ):
        if nome not in colunas:
            cursor.execute(f"ALTER TABLE previsoes_diarias ADD COLUMN {nome} {tipo}")

    conn.commit()
    conn.close()
    logger.info("Banco de dados SQLite inicializado com sucesso.")

init_db()
