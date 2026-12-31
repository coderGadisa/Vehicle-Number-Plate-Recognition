"""
FastAPI AI inference service entry point — Phase 8C implementation.

Startup (lifespan): verify both frozen hash chains, then load the frozen
YOLOv8n detector and the EasyOCR Reader exactly once (CPU-only). On any
verification failure the application still serves /health in a degraded
state but refuses inference with MODEL_VERIFICATION_FAILED (fail closed).

Launch (project root):
  cd ai_service
are   ../.venv/Scripts/python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI

from routers import detect as detect_router
from routers import health as health_router
from services import detector as detector_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    ok = detector_service.startup()
    app.state.startup_ok = ok
    if not ok:
        print(
            "[startup] MODEL_VERIFICATION_FAILED — frozen model verification "
            "failed; inference endpoints will refuse requests.",
            flush=True,
        )
    yield


app = FastAPI(title="VNPR AI Service", version="0.1.0", lifespan=lifespan)

app.include_router(health_router.router)
app.include_router(detect_router.router)
