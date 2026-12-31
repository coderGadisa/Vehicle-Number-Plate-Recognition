"""
Frozen-model detector/OCR orchestration for the FastAPI service — Phase 8C.

Responsibilities:
  - centralise every access to the protected frozen helpers so the service
    never duplicates (or modifies) benchmark/training code;
  - verify the frozen YOLO hash chain (train_yolo._verify_frozen) and the
    frozen OCR configuration/weights against ai_service/models/ocr_meta.json;
  - load the YOLO model and the EasyOCR Reader exactly once at application
    startup (CPU-only), exposing truthful status for /health;
  - serialise inference behind a single lock (contract §8) and run the
    contract image pipeline: detect -> crop -> frozen PRE preprocessing ->
    OCR -> parser normalisation/validation, with per-stage timing.

Protected modules are imported, never modified: train_yolo (frozen YOLO
helpers), services.ocr (Reader/recognise_crop), utils.image_utils,
utils.plate_parser.
"""

import hashlib
import json
import os
import sys
import threading
import time

_HERE = os.path.dirname(os.path.abspath(__file__))
AI_ROOT = os.path.normpath(os.path.join(_HERE, ".."))
PROJECT_ROOT = os.path.normpath(os.path.join(AI_ROOT, ".."))
for _p in (AI_ROOT,):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import train_yolo as ty  # protected frozen-YOLO helpers (import-safe)

from services import ocr as ocr_service  # protected OCR wrapper
from utils import image_utils, plate_parser  # protected utilities

OCR_META_PATH = os.path.join(AI_ROOT, "models", "ocr_meta.json")
OCR_WEIGHTS_DIR = os.path.expanduser(os.path.join("~", ".EasyOCR", "model"))

_INFER_LOCK = threading.Lock()

_STATE = {
    "yolo_loaded": False,
    "ocr_loaded": False,
    "yolo_hash_verified": False,
    "ocr_weights_verified": False,
    "ocr_config_verified": False,
    "model": None,
    "detect": None,
    "yolo_conf": None,
    "ocr_cfg": None,
}


# ── hash helpers (local; protected ocr_bench is never imported) ───────────────

def _sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _md5_of(path: str) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ── frozen verification ───────────────────────────────────────────────────────

def verify_frozen_yolo() -> bool:
    """Full frozen-YOLO chain: disk digest == metadata == pinned manifest."""
    ok = bool(ty._verify_frozen())
    _STATE["yolo_hash_verified"] = ok
    return ok


def load_ocr_config():
    """
    Read the frozen OCR configuration strictly from ocr_meta.json.

    Returns the normalised config dict when the metadata encodes exactly the
    frozen selection (PRE arm, allowlist OFF, greedy decoder, PRE constants);
    otherwise returns None and marks ocr_config_verified False.
    """
    try:
        meta = json.load(open(OCR_META_PATH, encoding="utf-8"))
    except (OSError, ValueError):
        _STATE["ocr_config_verified"] = False
        return None
    chosen = meta.get("chosen_config", {})
    pre = meta.get("preprocessing") or {}
    cfg = {
        "arm": chosen.get("arm"),
        "allowlist": bool(chosen.get("allowlist")),
        "decoder": chosen.get("decoder") or "greedy",
        "target_height": int(pre.get("target_height", -1)),
        "pad": int(pre.get("pad", -1)),
        "models": meta.get("models", {}),
        "engine_version": meta.get("engine_version"),
    }
    valid = (
        cfg["arm"] == "PRE"
        and cfg["decoder"] == "greedy"
        and meta.get("allowlist") is None
        and cfg["target_height"] > 0
        and cfg["pad"] >= 0
        and bool(cfg["models"])
    )
    _STATE["ocr_config_verified"] = bool(valid)
    return cfg if valid else None


def verify_ocr_weights(cfg) -> bool:
    """Verify every OCR weight file against the metadata record (bytes/MD5/SHA-256)."""
    ok = bool(cfg)
    if ok:
        for name, rec in (cfg.get("models") or {}).items():
            path = os.path.join(OCR_WEIGHTS_DIR, name)
            try:
                if (not os.path.isfile(path)
                        or os.path.getsize(path) != int(rec.get("bytes", -1))
                        or _md5_of(path) != rec.get("md5")
                        or _sha256_of(path) != rec.get("sha256")):
                    ok = False
                    break
            except (OSError, ValueError, TypeError):
                ok = False
                break
    _STATE["ocr_weights_verified"] = ok
    return ok


def yolo_confidence() -> float:
    """Frozen detection threshold strictly from the YOLO metadata."""
    meta = json.load(open(ty.META_JSON, encoding="utf-8"))
    return float(meta["conf_threshold"])


# ── startup ──────────────────────────────────────────────────────────────────

def startup() -> bool:
    """
    Verify both frozen chains, then load YOLO + EasyOCR once (CPU-only).

    Returns True only when every verification passed and both engines loaded;
    on False the service stays up but refuses inference (fail closed).
    """
    if not verify_frozen_yolo():
        return False
    cfg = load_ocr_config()
    if cfg is None or not verify_ocr_weights(cfg):
        return False
    conf = yolo_confidence()
    model = ty._load_model(ty.FROZEN_PT)
    _STATE.update(
        model=model,
        detect=ty._yolo_detect_fn(model, conf),
        yolo_conf=conf,
        ocr_cfg=cfg,
        yolo_loaded=True,
    )
    ocr_service.get_reader()
    _STATE["ocr_loaded"] = True
    return True


def ready() -> bool:
    return all(
        _STATE[k]
        for k in ("yolo_loaded", "ocr_loaded", "yolo_hash_verified",
                  "ocr_weights_verified", "ocr_config_verified")
    )


def status() -> dict:
    """Contract §7 health fields — booleans only, no paths or secrets."""
    return {
        "yolo_loaded": _STATE["yolo_loaded"],
        "ocr_loaded": _STATE["ocr_loaded"],
        "yolo_hash_verified": _STATE["yolo_hash_verified"],
        "ocr_weights_verified": _STATE["ocr_weights_verified"],
        "ocr_config_verified": _STATE["ocr_config_verified"],
        "inference_lock_busy": _INFER_LOCK.locked(),
    }


def inference_lock() -> threading.Lock:
    return _INFER_LOCK


def public_meta() -> dict:
    """Contract §4 meta block — digests/config echo only; no filesystem paths."""
    cfg = _STATE.get("ocr_cfg") or {}
    models = cfg.get("models") or {}
    return {
        "yolo_conf": _STATE.get("yolo_conf"),
        "ocr_arm": cfg.get("arm"),
        "allowlist": None if not cfg.get("allowlist") else ocr_service.ALLOWLIST,
        "decoder": cfg.get("decoder"),
        "weights_sha256": {
            "yolo": ty.MANIFEST_BEST_SHA256,
            "craft": (models.get("craft_mlt_25k.pth") or {}).get("sha256"),
            "english_g2": (models.get("english_g2.pth") or {}).get("sha256"),
        },
    }


# ── single-image pipeline (contract §4/§9) ────────────────────────────────────

def detect_and_read(image_bgr):
    """
    Run the frozen pipeline on one decoded BGR image.

    Returns contract payload pieces: {"status", "plates", "timing_ms"} with
    per-stage timings in milliseconds (detect / prep / ocr / total). The
    caller is responsible for holding the inference lock.
    """
    detect_fn = _STATE["detect"]
    cfg = _STATE["ocr_cfg"]

    t0 = time.perf_counter()
    det = detect_fn(image_bgr)
    detect_ms = (time.perf_counter() - t0) * 1000

    if det is None:
        return {
            "status": "no_detection",
            "plates": [],
            "timing_ms": {"detect": detect_ms, "prep": 0.0, "ocr": 0.0,
                          "total": detect_ms},
        }

    crop = image_utils.crop_to_bbox(image_bgr, det["box_norm"])

    t1 = time.perf_counter()
    prepped = image_utils.preprocess_plate_crop(
        crop,
        target_height=cfg["target_height"],
        pad=cfg["pad"],
    )
    prep_ms = (time.perf_counter() - t1) * 1000

    t2 = time.perf_counter()
    res = ocr_service.recognise_crop(
        prepped,
        allowlist_on=cfg["allowlist"],
        decoder=cfg["decoder"],
    )
    ocr_ms = (time.perf_counter() - t2) * 1000

    raw_text = res["raw_text"]
    norm = plate_parser.normalise_plate_text(raw_text) if raw_text else ""
    if not norm:
        # Empty or whitespace-only OCR result — the engine returned nothing usable.
        plate_status = "unreadable_text"
        text_out = None
        valid = False
        fmt = "unknown"
    else:
        text_out = norm
        fmt = plate_parser.classify_plate_format(norm)
        # Phase 16.8 status mapping:
        #   ethiopian_standard    → recognized,     format_valid=True
        #   ethiopian_diplomatic  → recognized,     format_valid=True
        #   generic_alphanumeric  → recognized,     format_valid=True
        #   unknown (non-empty)   → invalid_format, format_valid=False
        #   (empty handled above) → unreadable_text, format_valid=False
        if fmt in ("ethiopian_standard", "ethiopian_diplomatic", "generic_alphanumeric"):
            plate_status = "recognized"
            valid = True
        else:
            # Readable text that does not match any supported plate pattern.
            plate_status = "invalid_format"
            valid = False

    plate = {
        "text": text_out,
        "ocr_conf": res["conf"],
        "det_conf": det["score"],
        "format_valid": valid,
        "plate_format": fmt,
        "box_norm": det["box_norm"],
        "box_px": det["box_px"],
        "status": plate_status,
    }

    return {
        "status": "ok",
        "plates": [plate],
        "timing_ms": {
            "detect": detect_ms,
            "prep": prep_ms,
            "ocr": ocr_ms,
            "total": detect_ms + prep_ms + ocr_ms,
        },
    }
