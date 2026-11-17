const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { signToken, sanitizeUser } = require('../middleware/auth');
const { asyncHandler, badRequest, unauthorized, notFound } = require('../utils/errors');

const login = asyncHandler(async (req, res) => {
  const username = String(req.body.username || req.body.id || '').trim();
  const password = String(req.body.password || '');

  if (!username || !password) {
    throw badRequest('Username dan password wajib diisi.');
  }

  const [rows] = await pool.execute(
    'SELECT * FROM users WHERE LOWER(id) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1',
    [username, username]
  );
  const user = rows[0];

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw unauthorized('Username atau password salah.');
  }
  if (!user.active) {
    throw unauthorized('Akun dinonaktifkan. Hubungi owner.');
  }

  return res.json({
    success: true,
    message: 'Login berhasil.',
    data: { token: signToken(user), user: sanitizeUser(user) }
  });
});

const me = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.user.sub]);
  if (!rows.length) throw unauthorized('Akun tidak ditemukan.');
  if (!rows[0].active) throw unauthorized('Akun dinonaktifkan. Hubungi owner.');

  return res.json({ success: true, data: { user: sanitizeUser(rows[0]) } });
});

// Karyawan/owner mengubah data pribadinya sendiri.
const updateMe = asyncHandler(async (req, res) => {
  const [found] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.user.sub]);
  if (!found.length) throw notFound('Akun tidak ditemukan.');

  const name = String(req.body.name == null ? found[0].name : req.body.name).trim();
  const email = req.body.email === undefined ? found[0].email : (String(req.body.email).trim() || null);
  const wa = req.body.wa === undefined ? found[0].wa : (String(req.body.wa).trim() || null);

  if (!name) throw badRequest('Nama tidak boleh kosong.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest('Format email tidak valid.');

  await pool.execute('UPDATE users SET name = ?, email = ?, wa = ? WHERE id = ?', [name, email, wa, req.user.sub]);

  const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.user.sub]);
  return res.json({
    success: true,
    message: 'Perubahan disimpan.',
    data: { user: sanitizeUser(rows[0]) }
  });
});

// JWT stateless: cukup hapus token di sisi klien. Endpoint ini hanya konfirmasi.
const logout = asyncHandler(async (req, res) => {
  return res.json({ success: true, message: 'Logout berhasil. Hapus token di sisi klien.' });
});

module.exports = { login, me, updateMe, logout };
