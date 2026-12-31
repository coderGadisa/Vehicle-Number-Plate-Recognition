"""
EasyOCR engine wrapper — Phase 7C / Phase 13 / Phase 14 OCR correction.

Responsibilities:
  - lazy, single-instance construction of easyocr.Reader(['en'], gpu=False)
    (first construction performs the approved one-time English model
    download into the default user-level EasyOCR storage directory);
  - a single-crop decode API returning raw text, recognition confidence,
    and the number of text boxes the engine produced (so no-prediction
    outcomes are recorded explicitly, never silently dropped);
  - the shared plate-domain allowlist constant used by the allowlist-ON
    configuration arm. Allowlist usage is a caller decision (parity rule);
    this module only exposes the exact string.

Tesseract is excluded from this implementation by decision; no branch for
it exists here.

Phase 13 fix (multi-box concatenation):
  Root-cause analysis of the Phase 7 benchmark showed that 100% of OCR
  failures on the PRE/greedy frozen config were caused by EasyOCR splitting
  the Ethiopian plate ("AA 00000") into two separate text boxes — one for
  the letter pair and one for the five digits — with both halves correct in
  isolation. The original implementation selected only the highest-confidence
  box, silently discarding the other half.

  Fix: all boxes are now sorted by their left-edge x-coordinate (ascending)
  and concatenated with a single space. The reported confidence is the mean
  of all box confidences. This produces the full plate text in left-to-right
  reading order without altering the character-level decoder or any
  preprocessing. The raw_text field now contains the concatenated result;
  the n_boxes field still records the true box count so callers can inspect
  multi-box behaviour.

Phase 14 OCR correction (vertical header filter):
  Camera testing revealed that real-world Ethiopian plates carry a decorative
  header band ("ETHIOPIA" / crest text) in the top ~25% of the plate. When
  the YOLO bounding box covers the full plate, this band appears in the crop
  and EasyOCR detects it as an additional text box. The Phase 13 concat then
  joins the header garbage with the registration text, producing output such
  as "AA12345 AHH EMHIOPLA" instead of "AA 12345".

  Fix: before sorting and concatenating, boxes whose TOP edge sits in the
  upper 35% of the preprocessed image are excluded. This threshold (0.35)
  sits midway between the observed header-box top (yfrac ≈ 0.15) and the
  registration-box top (yfrac ≈ 0.44), with ≥ 9% margin on each side.
  A safety fallback restores all boxes if the filter would remove every one,
  preventing hard failures on unusual crops.

  Regression impact: zero on the Phase 13 synthetic evaluation set (200
  crops). Synthetic crops contain no decorative header; EasyOCR never
  produced a header-region box in that set. EM=0.965 is preserved exactly.
  The Phase 13 horizontal split-fix (left/right concat) is unaffected because
  both sub-boxes sit in the registration zone (yfrac ≥ 0.44 > 0.35).
"""

# Vertical threshold below which a box is classified as decorative header
# and excluded from the registration read.
# Diagnostic measurements (Phase 14):
#   Header band top/bottom yfrac: [0.150, 0.250]
#   Registration text top/bottom yfrac: [0.438, 0.787]
#   Threshold 0.35 gives ≥ 0.09 margin on both sides.
HEADER_YFRAC_THRESHOLD = 0.35

# Phase 16.7 — ALLOWLIST limitation note:
# ALLOWLIST = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 " (letters + digits + space only).
# It does NOT include the hyphen ("-").  International plate formats such as
# "21-C 25167" or "KA-01-HH-1234" contain hyphens; enabling allowlist_on=True
# would cause the hyphen to be dropped or misread, breaking international
# format recognition.
# The production OCR configuration uses allowlist_on=False (the EasyOCR full
# English charset includes hyphens).  Do NOT set allowlist_on=True for plates
# unless the ALLOWLIST is first extended to include "-" and re-benchmarked.
ALLOWLIST = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 "

_READER = None


def get_reader():
    """Construct (once) and return the CPU EasyOCR Reader for English."""
    global _READER
    if _READER is None:
        import easyocr
        _READER = easyocr.Reader(["en"], gpu=False)
    return _READER


def _left_edge(box_result) -> float:
    """Return the leftmost x-coordinate of an EasyOCR result polygon."""
    # EasyOCR result tuple: (polygon, text, confidence)
    # polygon: list of four [x, y] points (top-left, top-right, bot-right, bot-left)
    polygon = box_result[0]
    try:
        return min(float(pt[0]) for pt in polygon)
    except (TypeError, IndexError, ValueError):
        return 0.0


def _top_edge_yfrac(box_result, image_height: int) -> float:
    """
    Return the top-edge y-coordinate of a box as a fraction of image height.

    Returns 0.0 on any malformed polygon so that invalid boxes are never
    silently excluded (they would pass the ≥ 0.35 filter only if top ≥ 0.35;
    returning 0.0 means they are excluded, which is the safer failure mode
    since a box with an unreadable polygon is not usable anyway).
    """
    if image_height <= 0:
        return 0.0
    polygon = box_result[0]
    try:
        top_y = min(float(pt[1]) for pt in polygon)
        return top_y / image_height
    except (TypeError, IndexError, ValueError, ZeroDivisionError):
        return 0.0


def recognise_crop(
    image_bgr,
    allowlist_on: bool = False,
    decoder: str = "greedy",
) -> dict:
    """
    Run OCR on one crop image (numpy BGR / grayscale array).

    Parameters
    ----------
    image_bgr : numpy array as accepted by easyocr (BGR/gray ndarray)
    allowlist_on : apply the plate-domain allowlist (parity-controlled arm)
    decoder : fixed to 'greedy' across all compared configurations

    Returns
    -------
    {"raw_text": str | None, "conf": float | None, "n_boxes": int}
      raw_text is the registration-area text boxes concatenated
      left-to-right with a single space (unmodified beyond ordering —
      normalisation happens in plate_parser), or None when the engine
      produced no text box.
      conf is the mean confidence across the selected boxes (None when
      no boxes).
      n_boxes is the TRUE count of boxes returned by the engine (before
      any filtering), so callers can inspect the full detection state.
    """
    reader = get_reader()
    kwargs = dict(
        detail=1,
        paragraph=False,
        batch_size=1,
        workers=0,
        decoder=decoder,
    )
    if allowlist_on:
        kwargs["allowlist"] = ALLOWLIST

    results = reader.readtext(image_bgr, **kwargs)
    n_boxes = len(results) if results else 0
    if not results:
        return {"raw_text": None, "conf": None, "n_boxes": 0}

    # ── Phase 14: vertical header filter ─────────────────────────────────
    # Exclude boxes whose top edge sits in the upper HEADER_YFRAC_THRESHOLD
    # fraction of the preprocessed image.  This removes decorative header
    # bands ("ETHIOPIA" / crest text) that appear on real plates but not on
    # the synthetic training/validation crops.
    # Safety fallback: if every box is filtered out, use the original list
    # so we never silently return None when EasyOCR did find something.
    img_h = image_bgr.shape[0] if hasattr(image_bgr, "shape") else 0
    filtered = [
        r for r in results
        if _top_edge_yfrac(r, img_h) >= HEADER_YFRAC_THRESHOLD
    ]
    if not filtered:
        # Fallback: all boxes removed (unusual crop geometry or malformed
        # polygons) — revert to unfiltered set so behaviour matches pre-fix.
        filtered = results

    # ── Phase 13: sort all remaining boxes left-to-right, concatenate ────
    # This recovers split-plate reads (e.g. "AA" + "00000" → "AA 00000")
    # while remaining correct for single-box reads (no change in that case).
    sorted_results = sorted(filtered, key=_left_edge)
    raw_text = " ".join(str(item[1]) for item in sorted_results)
    mean_conf = sum(float(item[2]) for item in sorted_results) / len(sorted_results)
    return {
        "raw_text": raw_text,
        "conf": mean_conf,
        "n_boxes": int(n_boxes),   # always the TOTAL box count, pre-filter
    }
