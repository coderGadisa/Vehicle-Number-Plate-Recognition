'use strict';
/**
 * Detection history routes — Phase 15.
 *
 * Mounted at /api/detections in app.js.
 *
 * Route order is intentional — named sub-paths must be registered
 * before /:id to prevent Express from swallowing them as id values.
 *
 *   POST   /
 *   GET    /stats/summary
 *   GET    /
 *   GET    /:id
 *   DELETE /              (requires ?confirm=true)
 *   DELETE /:id
 */

const express = require('express');
const db = require('../database/db');

const router = express.Router();

/** Shared DB-null guard response. */
function dbUnavailable(res) {
  return res.status(503).json({
    success: false,
    error: { code: 'DB_UNAVAILABLE', message: 'Database is not available.' },
  });
}

/** Shared DB error response. */
function dbError(res) {
  return res.status(500).json({
    success: false,
    error: { code: 'DB_ERROR', message: 'Database operation failed.' },
  });
}

// ── POST / ───────────────────────────────────────────────────────────────────
router.post('/', (req, res) => {
  if (!db) return dbUnavailable(res);

  const { source, plate_text, det_conf, ocr_conf, status,
          format_valid, total_ms, detect_ms, prep_ms, ocr_ms, raw_response } = req.body;

  if (!source || !['upload', 'camera'].includes(source)) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: "source must be 'upload' or 'camera'." },
    });
  }
  if (!status) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'status is required.' },
    });
  }

  try {
    const info = db.prepare(`
      INSERT INTO detections
        (source, plate_text, det_conf, ocr_conf, status, format_valid,
         total_ms, detect_ms, prep_ms, ocr_ms, raw_response)
      VALUES
        (@source, @plate_text, @det_conf, @ocr_conf, @status, @format_valid,
         @total_ms, @detect_ms, @prep_ms, @ocr_ms, @raw_response)
    `).run({
      source,
      plate_text:   plate_text   ?? null,
      det_conf:     det_conf     ?? null,
      ocr_conf:     ocr_conf     ?? null,
      status,
      format_valid: format_valid ? 1 : 0,
      total_ms:     total_ms     ?? null,
      detect_ms:    detect_ms    ?? null,
      prep_ms:      prep_ms      ?? null,
      ocr_ms:       ocr_ms       ?? null,
      raw_response: raw_response ?? null,
    });

    return res.status(201).json({ success: true, id: info.lastInsertRowid });
  } catch (err) {
    console.error('[detectionRoutes] POST / error:', err.message);
    return dbError(res);
  }
});

// ── GET /stats/summary ────────────────────────────────────────────────────────
router.get('/stats/summary', (req, res) => {
  if (!db) return dbUnavailable(res);

  try {
    const total = db.prepare(
      'SELECT COUNT(*) AS cnt FROM detections'
    ).get().cnt;

    const recognized = db.prepare(
      "SELECT COUNT(*) AS cnt FROM detections WHERE plate_text IS NOT NULL AND status NOT IN ('no_detection','unknown')"
    ).get().cnt;

    const today_count = db.prepare(
      "SELECT COUNT(*) AS cnt FROM detections WHERE created_at >= datetime('now','start of day')"
    ).get().cnt;

    const success_rate = total > 0 ? recognized / total : 0;

    return res.json({
      success: true,
      data: {
        total,
        recognized,
        unrecognized: total - recognized,
        success_rate,
        today_count,
      },
    });
  } catch (err) {
    console.error('[detectionRoutes] GET /stats/summary error:', err.message);
    return dbError(res);
  }
});

// ── GET / ─────────────────────────────────────────────────────────────────────
router.get('/', (req, res) => {
  if (!db) return dbUnavailable(res);

  try {
    let page  = Math.max(1, parseInt(req.query.page)  || 1);
    let limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const offset = (page - 1) * limit;
    const { search, status, source, sort } = req.query;

    const conditions = [];
    const params = {};

    if (search) {
      conditions.push('plate_text LIKE @search');
      params.search = `%${search}%`;
    }
    if (status) {
      conditions.push('status = @status');
      params.status = status;
    }
    if (source && ['upload', 'camera'].includes(source)) {
      conditions.push('source = @source');
      params.source = source;
    }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const order = sort === 'oldest' ? 'ASC' : 'DESC';

    const total = db.prepare(
      `SELECT COUNT(*) AS cnt FROM detections ${where}`
    ).get(params).cnt;

    const records = db.prepare(
      `SELECT * FROM detections ${where} ORDER BY created_at ${order} LIMIT @limit OFFSET @offset`
    ).all({ ...params, limit, offset });

    return res.json({
      success: true,
      data: {
        records,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    console.error('[detectionRoutes] GET / error:', err.message);
    return dbError(res);
  }
});

// ── GET /:id ──────────────────────────────────────────────────────────────────
router.get('/:id', (req, res) => {
  if (!db) return dbUnavailable(res);

  try {
    const record = db.prepare(
      'SELECT * FROM detections WHERE id = @id'
    ).get({ id: req.params.id });

    if (!record) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Detection record not found.' },
      });
    }

    return res.json({ success: true, data: record });
  } catch (err) {
    console.error('[detectionRoutes] GET /:id error:', err.message);
    return dbError(res);
  }
});

// ── DELETE / (bulk) ───────────────────────────────────────────────────────────
router.delete('/', (req, res) => {
  if (!db) return dbUnavailable(res);

  if (req.query.confirm !== 'true') {
    return res.status(400).json({
      success: false,
      error: { code: 'CONFIRMATION_REQUIRED', message: "Query param confirm=true is required to delete all records." },
    });
  }

  try {
    const info = db.prepare('DELETE FROM detections').run();
    return res.json({ success: true, deleted: info.changes });
  } catch (err) {
    console.error('[detectionRoutes] DELETE / error:', err.message);
    return dbError(res);
  }
});

// ── DELETE /:id ───────────────────────────────────────────────────────────────
router.delete('/:id', (req, res) => {
  if (!db) return dbUnavailable(res);

  try {
    const info = db.prepare(
      'DELETE FROM detections WHERE id = @id'
    ).run({ id: req.params.id });

    if (info.changes === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Detection record not found.' },
      });
    }

    return res.json({ success: true });
  } catch (err) {
    console.error('[detectionRoutes] DELETE /:id error:', err.message);
    return dbError(res);
  }
});

module.exports = router;
