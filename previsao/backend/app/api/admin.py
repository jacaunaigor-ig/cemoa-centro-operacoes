from fastapi import APIRouter, BackgroundTasks, HTTPException
from typing import Dict, Any, List
from app.core.database import get_connection
from app.scheduler.task_scheduler import task_scheduler
from app.models.schemas import ConfiguracaoUpdate
from app.services.openmeteo_engine import openmeteo_engine
from app.core.config import settings

router = APIRouter(prefix="/admin", tags=["Administração e Automação"])

@router.get("/status")
def get_admin_status():
    """Retorna o status em tempo real do agendador, da última execução e dos provedores de dados."""
    conn = get_connection()
    c = conn.cursor()

    # Busca configurações ativas
    c.execute("SELECT chave, valor, descricao FROM configuracoes;")
    configs = {r["chave"]: r["valor"] for r in c.fetchall()}

    # Últimas 5 rodadas
    c.execute("""
        SELECT id, modelo, tipo, ciclo_referencia, data_execucao, municipios_processados, 
               status, tempo_processamento_s, observacoes
        FROM rodadas 
        ORDER BY id DESC LIMIT 5;
    """)
    ultimas_rodadas = [dict(r) for r in c.fetchall()]

    # Últimos 15 logs
    c.execute("""
        SELECT id, nivel, modulo, mensagem, detalhes, criado_em 
        FROM logs_sistema 
        ORDER BY id DESC LIMIT 15;
    """)
    logs = [dict(r) for r in c.fetchall()]

    conn.close()

    # Consulta rápida de rodadas das fontes
    rodadas_fontes = openmeteo_engine.consultar_rodadas()

    return {
        "status_agendador": {
            "ativo": task_scheduler.is_running,
            "status_operacional": task_scheduler.current_task_status,
            "ultima_execucao": task_scheduler.last_run_time.isoformat() if task_scheduler.last_run_time else None,
            "ultima_execucao_sucesso": task_scheduler.last_successful_run.isoformat() if task_scheduler.last_successful_run else None,
            "ultimo_ciclo_processado": task_scheduler.last_processed_cycle,
            "mensagem_status": task_scheduler.last_log_message,
            "fuso_horario": settings.TIMEZONE
        },
        "configuracoes": configs,
        "provedores_dados": {
            "openmeteo_ecmwf": rodadas_fontes.get("ECMWF").isoformat() if rodadas_fontes.get("ECMWF") else "Aguardando sincronização",
            "openmeteo_icon": rodadas_fontes.get("ICON").isoformat() if rodadas_fontes.get("ICON") else "Aguardando sincronização",
            "ecmwf_opendata": "00 UTC (Diário, ~03h30 Manaus)"
        },
        "historico_rodadas": ultimas_rodadas,
        "logs_recentes": logs
    }

@router.post("/trigger-run")
async def trigger_manual_run(forcar: bool = False):
    """Dispara a execução imediata e manual dos scripts de previsão meteorológica."""
    if task_scheduler.current_task_status == "Em execução":
        raise HTTPException(status_code=409, detail="Uma execução já está em andamento. Aguarde a conclusão.")

    # Executa de forma assíncrona
    resultado = await task_scheduler.executar_rotina_previsao(origem="Disparo Manual pelo Painel Administrativo", forcar=forcar)
    return resultado

@router.post("/config")
def update_configuration(dados: ConfiguracaoUpdate):
    """Atualiza horários de execução diária e limiares de atenção meteorológica."""
    conn = get_connection()
    c = conn.cursor()

    if dados.horario_manha is not None:
        c.execute("UPDATE configuracoes SET valor = ?, atualizado_em = CURRENT_TIMESTAMP WHERE chave = 'horario_manha';", (dados.horario_manha,))
    if dados.horario_tarde is not None:
        c.execute("UPDATE configuracoes SET valor = ?, atualizado_em = CURRENT_TIMESTAMP WHERE chave = 'horario_tarde';", (dados.horario_tarde,))
    if dados.limiar_chuva_atencao is not None:
        c.execute("UPDATE configuracoes SET valor = ?, atualizado_em = CURRENT_TIMESTAMP WHERE chave = 'limiar_chuva_atencao';", (str(dados.limiar_chuva_atencao),))
    if dados.limiar_chuva_alerta is not None:
        c.execute("UPDATE configuracoes SET valor = ?, atualizado_em = CURRENT_TIMESTAMP WHERE chave = 'limiar_chuva_alerta';", (str(dados.limiar_chuva_alerta),))
    if dados.limiar_temp_alerta is not None:
        c.execute("UPDATE configuracoes SET valor = ?, atualizado_em = CURRENT_TIMESTAMP WHERE chave = 'limiar_temp_alerta';", (str(dados.limiar_temp_alerta),))
    if dados.limiar_vento_alerta is not None:
        c.execute("UPDATE configuracoes SET valor = ?, atualizado_em = CURRENT_TIMESTAMP WHERE chave = 'limiar_vento_alerta';", (str(dados.limiar_vento_alerta),))
    if dados.automacao_ativa is not None:
        c.execute("UPDATE configuracoes SET valor = ?, atualizado_em = CURRENT_TIMESTAMP WHERE chave = 'automacao_ativa';", (str(dados.automacao_ativa).lower(),))

    conn.commit()
    conn.close()

    return {"status": "sucesso", "mensagem": "Configurações atualizadas com sucesso."}
