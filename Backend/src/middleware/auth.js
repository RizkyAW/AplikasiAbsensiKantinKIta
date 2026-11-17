require('dotenv').config();
const jwt = require('jsonwebtoken');
const { AppError, unauthorized, forbidden } = require('../utils/errors');

const SECRET = process.env.JWT_SECRET || 'kunci-development-jangan-dipakai-di-produksi';
const EXPIRES = process.env.JWT_EXPIRES || '7d';

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: EXPIRES });
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(unauthorized('Belum login. Sertakan header Authorization: Bearer <token>.'));
  }

  try {
    req.user = jwt.verify(token, SECRET);
    return next();
  } catch (err) {
    const message = err.name === 'TokenExpiredError'
      ? 'Token kedaluarsa. Silakan login lagi.'
      : 'Token tidak valid.';
    return next(unauthorized(message));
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
    workplace: row.workplace || 'Kantin KIta',
    active: Boolean(row.active)
  };
}

module.exports = { signToken, auth, owner, sanitizeUser, AppError };
