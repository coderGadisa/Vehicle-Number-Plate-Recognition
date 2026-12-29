'use strict';
/**
 * test_db_resilience.js — Phase 16 Scenario C
 *
 * Verifies that detectionStore.saveDetection() does not throw an unhandled
 * exception when the database handle is null (simulating DB unavailability).
 *
 * Uses module patching via Module._resolveFilename override so the real
 * better-sqlite3 module is never loaded (avoids needing a real DB file at a
 * specific path during isolated testing).
 */

const assert = require('assert');
const path   = require('path');
const Module = require('module');

// --- Patch: intercept require('../database/db') inside detectionStore ---
// Determine the absolute path that detectionStore will try to require.
const dbModulePath = path.resolve(
  __dirname,
  '../../backend/src/database/db.js'
);

// Override Module._load so that when detectionStore requires db.js we return null.
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent && path.resolve(path.dirname(parent.filename), request) === dbModulePath) {
    return null; // Simulate no database
  }
  return originalLoad.call(this, request, parent, isMain);
};

// Now load detectionStore — it will receive null for its db import.
const { saveDetection } = require('../../backend/src/services/detectionStore');

// Restore original loader so subsequent requires are unaffected.
Module._load = originalLoad;

// --- Test ---
let threw = false;
try {
  saveDetection(
    {
      status: 'recognized',
      plates: [{ text: 'AA 00001', det_conf: 0.95, ocr_conf: 0.88, format_valid: true }],
      timing_ms: { total: 120, detect: 80, prep: 20, ocr: 20 },
    },
    'upload'
  );
} catch (err) {
  threw = true;
  console.error('UNEXPECTED THROW:', err.message);
}

assert.strictEqual(threw, false, 'saveDetection must not throw when db is null');
console.log('PASS: saveDetection with null db did not throw');
process.exit(0);
