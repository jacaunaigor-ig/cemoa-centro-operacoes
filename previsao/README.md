# Rotina de previsão CEMOA (ECMWF + ICON)

Chamada pelo botão "Rodar ECMWF e ICON" (`POST /api/meteorologia/previsao/rodar`) e, se desejado,
pelo agendador (`backend/run_backend.py`, 06:30 e 18:30 de Manaus).

Requisitos no computador que roda o CEMOA (Windows):

    py -3 -m pip install -r previsao/backend/requirements.txt

O banco `previsao/cemoa_database.sqlite` é lido pelo painel (`CEMOA_DB` e `CEMOA_BACKEND` sobrescrevem os caminhos).
Se nenhum município responder, a rodada é gravada como FALHA e o painel continua com a última rodada válida.
