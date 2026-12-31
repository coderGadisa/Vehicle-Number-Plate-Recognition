'use strict';
/**
 * SQLite singleton — Phase 15.
 *
 * Opens (or creates) backend/data/vnpr.db.
 * Applies WAL journal mode and foreign_keys pragma for safe concurrent access.
 * Creates detections and vehicles tables if they don't yet exist.
 * On any failure, logs the error and exports null so callers can guard.
 */

const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.resolve(__dirname, '../../data/vnpr.db');

let db = null;

try {
  db = new Database(DB_PATH);

  // Performance and safety pragmas.
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // ── detections ────────────────────────────────────────────────────────────
  db.exec(`
    CREATE TABLE IF NOT EXISTS detections (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      source       TEXT    NOT NULL CHECK(source IN ('upload', 'camera')),
      plate_text   TEXT,
      det_conf     REAL,
      ocr_conf     REAL,
      status       TEXT    NOT NULL,
      format_valid INTEGER NOT NULL DEFAULT 0,
      total_ms     REAL,
      detect_ms    REAL,
      prep_ms      REAL,
      ocr_ms       REAL,
      raw_response TEXT,
      created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_detections_created_at
      ON detections(created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_detections_plate_text
      ON detections(plate_text);
  `);

  // ── vehicles ──────────────────────────────────────────────────────────────
  db.exec(`
    CREATE TABLE IF NOT EXISTS vehicles (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      plate_number  TEXT    NOT NULL UNIQUE,
      owner_name    TEXT    NOT NULL,
      vehicle_type  TEXT    NOT NULL DEFAULT 'Car',
      color         TEXT,
      notes         TEXT,
      created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_vehicles_plate_number
      ON vehicles(plate_number);
  `);

  console.log('[db] SQLite database ready:', DB_PATH);
} catch (err) {
  console.error('[db] Failed to open database:', err.message);
  db = null;
}

module.exports = db;
