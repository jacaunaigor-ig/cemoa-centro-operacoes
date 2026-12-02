from fastapi import APIRouter, Query
from typing import List, Dict, Any, Optional
from app.core.database import get_connection

router = APIRouter(prefix="/alerts", tags=["Alertas Meteorológicos"])

@router.get("")
def list_alerts(
    nivel: Optional[str] = Query(None, description="ATENCAO, ALERTA ou EMERGENCIA"),
    tipo: Optional[str] = Query(None, description="CHUVA_INTENSA, CALOR_EXTREMO, RAJADA_VENTO, AR_SECO")
):
    """Lista os indicativos de atenção e alertas meteorológicos detectados na última rodada."""
    conn = get_connection()
    c = conn.cursor()

    # Busca a última rodada
    c.execute("""
        SELECT id, ciclo_referencia, data_execucao 
        FROM rodadas 
        WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
        ORDER BY id DESC LIMIT 1;
    """)
    ult_rodada = c.fetchone()

    if not ult_rodada:
        conn.close()
        return {
            "total": 0,
            "nota_institucional": "Indicativo meteorológico gerado por modelos numéricos para apoio operacional ao CEMOA. Não substitui alertas oficiais da Defesa Civil.",
            "alertas": []
        }

    rodada_id = ult_rodada["id"]

    query = "SELECT * FROM alertas_meteorologicos WHERE rodada_id = ?"
    params = [rodada_id]

    if nivel:
        query += " AND nivel_severidade = ?"
        params.append(nivel.upper())
    if tipo:
        query += " AND tipo_alerta = ?"
        params.append(tipo.upper())

    query += " ORDER BY nivel_severidade DESC, data_evento ASC;"

    c.execute(query, tuple(params))
    alertas = [dict(r) for r in c.fetchall()]
    conn.close()

    return {
        "total": len(alertas),
        "ciclo_referencia": ult_rodada["ciclo_referencia"],
        "data_rodada": ult_rodada["data_execucao"],
        "nota_institucional": "Indicativo meteorológico gerado por modelos numéricos para apoio operacional ao CEMOA. Não substitui alertas oficiais da Defesa Civil.",
        "alertas": alertas
    }
