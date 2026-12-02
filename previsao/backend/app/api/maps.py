from fastapi import APIRouter, Query
from typing import Dict, Any, Optional
from app.core.database import get_connection
from app.services.spatial_engine import spatial_engine
from app.services.ecmwf_engine import ecmwf_engine
from app.core.config import settings

router = APIRouter(prefix="/maps", tags=["Mapas"])

@router.get("/geojson")
def get_map_geojson(
    dia_offset: int = Query(0, description="0 = hoje, 1 = amanhã, 2 = 48h, etc.", ge=0, le=6),
    variavel: str = Query("chuva", description="chuva, prob, temp, alerta")
):
    """Retorna a malha dos 62 municípios do Amazonas com dados meteorológicos injetados para o Leaflet."""
    conn = get_connection()
    c = conn.cursor()

    # Pega a última rodada
    c.execute("""
        SELECT id, ciclo_referencia, data_execucao, modelo 
        FROM rodadas 
        WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
        ORDER BY id DESC LIMIT 1;
    """)
    ult_rodada = c.fetchone()

    atributos_por_cod = {}

    if ult_rodada:
        rodada_id = ult_rodada["id"]
        
        # Pega as datas distintas da rodada
        c.execute("""
            SELECT DISTINCT data_previsao FROM previsoes_diarias 
            WHERE rodada_id = ? ORDER BY data_previsao ASC;
        """, (rodada_id,))
        datas = [r["data_previsao"] for r in c.fetchall()]

        data_alvo = datas[dia_offset] if dia_offset < len(datas) else None

        if data_alvo:
            c.execute("""
                SELECT codigo_ibge, municipio, regiao, chuva_p50, chuva_p90, prob_chuva, 
                       categoria_chuva, temp_max, temp_min, sensacao_termica, ur_min,
                       vento_vel, vento_rajada, consenso_texto
                FROM previsoes_diarias 
                WHERE rodada_id = ? AND data_previsao = ?;
            """, (rodada_id, data_alvo))
            
            for row in c.fetchall():
                cod = str(row["codigo_ibge"])
                atributos_por_cod[cod] = {
                    "data_previsao": data_alvo,
                    "chuva_p50": row["chuva_p50"],
                    "chuva_p90": row["chuva_p90"],
                    "prob_chuva": row["prob_chuva"],
                    "categoria_chuva": row["categoria_chuva"],
                    "temp_max": row["temp_max"],
                    "temp_min": row["temp_min"],
                    "sensacao_termica": row["sensacao_termica"],
                    "ur_min": row["ur_min"],
                    "vento_rajada": row["vento_rajada"],
                    "consenso_texto": row["consenso_texto"],
                    "ultima_rodada": ult_rodada["ciclo_referencia"]
                }

    conn.close()

    enriched_geojson = spatial_engine.get_enriched_geojson(atributos_por_cod)
    return enriched_geojson

@router.get("/polos")
def get_regional_polos():
    """Retorna as coordenadas e status operacional dos 12 Polos Regionais do Amazonas."""
    conn = get_connection()
    c = conn.cursor()
    c.execute("""
        SELECT id, ciclo_referencia FROM rodadas 
        WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
        ORDER BY id DESC LIMIT 1;
    """)
    ult_rodada = c.fetchone()

    polos_info = [
        {"nome": "Manaus", "codigo": "1302603", "lat": -3.1190, "lon": -60.0217, "regiao": "Central / Metropolitana"},
        {"nome": "Parintins", "codigo": "1303403", "lat": -2.6286, "lon": -56.7358, "regiao": "Baixo Amazonas"},
        {"nome": "Itacoatiara", "codigo": "1301902", "lat": -3.1431, "lon": -58.4442, "regiao": "Médio Amazonas"},
        {"nome": "Tefé", "codigo": "1304203", "lat": -3.3544, "lon": -64.7111, "regiao": "Médio Solimões"},
        {"nome": "Coari", "codigo": "1301209", "lat": -4.0850, "lon": -63.1414, "regiao": "Médio Solimões"},
        {"nome": "Tabatinga", "codigo": "1304062", "lat": -4.2564, "lon": -69.9383, "regiao": "Alto Solimões"},
        {"nome": "São Gabriel da Cachoeira", "codigo": "1303809", "lat": -0.1303, "lon": -67.0892, "regiao": "Rio Negro / Cabeça do Cachorro"},
        {"nome": "Barcelos", "codigo": "1300409", "lat": -0.9750, "lon": -62.9242, "regiao": "Médio Rio Negro"},
        {"nome": "Eirunepé", "codigo": "1301407", "lat": -6.6603, "lon": -69.8736, "regiao": "Calha do Juruá"},
        {"nome": "Lábrea", "codigo": "1302405", "lat": -7.2594, "lon": -64.7981, "regiao": "Calha do Purus"},
        {"nome": "Humaitá", "codigo": "1301704", "lat": -7.5061, "lon": -63.0308, "regiao": "Calha do Madeira"},
        {"nome": "Manicoré", "codigo": "1302702", "lat": -5.8092, "lon": -61.3003, "regiao": "Médio Madeira"}
    ]

    if ult_rodada:
        r_id = ult_rodada["id"]
        for p in polos_info:
            c.execute("""
                SELECT chuva_p50, chuva_p90, prob_chuva, temp_min, temp_max, categoria_chuva
                FROM previsoes_diarias
                WHERE rodada_id = ? AND codigo_ibge = ?
                ORDER BY data_previsao ASC LIMIT 1;
            """, (r_id, p["codigo"]))
            d = c.fetchone()
            if d:
                p.update(dict(d))
    conn.close()
    return polos_info

@router.get("/raster-products")
def list_raster_products():
    """Lista as cartas sinóticas e mapas estaduais gerados pelo script previsao_amazonas.py."""
    disco_rodadas = ecmwf_engine.listar_rodadas_disco(settings.ROOT_WORKSPACE)
    return {
        "rodadas_disponiveis": disco_rodadas
    }
