require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const { testConnection } = require('./config/db');
const { uploadDir } = require('./utils/photo');
const { notFound, errorHandler } = require('./middleware/error');
const { AppError, asyncHandler } = require('./utils/errors');

const app = express();

app.disable('x-powered-by');

// Saat di balik reverse proxy (nginx di Docker), pakai X-Forwarded-For untuk rate limit.
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

const configuredOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
  : null;
const devOrigins = [
  'http://localhost:3000', 'http://127.0.0.1:3000',
  'http://localhost:8080', 'http://127.0.0.1:8080',
  'null' // frontend dibuka langsung sebagai file:// saat development
];
const allowedOrigins = configuredOrigins ||
  (process.env.NODE_ENV === 'production' ? [] : devOrigins);

app.use(cors({
  origin: (origin, callback) => {
    // Request tanpa Origin (curl, same-origin, server-to-server) tetap diperbolehkan.
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new AppError(403, `Origin ${origin} tidak diizinkan.`, 'CORS_DENIED'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
}));

app.use(express.json({ limit: '12mb' })); // cukup untuk foto base64 dari kamera
app.use(express.urlencoded({ extended: true, limit: '12mb' }));

app.use('/uploads', express.static(uploadDir, {
  fallthrough: true,
  setHeaders(res, filePath) {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (filePath.endsWith('.jpg') || filePath.endsWith('.jpeg')) res.setHeader('Content-Type', 'image/jpeg');
    if (filePath.endsWith('.png')) res.setHeader('Content-Type', 'image/png');
    if (filePath.endsWith('.webp')) res.setHeader('Content-Type', 'image/webp');
  }
}));

app.get('/api/health', asyncHandler(async (req, res) => {
  await testConnection();
  return res.json({ success: true, message: 'Server dan database OK.', time: new Date().toISOString() });
}));

app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
