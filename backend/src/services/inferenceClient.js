'use strict';
/**
 * HTTP client for the FastAPI AI service — Phase 8D implementation.
 *
 * Communicates with the FastAPI service running at AI_SERVICE_URL.
 * Uses the FormData API available in Node 18+ together with the installed
 * axios 1.23.0 (which accepts FormData directly).
 *
 * Public API:
 *   forwardImage(buffer, originalname, mimetype) → FastAPI JSON response
 *   getAiHealth()                                → FastAPI /health JSON
 *
 * Stack traces, internal paths, and raw errors are NEVER forwarded to callers;
 * callers receive either the parsed FastAPI payload or a typed Error whose
 * .code property is used by the error handler.
 */

const axios = require('axios');

const AI_BASE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';
const IMAGE_TIMEOUT_MS = 90_000; // 90 s per contract §10

const _client = axios.create({
    baseURL: AI_BASE_URL,
    timeout: IMAGE_TIMEOUT_MS,
});

/**
 * Forward a raw image buffer to POST /detect/image.
 * Uses the Node.js built-in FormData (Node 18+).
 */
async function forwardImage(buffer, originalname, mimetype) {
    const { Blob } = require('buffer');
    const formData = new FormData();
    formData.append('image', new Blob([buffer], { type: mimetype }), originalname);

    try {
        const { data } = await _client.post('/detect/image', formData);
        return data;
    } catch (err) {
        _rethrowSafe(err);
    }
}

/**
 * Retrieve FastAPI service health from GET /health.
 */
async function getAiHealth() {
    try {
        const { data } = await _client.get('/health', { timeout: 10_000 });
        return data;
    } catch (err) {
        _rethrowSafe(err);
    }
}

/**
 * Convert axios errors into typed, safe Error objects.
 * Never propagates stack internals or response bodies beyond the
 * HTTP status code — the error handler uses .code and .statusCode.
 */
function _rethrowSafe(err) {
    if (err.response) {
        // FastAPI returned an HTTP error — preserve its code/message if safe.
        const upstream = err.response.data;
        const code =
            (upstream && upstream.error && upstream.error.code) || 'INTERNAL_ERROR';
        const message =
            (upstream && upstream.error && typeof upstream.error.message === 'string')
                ? upstream.error.message
                : 'The AI service returned an unexpected error.';
        const e = new Error(message);
        e.code = code;
        e.statusCode = err.response.status;
        throw e;
    }
    // Network / timeout / ECONNREFUSED
    const e = new Error('The recognition service is not reachable. Please retry shortly.');
    e.code = 'AI_SERVICE_UNAVAILABLE';
    e.statusCode = 502;
    throw e;
}

module.exports = { forwardImage, getAiHealth };
