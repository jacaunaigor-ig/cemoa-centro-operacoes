"""Uma rodada ECMWF + ICON, do dia da execução em diante. Chamado pelo painel."""
import asyncio
import json

from app.scheduler.task_scheduler import task_scheduler


async def main():
    resultado = await task_scheduler.executar_rotina_previsao(origem="Painel de previsão", forcar=True)
    print(json.dumps(resultado, default=str), flush=True)


if __name__ == "__main__":
    asyncio.run(main())
