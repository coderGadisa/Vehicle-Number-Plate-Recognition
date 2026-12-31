'use strict';
/**
 * Vehicle registry routes — Phase 15.
 *
 * Mounted at /api/vehicles in app.js.
 *
 * Route order is intentional — named sub-paths must come before /:id.
 *
 *   POST   /
 *   GET    /plate/:plate_number
 *   GET    /
 *   GET    /:id
 *   PUT    /:id
 *   DELETE /:id
 */

const express = require('express');
const db = require('../database/db');

const router = express.Router();

/** Ethiopian-style plate format: two uppercase letters, space, five digits. */
const PLATE_REGEX = /^[A-Z]{2} \d{5}$/;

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

// ── POST / ────────────────────────────────────────────────────────────────────
router.post('/', (req, res) => {
  if (!db) return dbUnavailable(res);

  const { plate_number, owner_name, vehicle_type, color, notes } = req.body;

  if (!plate_number || !PLATE_REGEX.test(plate_number)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Plate number must match format AA 00000 (two uppercase letters, space, five digits).',
      },
    });
  }

  if (!owner_name || typeof owner_name !== 'string' || owner_name.trim() === '') {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'owner_name is required.' },
    });
  }

  try {
    const info = db.prepare(`
      INSERT INTO vehicles (plate_number, owner_name, vehicle_type, color, notes)
      VALUES (@plate_number, @owner_name, @vehicle_type, @color, @notes)
    `).run({
      plate_number,
      owner_name:   owner_name.trim(),
      vehicle_type: vehicle_type || 'Car',
      color:        color  ?? null,
      notes:        notes  ?? null,
    });

    const record = db.prepare(
      'SELECT * FROM vehicles WHERE id = @id'
    ).get({ id: info.lastInsertRowid });

    return res.status(201).json({ success: true, id: info.lastInsertRowid, record });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' || err.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({
        success: false,
        error: { code: 'DUPLICATE_PLATE', message: 'A vehicle with this plate number already exists.' },
      });
    }
    console.error('[vehicleRoutes] POST / error:', err.message);
    return dbError(res);
  }
});

// ── GET /plate/:plate_number ──────────────────────────────────────────────────
router.get('/plate/:plate_number', (req, res) => {
  if (!db) return dbUnavailable(res);

  try {
    const record = db.prepare(
      'SELECT * FROM vehicles WHERE plate_number = @plate_number'
    ).get({ plate_number: req.params.plate_number });

    if (!record) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Vehicle not found.' },
      });
    }

    return res.json({ success: true, data: record });
  } catch (err) {
    console.error('[vehicleRoutes] GET /plate/:plate_number error:', err.message);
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
    const { search } = req.query;

    const conditions = [];
    const params = {};

    if (search) {
      conditions.push('(plate_number LIKE @search OR owner_name LIKE @search)');
      params.search = `%${search}%`;
    }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

    const total = db.prepare(
      `SELECT COUNT(*) AS cnt FROM vehicles ${where}`
    ).get(params).cnt;

    const records = db.prepare(
      `SELECT * FROM vehicles ${where} ORDER BY created_at DESC LIMIT @limit OFFSET @offset`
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
    console.error('[vehicleRoutes] GET / error:', err.message);
    return dbError(res);
  }
});

// ── GET /:id ──────────────────────────────────────────────────────────────────
router.get('/:id', (req, res) => {
  if (!db) return dbUnavailable(res);

  try {
    const record = db.prepare(
      'SELECT * FROM vehicles WHERE id = @id'
    ).get({ id: req.params.id });

    if (!record) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Vehicle not found.' },
      });
    }

    return res.json({ success: true, data: record });
  } catch (err) {
    console.error('[vehicleRoutes] GET /:id error:', err.message);
    return dbError(res);
  }
});

// ── PUT /:id ──────────────────────────────────────────────────────────────────
router.put('/:id', (req, res) => {
  if (!db) return dbUnavailable(res);

  // plate_number is not updatable — ignore silently if provided.
  const { owner_name, vehicle_type, color, notes } = req.body;

  try {
    const existing = db.prepare(
      'SELECT * FROM vehicles WHERE id = @id'
    ).get({ id: req.params.id });

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Vehicle not found.' },
      });
    }

    db.prepare(`
      UPDATE vehicles
      SET owner_name   = @owner_name,
          vehicle_type = @vehicle_type,
          color        = @color,
          notes        = @notes,
          updated_at   = datetime('now')
      WHERE id = @id
    `).run({
      id:           req.params.id,
      owner_name:   (owner_name   !== undefined ? owner_name   : existing.owner_name),
      vehicle_type: (vehicle_type !== undefined ? vehicle_type : existing.vehicle_type),
      color:        (color        !== undefined ? color        : existing.color),
      notes:        (notes        !== undefined ? notes        : existing.notes),
    });

    const updated = db.prepare(
      'SELECT * FROM vehicles WHERE id = @id'
    ).get({ id: req.params.id });

    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[vehicleRoutes] PUT /:id error:', err.message);
    return dbError(res);
  }
});

// ── DELETE /:id ───────────────────────────────────────────────────────────────
router.delete('/:id', (req, res) => {
  if (!db) return dbUnavailable(res);

  if (req.body?.confirm !== true) {
    return res.status(400).json({
      success: false,
      error: { code: 'CONFIRMATION_REQUIRED', message: 'Body { confirm: true } is required to delete a vehicle record.' },
    });
  }

  try {
    const info = db.prepare(
      'DELETE FROM vehicles WHERE id = @id'
    ).run({ id: req.params.id });

    if (info.changes === 0) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Vehicle not found.' },
      });
    }

    return res.json({ success: true });
  } catch (err) {
    console.error('[vehicleRoutes] DELETE /:id error:', err.message);
    return dbError(res);
  }
});

module.exports = router;
