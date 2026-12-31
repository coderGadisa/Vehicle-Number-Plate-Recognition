"""
Phase 7C/7D/7E — OCR benchmark runner.

Subcommands:
  preflight  Construct the EasyOCR Reader (performing the approved
             one-time English weight download if the model storage is
             empty), then verify every downloaded model file against the
             package's own MD5 anchors and record size/SHA-256 inventories.
  smoke      Limited TRAIN-split Stage-A smoke run across the four frozen
             configuration arms (preprocessing RAW/PRE × allowlist OFF/ON),
             persisting per-crop JSON records plus latency/confidence
             fields. Development only — no metric is a benchmark result.
  select   Phase 7D — run the single validation benchmark over exactly the 200
           validation crops under the four frozen configurations (RAW/PRE ×
           allowlist OFF/ON, greedy decoding), persist every per-crop record
           and per-config aggregates to phase7_ocr_validation.json, select the
           configuration by (lowest corpus CER, highest EM, lowest latency,
           RAW-before-PRE, allowlist-OFF-before-ON), and atomically freeze
           ai_service/models/ocr_meta.json with verified model hashes,
           chosen configuration, ordered stems, selection rule, and
           timestamp. Refuses to run when either output already exists.
  test     Phase 7E — one-time final OCR test evaluation (Stages A/B/C) over the
           same ordered 100 test stems. Preflight-only by default (hash-chain,
           frozen-configuration, isolation, and output-path checks; no model
           construction, no image decoding); the evaluation runs only with
           --execute, refuses an existing results artifact, writes the single
           results JSON after all stages succeed, and verifies aggregates by
           independent recomputation before printing TEST_OK. The frozen-YOLO
           gate is split into named CHECK lines (confidence, normalised path
           equality, hash-chain diagnostics with existence, on-disk/metadata/
           pinned/source-manifest digests) and permits exactly one bounded
           read-only re-read/re-hash retry, logging both attempts — never
           bypassing a failed check.

Usage (project root):
  ai_service\\.venv\\Scripts\\python.exe ai_service\\ocr_bench.py preflight|smoke [--n K]
"""

import hashlib
import json
import os
import sys
import time

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.join(ROOT, "ai_service", "utils"))
sys.path.insert(0, os.path.join(ROOT, "ai_service", "services"))
sys.path.insert(0, os.path.join(ROOT, "dataset", "generation"))

import config as cfg  # dataset paths (read-only use)

from plate_parser import aggregate_records, score_pair  # noqa: E402
from ocr import get_reader, recognise_crop  # noqa: E402
from image_utils import load_crop_bgr, preprocess_plate_crop  # noqa: E402
from metrics import compute_iou  # noqa: E402 — Stage C detection/GT IoU scoring

MODELS_DIR   = os.path.join(ROOT, "ai_service", "models")
OCR_META     = os.path.join(MODELS_DIR, "ocr_meta.json")
SMOKE_JSON   = os.path.join(ROOT, "dataset", "labels", "phase7_ocr_smoke.json")
VALIDATION_JSON = os.path.join(ROOT, "dataset", "labels", "phase7_ocr_validation.json")
TEST_RESULTS_JSON = os.path.join(ROOT, "dataset", "labels", "phase7_ocr_test_results.json")
YOLO_META_JSON = os.path.join(MODELS_DIR, "plate_yolov8n_meta.json")
METADATA_JSON = os.path.join(ROOT, "dataset", "labels", "metadata.json")

ARMS = ("RAW", "PRE")
ALLOWLIST_STATES = (False, True)
DECODER = "greedy"

# Package-config model anchors (verified read-only from easyocr/config.py).
EXPECTED_MODELS = {
    "craft_mlt_25k.pth": "2f8227d2def4037cdb3b34389dcf9ec1",
    "latin.pth":         "fb91b9abf65aeeac95a172291b4a6176",
    "english_g2.pth":    "5864788e1821be9e454ec108d61b887d",
}

# Frozen weight SHA-256 anchors recorded at Phase 7C download verification.
WEIGHT_SHA256 = {
    "craft_mlt_25k.pth": "4a5efbfb48b4081100544e75e1e2b57f8de3d84f213004b14b85fd4b3748db17",
    "english_g2.pth":    "e2272681d9d67a04e2dff396b6e95077bc19001f8f6d3593c307b9852e1c29e8",
}

SELECTION_RULE = ("lowest corpus CER, then highest exact-match accuracy, "
                  "then lowest mean latency; deterministic final tie-break "
                  "RAW before PRE, then allowlist OFF before ON")


# ── helpers ──────────────────────────────────────────────────────────────────

def _sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _easyocr_storage_dir() -> str:
    return os.path.expanduser(os.path.join("~", ".EasyOCR"))


def _train_entries(limit: int) -> list[dict]:
    meta = json.load(open(METADATA_JSON, encoding="utf-8"))
    entries = [e for e in meta if e.get("split") == "train"]
    return entries[:limit]


def _validation_entries(expected: int = 200) -> list[dict]:
    """Ordered validation entries with hard isolation guards applied."""
    meta = json.load(open(METADATA_JSON, encoding="utf-8"))
    entries = [e for e in meta if e.get("split") == "val"]
    stems = [e["stem"] for e in entries]
    if len(entries) != expected:
        raise RuntimeError(f"validation isolation: expected {expected} stems, got {len(entries)}")
    bad = [s for s in stems if not s.startswith("val_")]
    if bad:
        raise RuntimeError(f"validation isolation: non-val stems present: {bad[:5]}")
    if any(s.startswith(("train_", "test_")) for s in stems):
        raise RuntimeError("validation isolation: train/test stems leaked into selection set")
    return entries


def _test_entries(expected: int = 100) -> list[dict]:
    """Ordered TEST entries with hard isolation guards (final evaluation set)."""
    meta = json.load(open(METADATA_JSON, encoding="utf-8"))
    entries = [e for e in meta if e.get("split") == "test"]
    stems = [e["stem"] for e in entries]
    if len(entries) != expected:
        raise RuntimeError(f"test isolation: expected {expected} stems, got {len(entries)}")
    bad = [s for s in stems if not s.startswith("test_")]
    if bad:
        raise RuntimeError(f"test isolation: non-test stems present: {bad[:5]}")
    if any(s.startswith(("train_", "val_")) for s in stems):
        raise RuntimeError("test isolation: train/val stems leaked into evaluation set")
    return entries


def _atomic_write_json(path: str, payload: dict) -> None:
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    os.replace(tmp, path)


def _weight_inventory() -> dict:
    """Hash the frozen EasyOCR weights on disk (no Reader, no network)."""
    from easyocr.utils import calculate_md5

    storage = _easyocr_storage_dir()
    inv = {}
    for name, md5_expected in EXPECTED_MODELS.items():
        p = os.path.join(storage, "model", name)
        if not os.path.isfile(p):
            if name == "latin.pth":
                continue  # correctly unnecessary for Reader(['en'])
            raise RuntimeError(f"missing frozen OCR weight: {p}")
        md5 = calculate_md5(p)
        sha = _sha256_of(p)
        if md5 != md5_expected:
            raise RuntimeError(f"OCR weight MD5 mismatch for {name}")
        if name in WEIGHT_SHA256 and sha != WEIGHT_SHA256[name]:
            raise RuntimeError(f"OCR weight SHA-256 mismatch for {name}")
        inv[name] = {"bytes": os.path.getsize(p), "md5": md5, "sha256": sha}
    return inv


def _arm_image(bgr, arm: str):
    if arm == "RAW":
        return bgr, 0.0
    t0 = time.perf_counter()
    prepped = preprocess_plate_crop(bgr)
    prep_ms = (time.perf_counter() - t0) * 1000
    return prepped, prep_ms


def _arm_image_cfg(bgr, arm: str, pre_cfg: dict | None):
    """Metadata-driven preprocessing arm (frozen constants, no defaults)."""
    if arm == "RAW":
        return bgr, 0.0
    t0 = time.perf_counter()
    prepped = preprocess_plate_crop(
        bgr,
        target_height=int(pre_cfg["target_height"]),
        pad=int(pre_cfg["pad"]),
    )
    prep_ms = (time.perf_counter() - t0) * 1000
    return prepped, prep_ms


def _load_gt_norm(label_path: str):
    """Parse the single YOLO GT box [cx,cy,w,h] from a split label file."""
    line = open(label_path, encoding="utf-8").read().strip().splitlines()[0]
    parts = line.split()
    return [float(x) for x in parts[1:5]]


def _ocr_record(stage, split, stem, arm, allowlist_on, decoder,
                res, ref, latency_ms, prep_ms, extra=None) -> dict:
    """Uniform per-plate record schema across all evaluation stages."""
    rec = {
        "stage": stage,
        "split": split,
        "stem": stem,
        "arm": arm,
        "allowlist": allowlist_on,
        "decoder": decoder,
        "raw_text": res["raw_text"],
        "conf": res["conf"],
        "n_boxes": res["n_boxes"],
        "latency_ms": latency_ms,
        "prep_ms": prep_ms,
        **score_pair(res["raw_text"], ref),
    }
    if extra:
        rec.update(extra)
    return rec


def _conf_summary(records):
    confs = [r["conf"] for r in records if r.get("conf") is not None]
    em_confs = [r["conf"] for r in records if r.get("conf") is not None and r.get("em")]
    return {
        "mean_all": (sum(confs) / len(confs)) if confs else None,
        "mean_exact_match": (sum(em_confs) / len(em_confs)) if em_confs else None,
        "no_prediction_count": sum(1 for r in records if r.get("n_boxes", 0) == 0),
        "confidence_excluded_no_prediction": len(records) - len(confs),
    }


def _recompute_stage(records) -> dict:
    """Independent recomputation of stage aggregates from persisted records."""
    n = len(records)
    em = sum(1 for r in records if r["norm_pred"] == r["norm_ref"])
    dist = sum(r["edit_distance"] for r in records)
    refl = sum(r["ref_len"] for r in records)
    invalid = sum(0 if r["valid_format_pred"] else 1 for r in records)
    lat = sum(r["latency_ms"] for r in records) / n if n else 0.0
    return {
        "n": n,
        "em_count": em,
        "corpus_cer": (dist / refl) if refl else 0.0,
        "invalid_format_count": invalid,
        "mean_latency_ms": lat,
    }


# ── Phase 7E-D verification diagnostics ─────────────────────────────────────

def _paths_equal(a, b) -> bool:
    """Case/separator-normalised absolute-path equality (None-safe)."""
    if not a or not b:
        return False
    return (os.path.normcase(os.path.abspath(a))
            == os.path.normcase(os.path.abspath(b)))


def _diag_verify_frozen(ty) -> dict:
    """Single-attempt, read-only detailed frozen-chain diagnostics."""
    diag = {
        "frozen_pt_exists": os.path.isfile(ty.FROZEN_PT),
        "meta_json_exists": os.path.isfile(ty.META_JSON),
        "actual_model_sha256": None,
        "metadata_sha256": None,
        "pinned_sha256": ty.MANIFEST_BEST_SHA256,
        "source_manifest_sha256": None,
        "meta_sha_matches_disk": False,
        "disk_sha_matches_pinned": False,
        "source_manifest_matches_pinned": False,
        "ok": False,
    }
    try:
        meta = json.load(open(ty.META_JSON, encoding="utf-8"))
        diag["metadata_sha256"] = meta.get("sha256")
        diag["source_manifest_sha256"] = meta.get("source_sha256_manifest")
    except (OSError, ValueError):
        return diag
    if diag["frozen_pt_exists"]:
        diag["actual_model_sha256"] = ty._sha256_of(ty.FROZEN_PT)
    disk = diag["actual_model_sha256"]
    diag["meta_sha_matches_disk"] = bool(disk) and disk == diag["metadata_sha256"]
    diag["disk_sha_matches_pinned"] = bool(disk) and disk == ty.MANIFEST_BEST_SHA256
    diag["source_manifest_matches_pinned"] = (
        diag["source_manifest_sha256"] == ty.MANIFEST_BEST_SHA256)
    diag["ok"] = (
        diag["frozen_pt_exists"] and diag["meta_json_exists"]
        and diag["meta_sha_matches_disk"] and diag["disk_sha_matches_pinned"]
        and diag["source_manifest_matches_pinned"])
    return diag


def _verify_frozen_with_retry(ty, label: str, settle_seconds: float = 2.0) -> bool:
    """
    Bounded verification with exactly one re-read/re-hash retry.

    Both attempts are logged with full expected/actual digest values; a
    second failure is final — no check is ever bypassed.
    """
    for attempt in (1, 2):
        d = _diag_verify_frozen(ty)
        print(f"[test][{label}] attempt {attempt}: "
              f"pt_exists={d['frozen_pt_exists']} meta_exists={d['meta_json_exists']} "
              f"actual_model_sha256={d['actual_model_sha256']!r} "
              f"metadata_sha256={d['metadata_sha256']!r} "
              f"pinned_sha256={d['pinned_sha256']!r} "
              f"source_manifest_sha256={d['source_manifest_sha256']!r} "
              f"meta_sha_matches_disk={d['meta_sha_matches_disk']} "
              f"disk_sha_matches_pinned={d['disk_sha_matches_pinned']} "
              f"source_manifest_matches_pinned={d['source_manifest_matches_pinned']} "
              f"ok={d['ok']}", flush=True)
        if d["ok"]:
            return True
        if attempt == 1:
            print(f"[test][{label}] transient-read suspicion — bounded "
                  f"re-read/re-hash after {settle_seconds}s", flush=True)
            time.sleep(settle_seconds)
    return False


# ── preflight ────────────────────────────────────────────────────────────────

def cmd_preflight() -> int:
    storage = _easyocr_storage_dir()
    print(f"[preflight] storage dir: {storage}", flush=True)
    print(f"[preflight] pre-existing files: "
          f"{sorted(os.listdir(storage)) if os.path.isdir(storage) else 'ABSENT'}", flush=True)

    get_reader()  # approved one-time download happens here if storage empty

    from easyocr.utils import calculate_md5

    files = sorted(
        os.path.relpath(os.path.join(dirpath, f), storage)
        for dirpath, _dirnames, filenames in os.walk(storage)
        for f in filenames
    )
    print(f"[preflight] model files after init: {files}", flush=True)
    unexpected = [f for f in files if os.path.basename(f) not in EXPECTED_MODELS]
    ok = not unexpected
    if unexpected:
        print(f"[preflight] UNEXPECTED files present: {unexpected}", flush=True)

    inventory = {}
    for f in files:
        p = os.path.join(storage, f)
        base = os.path.basename(f)
        md5 = calculate_md5(p)
        sha = _sha256_of(p)
        entry = {
            "bytes": os.path.getsize(p),
            "md5": md5,
            "sha256": sha,
            "md5_matches_package_config": EXPECTED_MODELS.get(base) == md5,
        }
        inventory[f] = entry
        print(f"[preflight] {base}: bytes={entry['bytes']} "
              f"md5_ok={entry['md5_matches_package_config']} sha256={sha}", flush=True)
        if base in EXPECTED_MODELS:
            ok &= entry["md5_matches_package_config"]

    print("PREFLIGHT_OK" if ok else "PREFLIGHT_FAIL", flush=True)
    return 0 if ok else 1


# ── smoke (train-split Stage-A development run) ──────────────────────────────

def cmd_smoke(n: int = 8) -> int:
    if os.path.isfile(SMOKE_JSON):
        print("[smoke] GATE: phase7_ocr_smoke.json already exists — the recorded "
              "Phase 7C baseline is preserved and will not be overwritten.", flush=True)
        return 1
    entries = _train_entries(n)
    if not entries:
        print("[smoke] ERROR: no train entries found", flush=True)
        return 1

    get_reader()

    records = []
    for arm in ARMS:
        for allowlist_on in ALLOWLIST_STATES:
            for e in entries:
                stem = e["stem"]
                crop_path = os.path.join(cfg.RAW_DIR, stem + "_crop.jpg")
                ref_path = os.path.join(cfg.RAW_DIR, stem + "_crop.txt")

                bgr = load_crop_bgr(crop_path)
                ref = open(ref_path, encoding="utf-8").read()

                image, prep_ms = _arm_image(bgr, arm)

                t0 = time.perf_counter()
                res = recognise_crop(image, allowlist_on=allowlist_on, decoder=DECODER)
                latency_ms = (time.perf_counter() - t0) * 1000

                scored = score_pair(res["raw_text"], ref)
                records.append({
                    "stage": "A",
                    "split": "train",
                    "stem": stem,
                    "arm": arm,
                    "allowlist": allowlist_on,
                    "decoder": DECODER,
                    "raw_text": res["raw_text"],
                    "conf": res["conf"],
                    "n_boxes": res["n_boxes"],
                    "latency_ms": latency_ms,
                    "prep_ms": prep_ms,
                    **scored,
                })

    header = {
        "purpose": "Phase 7C train-split development smoke — not a benchmark result",
        "engine": "easyocr",
        "engine_version": _easyocr_version(),
        "configs": [
            {"arm": a, "allowlist": al, "decoder": DECODER}
            for a in ARMS for al in ALLOWLIST_STATES
        ],
        "n_crops_per_config": len(entries),
        "stems": [e["stem"] for e in entries],
    }
    with open(SMOKE_JSON, "w", encoding="utf-8") as f:
        json.dump({"header": header, "records": records}, f, indent=2)

    print(f"[smoke] wrote {SMOKE_JSON} ({len(records)} records)", flush=True)
    for arm in ARMS:
        for allowlist_on in ALLOWLIST_STATES:
            sel = [r for r in records if r["arm"] == arm and r["allowlist"] == allowlist_on]
            agg = aggregate_records(sel)
            lat = sum(r["latency_ms"] for r in sel) / len(sel)
            confs = [r["conf"] for r in sel if r["conf"] is not None]
            conf_mean = sum(confs) / len(confs) if confs else None
            nobox = sum(1 for r in sel if r["n_boxes"] == 0)
            print(f"[smoke] arm={arm:3s} allowlist={'ON ' if allowlist_on else 'OFF'} -> "
                  f"EM={agg['em_count']}/{agg['n']} corpusCER={agg['corpus_cer']:.3f} "
                  f"meanCER={agg['mean_per_plate_cer']:.3f} "
                  f"invalidFmt={agg['invalid_format_count']}/{agg['n']} "
                  f"lat={lat:.1f}ms conf_mean={conf_mean} no_box={nobox}", flush=True)
    print("SMOKE_DONE", flush=True)
    return 0


def _easyocr_version() -> str:
    import importlib.metadata as md
    return md.version("easyocr")


# ── gated future phases ─────────────────────────────────────────────────────

def cmd_select() -> int:
    """
    Phase 7D — single validation benchmark + OCR configuration freeze.

    Safeguards encoded here:
      - freeze-once: refuses when ocr_meta.json already exists;
      - single-benchmark: refuses when phase7_ocr_validation.json exists;
      - validation isolation: exactly 200 stems, every stem val_-prefixed,
        train_/test_ prefixes rejected, one ordered list reused for all
        four configurations;
      - weight verification before execution (MD5 + SHA-256 anchors);
      - independent metric recomputation from persisted records before
        anything is written;
      - atomic JSON writes followed by reload verification, including that
        the frozen metadata references the actually selected configuration.
    """
    import datetime

    if os.path.isfile(OCR_META):
        print("[select] GATE: ocr_meta.json already exists — freeze-once policy.", flush=True)
        return 1
    if os.path.isfile(VALIDATION_JSON):
        print("[select] GATE: phase7_ocr_validation.json already exists — "
              "single-benchmark policy.", flush=True)
        return 1

    try:
        entries = _validation_entries(200)
    except RuntimeError as exc:
        print(f"[select] ERROR: {exc}", flush=True)
        return 1
    stems = [e["stem"] for e in entries]

    try:
        weights = _weight_inventory()
    except RuntimeError as exc:
        print(f"[select] ERROR: {exc}", flush=True)
        return 1
    print(f"[select] weights verified pre-run: {sorted(weights)}", flush=True)

    get_reader()

    records = []
    per_config = []
    for arm in ARMS:
        for allowlist_on in ALLOWLIST_STATES:
            for e in entries:
                stem = e["stem"]
                crop_path = os.path.join(cfg.RAW_DIR, stem + "_crop.jpg")
                ref_path = os.path.join(cfg.RAW_DIR, stem + "_crop.txt")

                bgr = load_crop_bgr(crop_path)
                ref = open(ref_path, encoding="utf-8").read()

                image, prep_ms = _arm_image(bgr, arm)

                t0 = time.perf_counter()
                res = recognise_crop(image, allowlist_on=allowlist_on, decoder=DECODER)
                latency_ms = (time.perf_counter() - t0) * 1000

                scored = score_pair(res["raw_text"], ref)
                records.append({
                    "stage": "A",
                    "split": "val",
                    "stem": stem,
                    "arm": arm,
                    "allowlist": allowlist_on,
                    "decoder": DECODER,
                    "raw_text": res["raw_text"],
                    "conf": res["conf"],
                    "n_boxes": res["n_boxes"],
                    "latency_ms": latency_ms,
                    "prep_ms": prep_ms,
                    **scored,
                })

            sel = [r for r in records
                   if r["arm"] == arm and r["allowlist"] == allowlist_on]
            agg = aggregate_records(sel)
            lat = sum(r["latency_ms"] for r in sel) / len(sel)
            confs = [r["conf"] for r in sel if r["conf"] is not None]
            conf_mean = sum(confs) / len(confs) if confs else None
            nobox = sum(1 for r in sel if r["n_boxes"] == 0)
            summary = {
                "arm": arm,
                "allowlist": allowlist_on,
                "decoder": DECODER,
                "n": len(sel),
                "aggregate": agg,
                "mean_latency_ms": lat,
                "conf_mean": conf_mean,
                "no_box_count": nobox,
            }
            per_config.append(summary)
            print(f"[select] arm={arm:3s} allowlist={'ON ' if allowlist_on else 'OFF'} -> "
                  f"EM={agg['em_count']}/{agg['n']} corpusCER={agg['corpus_cer']:.4f} "
                  f"meanCER={agg['mean_per_plate_cer']:.4f} "
                  f"invalidFmt={agg['invalid_format_count']}/{agg['n']} "
                  f"lat={lat:.1f}ms conf_mean={conf_mean} no_box={nobox}", flush=True)

    # Independent recomputation of every aggregate from the persisted records.
    recompute_ok = True
    for c in per_config:
        sel = [r for r in records
               if r["arm"] == c["arm"] and r["allowlist"] == c["allowlist"]]
        a = c["aggregate"]
        em = sum(1 for r in sel if r["norm_pred"] == r["norm_ref"])
        dist = sum(r["edit_distance"] for r in sel)
        refl = sum(r["ref_len"] for r in sel)
        invalid = sum(0 if r["valid_format_pred"] else 1 for r in sel)
        mean_cer = sum(r["cer"] for r in sel) / len(sel)
        recompute_ok &= (
            len(sel) == a["n"]
            and em == a["em_count"]
            and invalid == a["invalid_format_count"]
            and abs((dist / refl if refl else 0.0) - a["corpus_cer"]) < 1e-12
            and abs(mean_cer - a["mean_per_plate_cer"]) < 1e-12
        )
    print(f"[select] independent metric recomputation: "
          f"{'OK' if recompute_ok else 'MISMATCH'}", flush=True)
    if not recompute_ok:
        print("SELECT_RECOMPUTE_FAIL", flush=True)
        return 1

    chosen = min(per_config, key=lambda c: (
        c["aggregate"]["corpus_cer"],
        -c["aggregate"]["em_rate"],
        c["mean_latency_ms"],
        ARMS.index(c["arm"]),
        ALLOWLIST_STATES.index(c["allowlist"]),
    ))
    chosen_config = {"arm": chosen["arm"],
                     "allowlist": chosen["allowlist"],
                     "decoder": DECODER}
    print(f"[select] chosen configuration: {chosen_config}", flush=True)

    validation_payload = {
        "header": {
            "purpose": "Phase 7D validation benchmark — OCR configuration selection record",
            "engine": "easyocr",
            "engine_version": _easyocr_version(),
            "configs": [{"arm": c["arm"], "allowlist": c["allowlist"], "decoder": DECODER}
                        for c in per_config],
            "n_crops_per_config": len(entries),
            "stems": stems,
            "selection_rule": SELECTION_RULE,
            "selected_config": chosen_config,
            "weights": weights,
            "per_config": per_config,
        },
        "records": records,
    }
    _atomic_write_json(VALIDATION_JSON, validation_payload)

    chosen_metrics = dict(chosen["aggregate"])
    chosen_metrics["mean_latency_ms"] = chosen["mean_latency_ms"]
    meta = {
        "engine": "easyocr",
        "engine_version": _easyocr_version(),
        "models": weights,
        "chosen_config": chosen_config,
        "preprocessing": None if chosen_config["arm"] == "RAW" else {
            "name": "PRE",
            "target_height": 64,
            "pad": 8,
            "description": "grayscale -> CLAHE(2.0, 8x8) -> height-64 aspect-preserving "
                           "resize -> 8px replicated border -> 3-channel",
        },
        "allowlist": None if not chosen_config["allowlist"] else
                     "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ",
        "decoder": DECODER,
        "validation_stems": stems,
        "selection_rule": SELECTION_RULE,
        "validation_metrics": chosen_metrics,
        "validation_results_file": VALIDATION_JSON,
        "frozen_at": datetime.datetime.now().isoformat(timespec="seconds"),
    }
    _atomic_write_json(OCR_META, meta)

    reloaded = json.load(open(OCR_META, encoding="utf-8"))
    reloaded_val = json.load(open(VALIDATION_JSON, encoding="utf-8"))
    ok = (
        reloaded == meta
        and reloaded_val["header"]["selected_config"] == chosen_config
        and reloaded_val["header"]["stems"] == stems
        and len(reloaded_val["records"]) == 4 * len(entries)
        and set(reloaded) == {"engine", "engine_version", "models", "chosen_config",
                              "preprocessing", "allowlist", "decoder", "validation_stems",
                              "selection_rule", "validation_metrics",
                              "validation_results_file", "frozen_at"}
    )
    print("SELECT_OK" if ok else "SELECT_META_VERIFY_FAIL", flush=True)
    return 0 if ok else 1


def cmd_test(execute: bool = False) -> int:
    """
    Phase 7E — one-time final OCR test evaluation across Stages A/B/C.

    Preflight-only by default: verifies the results-path absence, the frozen
    OCR metadata and weight hashes, the frozen YOLO hash chain and
    configuration (conf 0.05 / imgsz 640 / CPU), and the 100-stem test-set
    isolation — WITHOUT constructing any model or decoding any image. The
    evaluation itself runs only with --execute: Stage A (GT crop OCR),
    Stage B (GT-box scene-crop OCR), Stage C (frozen-detector crop OCR,
    the primary system result), one ordered stem list shared by all stages,
    per-stage aggregates plus the Stage-C detection family and separated
    latencies, atomic single results write after all stages succeed,
    reload + independent recomputation verification, explicit stage
    markers, and TEST_OK only when every check passes. Missing detections
    and missing OCR predictions are counted as distinct outcomes.
    """
    # ── gates and frozen-configuration verification (both modes) ─────────
    if os.path.isfile(TEST_RESULTS_JSON):
        print("[test] GATE: phase7_ocr_test_results.json already exists — "
              "one-time policy.", flush=True)
        return 1
    if not os.path.isfile(OCR_META):
        print("[test] ERROR: ocr_meta.json missing — frozen OCR configuration "
              "required.", flush=True)
        return 1

    try:
        entries = _test_entries(100)
    except RuntimeError as exc:
        print(f"[test] ERROR: {exc}", flush=True)
        return 1
    stems = [e["stem"] for e in entries]

    try:
        weights = _weight_inventory()
    except RuntimeError as exc:
        print(f"[test] ERROR: {exc}", flush=True)
        return 1

    meta = json.load(open(OCR_META, encoding="utf-8"))
    chosen = meta.get("chosen_config", {})
    arm = chosen.get("arm")
    allowlist_on = bool(chosen.get("allowlist"))
    decoder = chosen.get("decoder")
    pre_cfg = meta.get("preprocessing")
    if arm != "PRE" or decoder != "greedy" or meta.get("allowlist") is not None or pre_cfg is None:
        print(f"[test] ERROR: frozen OCR metadata does not encode "
              f"PRE/allowlist-OFF/greedy: {chosen}", flush=True)
        return 1
    if not {"target_height", "pad"}.issubset(pre_cfg):
        print("[test] ERROR: preprocessing constants missing from OCR metadata.",
              flush=True)
        return 1

    sys.path.insert(0, os.path.join(ROOT, "ai_service"))
    import train_yolo as ty  # frozen-detector helpers (no import side effects)

    yolo_meta = json.load(open(YOLO_META_JSON, encoding="utf-8"))

    # ── Named verification checks (fail-closed; expected vs actual logged) ──
    checks_ok = True

    raw_conf = yolo_meta.get("conf_threshold")
    try:
        yolo_conf = float(raw_conf)
    except (TypeError, ValueError):
        yolo_conf = None
    conf_ok = yolo_conf is not None and abs(yolo_conf - 0.05) <= 1e-12
    checks_ok &= conf_ok
    absdiff = abs(yolo_conf - 0.05) if yolo_conf is not None else None
    print(f"[test][CHECK conf] expected=0.05 actual={raw_conf!r} "
          f"absdiff={absdiff!r} ok={conf_ok}", flush=True)

    meta_weights = yolo_meta.get("weights")
    path_ok = _paths_equal(ty.FROZEN_PT, meta_weights)
    checks_ok &= path_ok
    print(f"[test][CHECK path] expected={ty.FROZEN_PT!r} actual={meta_weights!r} "
          f"normcase_abs_equal={path_ok}", flush=True)

    chain_ok = _verify_frozen_with_retry(ty, "CHECK chain")
    checks_ok &= chain_ok

    if not checks_ok:
        print("[test] ERROR: frozen YOLO hash chain / configuration verification "
              "failed — see the named CHECK lines above for expected/actual "
              "values of every failing clause.", flush=True)
        return 1

    print(f"[test][preflight] OCR config: arm={arm} "
          f"allowlist={'ON' if allowlist_on else 'OFF'} decoder={decoder} "
          f"pre(height={pre_cfg['target_height']}, pad={pre_cfg['pad']})", flush=True)
    print(f"[test][preflight] YOLO conf={yolo_conf} imgsz=640 device=cpu "
          f"weights={ty.FROZEN_PT}", flush=True)
    print(f"[test][preflight] OCR weights verified: {sorted(weights)}", flush=True)
    print(f"[test][preflight] test stems: {len(stems)} (isolated, ordered)", flush=True)
    print(f"[test][preflight] results path absent: {TEST_RESULTS_JSON}", flush=True)

    if not execute:
        print("TEST_PREFLIGHT_OK", flush=True)
        return 0

    # ── execution (approval-gated) ────────────────────────────────────────
    from image_utils import crop_to_bbox

    get_reader()
    model = ty._load_model(ty.FROZEN_PT)
    detect = ty._yolo_detect_fn(model, yolo_conf)

    stage_records = {"A": [], "B": [], "C": []}
    det_stats = {"count": 0, "tp": 0, "miss": 0, "false": 0, "det_ms": []}
    stage = None

    try:
        for stage in ("A", "B", "C"):
            print(f"[test][stage {stage}] start", flush=True)
            for e in entries:
                stem = e["stem"]
                ref_path = os.path.join(cfg.RAW_DIR, stem + "_crop.txt")
                ref = open(ref_path, encoding="utf-8").read()
                extra = None

                if stage == "A":
                    crop = load_crop_bgr(
                        os.path.join(cfg.RAW_DIR, stem + "_crop.jpg"))
                else:
                    scene = load_crop_bgr(os.path.join(
                        cfg.SPLIT_DIRS["test"], "images", stem + ".jpg"))
                    gt_norm = _load_gt_norm(os.path.join(
                        cfg.SPLIT_DIRS["test"], "labels", stem + ".txt"))
                    if stage == "B":
                        crop = crop_to_bbox(scene, gt_norm)
                    else:
                        t0 = time.perf_counter()
                        det = detect(scene)
                        det_ms = (time.perf_counter() - t0) * 1000
                        extra = {"det_ms": det_ms, "det_score": None,
                                 "det_iou": None, "det_found": False,
                                 "ocr_attempted": False, "ocr_ms": 0.0}
                        if det is None:
                            det_stats["miss"] += 1
                            res = {"raw_text": None, "conf": None, "n_boxes": 0}
                            latency_ms = 0.0
                            prep_ms = 0.0
                            rec = _ocr_record(stage, "test", stem, arm,
                                              allowlist_on, decoder, res, ref,
                                              latency_ms, prep_ms, extra)
                            stage_records[stage].append(rec)
                            continue
                        iou = compute_iou(det["box_norm"], gt_norm)
                        extra["det_score"] = det.get("score")
                        extra["det_iou"] = iou
                        extra["det_found"] = True
                        if iou >= 0.5:
                            det_stats["tp"] += 1
                        else:
                            det_stats["false"] += 1
                        det_stats["count"] += 1
                        det_stats["det_ms"].append(det_ms)
                        crop = crop_to_bbox(scene, det["box_norm"])

                image, prep_ms = _arm_image_cfg(crop, arm, pre_cfg)
                t0 = time.perf_counter()
                res = recognise_crop(image, allowlist_on=allowlist_on,
                                     decoder=decoder)
                latency_ms = (time.perf_counter() - t0) * 1000
                if stage == "C":
                    extra["ocr_attempted"] = True
                    extra["ocr_ms"] = latency_ms
                rec = _ocr_record(stage, "test", stem, arm, allowlist_on,
                                  decoder, res, ref, latency_ms, prep_ms,
                                  extra if stage == "C" else None)
                stage_records[stage].append(rec)
            print(f"[test][stage {stage}] done "
                  f"({len(stage_records[stage])} records)", flush=True)
    except Exception as exc:  # noqa: BLE001 — deliberate fail-closed abort
        print(f"TEST_ABORT stage={stage} reason={exc!r}", flush=True)
        return 1

    # ── aggregates, recomputation, single atomic write, verification ──────
    per_stage = {}
    recompute_ok = True
    for st in ("A", "B", "C"):
        recs = stage_records[st]
        agg = aggregate_records(recs)
        conf = _conf_summary(recs)
        rc = _recompute_stage(recs)
        recompute_ok &= (
            rc["n"] == agg["n"]
            and rc["em_count"] == agg["em_count"]
            and rc["invalid_format_count"] == agg["invalid_format_count"]
            and abs(rc["corpus_cer"] - agg["corpus_cer"]) < 1e-12
        )
        entry = {
            "stage": st,
            "arm": arm,
            "allowlist": allowlist_on,
            "decoder": decoder,
            "aggregate": agg,
            "confidence": conf,
        }
        if st == "C":
            attempted = [r for r in recs if r.get("ocr_attempted")]
            ocr_lat = (sum(r["latency_ms"] for r in attempted) / len(attempted)
                       if attempted else 0.0)
            e2e = (sum(r["det_ms"] + r["prep_ms"] + r["latency_ms"]
                       for r in attempted) / len(attempted)
                   if attempted else 0.0)
            entry["detection"] = {
                "detection_count": det_stats["count"],
                "detection_tp_iou50": det_stats["tp"],
                "detection_misses": det_stats["miss"],
                "false_detections": det_stats["false"],
                "mean_detection_latency_ms": (
                    sum(det_stats["det_ms"]) / len(det_stats["det_ms"])
                    if det_stats["det_ms"] else 0.0),
                "mean_ocr_latency_ms": ocr_lat,
                "mean_end_to_end_latency_ms": e2e,
            }
        per_stage[st] = entry

    if not recompute_ok:
        print("TEST_RECOMPUTE_FAIL", flush=True)
        return 1

    payload = {
        "header": {
            "purpose": "Phase 7E one-time final OCR test evaluation (Stages A/B/C)",
            "engine": meta["engine"],
            "engine_version": meta["engine_version"],
            "chosen_config": {"arm": arm, "allowlist": allowlist_on,
                              "decoder": decoder},
            "preprocessing": pre_cfg,
            "weights": weights,
            "yolo": {"weights": ty.FROZEN_PT, "conf": yolo_conf,
                     "imgsz": 640, "device": "cpu"},
            "stems": stems,
            "per_stage": per_stage,
        },
        "records": {st: stage_records[st] for st in ("A", "B", "C")},
    }
    _atomic_write_json(TEST_RESULTS_JSON, payload)

    reloaded = json.load(open(TEST_RESULTS_JSON, encoding="utf-8"))
    verify_ok = True
    for st in ("A", "B", "C"):
        recs = reloaded["records"][st]
        rc = _recompute_stage(recs)
        a = reloaded["header"]["per_stage"][st]["aggregate"]
        verify_ok &= (
            len(recs) == 100
            and rc["em_count"] == a["em_count"]
            and abs(rc["corpus_cer"] - a["corpus_cer"]) < 1e-12
            and rc["invalid_format_count"] == a["invalid_format_count"]
        )
    verify_ok &= (
        reloaded["header"]["stems"] == stems
        and reloaded["header"]["chosen_config"] ==
        {"arm": arm, "allowlist": allowlist_on, "decoder": decoder}
    )
    print("TEST_OK" if verify_ok else "TEST_VERIFY_FAIL", flush=True)
    return 0 if verify_ok else 1


if __name__ == "__main__":
    args = sys.argv[1:]
    cmd = args[0] if args else ""
    if cmd == "preflight":
        sys.exit(cmd_preflight())
    elif cmd == "smoke":
        n = int(args[2]) if len(args) > 2 and args[1] == "--n" else 8
        sys.exit(cmd_smoke(n))
    elif cmd == "select":
        sys.exit(cmd_select())
    elif cmd == "test":
        execute = "--execute" in args
        sys.exit(cmd_test(execute))
    else:
        print("usage: ocr_bench.py preflight|smoke [--n K]|select|test [--execute]")
        sys.exit(2)
