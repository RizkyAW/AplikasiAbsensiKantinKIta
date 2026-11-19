const { AppError } = require('./errors');

// Rate limiter sederhana berbasis memory (cukup untuk satu instance).
const attempts = new Map();

function loginRateLimit({ max = 10, windowMs = 10 * 60 * 1000 } = {}) {
  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let record = attempts.get(key);

    if (!record || now >= record.resetAt) {
      record = { count: 0, resetAt: now + windowMs };
    }
    record.count += 1;
    attempts.set(key, record);

    if (record.count > max) {
      res.setHeader('Retry-After', Math.ceil((record.resetAt - now) / 1000));
      return next(new AppError(
        429,
        'Terlalu banyak percobaan login. Coba lagi beberapa menit.',
        'RATE_LIMITED'
      ));
    }
    return next();
  };
}

// Bersihkan entry lama tanpa membuat process tidak bisa berhenti.
const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, record] of attempts) {
    if (now >= record.resetAt) attempts.delete(key);
  }
}, 10 * 60 * 1000);
cleanup.unref();

module.exports = { loginRateLimit };
