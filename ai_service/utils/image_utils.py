"""
Image crop, resize, preprocessing, and draw helpers.

Phase 5B: crop_to_bbox, draw_boxes
Phase 7C: load_crop_bgr, preprocess_plate_crop (shared OCR 'PRE' arm)
Phase 8:  remaining inference helpers (to be implemented)
"""

import cv2
import numpy as np


def crop_to_bbox(
    image:    np.ndarray,
    box_norm: list[float],
) -> np.ndarray:
    """
    Crop an image to a YOLO-normalised bounding box [cx, cy, w, h].

    Parameters
    ----------
    image    : BGR numpy array (H×W×3)
    box_norm : [cx, cy, w, h] in [0, 1]

    Returns
    -------
    Cropped BGR array; empty 1×1 array if box is degenerate.
    """
    h, w = image.shape[:2]
    cx, cy, bw, bh = box_norm
    x0 = max(0, int((cx - bw / 2) * w))
    y0 = max(0, int((cy - bh / 2) * h))
    x1 = min(w, int((cx + bw / 2) * w))
    y1 = min(h, int((cy + bh / 2) * h))
    if x1 <= x0 or y1 <= y0:
        return np.zeros((1, 1, 3), dtype=np.uint8)
    return image[y0:y1, x0:x1].copy()


def draw_boxes(
    image:     np.ndarray,
    pred_norm: list[float] | None,
    gt_norm:   list[float] | None,
    iou:       float | None = None,
) -> np.ndarray:
    """
    Draw predicted (green/yellow) and ground-truth (red) bounding boxes.

    Colour coding:
      Red    — ground truth
      Green  — TP prediction (IoU ≥ 0.5)
      Yellow — FP prediction (IoU < 0.5)

    Parameters
    ----------
    image     : BGR numpy array (H×W×3), not modified in place
    pred_norm : predicted box [cx, cy, w, h] or None
    gt_norm   : ground-truth box [cx, cy, w, h] or None
    iou       : pre-computed IoU value (determines green vs yellow)

    Returns
    -------
    New BGR array with boxes drawn (3 px thickness).
    """
    out = image.copy()
    h, w = out.shape[:2]

    def norm_to_pt(box, img_w, img_h):
        cx, cy, bw, bh = box
        x0 = int((cx - bw / 2) * img_w)
        y0 = int((cy - bh / 2) * img_h)
        x1 = int((cx + bw / 2) * img_w)
        y1 = int((cy + bh / 2) * img_h)
        return (max(0, x0), max(0, y0)), (min(img_w, x1), min(img_h, y1))

    # Ground truth — red
    if gt_norm is not None:
        p0, p1 = norm_to_pt(gt_norm, w, h)
        cv2.rectangle(out, p0, p1, (0, 0, 255), 3)

    # Prediction — green (TP) or yellow (FP / no IoU provided)
    if pred_norm is not None:
        pred_color = (0, 255, 0) if (iou is not None and iou >= 0.5) else (0, 255, 255)
        p0, p1 = norm_to_pt(pred_norm, w, h)
        cv2.rectangle(out, p0, p1, pred_color, 3)

    return out


# ── Phase 7C additions — shared OCR preprocessing ────────────────────────────

def load_crop_bgr(path: str) -> np.ndarray:
    """Load a crop image from disk as BGR; raises on unreadable files."""
    img = cv2.imread(path)
    if img is None:
        raise ValueError(f"could not read image: {path}")
    return img


def preprocess_plate_crop(
    image_bgr: np.ndarray,
    target_height: int = 64,
    pad: int = 8,
) -> np.ndarray:
    """
    Shared 'PRE' preprocessing arm — applied identically to every OCR
    engine and every crop before recognition:

      1. convert to grayscale;
      2. CLAHE local contrast normalisation (clip 2.0, 8×8 tiles);
      3. resize to the fixed plate height (aspect preserved; area
         interpolation when shrinking, linear when enlarging);
      4. add a replicated border pad on all sides (stabilises text-detector
         boundary behaviour at crop edges);
      5. return a 3-channel BGR array (grayscale replicated) so engines
         receive a consistent input type.

    Constants are frozen for a benchmark run; no per-engine tuning occurs
    here at any point.
    """
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)

    h, w = enhanced.shape[:2]
    scale = target_height / float(h) if h > 0 else 1.0
    new_w = max(1, int(round(w * scale)))
    interp = cv2.INTER_AREA if new_w < w else cv2.INTER_LINEAR
    resized = cv2.resize(enhanced, (new_w, target_height), interpolation=interp)

    padded = cv2.copyMakeBorder(
        resized, pad, pad, pad, pad, cv2.BORDER_REPLICATE
    )
    return cv2.cvtColor(padded, cv2.COLOR_GRAY2BGR)
