'use strict';
/**
 * Multer upload middleware — Phase 8D implementation.
 *
 * Uses memoryStorage so uploaded bytes live in req.file.buffer; nothing
 * is written to disk and no filesystem paths appear in responses.
 *
 * Validation ladder (stops at the first failure):
 *   1. multipart field must be named exactly "image"
 *   2. extension must be .jpg / .jpeg / .png
 *   3. MIME type must be image/jpeg or image/png
 *   4. file size ≤ proposed 10 MB cap (Multer enforces before fileFilter)
 *   5. magic-byte signature checked downstream in imageRoutes before forwarding
 */

const multer = require('multer');

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB — proposed limit per contract §3

const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: { fileSize: MAX_IMAGE_BYTES },
    fileFilter(_req, file, cb) {
        const ext = require('path').extname(file.originalname || '').toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) {
            return cb(Object.assign(new Error('Unsupported file extension'), { code: 'UNSUPPORTED_FORMAT' }));
        }
        const mime = (file.mimetype || '').toLowerCase();
        if (!ALLOWED_MIME_TYPES.has(mime)) {
            return cb(Object.assign(new Error('Unsupported MIME type'), { code: 'UNSUPPORTED_FORMAT' }));
        }
        cb(null, true);
    },
});

/**
 * single('image') middleware — requires the multipart field to be named
 * exactly "image" per contract §3; Multer returns LIMIT_UNEXPECTED_FILE
 * when any other field name is used, which the error handler maps to
 * UNSUPPORTED_FORMAT / 415.
 */
module.exports = upload.single('image');
