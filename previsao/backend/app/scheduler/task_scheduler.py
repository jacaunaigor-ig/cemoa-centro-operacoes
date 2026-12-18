import asyncio
import logging
from datetime import datetime, date, time
from typing import Dict, Any, Optional, List
import zoneinfo
import sqlite3

from app.core.config import settings
from app.core.database import get_connection
from app.services.spatial_engine import spatial_engine, CIDADES_AM
from app.services.openmeteo_engine import openmeteo_engine
from app.services.alert_engine import alert_engine

logger = logging.getLogger("cemoa.scheduler")

class TaskScheduler:
    def __init__(self):
        self.is_running = False
        self.current_task_status = "Aguardando"
        self.last_run_time: Optional[datetime] = None
        self.last_successful_run: Optional[datetime] = None
        self.last_processed_cycle: Optional[str] = None
        self.last_log_message = "Sistema operacional pronto para agendamento."
        self._bg_task: Optional[asyncio.Task] = None
        self.tz = zoneinfo.ZoneInfo(settings.TIMEZONE)

    def iniciar(self):
        """Inicia o loop assíncrono de monitoramento e agendamento."""
        if not self.is_running:
            self.is_running = True
            self._bg_task = asyncio.create_task(self._loop_agendamento())
            logger.info("Agendador de previsões meteorológicas ativado.")

    def parar(self):
        """Pára o loop do agendador."""
        self.is_running = False
        if self._bg_task:
            self._bg_task.cancel()
            logger.info("Agendador desativado.")

    async def _loop_agendamento(self):
        """Loop que verifica a cada minuto se é o momento de rodar (06h30 ou 18h30)."""
        while self.is_running:
            try:
                agora_manaus = datetime.now(self.tz)
                hora_minuto = agora_manaus.strftime("%H:%M")
                
                # Lê configurações atualizadas do banco de dados
                conn = get_connection()
                c = conn.cursor()
                c.execute("SELECT valor FROM configuracoes WHERE chave = 'horario_manha';")
                row_m = c.fetchone()
                horario_manha = row_m["valor"] if row_m else settings.MORNING_RUN_TIME

                c.execute("SELECT valor FROM configuracoes WHERE chave = 'horario_tarde';")
                row_t = c.fetchone()
                horario_tarde = row_t["valor"] if row_t else settings.EVENING_RUN_TIME

                c.execute("SELECT valor FROM configuracoes WHERE chave = 'automacao_ativa';")
                row_a = c.fetchone()
                ativa = row_a["valor"].lower() == "true" if row_a else True
                conn.close()

                if ativa and hora_minuto in (horario_manha, horario_tarde) and agora_manaus.second < 20:
                    logger.info(f"Disparo automático acionado no horário {hora_minuto} (fuso Manaus).")
                    await self.executar_rotina_previsao(origem=f"Automático ({hora_minuto})")
                    await asyncio.sleep(60)

            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Erro no loop do agendador: {e}")
                self._gravar_log("ERRO", "scheduler", f"Erro no loop de agendamento: {str(e)}")

            await asyncio.sleep(15)

    async def executar_rotina_previsao(self, origem: str = "Manual", forcar: bool = False) -> Dict[str, Any]:
        """Executa a rotina completa com processamento concorrente assíncrono de alto desempenho."""
        if self.current_task_status == "Em execução":
            return {"status": "ocupado", "mensagem": "Uma rotina de previsão já está em andamento."}

        self.current_task_status = "Em execução"
        inicio = datetime.now()
        agora_manaus = datetime.now(self.tz)
        ciclo_sugerido = agora_manaus.strftime("%Y%m%d%H")
        
        self._gravar_log("INFO", "rotina", f"Iniciando rotina de previsão concorrente [{origem}]...")

        conn = get_connection()
        cursor = conn.cursor()

        # Verifica se o ciclo já existe
        if not forcar:
            cursor.execute("""
                SELECT id, ciclo_referencia, data_execucao, status 
                FROM rodadas 
                WHERE ciclo_referencia = ? AND status IN ('CONCLUIDO', 'CONCLUIDO_COM_RESSALVAS')
                ORDER BY id DESC LIMIT 1;
            """, (ciclo_sugerido,))
            existente = cursor.fetchone()
            if existente:
                self.current_task_status = "Aguardando disponibilização dos dados"
                self.last_log_message = f"Ciclo {ciclo_sugerido} já foi processado anteriormente. Aguardando novo ciclo."
                self._gravar_log("AVISO", "rotina", self.last_log_message)
                conn.close()
                return {
                    "status": "aguardando_dados",
                    "mensagem": self.last_log_message,
                    "ciclo": ciclo_sugerido
                }

        # Cria registro da rodada
        cursor.execute("""
            INSERT INTO rodadas (modelo, tipo, ciclo_referencia, data_execucao, data_referencia_utc, status, observacoes)
            VALUES (?, ?, ?, ?, ?, ?, ?);
        """, (
            "ECMWF ENS/HRES + ICON (Consenso Combinado)",
            "MUNICIPAL_OPERACIONAL_CONCORRENTE",
            ciclo_sugerido,
            inicio,
            datetime.utcnow(),
            "EM_PROCESSAMENTO",
            f"Origem: {origem}"
        ))
        rodada_id = cursor.lastrowid
        conn.commit()

        # Processamento Concorrente de Alto Desempenho com Semáforo (4 conexões simultâneas: acima disso o Open-Meteo recusa pedidos)
        semaphore = asyncio.Semaphore(4)

        async def processar_cidade(nome: str, lat: float, lon: float, fuso: str, cod_ibge: str):
            async with semaphore:
                try:
                    res = await asyncio.to_thread(
                        openmeteo_engine.processar_municipio,
                        lat=lat, lon=lon, tz=fuso, dias_passados=0, dias_futuros=7
                    )
                    return {"sucesso": True, "nome": nome, "cod_ibge": cod_ibge, "resultado": res}
                except Exception as err:
                    logger.warning(f"Erro ao processar {nome}: {err}")
                    return {"sucesso": False, "nome": nome, "cod_ibge": cod_ibge, "erro": str(err)}

        tarefas = [
            processar_cidade(nome, lat, lon, fuso, cod)
            for nome, (lat, lon, fuso, cod) in CIDADES_AM.items()
        ]

        resultados_coleta = list(await asyncio.gather(*tarefas))

        # Segunda passada, uma cidade por vez, para quem falhou na primeira (limite de requisições).
        for _ in range(2):
            pendentes = [i for i, r in enumerate(resultados_coleta) if not r["sucesso"]]
            if not pendentes:
                break
            await asyncio.sleep(5)
            for i in pendentes:
                nome, cod = resultados_coleta[i]["nome"], resultados_coleta[i]["cod_ibge"]
                lat, lon, fuso, _cod = CIDADES_AM[nome]
                resultados_coleta[i] = await processar_cidade(nome, lat, lon, fuso, cod)

        municipios_sucesso = 0
        total_municipios = len(CIDADES_AM)

        # Inserção em lote no banco
        try:
            for item in resultados_coleta:
                if not item["sucesso"]:
                    continue
                
                cod_ibge = item["cod_ibge"]
                nome = item["nome"]
                res = item["resultado"]

                for dia in res["dias"]:
                    ecmwf = dia.get("ecmwf") or {}
                    icon = dia.get("icon") or {}
                    cursor.execute("""
                        INSERT INTO previsoes_diarias (
                            rodada_id, codigo_ibge, municipio, regiao, data_previsao, dia_semana,
                            chuva_p50, chuva_p90, prob_chuva, categoria_chuva, periodo_chuva,
                            temp_max, temp_min, sensacao_termica, ur_min, ur_max,
                            vento_vel, vento_dir, vento_rajada, consenso_nivel, consenso_texto,
                            chuva_p50_ecmwf, chuva_p90_ecmwf, prob_ecmwf, temp_max_ecmwf, temp_min_ecmwf,
                            chuva_p50_icon, chuva_p90_icon, prob_icon, temp_max_icon, temp_min_icon
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                    """, (
                        rodada_id, cod_ibge, nome, "Amazonas", dia["data_previsao"], dia["dia_semana"],
                        dia["chuva_p50"], dia["chuva_p90"], dia["prob_chuva"], dia["categoria_chuva"], dia["periodo_chuva"],
                        dia["temp_max"], dia["temp_min"], dia["sensacao_termica"], dia["ur_min"], dia["ur_max"],
                        dia["vento_vel"], dia["vento_dir"], dia["vento_rajada"], dia["consenso_nivel"], dia["consenso_texto"],
                        ecmwf.get("p50"), ecmwf.get("p90"), ecmwf.get("prob"), ecmwf.get("temp_max"), ecmwf.get("temp_min"),
                        icon.get("p50"), icon.get("p90"), icon.get("prob"), icon.get("temp_max"), icon.get("temp_min"),
                    ))

                    # Avaliação de alertas
                    alertas_gerados = alert_engine.avaliar_previsao_diaria(cod_ibge, nome, dia)
                    for al in alertas_gerados:
                        cursor.execute("""
                            INSERT INTO alertas_meteorologicos (
                                rodada_id, codigo_ibge, municipio, data_evento, tipo_alerta,
                                nivel_severidade, valor_previsto, unidade, descricao
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                        """, (
                            rodada_id, al["codigo_ibge"], al["municipio"], al["data_evento"], al["tipo_alerta"],
                            al["nivel_severidade"], al["valor_previsto"], al["unidade"], al["descricao"]
                        ))

                municipios_sucesso += 1

            fim = datetime.now()
            tempo_total = (fim - inicio).total_seconds()
            if municipios_sucesso == 0:
                # Nenhum município respondeu: não grava rodada vazia como concluída.
                primeiro_erro = next((i.get("erro", "") for i in resultados_coleta if not i["sucesso"]), "")
                detalhe = f"Nenhum dos {total_municipios} municípios foi processado. {primeiro_erro[:200]}".strip()
                cursor.execute(
                    "UPDATE rodadas SET status = 'FALHA', municipios_processados = 0, tempo_processamento_s = ?, observacoes = ? WHERE id = ?;",
                    (tempo_total, detalhe, rodada_id),
                )
                conn.commit()
                self.current_task_status = "Falha"
                self.last_log_message = detalhe
                self._gravar_log("ERRO", "rotina", detalhe)
                return {"status": "falha", "rodada_id": rodada_id, "ciclo": ciclo_sugerido, "municipios_processados": 0, "mensagem": "Não foi possível baixar ECMWF e ICON (sem resposta do servidor de dados). A última rodada válida foi mantida."}
            status_final = "CONCLUIDO" if municipios_sucesso == total_municipios else "CONCLUIDO_COM_RESSALVAS"

            cursor.execute("""
                UPDATE rodadas 
                SET status = ?, municipios_processados = ?, tempo_processamento_s = ?
                WHERE id = ?;
            """, (status_final, municipios_sucesso, tempo_total, rodada_id))
            conn.commit()

            self.current_task_status = "Concluído" if status_final == "CONCLUIDO" else "Concluído com ressalvas"
            self.last_run_time = fim
            self.last_successful_run = fim
            self.last_processed_cycle = ciclo_sugerido
            self.last_log_message = f"Processamento concluído em {tempo_total:.1f}s ({municipios_sucesso}/{total_municipios} municípios)."

            self._gravar_log("INFO", "rotina", self.last_log_message)

            return {
                "status": "sucesso",
                "rodada_id": rodada_id,
                "ciclo": ciclo_sugerido,
                "municipios_processados": municipios_sucesso,
                "tempo_segundos": tempo_total,
                "mensagem": self.last_log_message
            }

        except Exception as e:
            fim = datetime.now()
            tempo_total = (fim - inicio).total_seconds()
            cursor.execute("UPDATE rodadas SET status = 'FALHA', observacoes = ? WHERE id = ?;", (str(e), rodada_id))
            conn.commit()
            self.current_task_status = "Falha"
            self.last_log_message = f"Falha na rotina: {str(e)}"
            self._gravar_log("ERRO", "rotina", self.last_log_message)
            return {"status": "falha", "rodada_id": rodada_id, "mensagem": self.last_log_message}
        finally:
            conn.close()

    def _gravar_log(self, nivel: str, modulo: str, mensagem: str, detalhes: str = ""):
        try:
            conn = get_connection()
            c = conn.cursor()
            c.execute("INSERT INTO logs_sistema (nivel, modulo, mensagem, detalhes) VALUES (?, ?, ?, ?);",
                      (nivel, modulo, mensagem, detalhes))
            conn.commit()
            conn.close()
        except Exception:
            pass

task_scheduler = TaskScheduler()
