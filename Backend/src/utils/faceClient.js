const { AppError } = require('./errors');

const BASE_URL = (process.env.FACE_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const TIMEOUT_MS = Number(process.env.FACE_TIMEOUT_MS || 3000);
const FAIL_POLICY = (process.env.FACE_FAIL_POLICY || 'open').toLowerCase();
const MODEL_VERSION = process.env.FACE_MODEL_VERSION || 'lbph-2026-12-14';

function filePart(file) {
  return new Blob([file.buffer], { type: file.mimetype || 'image/jpeg' });
}

async function postForm(path, fields, file) {
  const form = new FormData();
  form.append('image', filePart(file), file.originalname || 'photo.jpg');
  for (const [key, value] of Object.entries(fields)) {
    if (value != null) form.append(key, String(value));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      body: form,
      signal: controller.signal
    });
  } catch (err) {
    const reason = err && err.name === 'AbortError'
      ? `face-service timeout setelah ${TIMEOUT_MS} ms`
      : `face-service tidak dapat dihubungi: ${err.message}`;
    throw new AppError(503, reason, 'FACE_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }

  if (!res.ok) {
    const detail = (data && (data.detail || data.message)) || text || `HTTP ${res.status}`;
    // 4xx = permintaan/foto bermasalah, jangan dianggap service mati.
    if (res.status >= 400 && res.status < 500) {
      throw new AppError(res.status === 413 ? 413 : 400, detail, 'FACE_REQUEST_INVALID');
    }
    throw new AppError(503, `face-service error ${res.status}: ${detail}`, 'FACE_UNAVAILABLE');
  }
  return data;
}

function normalize(data) {
  return {
    decision: data.decision,
    score: data.score == null ? null : Number(data.score),
    distance: data.distance == null ? null : Number(data.distance),
    threshold: data.threshold == null ? null : Number(data.threshold),
    faceFound: Boolean(data.face_found),
    quality: data.quality || null,
    latencyMs: data.latency_ms == null ? null : Number(data.latency_ms),
    modelVersion: data.model_version || MODEL_VERSION
  };
}

async function analyze({ buffer, mimetype, originalname, userId, histogram }) {
  try {
    const data = await postForm('/analyze', {
      user_id: userId,
      histogram: histogram || ''
    }, { buffer, mimetype, originalname });
    return normalize(data);
  } catch (err) {
    if (err instanceof AppError && err.code === 'FACE_REQUEST_INVALID') throw err;
    if (FAIL_POLICY === 'closed') {
      throw new AppError(503, 'Verifikasi wajah sedang tidak tersedia. Coba lagi.', 'FACE_UNAVAILABLE');
    }
    console.warn('[face] analyze gagal, fail-open:', err.message);
    return {
      decision: 'skipped', score: null, distance: null, threshold: null,
      faceFound: false, quality: null, latencyMs: null, modelVersion: MODEL_VERSION
    };
  }
}

async function enroll({ buffer, mimetype, originalname, userId }) {
  const data = await postForm('/enroll', { user_id: userId },
    { buffer, mimetype, originalname });
  if (!data || !data.histogram) {
    throw new AppError(502, 'face-service tidak mengembalikan histogram.', 'FACE_BAD_RESPONSE');
  }
  return {
    histogram: data.histogram,
    histogramSize: Number(data.histogram_size),
    imageSide: Number(data.image_side),
    modelVersion: data.model_version || MODEL_VERSION,
    quality: data.quality || null
  };
}

async function health() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE_URL}/health`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { analyze, enroll, health, BASE_URL, FAIL_POLICY, TIMEOUT_MS };
