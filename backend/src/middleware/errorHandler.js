'use strict';
/**
 * Global Express error handler — Phase 8D implementation (contract §6).
 *
 * Returns the contract error envelope {success:false,error:{code,message}}
 * for every recognised error type.  Never exposes stack traces, internal
 * paths, secrets, or raw exception messages.
 */

function errorHandler(err, _req, res, _next) { // four args required by Express
    // Multer file-size exceeded
    if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
            success: false,
            error: { code: 'FILE_TOO_LARGE', message: 'Image exceeds the 10 MB upload limit.' },
        });
    }

    // Multer wrong field name
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(415).json({
            success: false,
            error: {
                code: 'UNSUPPORTED_FORMAT',
                message: 'Upload must use the multipart field name "image".',
            },
        });
    }

    // Extension or MIME type rejected in fileFilter
    if (err.code === 'UNSUPPORTED_FORMAT') {
        return res.status(415).json({
            success: false,
            error: { code: 'UNSUPPORTED_FORMAT', message: err.message || 'Unsupported file type.' },
        });
    }

    // AI service unreachable
    if (err.code === 'AI_SERVICE_UNAVAILABLE') {
        return res.status(502).json({
            success: false,
            error: { code: 'AI_SERVICE_UNAVAILABLE', message: err.message },
        });
    }

    // FastAPI returned a recognisable error code — forward it safely.
    const SAFE_CODES = new Set([
        'INVALID_FILE', 'FILE_TOO_LARGE', 'UNSUPPORTED_FORMAT',
        'NO_PLATE_DETECTED', 'AI_SERVICE_UNAVAILABLE', 'MODEL_VERIFICATION_FAILED',
        'PROCESSING_TIMEOUT', 'VIDEO_LIMIT_EXCEEDED', 'INTERNAL_ERROR',
    ]);
    if (err.code && SAFE_CODES.has(err.code)) {
        const statusCode = err.statusCode && Number.isInteger(err.statusCode)
            ? err.statusCode
            : 500;
        return res.status(statusCode).json({
            success: false,
            error: { code: err.code, message: err.message || 'An error occurred.' },
        });
    }

    // Generic fallback — never expose internals.
    return res.status(500).json({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
    });
}

module.exports = errorHandler;
