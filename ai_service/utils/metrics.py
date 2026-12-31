"""
Evaluation metrics — Phase 5B.

Functions
---------
compute_iou(pred_norm, gt_norm, img_w, img_h)
    Returns IoU in [0,1] between two YOLO-normalised boxes.

evaluate_split(split_dir, detect_fn, iou_threshold)
    Runs detect_fn on every image in split_dir/images/,
    loads ground truth from split_dir/labels/,
    and returns a full results dict.

Box format throughout: YOLO normalised [cx, cy, w, h], all values in [0,1].
"""

import os
import time

import cv2
import numpy as np


def _norm_to_xyxy(box_norm: list[float], img_w: int, img_h: int) -> tuple[float, float, float, float]:
    """Convert YOLO [cx,cy,w,h] normalised to pixel [x0,y0,x1,y1]."""
    cx, cy, w, h = box_norm
    x0 = (cx - w / 2) * img_w
    y0 = (cy - h / 2) * img_h
    x1 = (cx + w / 2) * img_w
    y1 = (cy + h / 2) * img_h
    return x0, y0, x1, y1


def compute_iou(
    pred_norm: list[float],
    gt_norm:   list[float],
    img_w:     int = 640,
    img_h:     int = 640,
) -> float:
    """
    Compute Intersection-over-Union between two YOLO-normalised boxes.

    Parameters
    ----------
    pred_norm, gt_norm : [cx, cy, w, h] in [0,1]
    img_w, img_h       : image dimensions in pixels (default 640×640)

    Returns
    -------
    IoU in [0.0, 1.0]
    """
    px0, py0, px1, py1 = _norm_to_xyxy(pred_norm, img_w, img_h)
    gx0, gy0, gx1, gy1 = _norm_to_xyxy(gt_norm,   img_w, img_h)

    # Intersection
    ix0 = max(px0, gx0)
    iy0 = max(py0, gy0)
    ix1 = min(px1, gx1)
    iy1 = min(py1, gy1)

    inter_w = max(0.0, ix1 - ix0)
    inter_h = max(0.0, iy1 - iy0)
    inter   = inter_w * inter_h

    if inter == 0.0:
        return 0.0

    pred_area = max(0.0, px1 - px0) * max(0.0, py1 - py0)
    gt_area   = max(0.0, gx1 - gx0) * max(0.0, gy1 - gy0)
    union     = pred_area + gt_area - inter

    return inter / union if union > 0.0 else 0.0


def _load_gt_norm(label_path: str) -> list[float] | None:
    """
    Load a YOLO label file and return the first box as [cx,cy,w,h] in [0,1].
    Returns None if the file is missing or malformed.
    """
    if not os.path.isfile(label_path):
        return None
    try:
        line = open(label_path).read().strip().splitlines()[0]
        parts = line.split()
        return [float(p) for p in parts[1:5]]
    except (IndexError, ValueError):
        return None


def evaluate_split(
    split_dir:      str,
    detect_fn,
    iou_thresholds: list[float] | None = None,
    img_w:          int = 640,
    img_h:          int = 640,
) -> dict:
    """
    Run detect_fn on every image in split_dir/images/ and evaluate against
    ground-truth labels in split_dir/labels/.

    Parameters
    ----------
    split_dir       : e.g. ".../dataset/splits/train"
    detect_fn       : callable(np.ndarray BGR) -> dict|None
    iou_thresholds  : list of τ values; default [0.5, 0.75]
    img_w, img_h    : image dimensions

    Returns
    -------
    dict with keys:
      "n"            : total images evaluated
      "results"      : per-image list of dicts (stem, iou, pred, gt, timing)
      "by_threshold" : dict keyed by τ → {tp, fp, fn, precision, recall, f1,
                                           mean_iou_tp, n_admitted_mean}
      "timing"       : {total_s, mean_ms}
    """
    if iou_thresholds is None:
        iou_thresholds = [0.5, 0.75]

    images_dir = os.path.join(split_dir, "images")
    labels_dir = os.path.join(split_dir, "labels")

    image_files = sorted(
        f for f in os.listdir(images_dir) if f.lower().endswith(".jpg")
    )

    per_image = []
    total_time = 0.0

    for fname in image_files:
        stem    = os.path.splitext(fname)[0]
        img_p   = os.path.join(images_dir, fname)
        lbl_p   = os.path.join(labels_dir, stem + ".txt")

        bgr = cv2.imread(img_p)
        if bgr is None:
            continue

        gt_norm = _load_gt_norm(lbl_p)

        t0     = time.perf_counter()
        result = detect_fn(bgr)
        elapsed = (time.perf_counter() - t0) * 1000  # ms

        total_time += elapsed

        pred_norm  = result["box_norm"]  if result else None
        n_admitted = result["n_admitted"] if result else 0
        score      = result["score"]     if result else None

        iou = None
        if pred_norm is not None and gt_norm is not None:
            iou = compute_iou(pred_norm, gt_norm, img_w, img_h)

        per_image.append({
            "stem":       stem,
            "pred_norm":  pred_norm,
            "gt_norm":    gt_norm,
            "iou":        iou,
            "time_ms":    elapsed,
            "n_admitted": n_admitted,
            "score":      score,
        })

    # ── Per-threshold statistics ───────────────────────────────────────────
    by_threshold: dict[float, dict] = {}
    for tau in iou_thresholds:
        tp = fp = fn = 0
        iou_tp_vals  = []
        n_admitted_all = []

        for r in per_image:
            n_admitted_all.append(r["n_admitted"])
            if r["pred_norm"] is None:
                # No prediction → FN
                fn += 1
            else:
                iou_val = r["iou"] if r["iou"] is not None else 0.0
                if iou_val >= tau:
                    tp += 1
                    iou_tp_vals.append(iou_val)
                else:
                    fp += 1

        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec  = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1   = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        mean_iou_tp = sum(iou_tp_vals) / len(iou_tp_vals) if iou_tp_vals else 0.0

        by_threshold[tau] = {
            "tp":            tp,
            "fp":            fp,
            "fn":            fn,
            "precision":     prec,
            "recall":        rec,
            "f1":            f1,
            "mean_iou_tp":   mean_iou_tp,
            "n_admitted_mean": sum(n_admitted_all) / len(n_admitted_all) if n_admitted_all else 0.0,
        }

    n = len(per_image)
    return {
        "n":             n,
        "results":       per_image,
        "by_threshold":  by_threshold,
        "timing": {
            "total_s":  total_time / 1000,
            "mean_ms":  total_time / n if n > 0 else 0.0,
        },
    }
