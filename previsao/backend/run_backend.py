import sys
import uvicorn
from pathlib import Path

# Adiciona o diretório backend ao PYTHONPATH
backend_dir = Path(__file__).resolve().parent
sys.path.insert(0, str(backend_dir))

if __name__ == "__main__":
    print("================================================================")
    print("INICIANDO BACKEND CEMOA — PREVISÃO METEOROLÓGICA DO AMAZONAS")
    print("Porta: 8000 | Documentação interativa: http://localhost:8000/docs")
    print("================================================================")
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=False)
