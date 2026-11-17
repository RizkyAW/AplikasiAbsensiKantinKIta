require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const { testConnection } = require('./config/db');
const { uploadDir } = require('./utils/photo');
const { notFound, errorHandler } = require('./middleware/error');
const { asyncHandler } = require('./utils/errors');

const app = express();

app.disable('x-powered-by');
app.use(cors({
  origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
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
