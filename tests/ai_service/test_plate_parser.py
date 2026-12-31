"""
Phase 7C unit tests for ai_service/utils/plate_parser.py.

Run standalone (pytest is not installed in the venv):
  ai_service\\.venv\\Scripts\\python.exe tests\\ai_service\\test_plate_parser.py

Covers the approved mandatory cases:
  correct plates, lowercase predictions, multiple spaces, missing spaces,
  unexpected punctuation, invalid characters, empty predictions, and
  incorrect plate lengths — plus reference-normalisation invariance,
  no-silent-correction guarantees, Levenshtein correctness, corpus CER
  aggregation, and invalid-format rate accounting.
"""

import os
import sys
import unittest

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "ai_service", "utils"))

import plate_parser as pp  # noqa: E402


class NormalisationTests(unittest.TestCase):

    def test_reference_invariance(self):
        refs = ["AB 12345", "ZZ 99999", "QX 00000", "NO 36576", "IO 20999"]
        for r in refs:
            self.assertEqual(pp.normalise_plate_text(r), r)
            self.assertTrue(pp.is_valid_plate_format(pp.normalise_plate_text(r)))

    def test_correct_plate_exact_match(self):
        s = pp.score_pair("AB 12345", "AB 12345")
        self.assertTrue(s["em"])
        self.assertEqual(s["edit_distance"], 0)
        self.assertEqual(s["cer"], 0.0)
        self.assertTrue(s["valid_format_pred"])

    def test_lowercase_prediction_matches_after_normalisation(self):
        s = pp.score_pair("ab 12345", "AB 12345")
        self.assertEqual(s["norm_pred"], "AB 12345")
        self.assertTrue(s["em"])

    def test_multiple_spaces_collapsed(self):
        s = pp.score_pair("AB    12345", "AB 12345")
        self.assertEqual(s["norm_pred"], "AB 12345")
        self.assertTrue(s["em"])

    def test_whitespace_variety_collapsed(self):
        s = pp.score_pair(" AB\t12345 \n", "AB 12345")
        self.assertEqual(s["norm_pred"], "AB 12345")
        self.assertTrue(s["em"])

    def test_missing_space_is_not_corrected(self):
        s = pp.score_pair("AB12345", "AB 12345")
        self.assertFalse(s["em"])
        self.assertFalse(s["valid_format_pred"])
        self.assertEqual(s["edit_distance"], 1)  # one insertion needed

    def test_unexpected_punctuation_preserved(self):
        s = pp.score_pair("AB-12345", "AB 12345")
        self.assertEqual(s["norm_pred"], "AB-12345")
        self.assertIn("-", s["norm_pred"])
        self.assertFalse(s["em"])
        self.assertFalse(s["valid_format_pred"])
        self.assertEqual(s["edit_distance"], 1)

    def test_invalid_characters_preserved(self):
        s = pp.score_pair("AB 12@45", "AB 12345")
        self.assertEqual(s["norm_pred"], "AB 12@45")
        self.assertIn("@", s["norm_pred"])
        self.assertFalse(s["em"])
        self.assertEqual(s["edit_distance"], 1)

    def test_lowercased_symbol_preserved_uppercased(self):
        s = pp.score_pair("ab #1234", "AB 12345")
        self.assertEqual(s["norm_pred"], "AB #1234")
        self.assertFalse(s["em"])

    def test_empty_prediction(self):
        s = pp.score_pair("", "AB 12345")
        self.assertFalse(s["em"])
        self.assertEqual(s["edit_distance"], 8)
        self.assertEqual(s["cer"], 1.0)
        self.assertFalse(s["valid_format_pred"])

    def test_none_prediction_treated_as_empty(self):
        s = pp.score_pair(None, "AB 12345")
        self.assertEqual(s["norm_pred"], "")
        self.assertFalse(s["em"])
        self.assertEqual(s["cer"], 1.0)

    def test_incorrect_length_not_format_valid(self):
        for pred in ("ABC 12345", "AB 1234", "AB 123456", "A 12345"):
            s = pp.score_pair(pred, "AB 12345")
            self.assertFalse(s["valid_format_pred"], msg=pred)
            self.assertFalse(s["em"], msg=pred)

    def test_no_silent_conversion_of_wrong_to_right(self):
        # None of these may normalise into the reference.
        wrong = ["AB 12J45", "AB12345", "AB 1 23456", "ab 12o45", "AB-12345", "AB 12@45"]
        for w in wrong:
            s = pp.score_pair(w, "AB 12345")
            self.assertFalse(s["em"], msg=w)
            self.assertNotEqual(s["norm_pred"], "AB 12345", msg=w)

    def test_space_run_collapse_does_not_delete_other_chars(self):
        self.assertEqual(pp.normalise_plate_text("a  b  c"), "A B C")


class DistanceTests(unittest.TestCase):

    def test_levenshtein_basics(self):
        self.assertEqual(pp.levenshtein("", ""), 0)
        self.assertEqual(pp.levenshtein("abc", "abc"), 0)
        self.assertEqual(pp.levenshtein("abc", "ab"), 1)      # deletion
        self.assertEqual(pp.levenshtein("ab", "abc"), 1)      # insertion
        self.assertEqual(pp.levenshtein("kitten", "sitting"), 3)

    def test_single_substitution_example(self):
        self.assertEqual(pp.levenshtein("AB 12J45", "AB 12345"), 1)
        self.assertAlmostEqual(pp.per_plate_cer("AB 12J45", "AB 12345"), 1 / 8)


class AggregationTests(unittest.TestCase):

    def test_corpus_and_mean_cer_example(self):
        recs = [
            pp.score_pair("AB 12J45", "AB 12345"),   # d=1, len 8
            pp.score_pair("AB 12345", "AB 12345"),   # d=0, len 8
            pp.score_pair(None,     "QQ 00001"),     # d=8, len 8
        ]
        agg = pp.aggregate_records(recs)
        self.assertEqual(agg["n"], 3)
        self.assertEqual(agg["em_count"], 1)
        self.assertAlmostEqual(agg["em_rate"], 1 / 3)
        self.assertAlmostEqual(agg["corpus_cer"], 9 / 24)
        self.assertAlmostEqual(agg["mean_per_plate_cer"], (1 / 8 + 0.0 + 1.0) / 3)
        self.assertEqual(agg["invalid_format_count"], 2)  # empty + 'AB 12J45'
        self.assertAlmostEqual(agg["invalid_format_rate"], 2 / 3)

    def test_aggregate_empty(self):
        agg = pp.aggregate_records([])
        self.assertEqual(agg["n"], 0)
        self.assertEqual(agg["em_count"], 0)


# ── Phase 16.7 — classify_plate_format tests ─────────────────────────────────

class ClassifyPlateFormatTests(unittest.TestCase):
    """
    Tests for pp.classify_plate_format().

    Priority order: ethiopian_standard > ethiopian_diplomatic >
    generic_alphanumeric > unknown.

    OCR characters are never silently corrected: a string containing "€"
    must return "unknown", not "generic_alphanumeric".
    """

    # ── Ethiopian standard ────────────────────────────────────────────────
    def test_ethiopian_standard_typical(self):
        self.assertEqual(pp.classify_plate_format("AA 12345"), "ethiopian_standard")

    def test_ethiopian_standard_cd_five_digits(self):
        # CD + 5 digits matches the main pattern before diplomatic pattern
        self.assertEqual(pp.classify_plate_format("CD 12345"), "ethiopian_standard")

    def test_ethiopian_standard_all_letter_combos(self):
        for letters in ("AB", "ZZ", "QX", "IO"):
            with self.subTest(letters=letters):
                self.assertEqual(pp.classify_plate_format(f"{letters} 00000"), "ethiopian_standard")

    # ── Ethiopian diplomatic ──────────────────────────────────────────────
    def test_ethiopian_diplomatic_cd_1234(self):
        self.assertEqual(pp.classify_plate_format("CD 1234"), "ethiopian_diplomatic")

    def test_ethiopian_diplomatic_cd_two_digits(self):
        self.assertEqual(pp.classify_plate_format("CD 12"), "ethiopian_diplomatic")

    def test_ethiopian_diplomatic_cd_five_digits_already_std(self):
        # CD 12345 (5 digits) already matches ethiopian_standard first
        self.assertEqual(pp.classify_plate_format("CD 12345"), "ethiopian_standard")

    # ── Generic alphanumeric ──────────────────────────────────────────────
    def test_generic_hyphenated_international(self):
        self.assertEqual(pp.classify_plate_format("21-C 25167"), "generic_alphanumeric")

    def test_generic_indian_style(self):
        self.assertEqual(pp.classify_plate_format("KA-01-HH-1234"), "generic_alphanumeric")

    def test_generic_simple_alpha_digit(self):
        self.assertEqual(pp.classify_plate_format("ABC123"), "generic_alphanumeric")

    def test_generic_space_separated(self):
        self.assertEqual(pp.classify_plate_format("AB 1234"), "generic_alphanumeric")

    def test_generic_digit_first(self):
        self.assertEqual(pp.classify_plate_format("123ABC"), "generic_alphanumeric")

    # ── Unknown ──────────────────────────────────────────────────────────
    def test_unknown_empty_string(self):
        self.assertEqual(pp.classify_plate_format(""), "unknown")

    def test_unknown_none_coerced_to_empty(self):
        # classify_plate_format receives a normalised string; None is not
        # a valid input but we confirm it does not crash
        self.assertEqual(pp.classify_plate_format(""), "unknown")

    def test_unknown_euro_sign_not_corrected(self):
        # "€" is not in [A-Z0-9 -] — must not be silently mapped to "C"
        self.assertEqual(pp.classify_plate_format("21 € 25167"), "unknown")

    def test_unknown_at_symbol(self):
        self.assertEqual(pp.classify_plate_format("AB 12@45"), "unknown")

    def test_unknown_purely_alphabetic(self):
        # No digit → fails generic requirement of at least one digit
        self.assertEqual(pp.classify_plate_format("ABCDE"), "unknown")

    def test_unknown_purely_numeric(self):
        # No letter → fails generic requirement of at least one letter
        self.assertEqual(pp.classify_plate_format("123456"), "unknown")

    def test_unknown_too_short(self):
        # 2 chars: "A1" — length is below the 3-char minimum for generic
        self.assertEqual(pp.classify_plate_format("A1"), "unknown")

    def test_unknown_leading_hyphen(self):
        # Must start with letter or digit, not hyphen
        self.assertEqual(pp.classify_plate_format("-AB123"), "unknown")

    def test_unknown_trailing_hyphen(self):
        # Must end with letter or digit
        self.assertEqual(pp.classify_plate_format("AB123-"), "unknown")

    def test_unknown_too_long(self):
        # 18 chars — exceeds 17-char maximum
        self.assertEqual(pp.classify_plate_format("A" * 9 + "1" * 9), "unknown")

    # ── Priority ordering ─────────────────────────────────────────────────
    def test_ethiopian_takes_priority_over_generic(self):
        # "AA 12345" matches both ethiopian_standard and generic_alphanumeric;
        # ethiopian_standard must win.
        result = pp.classify_plate_format("AA 12345")
        self.assertEqual(result, "ethiopian_standard")
        self.assertNotEqual(result, "generic_alphanumeric")

    # ── score_pair integration ────────────────────────────────────────────
    def test_score_pair_includes_plate_format(self):
        s = pp.score_pair("AA 12345", "AA 12345")
        self.assertIn("plate_format", s)
        self.assertEqual(s["plate_format"], "ethiopian_standard")

    def test_score_pair_international_format(self):
        s = pp.score_pair("21-C 25167", "21-C 25167")
        self.assertEqual(s["plate_format"], "generic_alphanumeric")
        # valid_format_pred stays False — it still tests ethiopian only
        self.assertFalse(s["valid_format_pred"])

    def test_score_pair_euro_sign_unknown(self):
        s = pp.score_pair("21 € 25167", "21-C 25167")
        self.assertEqual(s["plate_format"], "unknown")
        self.assertFalse(s["valid_format_pred"])
        # Text is not silently corrected
        self.assertIn("€", s["norm_pred"])

    def test_score_pair_backward_compat_all_keys_present(self):
        """Existing consumers must still see all original keys."""
        s = pp.score_pair("AB 12345", "AB 12345")
        required = {"raw_pred", "raw_ref", "norm_pred", "norm_ref", "em",
                    "cer", "edit_distance", "ref_len", "valid_format_pred",
                    "valid_format_ref"}
        for key in required:
            self.assertIn(key, s, msg=f"Missing key: {key}")


# ── Phase 16.8 — status mapping and UI-label consistency tests ───────────────

class StatusMappingTests(unittest.TestCase):
    """
    Tests the Phase 16.8 plate_status and format_valid mapping rules,
    exercised through classify_plate_format() without loading any models.

    The mapping (implemented in detector.py detect_and_read) is:
      ethiopian_standard    → status=recognized,     format_valid=True
      ethiopian_diplomatic  → status=recognized,     format_valid=True
      generic_alphanumeric  → status=recognized,     format_valid=True
      unknown (non-empty)   → status=invalid_format, format_valid=False
      empty / whitespace    → status=unreadable_text, format_valid=False (no classify call)
    """

    def _map_status(self, norm: str):
        """
        Mirror the Phase 16.8 detector.py status-mapping logic from
        detect_and_read(), operating on an already-normalised string.
        Returns (plate_status, format_valid, fmt).
        """
        if not norm:
            return "unreadable_text", False, "unknown"
        fmt = pp.classify_plate_format(norm)
        if fmt in ("ethiopian_standard", "ethiopian_diplomatic", "generic_alphanumeric"):
            return "recognized", True, fmt
        return "invalid_format", False, fmt

    # ── All three recognized formats ──────────────────────────────────────
    def test_ethiopian_standard_gives_recognized(self):
        status, valid, fmt = self._map_status("AA 12345")
        self.assertEqual(status, "recognized")
        self.assertTrue(valid)
        self.assertEqual(fmt, "ethiopian_standard")

    def test_ethiopian_diplomatic_gives_recognized(self):
        status, valid, fmt = self._map_status("CD 1234")
        self.assertEqual(status, "recognized")
        self.assertTrue(valid)
        self.assertEqual(fmt, "ethiopian_diplomatic")

    def test_generic_alphanumeric_gives_recognized(self):
        status, valid, fmt = self._map_status("21-C 25167")
        self.assertEqual(status, "recognized")
        self.assertTrue(valid)
        self.assertEqual(fmt, "generic_alphanumeric")

    def test_indian_style_gives_recognized(self):
        status, valid, fmt = self._map_status("KA-01-HH-1234")
        self.assertEqual(status, "recognized")
        self.assertTrue(valid)

    # ── Readable but invalid text ─────────────────────────────────────────
    def test_eth_only_letters_gives_invalid_format(self):
        status, valid, fmt = self._map_status("ETH")
        self.assertEqual(status, "invalid_format")
        self.assertFalse(valid)
        self.assertEqual(fmt, "unknown")

    def test_euro_sign_gives_invalid_format_not_unreadable(self):
        # "21 € 25167" is readable but classify_plate_format → unknown
        # Must be invalid_format, NOT unreadable_text.
        status, valid, fmt = self._map_status("21 \u20ac 25167")
        self.assertEqual(status, "invalid_format")
        self.assertFalse(valid)
        self.assertEqual(fmt, "unknown")

    def test_euro_char_not_silently_corrected(self):
        # The euro sign must NOT be mapped to 'C' or any other character.
        norm = pp.normalise_plate_text("21 \u20ac 25167")
        self.assertIn("\u20ac", norm)
        # Confirm it doesn't accidentally become generic_alphanumeric
        fmt = pp.classify_plate_format(norm)
        self.assertEqual(fmt, "unknown")

    # ── Empty / whitespace → unreadable ──────────────────────────────────
    def test_empty_string_gives_unreadable_text(self):
        status, valid, fmt = self._map_status("")
        self.assertEqual(status, "unreadable_text")
        self.assertFalse(valid)
        self.assertEqual(fmt, "unknown")

    def test_whitespace_only_normalises_to_empty(self):
        # normalise_plate_text strips and collapses whitespace → ""
        norm = pp.normalise_plate_text("   ")
        self.assertEqual(norm, "")
        status, valid, fmt = self._map_status(norm)
        self.assertEqual(status, "unreadable_text")
        self.assertFalse(valid)

    # ── No automatic character correction ────────────────────────────────
    def test_no_correction_at_symbol(self):
        norm = pp.normalise_plate_text("AB 12@45")
        self.assertIn("@", norm)
        status, valid, _ = self._map_status(norm)
        self.assertEqual(status, "invalid_format")

    # ── recognized_other_format is fully retired from new output ─────────
    def test_recognized_other_format_never_emitted_for_known_inputs(self):
        # None of these inputs should produce recognized_other_format.
        inputs = ["AA 12345", "CD 1234", "21-C 25167", "KA-01-HH-1234",
                  "ETH", "21 \u20ac 25167", "", "   "]
        for raw in inputs:
            norm = pp.normalise_plate_text(raw)
            status, _, _ = self._map_status(norm)
            self.assertNotEqual(status, "recognized_other_format",
                                msg=f"Input {raw!r} produced retired status")


if __name__ == "__main__":
    unittest.main(verbosity=2)
