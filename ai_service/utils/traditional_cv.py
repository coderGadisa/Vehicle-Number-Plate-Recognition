"""
Traditional CV number-plate detector — Phase 5B.

Seven-stage pipeline:
  1. Preprocessing    — greyscale, bilateral filter, CLAHE
  2. Thresholding     — Sobel gradient, Otsu binarisation
  3. Morphology       — horizontal close, square close, open
  4. Contour extract  — RETR_EXTERNAL
  5a. Hard filter     — area, aspect ratio, width, height
  5b. Composite score — aspect_ratio + rectangularity + edge_density
  6. Best selection   — highest composite score (tie → larger area)
  7. Output           — normalised YOLO-format box

Public API
----------
detect_plate(image_bgr)              -> dict | None
detect_plate_batch(image_paths)      -> list[dict | None]

Each result dict:
  "box_norm"   : [cx, cy, w, h]  normalised to [0,1]
  "box_px"     : [x0, y0, x1, y1] pixel coords (clamped to image)
  "score"      : composite score S in [0,3]
  "score_ar"   : aspect-ratio sub-score
  "score_rect" : rectangularity sub-score
  "score_edge" : edge-density sub-score
  "n_admitted" : number of contours that passed the hard filter
"""

import cv2
import numpy as np


# ── Tunable parameters (val-only tuning permitted) ────────────────────────────
# Hard filter — derived from dataset geometry; fixed.
AREA_MIN    = 1_500
AREA_MAX    = 80_000
AR_MIN      = 2.0
AR_MAX      = 6.5
WIDTH_MIN   = 100
WIDTH_MAX   = 400
HEIGHT_MIN  = 20
HEIGHT_MAX  = 150

# Soft scoring — tunable on val split only.
AR_TARGET       = 4.0    # centre of expected AABB aspect-ratio range
AR_TOLERANCE    = 2.0    # linear fall-off half-width
EDGE_DENSITY_CAP = 0.35  # normalisation ceiling for edge-density score

# Composite score weights (equal weighting)
W_AR   = 1.0
W_RECT = 1.0
W_EDGE = 1.0

# Morphological kernels
KERNEL_HORIZ = cv2.getStructuringElement(cv2.MORPH_RECT, (17, 3))
KERNEL_SQ5   = cv2.getStructuringElement(cv2.MORPH_RECT, (5,  5))
KERNEL_SQ3   = cv2.getStructuringElement(cv2.MORPH_RECT, (3,  3))

# Canny thresholds
CANNY_LOW  = 50
CANNY_HIGH = 150


# ── Stage 1 — Preprocessing ───────────────────────────────────────────────────

def _preprocess(bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """
    Returns (grey_enhanced, canny_edges).
    grey_enhanced is used for thresholding; canny_edges for edge-density scoring.
    """
    grey = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    # Bilateral filter: edge-preserving noise reduction
    bilateral = cv2.bilateralFilter(grey, d=9, sigmaColor=75, sigmaSpace=75)
    # CLAHE: local contrast normalisation
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(bilateral)
    # Canny edges (used in stage 5b, computed once here)
    canny = cv2.Canny(enhanced, CANNY_LOW, CANNY_HIGH)
    return enhanced, canny


# ── Stage 2 — Thresholding ────────────────────────────────────────────────────

def _threshold(enhanced: np.ndarray) -> np.ndarray:
    """
    Returns a Sobel-gradient binary mask (Otsu thresholded).

    Design note: an earlier version OR'ed the Sobel mask with an adaptive
    threshold. On this dataset the adaptive path floods the entire gradient
    background with foreground pixels, so the stage-3 horizontal close merged
    the whole canvas into one 640x640 contour and the pipeline returned zero
    detections on all 1,000 images. Using only the sparse Sobel edge mask
    keeps the morphology meaningful.
    """
    sx = cv2.Sobel(enhanced, cv2.CV_64F, 1, 0, ksize=3)
    sy = cv2.Sobel(enhanced, cv2.CV_64F, 0, 1, ksize=3)
    mag = np.sqrt(sx**2 + sy**2)
    mag_8u = cv2.normalize(mag, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
    _, mask = cv2.threshold(mag_8u, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return mask


# ── Stage 3 — Morphological operations ───────────────────────────────────────

def _morphology(binary: np.ndarray) -> np.ndarray:
    """
    1. Wide horizontal close — merges character strokes into a plate blob.
    2. Square close (5×5)   — fills small internal gaps.
    3. Square open  (3×3)   — removes small noise speckles.
    """
    m = cv2.morphologyEx(binary,  cv2.MORPH_CLOSE, KERNEL_HORIZ)
    m = cv2.morphologyEx(m,       cv2.MORPH_CLOSE, KERNEL_SQ5)
    m = cv2.morphologyEx(m,       cv2.MORPH_OPEN,  KERNEL_SQ3)
    return m


# ── Stages 4–6 — Contour extraction, filtering, scoring ──────────────────────

def _score_candidates(
    morph: np.ndarray,
    canny: np.ndarray,
    img_h: int,
    img_w: int,
) -> list[dict]:
    """
    Extract contours, apply hard filter, compute composite score.
    Returns list of candidate dicts sorted by score descending.
    """
    contours, _ = cv2.findContours(morph, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    candidates = []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        area = w * h
        if area == 0:
            continue
        ar = w / h

        # ── Stage 5a: hard filter ──────────────────────────────────────────
        if not (AREA_MIN <= area <= AREA_MAX):
            continue
        if not (AR_MIN <= ar <= AR_MAX):
            continue
        if not (WIDTH_MIN <= w <= WIDTH_MAX):
            continue
        if not (HEIGHT_MIN <= h <= HEIGHT_MAX):
            continue

        # ── Stage 5b: composite score ──────────────────────────────────────

        # A — Aspect-ratio score (linear fall-off from AR_TARGET)
        s_ar = max(0.0, 1.0 - abs(ar - AR_TARGET) / AR_TOLERANCE)

        # B — Rectangularity score (contour area / bounding-rect area)
        c_area = cv2.contourArea(c)
        s_rect = c_area / area  # in [0, 1] by definition

        # C — Edge-density score (Canny edges inside bounding rect, normalised)
        roi_canny = canny[y:y+h, x:x+w]
        raw_edge_density = np.count_nonzero(roi_canny) / area
        s_edge = min(1.0, raw_edge_density / EDGE_DENSITY_CAP)

        score = W_AR * s_ar + W_RECT * s_rect + W_EDGE * s_edge

        candidates.append({
            "box_px":    [x, y, x+w, y+h],
            "score":     score,
            "score_ar":  s_ar,
            "score_rect": s_rect,
            "score_edge": s_edge,
            "bounding_area": area,
        })

    # Sort descending by score, tie-break by larger bounding area
    candidates.sort(key=lambda c: (c["score"], c["bounding_area"]), reverse=True)
    return candidates


def _box_px_to_norm(box_px: list[int], img_w: int, img_h: int) -> list[float]:
    """Convert [x0,y0,x1,y1] pixel box to YOLO normalised [cx,cy,w,h]."""
    x0, y0, x1, y1 = box_px
    cx = (x0 + x1) / 2 / img_w
    cy = (y0 + y1) / 2 / img_h
    w  = (x1 - x0) / img_w
    h  = (y1 - y0) / img_h
    return [cx, cy, w, h]


# ── Public API ────────────────────────────────────────────────────────────────

def detect_plate(image_bgr: np.ndarray) -> dict | None:
    """
    Run the 7-stage pipeline on a single BGR image (H×W×3, uint8).

    Returns a result dict or None if no candidate passes the hard filter.
    """
    img_h, img_w = image_bgr.shape[:2]

    # Stages 1–3
    enhanced, canny = _preprocess(image_bgr)
    binary          = _threshold(enhanced)
    morph           = _morphology(binary)

    # Stages 4–6
    candidates = _score_candidates(morph, canny, img_h, img_w)

    if not candidates:
        return None

    best = candidates[0]
    box_norm = _box_px_to_norm(best["box_px"], img_w, img_h)

    return {
        "box_norm":    box_norm,
        "box_px":      best["box_px"],
        "score":       best["score"],
        "score_ar":    best["score_ar"],
        "score_rect":  best["score_rect"],
        "score_edge":  best["score_edge"],
        "n_admitted":  len(candidates),
    }


def detect_plate_batch(image_paths: list[str]) -> list[dict | None]:
    """
    Run detect_plate on a list of image file paths.
    Returns one result (dict or None) per path, in the same order.
    """
    results = []
    for path in image_paths:
        bgr = cv2.imread(path)
        if bgr is None:
            results.append(None)
        else:
            results.append(detect_plate(bgr))
    return results
