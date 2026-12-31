"""
Phase 6B — YOLOv8n plate-detection training and evaluation runner.

Subcommands (run in this order; the protocol freezes settings before test):

  train   Train YOLOv8n on the train split with per-epoch validation on the
          val split; Ultralytics keeps best.pt (validation fitness). Copies
          best.pt to ai_service/models/plate_yolov8n.pt.

  select  Load the frozen checkpoint; sweep candidate confidence thresholds
          on the VAL split only; pick the threshold maximising F1 at
          IoU=0.5 under the Phase 5B single-prediction convention; persist
          the frozen evaluation settings to
          ai_service/models/plate_yolov8n_meta.json.

  test    Load frozen checkpoint + frozen confidence threshold; evaluate the
          TEST split exactly once: Ultralytics mAP metrics plus the Phase 5B
          metrics.py path (precision/recall/F1/TP/FP/FN at IoU 0.5/0.75).

  freeze Copy the completed run's best.pt to ai_service/models/plate_yolov8n.pt,
          verify the full hash chain (Colab manifest -> source digest -> copy
          digest -> metadata), and atomically write the metadata JSON that
          select/test later re-verify before any evaluation.

  resume  Continue training from runs/detect/plate_yolov8n_v1/weights/last.pt
          using Ultralytics resume=True. Restores epoch counter, optimizer
          state, LR schedule, and the frozen configuration from the
          checkpoint; data/project are overridden so the run directory and
          dataset resolve correctly on any host (local Windows or Colab
          Linux) when invoked with the project root as cwd.

Usage (project root):
  ai_service\\.venv\\Scripts\\python.exe ai_service\\train_yolo.py train|select|test|resume|freeze
"""

import hashlib
import json
import os
import shutil
import sys
import time

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.join(ROOT, "ai_service", "utils"))
sys.path.insert(0, os.path.join(ROOT, "dataset", "generation"))

import config as cfg  # dataset paths (read-only use)
from metrics import evaluate_split  # Phase 5B metrics — identical convention

DATA_YAML   = os.path.join(ROOT, "dataset", "dataset.yaml")
RUNS_DIR    = os.path.join(ROOT, "runs", "detect", "plate_yolov8n_v1")
MODELS_DIR  = os.path.join(ROOT, "ai_service", "models")
FROZEN_PT   = os.path.join(MODELS_DIR, "plate_yolov8n.pt")
META_JSON   = os.path.join(MODELS_DIR, "plate_yolov8n_meta.json")
RESULTS_JSON = os.path.join(ROOT, "dataset", "labels", "phase6_eval_results.json")

# Pinned terminal-artifact hash — updated at Phase 13 model promotion.
# Phase 6 (synthetic-only): 703ed12cc468ef9971311670336461bcb77fe30415f158aa96cd92a8e5b41c89
# Phase 13 (phase12c_cpu, fine-tuned OID+HF, conf=0.45):
MANIFEST_BEST_SHA256 = "26e2839b6b6365c93bc42456c09066c2670c82925af9a140cbb66acc40ee1924"

# Frozen training configuration (approved Phase 6B)
TRAIN_KW = dict(
    data=DATA_YAML,
    epochs=50,
    patience=10,
    batch=8,
    imgsz=640,
    device="cpu",
    workers=2,
    seed=42,
    deterministic=True,
    amp=False,
    cache=False,
    plots=True,
    val=True,
    project=os.path.join(ROOT, "runs", "detect"),
    name="plate_yolov8n_v1",
    exist_ok=True,
    pretrained=True,
    verbose=True,
)

CONF_CANDIDATES = [0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.40, 0.50, 0.60, 0.75]


def _load_model(weights_path: str):
    from ultralytics import YOLO
    return YOLO(weights_path)


def _yolo_detect_fn(model, conf: float):
    """Return a detect_fn compatible with metrics.evaluate_split."""
    import cv2

    def detect(image_bgr):
        pred = model.predict(
            image_bgr, imgsz=640, conf=conf, device="cpu", verbose=False
        )[0]
        boxes = pred.boxes
        if boxes is None or len(boxes) == 0:
            return None
        # Single-prediction convention: highest-confidence detection.
        idx = int(boxes.conf.argmax().item())
        x1, y1, x2, y2 = [float(v) for v in boxes.xyxy[idx].tolist()]
        h, w = image_bgr.shape[:2]
        cx = (x1 + x2) / 2 / w
        cy = (y1 + y2) / 2 / h
        bw = (x2 - x1) / w
        bh = (y2 - y1) / h
        return {
            "box_norm": [cx, cy, bw, bh],
            "box_px": [int(x1), int(y1), int(x2), int(y2)],
            "score": float(boxes.conf[idx].item()),
            "n_admitted": int(len(boxes)),
        }

    return detect


# ── Freeze/hash helpers (Phase 6C) ───────────────────────────────────────────

def _sha256_of(path: str) -> str:
    """Chunked SHA-256 of a file on disk."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _verify_frozen() -> bool:
    """
    Full freeze hash chain: metadata digest == on-disk frozen digest ==
    pinned Colab manifest constant (and the metadata echoes the same pinned
    constant). Returns False on any missing file, unreadable metadata, or
    digest mismatch, so select/test fail closed.
    """
    if not os.path.isfile(FROZEN_PT) or not os.path.isfile(META_JSON):
        return False
    try:
        meta = json.load(open(META_JSON, encoding="utf-8"))
    except (OSError, ValueError):
        return False
    digest = _sha256_of(FROZEN_PT)
    return (
        meta.get("sha256") == digest
        and digest == MANIFEST_BEST_SHA256
        and meta.get("source_sha256_manifest") == MANIFEST_BEST_SHA256
    )


def _atomic_write_json(path: str, payload: dict) -> None:
    """Write JSON via a temp file and atomic rename, leaving either the old
    or the new complete file on disk, never a partial one."""
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    os.replace(tmp, path)


# ── Subcommand: train ────────────────────────────────────────────────────────

def cmd_train() -> int:
    from ultralytics import YOLO

    os.makedirs(MODELS_DIR, exist_ok=True)
    t0 = time.time()
    print("[train] starting YOLOv8n CPU training", flush=True)
    model = YOLO("yolov8n.pt")  # downloads pretrained weights once (~6 MB)
    results = model.train(**TRAIN_KW)
    elapsed = time.time() - t0

    best_src = os.path.join(RUNS_DIR, "weights", "best.pt")
    last_src = os.path.join(RUNS_DIR, "weights", "last.pt")
    if os.path.isfile(best_src):
        shutil.copy2(best_src, FROZEN_PT)
        print(f"[train] best.pt copied -> {FROZEN_PT}", flush=True)
    else:
        print("[train] ERROR: best.pt not found after training", flush=True)
        return 1

    # Validation-split mAP for the record (selection uses Ultralytics val fitness)
    val_metrics = model.val(data=DATA_YAML, split="val", device="cpu", plots=False)
    summary = {
        "elapsed_s": elapsed,
        "epochs_requested": TRAIN_KW["epochs"],
        "epochs_run": getattr(results, "epoch", None),
        "best_weights": FROZEN_PT,
        "last_weights": last_src if os.path.isfile(last_src) else None,
        "val_map50": float(val_metrics.box.map50),
        "val_map50_95": float(val_metrics.box.map),
        "val_precision": float(val_metrics.box.mp),
        "val_recall": float(val_metrics.box.mr),
    }
    with open(os.path.join(MODELS_DIR, "plate_yolov8n_train_summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    print("[train] summary:", json.dumps(summary), flush=True)
    print("TRAIN_DONE", flush=True)
    return 0


# ── Subcommand: resume (checkpoint continuation) ─────────────────────────────

def cmd_resume() -> int:
    """
    Resume training from the existing last.pt checkpoint.

    Ultralytics restore-from-checkpoint semantics:
      - epoch counter, remaining epochs, optimizer (AdamW) state, LR
        schedule position, and all frozen args come from the checkpoint /
        its args.yaml — nothing in TRAIN_KW is reapplied or altered;
      - 'data' and 'save_dir' are passed as resume-time overrides to
        re-anchor the dataset YAML and run directory to the current host
        (the checkpoint stores the original Windows absolute paths);
        'save_dir' is whitelisted by Ultralytics for resume updates,
        whereas 'project' is ignored on resume;
      - 'workers=2' is a whitelisted resume update (restores dataloader
        throughput after the Windows loader downgrade to 0);
      - 'device=0' is added only when CUDA is available (Tesla T4 in
        Colab) — otherwise the checkpoint's device value stands (CPU);
        'device' is whitelisted by Ultralytics "to update device on
        resume". Epoch counter, optimizer state, LR schedule, batch,
        imgsz, seed, patience, and AMP come solely from the checkpoint.
      - fused AdamW is disabled for this resumed run only, via a scoped
        runtime wrapper around BaseTrainer.build_optimizer that sets
        fused=False on every parameter group after construction and is
        restored to the original method in a finally block. Rationale:
        torch>=2.5 fused AdamW enforces param/grad/state layout equality,
        and CUDA grads for size-1-dim conv weights can be non-contiguous
        even in NCHW; Ultralytics exposes no cfg knob for 'fused', and the
        foreach / single-tensor AdamW path is layout-tolerant while
        preserving optimizer semantics exactly.
    """
    from ultralytics import YOLO

    last = os.path.join(RUNS_DIR, "weights", "last.pt")
    if not os.path.isfile(last):
        print(f"[resume] ERROR: checkpoint not found: {last}", flush=True)
        return 1

    print(f"[resume] continuing from {last}", flush=True)
    model = YOLO(last)

    import torch  # local import: only the resume path needs CUDA detection

    kwargs = dict(
        resume=True,
        data=DATA_YAML,
        save_dir=RUNS_DIR,
        workers=2,
        channels_last=False,  # keep NCHW contiguous params: CPU-lineage optimizer moments are
                              # contiguous, and fused AdamW (torch>=2.5 CUDA) requires param/state
                              # layout equality
    )
    if torch.cuda.is_available():
        kwargs["device"] = 0

    # Option A (approved): scoped runtime patch disabling fused AdamW for THIS resume only.
    # trainer.build_optimizer selects fused=True from TORCH_2_5 + CUDA for Adam/AdamW, and
    # _load_checkpoint_state re-imposes the runtime group's fused flag over the checkpoint's,
    # so the only reliable way to keep the layout-tolerant foreach/single-tensor AdamW path
    # is to neutralise the flag at construction. The wrapper is restored in finally.
    import ultralytics.engine.trainer as _trainer_mod

    _orig_build_optimizer = _trainer_mod.BaseTrainer.build_optimizer

    def _build_optimizer_no_fused(self, *args, **kwargs_):
        optimizer = _orig_build_optimizer(self, *args, **kwargs_)
        for group in optimizer.param_groups:
            group["fused"] = False
        return optimizer

    _trainer_mod.BaseTrainer.build_optimizer = _build_optimizer_no_fused
    try:
        model.train(**kwargs)
    finally:
        _trainer_mod.BaseTrainer.build_optimizer = _orig_build_optimizer

    print("RESUME_DONE", flush=True)
    return 0


# ── Subcommand: freeze (Phase 6C) ─────────────────────────────────────────────

def cmd_freeze() -> int:
    """
    Freeze the completed run's best.pt as the evaluation weights.

    Safeguards: (1) hash the source best.pt and abort unless it equals the
    pinned Colab manifest constant BEFORE any copy happens; (2) preserve any
    pre-existing metadata file as plate_yolov8n_meta.json.pre_6c_backup
    before this phase writes anything; (3) copy, re-hash the frozen file,
    and require digest == manifest; (4) write metadata atomically and verify
    the reloaded JSON round-trip plus the model hash once more.
    """
    import datetime

    src = os.path.join(RUNS_DIR, "weights", "best.pt")
    if not os.path.isfile(src):
        print(f"[freeze] ERROR: missing source {src}", flush=True)
        return 1

    src_digest = _sha256_of(src)
    print(f"[freeze] source sha256={src_digest}", flush=True)
    if src_digest != MANIFEST_BEST_SHA256:
        print("FREEZE_SOURCE_HASH_MISMATCH", flush=True)
        return 1

    if os.path.isfile(META_JSON):
        backup = META_JSON + ".pre_6c_backup"
        shutil.copy2(META_JSON, backup)
        print(f"[freeze] preserved existing metadata at {backup}", flush=True)

    os.makedirs(MODELS_DIR, exist_ok=True)
    shutil.copy2(src, FROZEN_PT)
    frozen_digest = _sha256_of(FROZEN_PT)
    print(f"[freeze] frozen sha256={frozen_digest}", flush=True)
    if frozen_digest != MANIFEST_BEST_SHA256:
        print("FREEZE_COPY_HASH_MISMATCH", flush=True)
        return 1

    meta = {
        "weights": FROZEN_PT,
        "source": src,
        "sha256": frozen_digest,
        "source_sha256_manifest": MANIFEST_BEST_SHA256,
        "frozen_at": datetime.datetime.now().isoformat(timespec="seconds"),
    }
    _atomic_write_json(META_JSON, meta)

    reloaded = json.load(open(META_JSON, encoding="utf-8"))
    ok = (
        reloaded == meta
        and _sha256_of(FROZEN_PT) == frozen_digest == MANIFEST_BEST_SHA256
    )
    print("FREEZE_OK" if ok else "FREEZE_VERIFY_FAIL", flush=True)
    return 0 if ok else 1


# ── Subcommand: select (val-only confidence threshold) ────────────────────────

def cmd_select() -> int:
    """
    Validation-only confidence sweep + native mAP capture (Phase 6C).

    Gates and behaviour:
      - verifies the full freeze hash chain first and fails closed;
      - sweeps CONF_CANDIDATES on the VAL split only, recording for each
        confidence the complete IoU=0.50 and IoU=0.75 aggregates
        (tp/fp/fn, precision, recall, f1, mean_iou_tp, n_admitted_mean)
        plus mean per-image latency;
      - selects the operating point by max F1@IoU0.5, ties broken by higher
        precision, then by the lowest confidence (conservative point);
      - captures native YOLO mAP50 / mAP50-95 via one default-confidence val
        pass (mAP is threshold-integrated, so it is not sampled per sweep
        point); Ultralytics mp/mr are stored only as an explicitly labelled
        informational default-operating-point block;
      - atomically updates the metadata JSON while preserving every
        pre-existing field (freeze record included), then verifies the
        reloaded JSON and the model hash before reporting success.
    """
    if not _verify_frozen():
        print("[select] ERROR: frozen-weights hash verification failed", flush=True)
        return 1
    meta = json.load(open(META_JSON, encoding="utf-8"))

    model = _load_model(FROZEN_PT)

    sweep = {}
    for conf in CONF_CANDIDATES:
        detect = _yolo_detect_fn(model, conf)
        res = evaluate_split(cfg.SPLIT_DIRS["val"], detect, [0.5, 0.75])
        m50 = res["by_threshold"][0.5]
        m75 = res["by_threshold"][0.75]
        sweep[conf] = {
            "tau050": m50,
            "tau075": m75,
            "mean_ms": res["timing"]["mean_ms"],
        }
        print(f"[select] conf={conf:.2f} -> tau050 F1={m50['f1']:.4f} "
              f"P={m50['precision']:.4f} R={m50['recall']:.4f} "
              f"({m50['tp']}/{m50['fp']}/{m50['fn']}) | "
              f"tau075 F1={m75['f1']:.4f} ({m75['tp']}/{m75['fp']}/{m75['fn']}) | "
              f"{res['timing']['mean_ms']:.1f} ms/img", flush=True)

    best_conf = max(
        sweep,
        key=lambda c: (
            sweep[c]["tau050"]["f1"],
            sweep[c]["tau050"]["precision"],
            -c,
        ),
    )

    val_native = model.val(data=DATA_YAML, split="val", device="cpu", plots=False)
    native = {
        "map50": float(val_native.box.map50),
        "map50_95": float(val_native.box.map),
        "informational_default_operating_point": {
            "precision": float(val_native.box.mp),
            "recall": float(val_native.box.mr),
        },
    }
    print(f"[select] native val mAP50={native['map50']:.4f} "
          f"mAP50-95={native['map50_95']:.4f}", flush=True)

    meta.update({
        "conf_threshold": best_conf,
        "selection_rule": "max F1@IoU0.5, ties by precision, then lowest confidence",
        "selection_split": "val",
        "imgsz": 640,
        "device": "cpu",
        "sweep": {str(k): v for k, v in sweep.items()},
        "val_native_metrics": native,
    })
    _atomic_write_json(META_JSON, meta)

    reloaded = json.load(open(META_JSON, encoding="utf-8"))
    ok = (
        reloaded.get("conf_threshold") == best_conf
        and reloaded.get("sha256") == _sha256_of(FROZEN_PT) == MANIFEST_BEST_SHA256
        and {"weights", "source", "source_sha256_manifest", "frozen_at"}.issubset(reloaded)
    )
    print(f"[select] frozen conf threshold = {best_conf}", flush=True)
    print("SELECT_OK" if ok else "SELECT_META_VERIFY_FAIL", flush=True)
    return 0 if ok else 1


# ── Subcommand: test (single terminal evaluation) ────────────────────────────

def cmd_test() -> int:
    if not _verify_frozen():
        print("[test] ERROR: frozen-weights hash verification failed", flush=True)
        return 1
    meta = json.load(open(META_JSON, encoding="utf-8"))
    conf = float(meta["conf_threshold"])

    model = _load_model(meta["weights"])

    # 1) Standard YOLO metrics on the test split
    yolo_val = model.val(data=DATA_YAML, split="test", device="cpu",
                         conf=conf, plots=False)
    yolo_metrics = {
        "map50": float(yolo_val.box.map50),
        "map50_95": float(yolo_val.box.map),
        "precision": float(yolo_val.box.mp),
        "recall": float(yolo_val.box.mr),
    }
    print("[test] YOLO test metrics:", json.dumps(yolo_metrics), flush=True)

    # 2) Phase 5B-comparable metrics on the test split
    detect = _yolo_detect_fn(model, conf)
    res = evaluate_split(cfg.SPLIT_DIRS["test"], detect, [0.5, 0.75])
    comp = {str(t): res["by_threshold"][t] for t in (0.5, 0.75)}
    timing = res["timing"]

    out = {
        "conf_threshold": conf,
        "yolo_metrics": yolo_metrics,
        "comparable_metrics": comp,
        "timing": timing,
    }
    with open(RESULTS_JSON, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    for tau, m in comp.items():
        print(f"[test] tau={tau}: TP={m['tp']} FP={m['fp']} FN={m['fn']} "
              f"P={m['precision']:.3f} R={m['recall']:.3f} F1={m['f1']:.3f} "
              f"mIoU={m['mean_iou_tp']:.3f}", flush=True)
    print(f"[test] mean latency: {timing['mean_ms']:.1f} ms/img", flush=True)
    print("TEST_DONE", flush=True)
    return 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "train":
        sys.exit(cmd_train())
    elif cmd == "select":
        sys.exit(cmd_select())
    elif cmd == "resume":
        sys.exit(cmd_resume())
    elif cmd == "freeze":
        sys.exit(cmd_freeze())
    elif cmd == "test":
        sys.exit(cmd_test())
    else:
        print("usage: train_yolo.py train|select|test|resume|freeze")
        sys.exit(2)
