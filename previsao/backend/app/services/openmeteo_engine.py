import logging
import time
import requests
import warnings
import numpy as np
import pandas as pd
from typing import Dict, List, Tuple, Any, Optional
from datetime import datetime

logger = logging.getLogger("cemoa.openmeteo")

API_FORECAST = "https://api.open-meteo.com/v1/forecast"
API_ENSEMBLE = "https://ensemble-api.open-meteo.com/v1/ensemble"


def _get_com_tentativas(url: str, params: Dict[str, Any], tentativas: int = 4) -> requests.Response:
    """GET com nova tentativa para limite de requisições (429), erro 5xx e falha de rede.

    Sem isso, um soluço do Open-Meteo derrubava municípios inteiros da rodada.
    Erro 4xx diferente de 429 é definitivo e volta na hora.
    """
    ultimo: Optional[Exception] = None
    for i in range(tentativas):
        try:
            r = requests.get(url, params=params, timeout=30)
            if r.status_code == 429 or r.status_code >= 500:
                ultimo = requests.HTTPError(f"HTTP {r.status_code}", response=r)
            else:
                return r
        except requests.RequestException as err:
            ultimo = err
        if i < tentativas - 1:
            time.sleep(1.5 * (i + 1))
    raise ultimo or RuntimeError("sem resposta do Open-Meteo")

VARS_DET = ["temperature_2m", "relative_humidity_2m", "dew_point_2m", "precipitation",
            "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m", "apparent_temperature"]

MODELOS_DET = {
    "ecmwf_ifs": "ECMWF",
    "icon_seamless": "ICON"
}

ENSEMBLES = {
    "ECMWF": ["ecmwf_ifs025"],
    "ICON":  ["dwd_icon_seamless_eps", "icon_seamless_eps", "icon_seamless"]
}

PERIODOS = [
    ("Madrugada", 0, 6, "de madrugada"),
    ("Manhã", 6, 12, "pela manhã"),
    ("Tarde", 12, 18, "à tarde"),
    ("Noite", 18, 24, "à noite")
]
RUMOS = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"]
DIAS_SEMANA = ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"]
DIAS_LONGO = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"]

def _recorte_modelo(ens_d: pd.DataFrame, rotulo: str, dia: pd.Timestamp, df_det: pd.DataFrame, coluna_temp: str):
    """P50, P90 e chance de um ensemble, com a temperatura determinística do mesmo modelo."""
    cols = [c for c in ens_d.columns if c.startswith(rotulo + ":")]
    if len(cols) < 2 or dia not in ens_d.index:
        return None
    vals = pd.to_numeric(ens_d.loc[dia, cols], errors="coerce").dropna()
    if vals.empty:
        return None
    janela = slice(dia, dia + pd.Timedelta("23h"))
    temps = df_det[coluna_temp][janela].dropna() if coluna_temp in df_det.columns else pd.Series(dtype=float)
    tmax = float(temps.max()) if not temps.empty else None
    tmin = float(temps.min()) if not temps.empty else None
    return {
        "p50": round(float(vals.median()), 1),
        "p90": round(float(vals.quantile(0.90)), 1),
        "prob": round(float((vals >= 1.0).mean()), 2),
        "temp_max": round(tmax, 1) if tmax is not None else None,
        "temp_min": round(tmin, 1) if tmin is not None else None,
    }

def _rumo(graus):
    if graus is None or not np.isfinite(graus):
        return "—"
    return RUMOS[int(((graus % 360) + 22.5) // 45) % 8]

def _categoria_chuva(prob: float) -> str:
    if prob >= 0.8:
        return "Chuva muito provável"
    if prob >= 0.5:
        return "Chuva provável"
    if prob >= 0.2:
        return "Chuva possível"
    return "Pouca chance de chuva"

def _confianca(probs: Dict[str, float], probs_signif: Dict[str, float], k: int) -> Tuple[int, str]:
    vals = [v for v in probs.values() if np.isfinite(v)]
    sig = [v for v in probs_signif.values() if np.isfinite(v)]
    nota = ""
    if len(vals) >= 2 and sig and max(sig) < 0.2:
        nivel, nota = 3, "chuva fraca"
    elif len(vals) >= 2:
        dif = max(vals) - min(vals)
        nivel = 3 if dif <= 0.2 else 2 if dif <= 0.4 else 1
    else:
        return 0, "só 1 ensemble"
    if k >= 4:
        nivel = min(nivel, 2)
    return nivel, nota

def _periodo_cartao(prob_1mm: pd.Series, dia: pd.Timestamp) -> Optional[str]:
    s = prob_1mm[dia:dia + pd.Timedelta("23h")]
    if s.empty:
        return None
    vals = [s[(s.index.hour >= a) & (s.index.hour < b)].max() for _, a, b, _ in PERIODOS]
    m = np.nanmax(vals) if len(vals) else 0
    if not np.isfinite(m) or m < 0.15:
        return None
    idx = [i for i, v in enumerate(vals) if np.isfinite(v) and v >= max(0.15, 0.7 * m)]
    if not idx:
        return None
    nomes = [PERIODOS[i][0] for i in idx]
    return nomes[0] if len(nomes) == 1 else ", ".join(nomes[:-1]) + " e " + nomes[-1]

def _media_direcao(graus):
    """Média vetorial da direção do vento: 350° e 10° dão norte, não 180°."""
    valores = np.asarray(graus.dropna(), dtype=float)
    if valores.size == 0:
        return None
    rad = np.deg2rad(valores)
    x, y = np.cos(rad).mean(), np.sin(rad).mean()
    if np.hypot(x, y) < 1e-6:
        return None
    return float(np.rad2deg(np.arctan2(y, x)) % 360)


class OpenMeteoEngine:
    @classmethod
    def consultar_rodadas(cls) -> Dict[str, Optional[datetime]]:
        """Consulta as rodadas em tempo real dos modelos no Open-Meteo."""
        out = {"ECMWF": None, "ICON": None}
        candidatos = {
            "ECMWF": [("api", "ecmwf_ifs"), ("api", "ecmwf_ifs025")],
            "ICON": [("api", "dwd_icon")]
        }
        for mod, dirs in candidatos.items():
            for host, pasta in dirs:
                try:
                    r = requests.get(f"https://{host}.open-meteo.com/data/{pasta}/static/meta.json", timeout=10)
                    if r.status_code == 200:
                        t = pd.Timestamp(r.json()["last_run_initialisation_time"], unit="s")
                        out[mod] = t.to_pydatetime()
                        break
                except Exception:
                    continue
        return out

    @classmethod
    def processar_municipio(cls, lat: float, lon: float, tz: str = "America/Manaus",
                            dias_passados: int = 0, dias_futuros: int = 7) -> Dict[str, Any]:
        """Executa a coleta e o cálculo meteorológico multi-modelo para o município."""
        # 1. Download Determinístico
        params_det = {
            "latitude": lat,
            "longitude": lon,
            "timezone": tz,
            "past_days": dias_passados,
            "forecast_days": dias_futuros,
            "hourly": ",".join(VARS_DET),
            "models": ",".join(MODELOS_DET.keys())
        }
        r_det = _get_com_tentativas(API_FORECAST, params_det)
        r_det.raise_for_status()
        raw_det = r_det.json()["hourly"]
        df_det = pd.DataFrame(raw_det)
        df_det["time"] = pd.to_datetime(df_det["time"])
        df_det = df_det.set_index("time")

        # 2. Download Ensembles (ECMWF e ICON)
        membros_list = []
        ens_usado = {}
        for rotulo, cands in ENSEMBLES.items():
            for m in cands:
                try:
                    p_ens = {
                        "latitude": lat,
                        "longitude": lon,
                        "timezone": tz,
                        "past_days": dias_passados,
                        "forecast_days": dias_futuros,
                        "hourly": "precipitation",
                        "models": m
                    }
                    r_ens = _get_com_tentativas(API_ENSEMBLE, p_ens)
                    if r_ens.status_code == 200:
                        df_ens = pd.DataFrame(r_ens.json()["hourly"])
                        df_ens["time"] = pd.to_datetime(df_ens["time"])
                        df_ens = df_ens.set_index("time")
                        cols = [c for c in df_ens.columns if c.startswith("precipitation")]
                        if len(cols) >= 2:
                            membros_list.append(df_ens[cols].add_prefix(f"{rotulo}:"))
                            ens_usado[rotulo] = m
                            break
                except Exception as e:
                    logger.warning(f"Tentativa ensemble {m} falhou: {e}")
                    continue

        if not membros_list:
            raise RuntimeError("Nenhum ensemble retornou dados válidos no Open-Meteo.")

        df_membros = pd.concat(membros_list, axis=1)

        # 3. Estatísticas e Resamples
        # 3.1 Resample 3 horas para chance de chuva
        ens3 = df_membros.resample("3h").sum(min_count=1)
        n3 = ens3.notna().sum(axis=1).replace(0, np.nan)
        prob3 = pd.DataFrame({l: (ens3 >= l).sum(axis=1) / n3 for l in [0.1, 1.0, 5.0, 10.0]})
        prob_1mm = prob3[1.0]

        # 3.2 Resample Diário do Ensemble
        ens_d = df_membros.resample("1D").sum(min_count=1)
        n_d = ens_d.notna().sum(axis=1).replace(0, np.nan)
        
        diario_stats = pd.DataFrame({
            "p10": ens_d.quantile(0.10, axis=1),
            "p25": ens_d.quantile(0.25, axis=1),
            "p50": ens_d.median(axis=1),
            "p75": ens_d.quantile(0.75, axis=1),
            "p90": ens_d.quantile(0.90, axis=1),
            "prob": (ens_d >= 1.0).sum(axis=1) / n_d
        })

        # Concordância entre ensembles
        rots = list(dict.fromkeys(c.split(":")[0] for c in df_membros.columns))
        por_ens, por_ens5 = {}, {}
        for r in rots:
            cols_r = [c for c in ens_d.columns if c.startswith(r + ":")]
            x = ens_d[cols_r]
            n_ok = x.notna().sum(axis=1).replace(0, np.nan)
            por_ens[r] = (x >= 1.0).sum(axis=1) / n_ok
            por_ens5[r] = (x >= 5.0).sum(axis=1) / n_ok

        # 3.3 Variáveis determinísticas
        col_t_ecmwf = "temperature_2m_ecmwf_ifs" if "temperature_2m_ecmwf_ifs" in df_det else "temperature_2m"
        col_t_icon = "temperature_2m_icon_seamless" if "temperature_2m_icon_seamless" in df_det else col_t_ecmwf
        col_ur = "relative_humidity_2m_ecmwf_ifs" if "relative_humidity_2m_ecmwf_ifs" in df_det else "relative_humidity_2m"
        col_vento = "wind_speed_10m_ecmwf_ifs" if "wind_speed_10m_ecmwf_ifs" in df_det else "wind_speed_10m"
        col_dir = "wind_direction_10m_ecmwf_ifs" if "wind_direction_10m_ecmwf_ifs" in df_det else "wind_direction_10m"
        col_rajada = "wind_gusts_10m_ecmwf_ifs" if "wind_gusts_10m_ecmwf_ifs" in df_det else "wind_gusts_10m"
        col_sens = "apparent_temperature_ecmwf_ifs" if "apparent_temperature_ecmwf_ifs" in df_det else "apparent_temperature"

        dias_processados = []
        datas_disponiveis = diario_stats.index[:dias_futuros]

        for k, dd in enumerate(datas_disponiveis):
            janela = slice(dd, dd + pd.Timedelta("23h"))
            p = float(diario_stats.loc[dd, "prob"])
            p50 = float(diario_stats.loc[dd, "p50"])
            p90 = float(diario_stats.loc[dd, "p90"])

            # Temperatura
            sub_t_ecmwf = df_det[col_t_ecmwf][janela].dropna()
            sub_t_icon = df_det[col_t_icon][janela].dropna()
            tmax = float(sub_t_ecmwf.max()) if not sub_t_ecmwf.empty else None
            tmin = float(sub_t_ecmwf.min()) if not sub_t_ecmwf.empty else None

            # Umidade
            sub_ur = df_det[col_ur][janela].dropna()
            ur_min = float(sub_ur.min()) if not sub_ur.empty else None
            ur_max = float(sub_ur.max()) if not sub_ur.empty else None

            # Vento
            sub_vento = df_det[col_vento][janela].dropna()
            sub_dir = df_det[col_dir][janela].dropna()
            sub_rajada = df_det[col_rajada][janela].dropna()
            v_vel = float(sub_vento.mean()) if not sub_vento.empty else None
            v_dir = _media_direcao(sub_dir)
            v_raj = float(sub_rajada.max()) if not sub_rajada.empty else None

            # Sensação
            sub_sens = df_det[col_sens][janela].dropna()
            sens = float(sub_sens.max()) if not sub_sens.empty else None

            # Consenso
            nivel_conf, nota_conf = _confianca(
                {r: float(por_ens[r].get(dd, np.nan)) for r in rots},
                {r: float(por_ens5[r].get(dd, np.nan)) for r in rots},
                k
            )

            per_str = _periodo_cartao(prob_1mm, dd)
            cat_str = _categoria_chuva(p)
            ecmwf = _recorte_modelo(ens_d, "ECMWF", dd, df_det, col_t_ecmwf)
            icon = _recorte_modelo(ens_d, "ICON", dd, df_det, col_t_icon)

            dias_processados.append({
                "data_previsao": dd.strftime("%Y-%m-%d"),
                "dia_semana": DIAS_SEMANA[dd.weekday()],
                "dia_semana_longo": DIAS_LONGO[dd.weekday()],
                "chuva_p50": round(p50, 1),
                "chuva_p90": round(p90, 1),
                "prob_chuva": round(p, 2),
                "categoria_chuva": cat_str,
                "periodo_chuva": per_str,
                "temp_max": round(tmax, 1) if tmax is not None else None,
                "temp_min": round(tmin, 1) if tmin is not None else None,
                "sensacao_termica": round(sens, 1) if sens is not None else None,
                "ur_min": round(ur_min, 1) if ur_min is not None else None,
                "ur_max": round(ur_max, 1) if ur_max is not None else None,
                "vento_vel": round(v_vel, 1) if v_vel is not None else None,
                "vento_dir": round(v_dir, 1) if v_dir is not None else None,
                "vento_rumo": _rumo(v_dir),
                "vento_rajada": round(v_raj, 1) if v_raj is not None else None,
                "consenso_nivel": nivel_conf,
                "consenso_texto": ["n/d", "baixo", "médio", "alto"][nivel_conf],
                "ecmwf": ecmwf,
                "icon": icon,
            })

        # 4. Geração da Frase do Boletim (conforme painel_resumo.py)
        frase_boletim = ""
        if len(dias_processados) >= 1:
            d0 = dias_processados[0]
            frase_boletim = f"Hoje ({d0['dia_semana_longo']}, {d0['data_previsao']}): {d0['categoria_chuva'].lower()}"
            if d0['periodo_chuva'] and d0['prob_chuva'] >= 0.2:
                frase_boletim += f", principalmente {d0['periodo_chuva'].lower()}"
            if d0['prob_chuva'] >= 0.2 and d0['chuva_p90'] >= 1:
                tip = "< 1 mm" if d0['chuva_p50'] < 1 else f"≈ {d0['chuva_p50']:.0f} mm"
                frase_boletim += f" ({tip}, podendo chegar a {d0['chuva_p90']:.0f} mm)"
            if d0['temp_max'] is not None:
                frase_boletim += f". Máxima de {d0['temp_max']:.0f} °C"
            if d0['sensacao_termica'] is not None and d0['sensacao_termica'] >= 38:
                frase_boletim += f", sensação térmica de até {d0['sensacao_termica']:.0f} °C"
            if d0['vento_rajada'] is not None and d0['vento_rajada'] >= 40:
                frase_boletim += f". Rajadas de vento de até {d0['vento_rajada']:.0f} km/h"
            frase_boletim += "."

        # 5. Séries Horárias (para gráficos de 24h a 72h)
        series_horarias = []
        for ts, row in df_det.iloc[:72].iterrows():
            prob_3h_val = float(prob3.loc[ts, 1.0]) if ts in prob3.index and 1.0 in prob3.columns else 0.0
            series_horarias.append({
                "time": ts.strftime("%Y-%m-%d %H:%M"),
                "temp_ecmwf": round(float(row.get(col_t_ecmwf, 0)), 1),
                "temp_icon": round(float(row.get(col_t_icon, 0)), 1) if col_t_icon in row else None,
                "umidade": round(float(row.get(col_ur, 0)), 1),
                "chuva": round(float(row.get("precipitation", 0)), 1),
                "prob_chuva_3h": round(prob_3h_val, 2)
            })

        return {
            "dias": dias_processados,
            "frase_boletim": frase_boletim,
            "series_horarias": series_horarias,
            "modelos_usados": list(MODELOS_DET.values()),
            "ensembles_usados": list(ens_usado.keys()),
            "total_membros": df_membros.shape[1]
        }

openmeteo_engine = OpenMeteoEngine()
