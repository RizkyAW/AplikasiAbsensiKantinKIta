const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { asyncHandler, badRequest, notFound, conflict } = require('../utils/errors');

const COLUMNS = 'id, name, position, email, wa, role, active, created_at, updated_at';

function cleanString(value, fallback = '') {
  return String(value == null ? fallback : value).trim();
}

function shape(row) {
  return {
    id: row.id,
    name: row.name,
    position: row.position,
    email: row.email || '',
    wa: row.wa || '',
    role: row.role,
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

const list = asyncHandler(async (req, res) => {
  const includeInactive = req.query.includeInactive === 'true' || req.query.all === 'true';
  const sql = `SELECT ${COLUMNS} FROM users WHERE role = 'karyawan'`
    + (includeInactive ? '' : ' AND active = 1')
    + ' ORDER BY name';
  const [rows] = await pool.execute(sql);
  return res.json({ success: true, data: { employees: rows.map(shape), total: rows.length } });
});

const getOne = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT ${COLUMNS} FROM users WHERE id = ? AND role = 'karyawan'`,
    [req.params.id]
  );
  if (!rows.length) throw notFound('Karyawan tidak ditemukan.');
  return res.json({ success: true, data: { employee: shape(rows[0]) } });
});

const create = asyncHandler(async (req, res) => {
  const id = cleanString(req.body.id || req.body.nip).toLowerCase();
  const name = cleanString(req.body.name);
  const position = cleanString(req.body.position || req.body.role || 'Karyawan') || 'Karyawan';
  const email = cleanString(req.body.email) || null;
  const wa = cleanString(req.body.wa) || null;
  const password = String(req.body.password || '');

  if (!/^[a-z0-9]+$/.test(id)) throw badRequest('ID/NIP hanya boleh huruf dan angka.');
  if (!name) throw badRequest('Nama wajib diisi.');
  if (password.length < 6) throw badRequest('Password minimal 6 karakter.');

  const [dup] = await pool.execute('SELECT id FROM users WHERE id = ?', [id]);
  if (dup.length) throw conflict('ID/NIP sudah dipakai.');

  await pool.execute(
    `INSERT INTO users (id, name, position, email, wa, role, password_hash, active)
     VALUES (?, ?, ?, ?, ?, 'karyawan', ?, 1)`,
    [id, name, position, email, wa, await bcrypt.hash(password, 10)]
  );

  const [rows] = await pool.execute(`SELECT ${COLUMNS} FROM users WHERE id = ?`, [id]);
  return res.status(201).json({
    success: true,
    message: 'Karyawan ditambahkan.',
    data: { employee: shape(rows[0]) }
  });
});

const update = asyncHandler(async (req, res) => {
  const id = req.params.id;
  const [found] = await pool.execute(
    `SELECT ${COLUMNS} FROM users WHERE id = ? AND role = 'karyawan'`, [id]
  );
  if (!found.length) throw notFound('Karyawan tidak ditemukan.');

  const before = found[0];
  const name = cleanString(req.body.name, before.name);
  const position = cleanString(req.body.position || req.body.role, before.position) || before.position;
  const email = req.body.email !== undefined ? (cleanString(req.body.email) || null) : before.email;
  const wa = req.body.wa !== undefined ? (cleanString(req.body.wa) || null) : before.wa;
  const password = String(req.body.password || '');
  if (!name) throw badRequest('Nama tidak boleh kosong.');
  if (password && password.length < 6) throw badRequest('Password minimal 6 karakter.');

  const hash = password ? await bcrypt.hash(password, 10) : before.password_hash;

  await pool.execute(
    `UPDATE users SET name = ?, position = ?, email = ?, wa = ?, password_hash = ?
     WHERE id = ?`,
    [name, position, email, wa, hash, id]
  );

  // Status aktif tidak diubah lewat PUT; pakai PATCH /:id/active.
  const [rows] = await pool.execute(`SELECT ${COLUMNS} FROM users WHERE id = ?`, [id]);
  return res.json({
    success: true,
    message: password ? 'Perubahan dan password disimpan.' : 'Perubahan disimpan.',
    data: { employee: shape(rows[0]) }
  });
});

const setActive = asyncHandler(async (req, res) => {
  const active = req.body.active;
  if (typeof active !== 'boolean') throw badRequest('Body harus berisi { "active": true | false }.');

  const [result] = await pool.execute(
    "UPDATE users SET active = ? WHERE id = ? AND role = 'karyawan'",
    [active ? 1 : 0, req.params.id]
  );
  if (!result.affectedRows) throw notFound('Karyawan tidak ditemukan.');

  return res.json({
    success: true,
    message: active ? 'Karyawan diaktifkan kembali.' : 'Karyawan dinonaktifkan.',
    data: { id: req.params.id, active }
  });
});

// Soft delete: riwayat presensi sengaja tetap disimpan (sesuai perilaku frontend).
const remove = asyncHandler(async (req, res) => {
  const [result] = await pool.execute(
    "UPDATE users SET active = 0 WHERE id = ? AND role = 'karyawan'",
    [req.params.id]
  );
  if (!result.affectedRows) throw notFound('Karyawan tidak ditemukan.');

  return res.json({
    success: true,
    message: 'Karyawan dinonaktifkan. Riwayat presensi tetap tersimpan.',
    data: { id: req.params.id, active: false }
  });
});

module.exports = { list, getOne, create, update, setActive, remove };
