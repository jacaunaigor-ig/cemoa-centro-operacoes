from fastapi import APIRouter
from typing import Dict, Any, List
from datetime import datetime
from app.core.database import get_connection
from app.scheduler.task_scheduler import task_scheduler

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

@router.get("/overview")
def get_dashboard_overview():
    """Retorna os indicadores gerais da previsão meteorológica no Amazonas."""
    conn = get_connection()
    c = conn.cursor()

    # 1. Busca a última rodada bem-sucedida
    c.execute("""
        SELECT * FROM rodadas 
        WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
        ORDER BY id DESC LIMIT 1;
    """)
    ult_rodada = c.fetchone()

    if not ult_rodada:
        conn.close()
        return {
            "status_sistema": task_scheduler.current_task_status,
            "tem_dados": False,
            "mensagem": "Nenhuma rodada de previsão processada no banco de dados. Execute uma rotina no painel administrativo.",
            "ultima_atualizacao": None,
            "modelo_referencia": "ECMWF Open Data + Open-Meteo",
            "ciclo_referencia": "Aguardando inicialização",
            "total_municipios": 62,
            "municipios_processados": 0,
            "municipios_com_chuva_significativa": 0,
            "top_chuva": [],
            "top_calor": [],
            "alertas_recentes": [],
            "proxima_execucao": "06:30 / 18:30 (Manaus)"
        }

    rodada_id = ult_rodada["id"]

    # 2. Estatísticas do dia de hoje (primeiro dia da previsão)
    c.execute("""
        SELECT data_previsao FROM previsoes_diarias 
        WHERE rodada_id = ? ORDER BY data_previsao ASC LIMIT 1;
    """, (rodada_id,))
    row_data = c.fetchone()
    data_hoje = row_data["data_previsao"] if row_data else None

    # Municípios com chuva significativa hoje (>= 10 mm)
    c.execute("""
        SELECT COUNT(DISTINCT codigo_ibge) as total 
        FROM previsoes_diarias 
        WHERE rodada_id = ? AND data_previsao = ? AND chuva_p50 >= 10.0;
    """, (rodada_id, data_hoje))
    chuva_signif = c.fetchone()["total"]

    # Top 5 municípios com maior acumulado de chuva hoje
    c.execute("""
        SELECT codigo_ibge, municipio, regiao, chuva_p50, chuva_p90, prob_chuva, categoria_chuva 
        FROM previsoes_diarias 
        WHERE rodada_id = ? AND data_previsao = ? 
        ORDER BY chuva_p50 DESC, chuva_p90 DESC LIMIT 5;
    """, (rodada_id, data_hoje))
    top_chuva = [dict(r) for r in c.fetchall()]

    # Top 5 municípios com maior temperatura máxima hoje
    c.execute("""
        SELECT codigo_ibge, municipio, regiao, temp_max, temp_min, sensacao_termica 
        FROM previsoes_diarias 
        WHERE rodada_id = ? AND data_previsao = ? AND temp_max IS NOT NULL
        ORDER BY temp_max DESC LIMIT 5;
    """, (rodada_id, data_hoje))
    top_calor = [dict(r) for r in c.fetchall()]

    # Município com menor temperatura mínima
    c.execute("""
        SELECT codigo_ibge, municipio, regiao, temp_min 
        FROM previsoes_diarias 
        WHERE rodada_id = ? AND data_previsao = ? AND temp_min IS NOT NULL
        ORDER BY temp_min ASC LIMIT 1;
    """, (rodada_id, data_hoje))
    menor_temp = c.fetchone()

    # Alertas ativos da rodada
    c.execute("""
        SELECT id, codigo_ibge, municipio, data_evento, tipo_alerta, nivel_severidade, valor_previsto, unidade, descricao
        FROM alertas_meteorologicos 
        WHERE rodada_id = ?
        ORDER BY id DESC LIMIT 10;
    """, (rodada_id,))
    alertas = [dict(r) for r in c.fetchall()]

    # Contagem total de alertas
    c.execute("SELECT COUNT(*) as total FROM alertas_meteorologicos WHERE rodada_id = ?;", (rodada_id,))
    total_alertas = c.fetchone()["total"]

    conn.close()

    return {
        "status_sistema": task_scheduler.current_task_status,
        "tem_dados": True,
        "ultima_atualizacao": ult_rodada["data_execucao"],
        "modelo_referencia": ult_rodada["modelo"],
        "ciclo_referencia": ult_rodada["ciclo_referencia"],
        "total_municipios": 62,
        "municipios_processados": ult_rodada["municipios_processados"],
        "municipios_com_chuva_significativa": chuva_signif,
        "municipio_maior_acumulado": top_chuva[0] if top_chuva else None,
        "municipio_maior_temperatura": top_calor[0] if top_calor else None,
        "municipio_menor_temperatura": dict(menor_temp) if menor_temp else None,
        "total_alertas_ativos": total_alertas,
        "proxima_execucao": "06:30 / 18:30 (Manaus)",
        "alertas_recentes": alertas,
        "top_chuva": top_chuva,
        "top_calor": top_calor
    }
