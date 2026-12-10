# APIs consumidas pelo painel CEMOA

Levantamento feito no código em 10/12/2026. "Consumida" aqui é todo endereço externo que o painel chama para obter dados ou imagens. As rotas internas (`/api/...`) estão no fim e em [apis.md](apis.md).

Quase todas as chamadas passam pelo servidor: o navegador fala com `/api/...` e o servidor fala com a fonte. As exceções são os blocos de imagem do RainViewer (e do OpenStreetMap na publicação estática).

## Resumo

| # | Provedor | Dados | Chave ou credencial |
| --- | --- | --- | --- |
| 1 | CEMADEN | Chuva observada | Não |
| 2 | ANA Telemetria | Cota dos rios e chuva de estações | Não |
| 3 | Power BI / Fabric | Cotas do monitoramento do CEMOA | Chave pública do relatório, já no código |
| 4 | INMET | Avisos, previsão e temperatura | Não |
| 5 | Open-Meteo | Previsão ECMWF/ICON e vento | Não |
| 6 | App SELVA (UEA) | MP2,5 em tempo real | Não |
| 7 | PurpleAir | Médias de 24 h e reserva do ar | **Sim**, `PURPLEAIR_API_KEY` |
| 8 | INPE BDQueimadas | Focos de calor | Não |
| 9 | CPTEC/INPE | Satélite GOES-19 | Não |
| 10 | RainViewer | Radar | Não |
| 11 | OpenStreetMap | Mapa de fundo | Não |
| 12 | Supabase | Gravações dos operadores e login | **Sim** |
| 13 | Google OAuth | Login com Gmail (opcional) | **Sim** |

## Detalhe por provedor

### 1. CEMADEN

| Endereço | Uso | Rota interna |
| --- | --- | --- |
| `resources.cemaden.gov.br/graficos/interativo/getJson2.php?uf=AM` | Acumulados de chuva por pluviômetro (cache de 2 min). | `/api/rainfall` |

### 2. ANA Telemetria

| Endereço | Uso | Rota interna |
| --- | --- | --- |
| `telemetriaws1.ana.gov.br/ServiceANA.asmx/DadosHidrometeorologicos` (XML) | Cota das estações do boletim. Leitura com mais de 48 h é descartada. | `/api/hydrology` |
| mesmo endereço | Chuva de estações da ANA, complementando o CEMADEN. | `/api/rainfall` |

### 3. Power BI / Fabric

| Endereço | Uso | Rota interna |
| --- | --- | --- |
| `wabi-brazil-south-b-primary-api.analysis.windows.net` (POST, relatório público) | Cotas do relatório de monitoramento hidrometeorológico do CEMOA. | `/api/hydrology` |

É a consulta que o relatório público do Power BI usa, não uma API oficial documentada. Pode parar de funcionar se o relatório for republicado.

### 4. INMET

| Endereço | Uso | Rota interna |
| --- | --- | --- |
| `apiprevmet3.inmet.gov.br/avisos/ativos` | Avisos meteorológicos vigentes. | `/api/inmet-avisos` |
| `apiprevmet3.inmet.gov.br/previsao/{IBGE}` | Previsão por município (cache de 30 min). | `/api/weather` |
| `apiprevmet3.inmet.gov.br/estacao/proxima/{IBGE}` | Leitura da estação mais próxima. | `/api/weather`, `/api/meteorologia/temperatura` |
| `apitempo.inmet.gov.br/estacoes/T` e `/estacoes/M` | Lista de estações automáticas e convencionais. | `/api/meteorologia/temperatura` |

### 5. Open-Meteo

| Endereço | Uso | Rota interna |
| --- | --- | --- |
| `api.open-meteo.com/v1/forecast` | Rodada de previsão dos municípios (ECMWF e ICON). | `/api/meteorologia/previsao/rodar` |
| `ensemble-api.open-meteo.com/v1/ensemble` | Ensemble para a chance e o acumulado de chuva. | `/api/meteorologia/previsao/rodar` |
| `api.open-meteo.com/v1/forecast` | Vento a 10 m no mapa de alertas (cache de 30 min). | `/api/vento` |

Quando existe a pasta do backend (`rodar_previsao.py`) na máquina, a rota de rodada executa esse script. A leitura da previsão (`/api/meteorologia/previsao`) vem da rodada guardada no Supabase ou do banco SQLite local.

### 6. App SELVA (UEA)

| Endereço | Uso | Rota interna |
| --- | --- | --- |
| `selva.uea.edu.br/api/purpleair/geojson` | Fonte principal de MP2,5 em tempo real (cache de 1 min). | `/api/air-quality` |

### 7. PurpleAir

| Endereço | Uso | Rota interna |
| --- | --- | --- |
| `api.purpleair.com/v1/sensors` | Médias de 6 h, 24 h e 1 semana e qualidade dos sensores; reserva se o SELVA falhar. | `/api/air-quality` |
| `api.purpleair.com/v1/sensors/{id}` | Detalhe de um sensor. | `/api/air-quality` |

Sem a chave (`PURPLEAIR_API_KEY` ou `PURPLEAIR_READ_KEY`) não há média de 24 h nem reserva. A API da PurpleAir cobra pontos por consulta, então vale acompanhar o saldo da conta.

### 8. INPE BDQueimadas

| Endereço | Uso | Rota interna |
| --- | --- | --- |
| `dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/` (CSV) | Focos de calor dos últimos dias (cache de 6 h). | `/api/focos` |

### 9. CPTEC/INPE (satélite GOES-19)

| Endereço | Uso | Rota interna |
| --- | --- | --- |
| `satelite.cptec.inpe.br/repositoriogoes/goes19/...` | Imagem de infravermelho (canal 13). | `/api/satellite/goes`, `/image`, `/frames` |
| `satelite.cptec.inpe.br/acervoweb/goesr` e `ftp.cptec.inpe.br/goes/...` | Caminhos alternativos da mesma imagem. | idem |

### 10. RainViewer

| Endereço | Uso | Quem chama |
| --- | --- | --- |
| `api.rainviewer.com/public/weather-maps.json` | Lista dos quadros do radar. | servidor (`/api/meteorologia/radar`) |
| servidor de blocos informado na lista e `tilecache.rainviewer.com/v2/coverage/...` | Imagens do radar e da cobertura. | navegador |

### 11. OpenStreetMap

| Endereço | Uso | Quem chama |
| --- | --- | --- |
| `tile.openstreetmap.org/{z}/{x}/{y}.png` | Mapa de fundo. | servidor (`/tiles/osm/...`); o navegador na publicação estática |

### 12. Supabase

Opcional: sem as variáveis, o painel usa arquivos locais em `data/`.

| Endereço | Uso |
| --- | --- |
| `/rest/v1/alert_overrides` | Classificações dos operadores. |
| `/rest/v1/alert_stains` | Manchas desenhadas no mapa. |
| `/rest/v1/classification_audit` | Trilha de quem classificou. |
| `/rest/v1/hydro_overrides` | Cotas e graus lançados no boletim. |
| `/rest/v1/meteo_avisos` | Avisos meteorológicos do plantão. |
| `/rest/v1/operator_seats` | Operadores conectados. |
| `/rest/v1/profiles` | Perfis de operador. |
| `/rest/v1/previsao_lotes` | Rodadas de previsão guardadas. |
| `/auth/v1/token` e `/auth/v1/admin/users` | Login e administração de usuários. |

Variáveis: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

### 13. Google OAuth

| Endereço | Uso |
| --- | --- |
| `accounts.google.com/o/oauth2/v2/auth` | Tela de login. |
| `oauth2.googleapis.com/token` | Troca do código pelo token. |
| `www.googleapis.com/oauth2/v2/userinfo` | E-mail de quem entrou. |

Variáveis: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CEMOA_GOOGLE_EMAILS`, `CEMOA_GOOGLE_DOMAIN`.

## No código, mas sem uso pelas telas atuais

Não achei tela que chame estas rotas. Elas continuam publicadas e podem ser revisadas ou removidas.

| Rota interna | Chama |
| --- | --- |
| `/api/focus` | `queimadas.dgi.inpe.br/queimadas/api/focos/estado/{uf}` e `indimap.org/api/focos` |
| `/api/clima/merge` | `ftp.cptec.inpe.br/modelos/tempo/MERGE/FIG/...` |
| `/api/sala/chuva`, `/malha`, `/avisos` | CEMADEN de outros estados, `servicodados.ibge.gov.br` e avisos do INMET (só o componente `SalaPainel`, que nenhuma página abre) |
| `/api/config` | Supabase, tabela `configuracoes` |

## Só links (o painel não busca dados)

Abrem em outra aba: gráfico interativo do CEMADEN, mapa de áreas de risco do SISPDEC, `appselva.com.br`, `map.purpleair.com` e os portais do rodapé (CEMADEN, INMET, CPTEC, ANA, PurpleAir, Defesa Civil AM).

## Rotas internas usadas pelas telas

| Grupo | Rotas |
| --- | --- |
| Alertas | `/api/alerts`, `/api/alerts/overrides`, `/api/alerts/stains`, `/api/alerts/audit` |
| Hidrologia | `/api/hydrology`, `/api/hydrology/overrides` |
| Tempo e clima | `/api/rainfall`, `/api/weather`, `/api/inmet-avisos`, `/api/vento`, `/api/meteorologia/previsao`, `/api/meteorologia/previsao/rodar`, `/api/meteorologia/radar`, `/api/meteorologia/temperatura`, `/api/satellite/goes`, `/api/satellite/goes/image`, `/api/satellite/goes/frames` |
| Ar, fogo e risco | `/api/air-quality`, `/api/focos`, `/api/risco` |
| Operação | `/api/avisos`, `/api/status`, `/api/logs` |
| Login | `/api/auth/*` |
