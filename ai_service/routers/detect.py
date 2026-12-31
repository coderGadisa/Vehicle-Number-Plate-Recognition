"""Detection router — Phase 8C implementation (contract §3–§6, image only)."""
import os

import cv2
import numpy as np
from fastapi import APIRouter, File, UploadFile
from fastapi.responses import JSONResponse

from services import detector as detector_service

router = APIRouter(prefix="/detect")

# Proposed limits per docs/api_contracts.md (§3) — labelled proposals.
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB proposal

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png"}
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png"}

_JPEG_SIGNATURE = b"\xff\xd8\xff"
_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _error(status_code: int, code: str, message: str) -> JSONResponse:
    """Contract §6 error envelope — safe messages only, no internals."""
    return JSONResponse(
        status_code=status_code,
        content={"success": False, "error": {"code": code, "message": message}},
    )


@router.post("/image")
async def detect_image(image: UploadFile = File(...)):
    if not detector_service.ready():
        return _error(
            503, "MODEL_VERIFICATION_FAILED",
            "Model integrity verification failed; inference is disabled.",
        )

    filename = image.filename or ""
    extension = os.path.splitext(filename)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        return _error(
            415, "UNSUPPORTED_FORMAT",
            "Unsupported file type. Upload a JPEG or PNG image.",
        )

    content_type = (image.content_type or "").lower()
    if content_type not in ALLOWED_MIME_TYPES:
        return _error(
            415, "UNSUPPORTED_FORMAT",
            "Unsupported content type for image upload.",
        )

    data = await image.read()
    if not data:
        return _error(400, "INVALID_FILE", "Uploaded file is empty or unreadable.")
    if len(data) > MAX_IMAGE_BYTES:
        return _error(
            413, "FILE_TOO_LARGE",
            "Image exceeds the 10 MB upload limit.",
        )

    head = data[:8]
    if not (head.startswith(_JPEG_SIGNATURE) or head.startswith(_PNG_SIGNATURE)):
        return _error(
            400, "INVALID_FILE",
            "File signature does not match a JPEG or PNG image.",
        )

    array = np.frombuffer(data, dtype=np.uint8)
    bgr = cv2.imdecode(array, cv2.IMREAD_COLOR)
    if bgr is None:
        return _error(400, "INVALID_FILE", "Image could not be decoded.")

    # ── Aspect-ratio advisory (additive; never rejects the image) ──────────
    img_h, img_w = bgr.shape[:2]
    aspect_ratio = max(img_w, img_h) / max(1, min(img_w, img_h))
    image_warnings: list[str] = []
    if aspect_ratio > 1.3:
        image_warnings.append("aspect_ratio_unusual")

    with detector_service.inference_lock():
        result = detector_service.detect_and_read(bgr)

    # ── detection_confidence_advisory (additive; never suppresses result) ──
    # Flags plates where det_conf < 0.60 — the lower quartile of observed
    # detection scores for the phase12c_cpu model on OID-val (median=0.807,
    # mean=0.733) — as a signal that the detection may be marginal.
    # This field makes NO claim about OCR correctness.
    # Phase 16.7: advisory applies to all plate statuses including
    # recognized_other_format, since the detection model is format-agnostic.
    for plate in result.get("plates", []):
        dc = plate.get("det_conf")
        plate["detection_confidence_advisory"] = (dc is not None and dc < 0.60)

    return {
        "success": True,
        "filename": filename,
        "status": result["status"],
        "plates": result["plates"],
        "timing_ms": result["timing_ms"],
        "image_warnings": image_warnings,
        "meta": detector_service.public_meta(),
    }
