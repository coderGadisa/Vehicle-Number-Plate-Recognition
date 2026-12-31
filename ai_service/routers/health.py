"""Health check router — Phase 8C implementation (contract §7)."""
from fastapi import APIRouter

from services import detector as detector_service

router = APIRouter()


@router.get("/health")
def health():
    s = detector_service.status()
    ok = all(
        s[k] for k in (
            "yolo_loaded", "ocr_loaded", "yolo_hash_verified",
            "ocr_weights_verified", "ocr_config_verified",
        )
    )
    return {
        "status": "ok" if ok else "degraded",
        "yolo_loaded": s["yolo_loaded"],
        "ocr_loaded": s["ocr_loaded"],
        "yolo_hash_verified": s["yolo_hash_verified"],
        "ocr_weights_verified": s["ocr_weights_verified"],
        "ocr_config_verified": s["ocr_config_verified"],
        "inference_lock_busy": s["inference_lock_busy"],
    }
