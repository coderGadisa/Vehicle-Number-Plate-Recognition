'use strict';
/**
 * Image detection routes — Phase 8D implementation.
 *
 * POST /image  → validate → magic-byte check → forward to FastAPI → return response
 * GET  /health/ai → passthrough to FastAPI GET /health
 *
 * Both are mounted under /api/detect (see app.js), giving:
 *   POST /api/detect/image
 *   GET  /api/health/ai   (mounted under /api in app.js; not under /detect)
 */

const express = require('express');
const router = express.Router();
const upload = require('../middleware/upload');
const { forwardImage, getAiHealth } = require('../services/inferenceClient');
const { saveDetection } = require('../services/detectionStore');

const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * POST /api/detect/image
 *
 * 1. Multer memoryStorage validates field name, extension, MIME, and size.
 * 2. Magic-byte signature verified before forwarding.
 * 3. Buffer forwarded to FastAPI; response passed through.
 */
router.post('/image', upload, async (req, res, next) => {
  const file = req.file;
  if (!file || !file.buffer || file.buffer.length === 0) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_FILE', message: 'Uploaded file is empty or unreadable.' },
    });
  }

  const head = file.buffer.slice(0, 8);
  const isJpeg = head.slice(0, 3).equals(JPEG_SIGNATURE);
  const isPng = head.equals(PNG_SIGNATURE);
  if (!isJpeg && !isPng) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_FILE',
        message: 'File signature does not match a JPEG or PNG image.',
      },
    });
  }

  try {
    const result = await forwardImage(
      file.buffer,
      file.originalname,
      file.mimetype,
    );
    try { saveDetection(result, 'upload'); } catch (_) { }
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
