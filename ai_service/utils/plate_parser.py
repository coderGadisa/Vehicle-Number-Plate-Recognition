"""
Plate-text parsing, normalisation, and recognition scoring — Phase 7C.

Normalisation policy (per approved Phase 7C corrections):
  - uppercase letters only;
  - all whitespace runs (spaces/tabs/newlines) collapse to a single ASCII
    space, with ends stripped;
  - NO character deletion: punctuation, symbols, and any unexpected
    characters are PRESERVED so recognition errors are never silently
    removed;
  - no space insertion, no digit/letter correction, no trimming of
    out-of-domain characters — an incorrect prediction can never be
    normalised into a correct one beyond case/whitespace canonicalisation;
  - references pass through the identical normalisation (they are already
    canonical by construction, so normalise(ref) == ref).

Scoring:
  - exact match (after identical normalisation of prediction and reference);
  - Levenshtein distance and Character Error Rate (per-plate and corpus);
  - plate-format validation against ^[A-Z]{2} \\d{5}$ recorded as a
    diagnostic flag/rate, never used to rewrite predictions.
"""

import re

PLATE_PATTERN = re.compile(r"^[A-Z]{2} \d{5}$")

# Ethiopian diplomatic plates: "CD" followed by 2–5 digits (e.g. "CD 1234").
# These follow a distinct two-letter prefix pattern but differ from the
# standard AA 00000 format in digit length.
_DIPLOMATIC_PATTERN = re.compile(r"^CD \d{2,5}$")

# Generic international alphanumeric: 3–17 characters, consisting of
# uppercase letters, digits, hyphens, and spaces only.  Anchored tightly
# to avoid matching garbage OCR output.  At least one letter AND one digit
# must be present so purely alphabetic or purely numeric strings are excluded.
# Hyphens must be internal (not leading or trailing).
_GENERIC_PATTERN = re.compile(
    r"^[A-Z0-9]"              # starts with letter or digit
    r"[A-Z0-9 \-]{1,15}"     # middle: letters, digits, spaces, hyphens
    r"[A-Z0-9]$"             # ends with letter or digit (no trailing hyphen)
)
_GENERIC_HAS_LETTER = re.compile(r"[A-Z]")
_GENERIC_HAS_DIGIT  = re.compile(r"[0-9]")

_WHITESPACE_RUN = re.compile(r"\s+")


# ── Normalisation ────────────────────────────────────────────────────────────

def normalise_plate_text(text: str | None) -> str:
    """
    Canonicalise a prediction or reference string.

    Applies uppercase conversion and whitespace-run collapsing only.
    Unexpected characters (punctuation, symbols, letters/digits beyond the
    plate domain) are preserved verbatim.
    """
    if text is None:
        return ""
    return _WHITESPACE_RUN.sub(" ", str(text).upper()).strip()


# ── Format validation ────────────────────────────────────────────────────────

def is_valid_plate_format(text: str) -> bool:
    """Return True iff the (normalised) string matches 'AA 00000' exactly."""
    return bool(PLATE_PATTERN.match(text))


def classify_plate_format(text: str) -> str:
    """
    Classify a normalised plate string into one of three categories.

    Returns
    -------
    "ethiopian_standard"
        Matches the production Ethiopian format exactly: two uppercase
        ASCII letters, one space, five decimal digits (^[A-Z]{2} \\d{5}$).
        This is the primary supported format.  Highest priority.

    "ethiopian_diplomatic"
        Matches Ethiopian diplomatic plates: prefix "CD" followed by a
        space and 2–5 decimal digits (^CD \\d{2,5}$).  Treated as a
        recognised Ethiopian-context format.

    "generic_alphanumeric"
        3–17 character string containing only uppercase letters, digits,
        hyphens, and spaces; must contain at least one letter AND at least
        one digit; must start and end with a letter or digit (no leading/
        trailing hyphens).  Covers common international formats such as
        "21-C 25167" or "KA-01-HH-1234" without claiming country identity.

        Characters that do not belong to [A-Z0-9 -] (e.g. "€", "@", "#")
        are NOT silently corrected — they cause the string to fall through
        to "unknown".

    "unknown"
        Anything that matches none of the above: empty strings, strings
        with non-alphanumeric/hyphen/space characters, strings too short
        (< 3 chars) or too long (> 17 chars after normalisation), or
        strings with neither a letter nor a digit.

    Priority order: ethiopian_standard → ethiopian_diplomatic →
    generic_alphanumeric → unknown.  Ethiopian formats are checked first
    so they always win over the broader generic pattern.

    This function does NOT perform OCR correction.  A string containing
    "€" is returned as "unknown", not silently mapped to "C".
    """
    if not text:
        return "unknown"
    if PLATE_PATTERN.match(text):
        return "ethiopian_standard"
    if _DIPLOMATIC_PATTERN.match(text):
        return "ethiopian_diplomatic"
    if (
        _GENERIC_PATTERN.match(text)
        and _GENERIC_HAS_LETTER.search(text)
        and _GENERIC_HAS_DIGIT.search(text)
    ):
        return "generic_alphanumeric"
    return "unknown"


# ── Distance / metrics ───────────────────────────────────────────────────────

def levenshtein(a: str, b: str) -> int:
    """Unit-cost Levenshtein edit distance (insert/delete/substitute)."""
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        cur = [i] + [0] * len(b)
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            cur[j] = min(prev[j] + 1,      # deletion
                         cur[j - 1] + 1,   # insertion
                         prev[j - 1] + cost)  # substitution / match
        prev = cur
    return prev[-1]


def exact_match(pred_norm: str, ref_norm: str) -> bool:
    """Exact match on already-normalised strings."""
    return pred_norm == ref_norm


def per_plate_cer(pred_norm: str, ref_norm: str) -> float:
    """Normalised edit distance for one plate; 1.0 for empty reference."""
    if not ref_norm:
        return 1.0 if pred_norm else 0.0
    return levenshtein(pred_norm, ref_norm) / len(ref_norm)


def score_pair(pred_text: str | None, ref_text: str | None) -> dict:
    """
    Normalise both sides identically and score one (prediction, reference)
    pair. Returns raw strings, normalised strings, flags, and per-pair CER.

    Phase 16.7: adds 'plate_format' key — the classify_plate_format() result
    for the prediction.  All existing keys are preserved for backward
    compatibility.
    """
    raw_pred = "" if pred_text is None else str(pred_text)
    raw_ref = "" if ref_text is None else str(ref_text)
    p = normalise_plate_text(raw_pred)
    r = normalise_plate_text(raw_ref)
    return {
        "raw_pred": raw_pred,
        "raw_ref": raw_ref,
        "norm_pred": p,
        "norm_ref": r,
        "em": exact_match(p, r),
        "cer": per_plate_cer(p, r),
        "edit_distance": levenshtein(p, r),
        "ref_len": len(r),
        "valid_format_pred": is_valid_plate_format(p),
        "valid_format_ref": is_valid_plate_format(r),
        "plate_format": classify_plate_format(p),
    }


def aggregate_records(records: list[dict]) -> dict:
    """
    Aggregate a list of score_pair dicts (each containing norm_pred/norm_ref
    plus flags) into stage-level metrics:

      em_rate            exact-match accuracy
      corpus_cer         sum(edit_distance) / sum(ref_len)
      mean_per_plate_cer mean of per-plate CER
      invalid_format_rate fraction of predictions failing ^[A-Z]{2} \\d{5}$
      n / counts         denominators for exact-count reporting
    """
    n = len(records)
    if n == 0:
        return {
            "n": 0, "em_count": 0, "em_rate": 0.0,
            "corpus_cer": 0.0, "mean_per_plate_cer": 0.0,
            "invalid_format_count": 0, "invalid_format_rate": 0.0,
        }
    em_count = sum(1 for r in records if r["em"])
    total_dist = sum(r["edit_distance"] for r in records)
    total_ref = sum(r["ref_len"] for r in records)
    invalid = sum(0 if r.get("valid_format_pred", False) else 1 for r in records)
    return {
        "n": n,
        "em_count": em_count,
        "em_rate": em_count / n,
        "corpus_cer": (total_dist / total_ref) if total_ref else 0.0,
        "mean_per_plate_cer": sum(r["cer"] for r in records) / n,
        "invalid_format_count": invalid,
        "invalid_format_rate": invalid / n,
    }
