import logging
from pathlib import Path
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import settings
from app.core.database import init_db
from app.scheduler.task_scheduler import task_scheduler

# Rotas
from app.api.dashboard import router as dashboard_router
from app.api.maps import router as maps_router
from app.api.municipalities import router as municipalities_router
from app.api.comparison import router as comparison_router
from app.api.alerts import router as alerts_router
from app.api.admin import router as admin_router
from app.api.bulletin import router as bulletin_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("cemoa.main")

STATIC_DIR = Path(__file__).resolve().parent / "static"

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Inicializando banco de dados CEMOA...")
    init_db()
    logger.info("Iniciando agendador de tarefas (06h30 e 18h30 America/Manaus)...")
    task_scheduler.iniciar()
    yield
    logger.info("Encerrando agendador...")
    task_scheduler.parar()

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.PROJECT_VERSION,
    description="API de Monitoramento e Previsão Meteorológica Operacional para o Estado do Amazonas — CEMOA",
    lifespan=lifespan
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Registro de Rotas da API REST
app.include_router(dashboard_router, prefix=settings.API_V1_STR)
app.include_router(maps_router, prefix=settings.API_V1_STR)
app.include_router(municipalities_router, prefix=settings.API_V1_STR)
app.include_router(comparison_router, prefix=settings.API_V1_STR)
app.include_router(alerts_router, prefix=settings.API_V1_STR)
app.include_router(admin_router, prefix=settings.API_V1_STR)
app.include_router(bulletin_router, prefix=settings.API_V1_STR)

# Monta arquivos estáticos caso existam
if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

@app.get("/")
def serve_ui():
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return {
        "plataforma": settings.PROJECT_NAME,
        "versao": settings.PROJECT_VERSION,
        "docs": "/docs",
        "api_v1": settings.API_V1_STR
    }

@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "agendador": task_scheduler.current_task_status,
        "ativo": task_scheduler.is_running
    }
