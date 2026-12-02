# Integração Painel_previsão → CEMOA (2026-12-02)

Ramo de trabalho: `integracao/painel-previsao`. Alterações anteriores não commitadas estão em
`backup_alteracoes_nao_commitadas_2026-12-02.patch` (ignora diferenças de fim de linha).

## Feito
- Meteorologia (`/meteorologia`) passa a usar a previsão CEMOA (ECMWF ENS/HRES + ICON, banco SQLite)
  no lugar do Open-Meteo: abas Previsão CEMOA, Radar Manaus, Chuva observada, Temperatura agora e Clima (MERGE, mantida).
- Novos: BoletimDia, CemoaMeteograma, RadarManaus, rotas `/api/meteorologia/radar` e `/api/meteorologia/previsao/rodar`,
  libs `cemoa-previsao`, `cemoa-norte`, `boletim-*`.
- Painel de Alertas: previsão CEMOA na ficha do município e raios animados por severidade.
- Rodada vencida NÃO é mais reetiquetada como "hoje" (`alinharHorizonte` não é aplicada); o painel mostra aviso.

## Configuração
`CEMOA_DB` (arquivo .sqlite) e `CEMOA_BACKEND` (pasta com `rodar_previsao.py`). Sem elas, procura `../cemoa-plataforma`.

## Não incorporado (decisão pendente)
- Regionalização por calhas do fork (`Baixo Solimões`, `Baixo Amazonas`, `risk.ts`, `hydrology.ts`, `municipalities.json`):
  altera a metodologia hidrológica; só rótulos de bacia aparecem na meteorologia.
- Navegação do fork (sem Boletim/Sala/Risco): mantida a navegação do projeto principal.

## Pendências conhecidas
- 4 testes de `metodologia*.test.ts` já falhavam antes da integração.
- ESLint (regras do React Compiler) com os mesmos tipos de erro que já existiam.

## Atualização — rodagem e Sala de situação
- Botão "Rodar ECMWF e ICON": o backend agora fica em `previsao/` dentro do projeto (antes procurava `../cemoa-plataforma`, que não existe ao lado do CEMOA). Requer `py -3 -m pip install -r previsao/backend/requirements.txt`.
- Rodada em que nenhum município responde passa a ser gravada como FALHA (antes era "sucesso" e esvaziava o painel); o leitor ignora rodadas sem município.
- Aba **Sala** retirada do menu; `/sala` redireciona para o início. Código `components/sala`, `lib/sala-*` e `app/api/sala/*` mantido (o portfólio `index.html` aponta para eles).
- **Sala de situação** (botão em Alertas e Hidrologia) ganhou o painel `components/shared/SalaSituacao.tsx`: relógio de Manaus, idade dos dados, lista de municípios em atenção, previsão CEMOA do dia (rotulada como previsão) e rodízio automático para telão.

## Botão "Rodar ECMWF e ICON" fora da máquina do operador

- Na máquina com `previsao/backend` e o SQLite, o botão continua chamando o Python.
- Na Vercel (`VERCEL` definido) a rota usa `lib/previsao-motor.ts`, port em TypeScript do `openmeteo_engine.py` (mesmos modelos, ensembles, quantis, consenso e período do dia). Os 62 municípios são consultados em lotes de 8 pontos por fuso.
- A rodada é gravada na tabela `previsao_lotes` do Supabase (`docs/integracao/previsao_lotes.sql`) e lida por `lib/cemoa-previsao.ts` quando não há banco local. Sem a tabela, a rodada vale só na instância atual.
- Conferência com dados sintéticos idênticos nos dois motores: todas as colunas de `previsoes_diarias` batem, exceto empates de arredondamento (±0,1 mm ou ±0,01 em chance).
- Os alertas meteorológicos (`alertas_meteorologicos`) continuam só no backend Python; o painel Next não os lê.
