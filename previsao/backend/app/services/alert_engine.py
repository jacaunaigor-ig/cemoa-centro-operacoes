import logging
from typing import List, Dict, Any
from app.core.config import settings

logger = logging.getLogger("cemoa.alerts")

class AlertEngine:
    @staticmethod
    def avaliar_previsao_diaria(codigo_ibge: str, municipio: str, dia: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Avalia um dia de previsão municipal e gera alertas e notas de atenção com base nos limiares."""
        alertas = []
        data_str = dia.get("data_previsao", "")
        
        # 1. Alerta de Chuva Intensa / Acumulado Elevado
        p90 = dia.get("chuva_p90", 0.0)
        p50 = dia.get("chuva_p50", 0.0)
        prob = dia.get("prob_chuva", 0.0)

        if p90 >= settings.THRESHOLD_RAIN_EMERGENCY_MM and prob >= 0.5:
            alertas.append({
                "codigo_ibge": codigo_ibge,
                "municipio": municipio,
                "data_evento": data_str,
                "tipo_alerta": "CHUVA_TORRENCIAL",
                "nivel_severidade": "EMERGENCIA",
                "valor_previsto": p90,
                "unidade": "mm/dia",
                "descricao": f"Possibilidade de chuva torrencial severa acumulada até {p90:.0f} mm (P90) com probabilidade de {prob:.0%}."
            })
        elif p90 >= settings.THRESHOLD_RAIN_ALERT_MM and prob >= 0.4:
            alertas.append({
                "codigo_ibge": codigo_ibge,
                "municipio": municipio,
                "data_evento": data_str,
                "tipo_alerta": "CHUVA_INTENSA",
                "nivel_severidade": "ALERTA",
                "valor_previsto": p90,
                "unidade": "mm/dia",
                "descricao": f"Previsão de chuva forte com potencial de acumulado de até {p90:.0f} mm (P90)."
            })
        elif p50 >= settings.THRESHOLD_RAIN_ATTENTION_MM or (p90 >= 15.0 and prob >= 0.5):
            alertas.append({
                "codigo_ibge": codigo_ibge,
                "municipio": municipio,
                "data_evento": data_str,
                "tipo_alerta": "CHUVA_MODERADA",
                "nivel_severidade": "ATENCAO",
                "valor_previsto": p50,
                "unidade": "mm/dia",
                "descricao": f"Chuva moderada a frequente no município (acumulado típico previsto de {p50:.0f} mm)."
            })

        # 2. Alerta de Calor Intenso e Extremo
        tmax = dia.get("temp_max")
        if tmax is not None:
            if tmax >= settings.THRESHOLD_TEMP_MAX_ALERT:
                alertas.append({
                    "codigo_ibge": codigo_ibge,
                    "municipio": municipio,
                    "data_evento": data_str,
                    "tipo_alerta": "CALOR_EXTREMO",
                    "nivel_severidade": "ALERTA",
                    "valor_previsto": tmax,
                    "unidade": "°C",
                    "descricao": f"Temperaturas máximas extremas previstas atingindo {tmax:.1f} °C."
                })
            elif tmax >= settings.THRESHOLD_TEMP_MAX_ATTENTION:
                alertas.append({
                    "codigo_ibge": codigo_ibge,
                    "municipio": municipio,
                    "data_evento": data_str,
                    "tipo_alerta": "CALOR_INTENSO",
                    "nivel_severidade": "ATENCAO",
                    "valor_previsto": tmax,
                    "unidade": "°C",
                    "descricao": f"Condição de calor elevado com máxima prevista de {tmax:.1f} °C."
                })

        # 3. Alerta de Rajadas de Vento
        rajada = dia.get("vento_rajada")
        if rajada is not None:
            if rajada >= 50.0:
                alertas.append({
                    "codigo_ibge": codigo_ibge,
                    "municipio": municipio,
                    "data_evento": data_str,
                    "tipo_alerta": "RAJADA_VENTO_FORTE",
                    "nivel_severidade": "ALERTA",
                    "valor_previsto": rajada,
                    "unidade": "km/h",
                    "descricao": f"Rajadas de vento fortes de até {rajada:.0f} km/h previstas."
                })
            elif rajada >= settings.THRESHOLD_WIND_GUST_ALERT_KMH:
                alertas.append({
                    "codigo_ibge": codigo_ibge,
                    "municipio": municipio,
                    "data_evento": data_str,
                    "tipo_alerta": "VENTO_MODERADO",
                    "nivel_severidade": "ATENCAO",
                    "valor_previsto": rajada,
                    "unidade": "km/h",
                    "descricao": f"Rajadas de vento moderadas podendo atingir {rajada:.0f} km/h."
                })

        # 4. Alerta de Umidade Relativa Baixa (Ar Seco)
        ur_min = dia.get("ur_min")
        if ur_min is not None and ur_min <= 30.0:
            alertas.append({
                "codigo_ibge": codigo_ibge,
                "municipio": municipio,
                "data_evento": data_str,
                "tipo_alerta": "AR_SECO",
                "nivel_severidade": "ALERTA" if ur_min <= 20.0 else "ATENCAO",
                "valor_previsto": ur_min,
                "unidade": "%",
                "descricao": f"Índice de umidade relativa mínima crítico de {ur_min:.0f}%."
            })

        return alertas

alert_engine = AlertEngine()
