from fastapi import APIRouter, HTTPException, Query, Response
from typing import List, Dict, Any, Optional
import io
import csv
from app.core.database import get_connection
from app.services.spatial_engine import spatial_engine, CIDADES_AM

router = APIRouter(prefix="/municipalities", tags=["Municípios"])

@router.get("/export/csv")
def export_municipalities_csv(
    rodada_id: Optional[int] = Query(None, description="ID da rodada específica (omita para última ativa)")
):
    """Exporta a previsão completa dos 62 municípios em formato CSV oficial."""
    conn = get_connection()
    c = conn.cursor()

    if rodada_id:
        c.execute("SELECT id, ciclo_referencia FROM rodadas WHERE id = ?;", (rodada_id,))
    else:
        c.execute("""
            SELECT id, ciclo_referencia FROM rodadas 
            WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
            ORDER BY id DESC LIMIT 1;
        """)
    rodada = c.fetchone()
    if not rodada:
        conn.close()
        raise HTTPException(status_code=404, detail="Nenhuma rodada disponível para exportação.")

    r_id = rodada["id"]
    ciclo = rodada["ciclo_referencia"]

    c.execute("""
        SELECT codigo_ibge, municipio, regiao, data_previsao, dia_semana,
               chuva_p50, chuva_p90, prob_chuva, categoria_chuva, periodo_chuva,
               temp_min, temp_max, sensacao_termica, ur_min,
               vento_vel, vento_rajada, vento_dir, consenso_texto
        FROM previsoes_diarias
        WHERE rodada_id = ?
        ORDER BY municipio ASC, data_previsao ASC;
    """, (r_id,))
    rows = c.fetchall()
    conn.close()

    output = io.StringIO()
    writer = csv.writer(output, delimiter=';')
    writer.writerow([
        "CODIGO_IBGE", "MUNICIPIO", "REGIAO", "DATA_PREVISAO", "DIA_SEMANA",
        "CHUVA_P50_MM", "CHUVA_P90_MM", "PROB_CHUVA_PCT", "CATEGORIA_CHUVA", "PERIODO_CHUVA",
        "TEMP_MIN_C", "TEMP_MAX_C", "SENSACAO_TERMICA_C", "UMIDADE_MIN_PCT",
        "VENTO_VEL_KMH", "VENTO_RAJADA_KMH", "VENTO_DIRECAO_GRAUS", "CONSENSO_MODELOS"
    ])

    for r in rows:
        writer.writerow([
            r["codigo_ibge"],
            r["municipio"],
            r["regiao"],
            r["data_previsao"],
            r["dia_semana"],
            r["chuva_p50"],
            r["chuva_p90"],
            round((r["prob_chuva"] or 0) * 100, 1),
            r["categoria_chuva"],
            r["periodo_chuva"],
            r["temp_min"],
            r["temp_max"],
            r["sensacao_termica"],
            r["ur_min"],
            r["vento_vel"],
            r["vento_rajada"],
            r["vento_dir"],
            r["consenso_texto"]
        ])

    csv_data = output.getvalue()
    filename = f"previsao_amazonas_cemoa_{ciclo}.csv"
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

@router.get("")
def list_municipalities(
    q: Optional[str] = Query(None, description="Busca por nome de município"),
    regiao: Optional[str] = Query(None, description="Filtrar por região/polo")
):
    """Lista todos os 62 municípios do Amazonas com resumo meteorológico da rodada ativa."""
    conn = get_connection()
    c = conn.cursor()

    # Última rodada
    c.execute("""
        SELECT id, ciclo_referencia, data_execucao, modelo 
        FROM rodadas 
        WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
        ORDER BY id DESC LIMIT 1;
    """)
    ult_rodada = c.fetchone()

    lista_base = spatial_engine.get_municipios_info()
    resultado = []

    resumo_previsao = {}
    if ult_rodada:
        rodada_id = ult_rodada["id"]
        # Pega dados de hoje e acumulado semanal
        c.execute("""
            SELECT codigo_ibge, 
                   SUM(chuva_p50) as chuva_7dias_p50,
                   SUM(chuva_p90) as chuva_7dias_p90,
                   AVG(temp_max) as temp_max_media
            FROM previsoes_diarias 
            WHERE rodada_id = ? 
            GROUP BY codigo_ibge;
        """, (rodada_id,))
        for r in c.fetchall():
            resumo_previsao[str(r["codigo_ibge"])] = dict(r)

        # Dados de hoje
        c.execute("""
            SELECT codigo_ibge, data_previsao, chuva_p50, chuva_p90, prob_chuva, 
                   categoria_chuva, temp_max, temp_min, sensacao_termica, consenso_texto
            FROM previsoes_diarias 
            WHERE rodada_id = ? AND data_previsao = (
                SELECT MIN(data_previsao) FROM previsoes_diarias WHERE rodada_id = ?
            );
        """, (rodada_id, rodada_id))
        dados_hoje = {str(r["codigo_ibge"]): dict(r) for r in c.fetchall()}
    else:
        dados_hoje = {}

    conn.close()

    for mun in lista_base:
        cod = mun["codigo"]
        nome = mun["municipio"]
        reg = mun["regiao"]

        if q and q.lower() not in nome.lower():
            continue
        if regiao and regiao.lower() not in reg.lower():
            continue

        hoje_info = dados_hoje.get(cod, {})
        sem_info = resumo_previsao.get(cod, {})

        # Determina nível de atenção do município
        p90_hoje = hoje_info.get("chuva_p90", 0.0)
        tmax_hoje = hoje_info.get("temp_max") or 0.0
        
        nivel_atencao = "NORMAL"
        if p90_hoje >= 50.0 or tmax_hoje >= 38.0:
            nivel_atencao = "ALERTA"
        elif p90_hoje >= 25.0 or tmax_hoje >= 35.0:
            nivel_atencao = "ATENCAO"

        resultado.append({
            "codigo": cod,
            "municipio": nome,
            "regiao": reg,
            "lat": mun["lat"],
            "lon": mun["lon"],
            "fuso": mun["fuso"],
            "chuva_hoje_p50": hoje_info.get("chuva_p50", 0.0),
            "chuva_hoje_p90": p90_hoje,
            "prob_chuva_hoje": hoje_info.get("prob_chuva", 0.0),
            "categoria_hoje": hoje_info.get("categoria_chuva", "Sem dados"),
            "temp_max_hoje": hoje_info.get("temp_max"),
            "temp_min_hoje": hoje_info.get("temp_min"),
            "chuva_semanal_p50": round(sem_info.get("chuva_7dias_p50", 0.0), 1),
            "chuva_semanal_p90": round(sem_info.get("chuva_7dias_p90", 0.0), 1),
            "consenso_hoje": hoje_info.get("consenso_texto", "n/d"),
            "nivel_atencao": nivel_atencao
        })

    return resultado

@router.get("/{codigo}")
def get_municipality_detail(codigo: str):
    """Retorna o detalhamento meteorológico completo de 7 dias e horários para um município."""
    conn = get_connection()
    c = conn.cursor()

    # Informações geográficas do município
    mun_info = None
    for nome, (lat, lon, fuso, cod_ibge) in CIDADES_AM.items():
        if cod_ibge == codigo or nome.lower() == codigo.lower():
            mun_info = {"codigo": cod_ibge, "municipio": nome, "lat": lat, "lon": lon, "fuso": fuso}
            break

    if not mun_info:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Município com código '{codigo}' não encontrado.")

    cod = mun_info["codigo"]

    # Última rodada
    c.execute("""
        SELECT * FROM rodadas 
        WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
        ORDER BY id DESC LIMIT 1;
    """)
    ult_rodada = c.fetchone()

    if not ult_rodada:
        conn.close()
        return {
            **mun_info,
            "regiao": "Amazonas",
            "ultima_atualizacao": None,
            "modelo": "ECMWF + ICON",
            "ciclo": "Nenhum ciclo",
            "frase_boletim": "Aguardando processamento inicial das previsões.",
            "previsoes_7dias": [],
            "alertas_municipio": []
        }

    rodada_id = ult_rodada["id"]

    # Previsões dos 7 dias
    c.execute("""
        SELECT * FROM previsoes_diarias 
        WHERE rodada_id = ? AND codigo_ibge = ? 
        ORDER BY data_previsao ASC;
    """, (rodada_id, cod))
    dias = [dict(r) for r in c.fetchall()]

    # Alertas do município
    c.execute("""
        SELECT * FROM alertas_meteorologicos 
        WHERE rodada_id = ? AND codigo_ibge = ?
        ORDER BY data_evento ASC;
    """, (rodada_id, cod))
    alertas = [dict(r) for r in c.fetchall()]

    conn.close()

    # Constrói frase do boletim caso haja dias
    frase_boletim = ""
    if dias:
        d0 = dias[0]
        frase_boletim = f"{mun_info['municipio']}: {d0.get('categoria_chuva', '').lower()}"
        if d0.get('periodo_chuva') and d0.get('prob_chuva', 0) >= 0.2:
            frase_boletim += f", principalmente {d0['periodo_chuva'].lower()}"
        if d0.get('prob_chuva', 0) >= 0.2 and d0.get('chuva_p90', 0) >= 1:
            frase_boletim += f" (acumulado típico {d0['chuva_p50']:.0f} mm, podendo atingir {d0['chuva_p90']:.0f} mm)"
        if d0.get('temp_max') is not None:
            frase_boletim += f". Máxima prevista de {d0['temp_max']:.0f} °C"
        if d0.get('sensacao_termica') and d0['sensacao_termica'] >= 38:
            frase_boletim += f" (sensação de até {d0['sensacao_termica']:.0f} °C)"
        frase_boletim += "."

    return {
        **mun_info,
        "regiao": dias[0]["regiao"] if dias else "Amazonas",
        "ultima_atualizacao": ult_rodada["data_execucao"],
        "modelo": ult_rodada["modelo"],
        "ciclo": ult_rodada["ciclo_referencia"],
        "frase_boletim": frase_boletim,
        "previsoes_7dias": dias,
        "alertas_municipio": alertas
    }
