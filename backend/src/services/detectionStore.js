'use strict';
/**
 * detectionStore — Phase 15.
 *
 * Persists detection results to the SQLite detections table.
 * All errors are swallowed so a DB failure never crashes a detection endpoint.
 */

const db = require('../database/db');

const INSERT_SQL = `
  INSERT INTO detections
    (source, plate_text, det_conf, ocr_conf, status, format_valid,
     total_ms, detect_ms, prep_ms, ocr_ms, raw_response)
  VALUES
    (@source, @plate_text, @det_conf, @ocr_conf, @status, @format_valid,
     @total_ms, @detect_ms, @prep_ms, @ocr_ms, @raw_response)
`;

/**
 * saveDetection(result, source)
 *
 * @param {object} result  - Response object from FastAPI / forwardImage().
 * @param {string} source  - 'upload' | 'camera'
 */
function saveDetection(result, source) {
  if (!db) {
    console.warn('[detectionStore] DB unavailable — skipping save.');
    return;
  }

  try {
    const plate = result?.plates?.[0] ?? null;

    db.prepare(INSERT_SQL).run({
      source:       source,
      plate_text:   plate?.text   ?? null,
      det_conf:     plate?.det_conf  ?? null,
      ocr_conf:     plate?.ocr_conf  ?? null,
      status:       result?.status ?? 'unknown',
      format_valid: plate?.format_valid ? 1 : 0,
      total_ms:     result?.timing_ms?.total   ?? null,
      detect_ms:    result?.timing_ms?.detect  ?? null,
      prep_ms:      result?.timing_ms?.prep    ?? null,
      ocr_ms:       result?.timing_ms?.ocr     ?? null,
      raw_response: JSON.stringify(result),
    });
  } catch (err) {
    console.error('[detectionStore] saveDetection failed:', err.message);
  }
}

module.exports = { saveDetection };
