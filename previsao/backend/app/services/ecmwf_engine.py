import logging
from pathlib import Path
from typing import Dict, List, Any, Optional
import pandas as pd
import numpy as np

logger = logging.getLogger("cemoa.ecmwf")

class EcmwfEngine:
    @staticmethod
    def listar_rodadas_disco(raiz_busca: Path) -> List[Dict[str, Any]]:
        """Varre os diretórios procurando por rodadas ECMWF gravadas no disco."""
        rodadas = []
        candidatos = list(raiz_busca.glob("202*")) + list((raiz_busca / "dados_am").glob("202*"))
        
        for p in candidatos:
            if p.is_dir() and len(p.name) == 10 and p.name.isdigit():
                # Verifica a presença dos arquivos de produto gerados
                tem_p50 = (p / "chuva_p50.nc").exists()
                tem_prob10 = (p / "chuva_prob10.nc").exists()
                tem_tmax = (p / "tmax.nc").exists()
                
                # Checa se há figuras ou CSV correspondentes em saida_am ou no próprio dir
                saida_dir = raiz_busca / "saida_am" / p.name
                csv_file = saida_dir / "municipios.csv"
                if not csv_file.exists():
                    csv_file = p / "municipios.csv"

                rodadas.append({
                    "ciclo": p.name,
                    "caminho": str(p),
                    "tem_netcdf": tem_p50 and tem_prob10,
                    "tem_tmax": tem_tmax,
                    "tem_csv": csv_file.exists(),
                    "caminho_csv": str(csv_file) if csv_file.exists() else None
                })
        return sorted(rodadas, key=lambda x: x["ciclo"], reverse=True)

    @staticmethod
    def carregar_tabela_municipios_csv(caminho_csv: str) -> Optional[pd.DataFrame]:
        """Carrega a tabela municipios.csv gerada pelo previsao_amazonas.py."""
        p = Path(caminho_csv)
        if p.exists():
            try:
                df = pd.read_csv(p, encoding="utf-8-sig")
                df["codigo"] = df["codigo"].astype(str)
                return df
            except Exception as e:
                logger.error(f"Erro ao ler CSV de municípios {caminho_csv}: {e}")
        return None

ecmwf_engine = EcmwfEngine()
