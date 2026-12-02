from fastapi import APIRouter, Query, HTTPException
from typing import List, Dict, Any, Optional
from app.core.database import get_connection

router = APIRouter(prefix="/comparison", tags=["Comparação de Modelos e Rodadas"])

@router.get("/runs")
def list_available_runs():
    """Lista as rodadas armazenadas no histórico para seleção de comparação."""
    conn = get_connection()
    c = conn.cursor()
    c.execute("""
        SELECT id, modelo, tipo, ciclo_referencia, data_execucao, municipios_processados, status 
        FROM rodadas 
        WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
        ORDER BY id DESC LIMIT 20;
    """)
    runs = [dict(r) for r in c.fetchall()]
    conn.close()
    return runs

@router.get("/compare-runs")
def compare_runs_for_municipality(
    codigo: str = Query(..., description="Código IBGE do município"),
    rodada_id_1: int = Query(..., description="ID da primeira rodada (ex: anterior)"),
    rodada_id_2: int = Query(..., description="ID da segunda rodada (ex: mais recente)")
):
    """Compara as previsões de duas rodadas distintas para o mesmo município."""
    conn = get_connection()
    c = conn.cursor()

    # Busca rodada 1
    c.execute("SELECT * FROM rodadas WHERE id = ?;", (rodada_id_1,))
    r1 = c.fetchone()
    if not r1:
        conn.close()
        raise HTTPException(status_code=404, detail="Rodada 1 não encontrada.")

    # Busca rodada 2
    c.execute("SELECT * FROM rodadas WHERE id = ?;", (rodada_id_2,))
    r2 = c.fetchone()
    if not r2:
        conn.close()
        raise HTTPException(status_code=404, detail="Rodada 2 não encontrada.")

    # Previsões da rodada 1
    c.execute("""
        SELECT data_previsao, dia_semana, chuva_p50, chuva_p90, prob_chuva, temp_max, temp_min 
        FROM previsoes_diarias 
        WHERE rodada_id = ? AND codigo_ibge = ? 
        ORDER BY data_previsao ASC;
    """, (rodada_id_1, codigo))
    dias_r1 = {r["data_previsao"]: dict(r) for r in c.fetchall()}

    # Previsões da rodada 2
    c.execute("""
        SELECT data_previsao, dia_semana, chuva_p50, chuva_p90, prob_chuva, temp_max, temp_min 
        FROM previsoes_diarias 
        WHERE rodada_id = ? AND codigo_ibge = ? 
        ORDER BY data_previsao ASC;
    """, (rodada_id_2, codigo))
    dias_r2 = {r["data_previsao"]: dict(r) for r in c.fetchall()}

    conn.close()

    # Cruza as datas comuns
    todas_datas = sorted(list(set(dias_r1.keys()).union(set(dias_r2.keys()))))
    comparativo = []

    for d in todas_datas:
        item1 = dias_r1.get(d)
        item2 = dias_r2.get(d)

        chuva1 = item1["chuva_p50"] if item1 else None
        chuva2 = item2["chuva_p50"] if item2 else None
        dif_chuva = (chuva2 - chuva1) if (chuva1 is not None and chuva2 is not None) else None

        tmax1 = item1["temp_max"] if item1 else None
        tmax2 = item2["temp_max"] if item2 else None
        dif_tmax = (tmax2 - tmax1) if (tmax1 is not None and tmax2 is not None) else None

        comparativo.append({
            "data": d,
            "dia_semana": (item2 or item1).get("dia_semana", ""),
            "rodada_1_chuva_p50": chuva1,
            "rodada_2_chuva_p50": chuva2,
            "diferenca_chuva_mm": round(dif_chuva, 1) if dif_chuva is not None else None,
            "rodada_1_temp_max": tmax1,
            "rodada_2_temp_max": tmax2,
            "diferenca_temp_max": round(dif_tmax, 1) if dif_tmax is not None else None,
        })

    return {
        "codigo_ibge": codigo,
        "rodada_1": {
            "id": r1["id"],
            "ciclo": r1["ciclo_referencia"],
            "modelo": r1["modelo"],
            "data_execucao": r1["data_execucao"]
        },
        "rodada_2": {
            "id": r2["id"],
            "ciclo": r2["ciclo_referencia"],
            "modelo": r2["modelo"],
            "data_execucao": r2["data_execucao"]
        },
        "comparativo": comparativo
    }
