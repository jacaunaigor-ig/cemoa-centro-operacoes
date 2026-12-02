import json
import logging
from pathlib import Path
from typing import Dict, List, Any, Optional
from app.core.config import settings

logger = logging.getLogger("cemoa.spatial")

# Dicionário oficial com coordenadas das sedes dos 62 municípios e fusos horários (extraído de painel_previsao.py)
CIDADES_AM = {
    "Manaus":                    (-3.12, -60.02, "America/Manaus", "1302603"),
    "Alvarães":                  (-3.23, -64.80, "America/Manaus", "1300029"),
    "Amaturá":                   (-3.37, -68.20, "America/Manaus", "1300060"),
    "Anamã":                     (-3.57, -61.40, "America/Manaus", "1300086"),
    "Anori":                     (-3.75, -61.66, "America/Manaus", "1300102"),
    "Apuí":                      (-7.19, -59.90, "America/Manaus", "1300144"),
    "Atalaia do Norte":          (-4.37, -70.20, "America/Eirunepe", "1300201"),
    "Autazes":                   (-3.59, -59.13, "America/Manaus", "1300300"),
    "Barcelos":                  (-0.98, -62.93, "America/Manaus", "1300409"),
    "Barreirinha":               (-2.80, -57.07, "America/Manaus", "1300508"),
    "Benjamin Constant":         (-4.38, -70.03, "America/Eirunepe", "1300607"),
    "Beruri":                    (-3.90, -61.36, "America/Manaus", "1300631"),
    "Boa Vista do Ramos":        (-2.97, -57.59, "America/Manaus", "1300680"),
    "Boca do Acre":              (-8.74, -67.39, "America/Eirunepe", "1300706"),
    "Borba":                     (-4.39, -59.59, "America/Manaus", "1300805"),
    "Caapiranga":                (-3.32, -61.22, "America/Manaus", "1300839"),
    "Canutama":                  (-6.53, -64.40, "America/Manaus", "1300904"),
    "Carauari":                  (-4.88, -66.91, "America/Manaus", "1301001"),
    "Careiro":                   (-3.77, -60.37, "America/Manaus", "1301100"),
    "Careiro da Várzea":         (-3.31, -59.56, "America/Manaus", "1301159"),
    "Coari":                     (-4.09, -63.14, "America/Manaus", "1301209"),
    "Codajás":                   (-3.83, -62.07, "America/Manaus", "1301308"),
    "Eirunepé":                  (-6.66, -69.87, "America/Eirunepe", "1301407"),
    "Envira":                    (-7.44, -70.03, "America/Eirunepe", "1301506"),
    "Fonte Boa":                 (-2.52, -66.09, "America/Manaus", "1301605"),
    "Guajará":                   (-7.54, -72.59, "America/Eirunepe", "1301654"),
    "Humaitá":                   (-7.51, -63.03, "America/Manaus", "1301704"),
    "Ipixuna":                   (-7.05, -71.69, "America/Eirunepe", "1301803"),
    "Iranduba":                  (-3.27, -60.19, "America/Manaus", "1301852"),
    "Itacoatiara":               (-3.14, -58.44, "America/Manaus", "1301902"),
    "Itamarati":                 (-6.44, -68.24, "America/Eirunepe", "1301951"),
    "Itapiranga":                (-2.74, -58.03, "America/Manaus", "1302009"),
    "Japurá":                    (-1.88, -66.93, "America/Manaus", "1302108"),
    "Juruá":                     (-3.48, -66.07, "America/Manaus", "1302207"),
    "Jutaí":                     (-2.76, -66.76, "America/Eirunepe", "1302306"),
    "Lábrea":                    (-7.26, -64.79, "America/Eirunepe", "1302405"),
    "Manacapuru":                (-3.29, -60.62, "America/Manaus", "1302504"),
    "Manaquiri":                 (-3.44, -60.46, "America/Manaus", "1302553"),
    "Manicoré":                  (-5.80, -61.29, "America/Manaus", "1302702"),
    "Maraã":                     (-1.85, -65.57, "America/Manaus", "1302801"),
    "Maués":                     (-3.39, -57.71, "America/Manaus", "1302900"),
    "Nhamundá":                  (-2.21, -56.71, "America/Manaus", "1303007"),
    "Nova Olinda do Norte":      (-3.90, -59.09, "America/Manaus", "1303106"),
    "Novo Airão":                (-2.64, -60.94, "America/Manaus", "1303205"),
    "Novo Aripuanã":             (-5.13, -60.37, "America/Manaus", "1303304"),
    "Parintins":                 (-2.64, -56.73, "America/Manaus", "1303403"),
    "Pauini":                    (-7.71, -66.99, "America/Eirunepe", "1303502"),
    "Presidente Figueiredo":     (-2.03, -60.02, "America/Manaus", "1303536"),
    "Rio Preto da Eva":          (-2.70, -59.69, "America/Manaus", "1303569"),
    "Santa Isabel do Rio Negro": (-0.41, -65.01, "America/Manaus", "1303603"),
    "Santo Antônio do Içá":      (-3.10, -67.95, "America/Manaus", "1303702"),
    "Silves":                    (-2.82, -58.25, "America/Manaus", "1303801"),
    "São Gabriel da Cachoeira":  (-0.12, -67.08, "America/Manaus", "1303900"),
    "São Paulo de Olivença":     (-3.47, -68.96, "America/Eirunepe", "1303959"),
    "São Sebastião do Uatumã":   (-2.56, -57.87, "America/Manaus", "1304007"),
    "Tabatinga":                 (-4.24, -69.94, "America/Eirunepe", "1304062"),
    "Tapauá":                    (-5.62, -63.18, "America/Manaus", "1304104"),
    "Tefé":                      (-3.37, -64.72, "America/Manaus", "1304203"),
    "Tonantins":                 (-2.87, -67.79, "America/Manaus", "1304237"),
    "Uarini":                    (-3.00, -65.11, "America/Manaus", "1304260"),
    "Urucará":                   (-2.53, -57.75, "America/Manaus", "1304302"),
    "Urucurituba":               (-3.13, -58.15, "America/Manaus", "1304401"),
}

# Classificação das 62 cidades nas Calhas e Regiões Oficiais de Monitoramento da Defesa Civil do Amazonas
CALHAS_AM = {
    # Central / RMM
    "1302603": "Metropolitana de Manaus", "1301852": "Metropolitana de Manaus", "1302504": "Metropolitana de Manaus",
    "1301100": "Metropolitana de Manaus", "1301159": "Metropolitana de Manaus", "1300300": "Metropolitana de Manaus",
    "1303569": "Metropolitana de Manaus", "1303536": "Metropolitana de Manaus", "1303205": "Metropolitana de Manaus",
    "1302553": "Metropolitana de Manaus", "1301902": "Médio Amazonas", "1303801": "Médio Amazonas",
    "1302009": "Médio Amazonas", "1304401": "Médio Amazonas",
    # Baixo Amazonas
    "1303403": "Baixo Amazonas", "1300508": "Baixo Amazonas", "1300680": "Baixo Amazonas",
    "1303007": "Baixo Amazonas", "1302900": "Baixo Amazonas", "1304302": "Baixo Amazonas", "1304007": "Baixo Amazonas",
    # Alto Solimões
    "1304062": "Alto Solimões", "1300607": "Alto Solimões", "1300201": "Alto Solimões",
    "1303959": "Alto Solimões", "1300060": "Alto Solimões", "1303702": "Alto Solimões", "1304237": "Alto Solimões",
    # Médio Solimões
    "1304203": "Médio Solimões", "1301209": "Médio Solimões", "1300029": "Médio Solimões",
    "1304260": "Médio Solimões", "1301605": "Médio Solimões", "1302306": "Médio Solimões",
    "1302801": "Médio Solimões", "1302108": "Médio Solimões", "1301308": "Médio Solimões",
    "1300102": "Médio Solimões", "1300086": "Médio Solimões", "1300839": "Médio Solimões",
    # Calha do Purus
    "1302405": "Calha do Purus", "1300706": "Calha do Purus", "1303502": "Calha do Purus",
    "1300904": "Calha do Purus", "1304104": "Calha do Purus", "1300631": "Calha do Purus",
    # Calha do Juruá
    "1301407": "Calha do Juruá", "1301506": "Calha do Juruá", "1301654": "Calha do Juruá",
    "1301803": "Calha do Juruá", "1301951": "Calha do Juruá", "1301001": "Calha do Juruá", "1302207": "Calha do Juruá",
    # Calha do Madeira
    "1301704": "Calha do Madeira", "1302702": "Calha do Madeira", "1300805": "Calha do Madeira",
    "1303304": "Calha do Madeira", "1303106": "Calha do Madeira", "1300144": "Calha do Madeira",
    # Rio Negro
    "1303900": "Rio Negro", "1303603": "Rio Negro", "1300409": "Rio Negro"
}

class SpatialEngine:
    _cached_geojson: Optional[Dict[str, Any]] = None

    @classmethod
    def get_geojson(cls) -> Dict[str, Any]:
        """Carrega e armazena em cache o GeoJSON com os 62 municípios do Amazonas."""
        if cls._cached_geojson is not None:
            return cls._cached_geojson
        
        path = settings.GEOJSON_PATH
        if not path.exists():
            # Tenta buscar em caminhos alternativos
            alt_path = Path("c:/Users/igor/Desktop/Painel_previsão/municipios_am.geojson")
            if alt_path.exists():
                path = alt_path

        if path.exists():
            try:
                with open(path, "r", encoding="utf-8") as f:
                    cls._cached_geojson = json.load(f)
                    logger.info(f"GeoJSON carregado de {path} com {len(cls._cached_geojson.get('features', []))} municípios.")
                    return cls._cached_geojson
            except Exception as e:
                logger.error(f"Erro ao ler GeoJSON: {e}")

        # Fallback de emergência caso arquivo não exista
        return {"type": "FeatureCollection", "features": []}

    @classmethod
    def get_municipios_info(cls) -> List[Dict[str, Any]]:
        """Retorna lista dos 62 municípios com metadados geográficos."""
        gj = cls.get_geojson()
        features = gj.get("features", [])
        
        # Mapeamento código -> região do GeoJSON
        regiao_por_cod = {}
        for feat in features:
            props = feat.get("properties", {})
            cod = str(props.get("codigo", ""))
            regiao_por_cod[cod] = props.get("regiao", "Amazonas")

        resultado = []
        for nome, (lat, lon, fuso, cod) in CIDADES_AM.items():
            regiao = CALHAS_AM.get(cod, regiao_por_cod.get(cod, "Amazonas"))
            resultado.append({
                "codigo": cod,
                "municipio": nome,
                "regiao": regiao,
                "lat": lat,
                "lon": lon,
                "fuso": fuso
            })
        return sorted(resultado, key=lambda x: x["municipio"])

    @classmethod
    def get_enriched_geojson(cls, atributos_por_cod: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
        """Injeta previsões meteorológicas atualizadas dentro das propriedades de cada feição do GeoJSON."""
        gj = cls.get_geojson()
        features_enrich = []
        
        for feat in gj.get("features", []):
            feat_copy = json.loads(json.dumps(feat))
            cod = str(feat_copy.get("properties", {}).get("codigo", ""))
            attrs = atributos_por_cod.get(cod, {})
            feat_copy["properties"].update(attrs)
            features_enrich.append(feat_copy)
            
        return {
            "type": "FeatureCollection",
            "crs": gj.get("crs"),
            "features": features_enrich
        }

spatial_engine = SpatialEngine()
