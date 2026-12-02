from fastapi import APIRouter, Response
from typing import Dict, Any, List
from datetime import datetime
import zoneinfo
from app.core.database import get_connection

router = APIRouter(prefix="/bulletin", tags=["Boletim Meteorológico"])

FUSO_MANAUS = zoneinfo.ZoneInfo("America/Manaus")

@router.get("/latest")
def get_latest_bulletin() -> Dict[str, Any]:
    """
    Gera o Boletim Meteorológico Operacional Oficial do CEMOA / Defesa Civil
    com base na rodada mais recente disponível no banco de dados.
    """
    conn = get_connection()
    c = conn.cursor()

    # 1. Obter última rodada
    c.execute("""
        SELECT * FROM rodadas 
        WHERE status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
        ORDER BY id DESC LIMIT 1;
    """)
    ult_rodada = c.fetchone()
    if not ult_rodada:
        conn.close()
        return {
            "sucesso": False,
            "mensagem": "Nenhuma rodada disponível para gerar boletim institucional."
        }

    rodada_id = ult_rodada["id"]
    ciclo = ult_rodada["ciclo_referencia"]
    data_exec = ult_rodada["data_execucao"]

    # 2. Obter datas da previsão
    c.execute("""
        SELECT DISTINCT data_previsao 
        FROM previsoes_diarias 
        WHERE rodada_id = ? 
        ORDER BY data_previsao ASC;
    """, (rodada_id,))
    datas = [r["data_previsao"] for r in c.fetchall()]
    data_hoje = datas[0] if datas else datetime.now().strftime("%Y-%m-%d")

    # 3. Estatísticas gerais de chuva e temperatura
    c.execute("""
        SELECT 
            COUNT(DISTINCT codigo_ibge) as total_mun,
            SUM(CASE WHEN chuva_p50 >= 10.0 THEN 1 ELSE 0 END) as mun_chuva_sig,
            MAX(chuva_p90) as max_p90,
            MAX(temp_max) as max_temp,
            MIN(temp_min) as min_temp
        FROM previsoes_diarias
        WHERE rodada_id = ? AND data_previsao = ?;
    """, (rodada_id, data_hoje))
    stats = c.fetchone()

    # 4. Top 5 municípios com maiores acumulados previstos
    c.execute("""
        SELECT municipio, regiao, chuva_p50, chuva_p90, categoria_chuva, prob_chuva, periodo_chuva
        FROM previsoes_diarias
        WHERE rodada_id = ? AND data_previsao = ?
        ORDER BY chuva_p50 DESC, chuva_p90 DESC LIMIT 5;
    """, (rodada_id, data_hoje))
    top_chuva = [dict(r) for r in c.fetchall()]

    # 5. Top 5 municípios com maiores temperaturas
    c.execute("""
        SELECT municipio, regiao, temp_max, temp_min, sensacao_termica
        FROM previsoes_diarias
        WHERE rodada_id = ? AND data_previsao = ?
        ORDER BY temp_max DESC LIMIT 5;
    """, (rodada_id, data_hoje))
    top_calor = [dict(r) for r in c.fetchall()]

    # 6. Alertas / Indicativos de Risco ativos para as próximas 24h a 48h
    c.execute("""
        SELECT municipio, tipo_alerta, nivel_severidade, descricao, valor_previsto, unidade
        FROM alertas_meteorologicos
        WHERE rodada_id = ?
        ORDER BY 
            CASE nivel_severidade 
                WHEN 'EMERGENCIA' THEN 1 
                WHEN 'ALERTA' THEN 2 
                WHEN 'ATENCAO' THEN 3 
                ELSE 4 
            END,
            municipio ASC;
    """, (rodada_id,))
    alertas = [dict(r) for r in c.fetchall()]

    # 7. Resumo por calha / região
    c.execute("""
        SELECT 
            regiao,
            COUNT(codigo_ibge) as total_mun,
            ROUND(AVG(chuva_p50), 1) as media_chuva,
            MAX(chuva_p90) as max_p90,
            ROUND(AVG(temp_max), 1) as media_max,
            MAX(temp_max) as recorde_max
        FROM previsoes_diarias
        WHERE rodada_id = ? AND data_previsao = ?
        GROUP BY regiao
        ORDER BY max_p90 DESC;
    """, (rodada_id, data_hoje))
    regioes = [dict(r) for r in c.fetchall()]

    # 8. Polos Regionais
    polos_nomes = [
        "Manaus", "Parintins", "Itacoatiara", "Tefé", "Coari", 
        "Tabatinga", "São Gabriel da Cachoeira", "Barcelos", 
        "Eirunepé", "Lábrea", "Humaitá", "Manicoré"
    ]
    placeholders = ",".join(["?"] * len(polos_nomes))
    c.execute(f"""
        SELECT municipio, regiao, chuva_p50, chuva_p90, temp_min, temp_max, categoria_chuva, periodo_chuva
        FROM previsoes_diarias
        WHERE rodada_id = ? AND data_previsao = ? AND municipio IN ({placeholders})
        ORDER BY municipio ASC;
    """, [rodada_id, data_hoje] + polos_nomes)
    polos_data = [dict(r) for r in c.fetchall()]

    for p in polos_data:
        frase = f"{p['municipio']}: {p.get('categoria_chuva', '').lower()}"
        if p.get('periodo_chuva'):
            frase += f", principalmente {p['periodo_chuva'].lower()}"
        if p.get('chuva_p90', 0) >= 1:
            frase += f" (acumulado {p['chuva_p50']:.0f} mm a {p['chuva_p90']:.0f} mm)"
        frase += f". Máxima de {p['temp_max']:.0f} °C."
        p['frase_boletim'] = frase

    conn.close()

    agora_manaus = datetime.now(FUSO_MANAUS).strftime("%d/%m/%Y às %H:%M (UTC-4)")
    data_formatada = datetime.strptime(data_hoje, "%Y-%m-%d").strftime("%d/%m/%Y")

    # Monta texto formatado profissional para rádio, imprensa e Defesa Civil
    linhas_texto = []
    linhas_texto.append("==================================================================")
    linhas_texto.append("  GOVERNO DO ESTADO DO AMAZONAS — DEFESA CIVIL ESTADUAL")
    linhas_texto.append("  CENTRO DE MONITORAMENTO E OPERAÇÕES AMBIENTAIS — CEMOA")
    linhas_texto.append("  BOLETIM DIÁRIO DE PREVISÃO METEOROLÓGICA OPERACIONAL")
    linhas_texto.append("==================================================================")
    linhas_texto.append(f"Emissão: {agora_manaus}")
    linhas_texto.append(f"Ciclo do Modelo: ECMWF ENS / Open-Meteo ({ciclo})")
    linhas_texto.append(f"Válido para: {data_formatada} e próximos dias")
    linhas_texto.append("------------------------------------------------------------------")
    linhas_texto.append("1. PANORAMA GERAL DO ESTADO:")
    
    if stats["mun_chuva_sig"] > 15:
        sinopse_chuva = f"Condições propícias para precipitações expressivas em {stats['mun_chuva_sig']} municípios, especialmente nas calhas com maior convecção diurna."
    else:
        sinopse_chuva = f"Precipitações pontuais a moderadas, com {stats['mun_chuva_sig']} municípios registrando acumulados ponderados significativos (≥10 mm)."
    
    linhas_texto.append(f"• Precipitação: {sinopse_chuva}")
    linhas_texto.append(f"• Temperaturas: Variação térmica entre {stats['min_temp']}°C e {stats['max_temp']}°C no estado.")
    linhas_texto.append(f"• Pico de Chuva (P90): Até {stats['max_p90']} mm em cenário convectivo superior.")
    linhas_texto.append("------------------------------------------------------------------")
    linhas_texto.append("2. SITUAÇÃO NOS PRINCIPAIS POLOS REGIONAIS:")
    for p in polos_data:
        frase = p.get('frase_boletim') or f"Chuva {p['chuva_p50']}mm, Temp {p['temp_min']}° a {p['temp_max']}°C."
        linhas_texto.append(f"• {p['municipio']} ({p['regiao']}): {frase}")
    
    linhas_texto.append("------------------------------------------------------------------")
    linhas_texto.append("3. MUNICÍPIOS COM MAIORES ACUMULADOS PREVISTOS (P50/P90):")
    for idx, tc in enumerate(top_chuva, 1):
        linhas_texto.append(f"  {idx}. {tc['municipio']} ({tc['regiao']}): Típico {tc['chuva_p50']} mm | P90 {tc['chuva_p90']} mm — {tc['categoria_chuva']}")

    linhas_texto.append("------------------------------------------------------------------")
    linhas_texto.append(f"4. INDICATIVOS DE ATENÇÃO METEOROLÓGICA ({len(alertas)} ATIVOS):")
    if alertas:
        for al in alertas[:8]:
            linhas_texto.append(f"  [{al['nivel_severidade']}] {al['municipio']}: {al['tipo_alerta']} ({al['valor_previsto']} {al['unidade']}) — {al['descricao']}")
        if len(alertas) > 8:
            linhas_texto.append(f"  ... e outros {len(alertas) - 8} avisos detalhados na plataforma.")
    else:
        linhas_texto.append("  Nenhum indicativo de condição meteorológica severa identificado para este período.")

    linhas_texto.append("------------------------------------------------------------------")
    linhas_texto.append("AVISO LEGAL / INSTITUCIONAL:")
    linhas_texto.append("Este boletim apresenta indicativos meteorológicos operacionais automatizados.")
    linhas_texto.append("Alertas oficiais e ordens de evacuação competem exclusivamente à Defesa Civil.")
    linhas_texto.append("==================================================================")

    texto_final = "\n".join(linhas_texto)

    return {
        "sucesso": True,
        "cabecalho": {
            "instituicao": "Centro de Monitoramento e Operações Ambientais — CEMOA",
            "orgao": "Governo do Estado do Amazonas / Defesa Civil",
            "emissao_manaus": agora_manaus,
            "ciclo_referencia": ciclo,
            "data_validade": data_formatada
        },
        "estatisticas": {
            "total_municipios": stats["total_mun"],
            "municipios_chuva_significativa": stats["mun_chuva_sig"],
            "maior_acumulado_p90": stats["max_p90"],
            "temp_maxima_estado": stats["max_temp"],
            "temp_minima_estado": stats["min_temp"]
        },
        "regioes": regioes,
        "polos": polos_data,
        "top_chuva": top_chuva,
        "top_calor": top_calor,
        "total_alertas": len(alertas),
        "alertas_destaque": alertas[:12],
        "texto_formatado": texto_final
    }
