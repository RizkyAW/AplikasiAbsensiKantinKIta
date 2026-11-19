require('dotenv').config();
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { AppError, unauthorized, forbidden } = require('../utils/errors');

// Tidak ada fallback secret: aplikasi harus gagal start kalau .env belum diisi.
const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 16) {
  throw new Error('JWT_SECRET wajib diisi minimal 16 karakter di file .env');
}
const EXPIRES = process.env.JWT_EXPIRES || '7d';

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: EXPIRES });
}

async function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(unauthorized('Belum login. Sertakan header Authorization: Bearer <token>.'));
  }

  let payload;
  try {
    payload = jwt.verify(token, SECRET);
  } catch (err) {
    const message = err.name === 'TokenExpiredError'
      ? 'Token kedaluarsa. Silakan login lagi.'
      : 'Token tidak valid.';
    return next(unauthorized(message));
  }

  // Cek ulang ke DB: akun yang dinonaktifkan/role-berubah tidak boleh pakai token lama.
  try {
    const [rows] = await pool.execute(
      'SELECT id, role, active FROM users WHERE id = ?',
      [payload.sub]
    );
    const user = rows[0];
    if (!user) return next(unauthorized('Akun tidak ditemukan.'));
    if (!user.active) return next(unauthorized('Akun dinonaktifkan. Hubungi owner.'));
    if (user.role !== payload.role) {
      return next(forbidden('Peran akun berubah. Silakan login lagi.'));
    }

    req.user = { ...payload, role: user.role };
    return next();
  } catch (err) {
    return next(err);
  }
}

function owner(req, res, next) {
  if (!req.user || req.user.role !== 'owner') {
    return next(forbidden('Akses ini hanya untuk owner.'));
  }
  return next();
}

function sanitizeUser(row) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    position: row.position,
    email: row.email || '',
    wa: row.wa || '',
    workplace: row.workplace || 'Kanti Kita',
    active: Boolean(row.active)
  };
}

module.exports = { signToken, auth, owner, sanitizeUser, AppError };
