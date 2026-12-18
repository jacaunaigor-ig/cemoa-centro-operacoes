# Rotina de previsão CEMOA (ECMWF + ICON)

Chamada pelo botão "Rodar ECMWF e ICON" (`POST /api/meteorologia/previsao/rodar`) e, se desejado,
pelo agendador (`backend/run_backend.py`, 06:30 e 18:30 de Manaus).

Requisitos no computador que roda o CEMOA (Windows):

    py -3 -m pip install -r previsao/backend/requirements.txt

O banco `previsao/cemoa_database.sqlite` é lido pelo painel (`CEMOA_DB` e `CEMOA_BACKEND` sobrescrevem os caminhos).
Se nenhum município responder, a rodada é gravada como FALHA e o painel continua com a última rodada válida.

## Outro computador com o projeto baixado do git

Não precisa de nada além do `npm install` e do `npm run dev`. O botão "Rodar ECMWF e ICON" tenta primeiro o backend em Python
e, se o Python, as bibliotecas ou o banco não existirem, roda pelo motor interno (`lib/previsao-motor.ts`), que baixa
os mesmos modelos do Open-Meteo para os 62 municípios.

- A rodada do motor interno fica em `previsao/ultima-rodada.json` (fora do git) e, se o Supabase estiver configurado, na tabela `previsao_lotes`.
- Vale sempre a rodada mais recente entre o banco SQLite e essa.
- Para usar o backend em Python, instale as bibliotecas como acima.
