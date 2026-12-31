'use strict';
/**
 * Live camera frame detection route — Phase 14 implementation.
 *
 * POST /api/detect/frame
 *   Accepts a single JPEG frame captured from a browser MediaStream,
 *   validates it, and forwards it to the FastAPI /detect/image endpoint
 *   using the same forwardImage() helper as the image upload route.
 *
 * Design decisions:
 *   - Reuses the existing FastAPI /detect/image endpoint and the
 *     inferenceClient.forwardImage() helper so the detection pipeline
 *     (plate_yolov8n.pt at conf=0.45, Phase 13 OCR) is used unchanged.
 *   - Frame size limit is 5 MB (frames are smaller than full uploads).
 *   - Magic-byte check accepts JPEG only (canvas.toBlob outputs JPEG).
 *   - Field name 'frame' distinguishes camera frames from file uploads
 *     and avoids any interaction with the existing image upload route.
 *   - Video route is kept separate from imageRoutes.js to preserve the
 *     existing image-upload behaviour exactly.
 */

const express = require('express');
const multer = require('multer');
const { forwardImage } = require('../services/inferenceClient');
const { saveDetection } = require('../services/detectionStore');

const router = express.Router();

const FRAME_MAX_BYTES = 5 * 1024 * 1024; // 5 MB — camera frames are always smaller
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);

// Dedicated multer instance: memory storage, JPEG only, 5 MB cap.
const frameUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: FRAME_MAX_BYTES },
  fileFilter(_req, file, cb) {
    const mime = (file.mimetype || '').toLowerCase();
    if (mime !== 'image/jpeg') {
      const err = new Error('Camera frame must be a JPEG image.');
      err.code = 'UNSUPPORTED_FORMAT';
      return cb(err);
    }
    cb(null, true);
  },
}).single('frame');

/**
 * POST /api/detect/frame
 *
 * Request: multipart/form-data, field name "frame", JPEG, ≤ 5 MB.
 * Response: same JSON envelope as POST /api/detect/image (FastAPI passthrough).
 */
router.post('/frame', (req, res, next) => {
  frameUpload(req, res, async (err) => {
    // Multer errors
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          error: { code: 'FRAME_TOO_LARGE', message: 'Camera frame exceeds the 5 MB size limit.' },
        });
      }
      if (err.code === 'UNSUPPORTED_FORMAT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(415).json({
          success: false,
          error: { code: 'UNSUPPORTED_FORMAT', message: err.message || 'Frame must be a JPEG image.' },
        });
      }
      return next(err);
    }

    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_FRAME', message: 'Captured frame is empty or missing.' },
      });
    }

    // Magic-byte verification: must be JPEG.
    const head = file.buffer.slice(0, 3);
    if (!head.equals(JPEG_SIGNATURE)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_FRAME', message: 'Frame signature does not match a JPEG image.' },
      });
    }

    // Minimum size guard: reject clearly invalid frames (< 1 KB).
    if (file.buffer.length < 1024) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_FRAME', message: 'Frame is too small to contain a valid image.' },
      });
    }

    try {
      // Forward to FastAPI /detect/image — same endpoint, same model, same OCR.
      const result = await forwardImage(file.buffer, 'frame.jpg', 'image/jpeg');
      try { saveDetection(result, 'camera'); } catch (_) { }
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });
});

module.exports = router;
