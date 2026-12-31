'use strict';
/**
 * Express API gateway entry point — Phase 8D / Phase 14 / Phase 15.
 *
 * Routes:
 *   GET  /api/health           — gateway liveness (no AI call)
 *   GET  /api/health/ai        — passthrough to FastAPI /health
 *   POST /api/detect/image     — image upload → FastAPI inference → response
 *   POST /api/detect/frame     — camera frame → FastAPI inference → response (Phase 14)
 *   GET|POST /api/detections/* — detection history (Phase 15)
 *   GET|POST /api/vehicles/*   — vehicle registry (Phase 15)
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
require('dotenv').config();

const imageRoutes = require('./routes/imageRoutes');
const videoRoutes = require('./routes/videoRoutes');
const detectionRoutes = require('./routes/detectionRoutes');
const vehicleRoutes = require('./routes/vehicleRoutes');
const errorHandler = require('./middleware/errorHandler');
const { getAiHealth } = require('./services/inferenceClient');

const app = express();
const PORT = process.env.PORT || 3001;

/**
 * CORS — allow Vite dev server (5173), production preview (4173), and local
 * Node clients (3000).  Requests without an Origin header (curl, Postman) are
 * not blocked; CORS is not authentication.
 */
app.use(cors({
  origin(origin, callback) {
    if (!origin || ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:4173'].includes(origin)) {
      callback(null, true);
    } else {
      callback(null, false); // withhold permission — browser will block
    }
  },
  optionsSuccessStatus: 200,
}));

// Security headers.
app.use(helmet());

// Body parsing with a 1 MB limit.
app.use(express.json({ limit: '1mb' }));

// Rate limiter for detection endpoints to prevent abuse.
const detectLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 60000,
  max: parseInt(process.env.RATE_LIMIT_MAX) || 60,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/detect', detectLimiter);

// Gateway liveness — does not call FastAPI.
app.get('/api/health', (_req, res) => {
  res.json({ gateway: 'ok', ai_service: 'not_checked' });
});

// Deep AI-service health passthrough.
app.get('/api/health/ai', async (_req, res, next) => {
  try {
    const data = await getAiHealth();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// Image detection (upload + inference).
app.use('/api/detect', imageRoutes);
// Camera frame detection (Phase 14).
app.use('/api/detect', videoRoutes);

// Detection history (Phase 15).
app.use('/api/detections', detectionRoutes);
// Vehicle registry (Phase 15).
app.use('/api/vehicles', vehicleRoutes);

// Global error handler — must be registered last.
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Gateway running on http://localhost:${PORT}`);
});

module.exports = app;
