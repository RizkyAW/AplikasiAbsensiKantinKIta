/* Jalankan: npm run db:setup   (schema + data awal)
   Opsi:
     npm run db:seed            hanya data awal
     npm run db:demo            data awal + riwayat presensi acak 3 bulan (untuk mencoba dasbor)
*/
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { todayWIB, addDays, monthRange, currentMonth } = require('../utils/time');
const baseUsers = require('./seedUsers');
const { readPasswordMap, resolvePassword } = require('./passwords');

const DB_NAME = process.env.DB_NAME || 'presensi_kanti_kita';
const WORKPLACE = 'Kantin Kita';

async function connect() {
  return mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });
}

async function createDatabase(conn) {
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.query(`USE \`${DB_NAME}\``);
  console.log(`[db] Database "${DB_NAME}" siap.`);
}

async function applySchema(conn) {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await conn.query(sql);
  console.log('[db] Tabel users dan presensi siap.');
}

// Kolom "position" (Jabatan) sudah tidak dipakai. Hapus dari database lama
// supaya INSERT tanpa kolom itu tidak gagal karena NOT NULL tanpa default.
async function dropLegacyColumns(conn) {
  const [rows] = await conn.execute(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'position'`,
    [DB_NAME]
  );
  if (rows.length) {
    await conn.query('ALTER TABLE users DROP COLUMN position');
    console.log('[db] Kolom lama "position" dihapus.');
  }
}

async function seedUsers(conn) {
  const [rows] = await conn.query('SELECT id FROM users');
  const existing = new Set(rows.map((r) => r.id));

  // Jangan buat baris baru kalau akun masih ada di ID lama. Migrasi ID
  // dilakukan oleh `npm run db:sync-users`, bukan oleh seed.
  const missing = baseUsers.filter((u) => {
    if (existing.has(u.id)) return false;
    if (u.oldId && existing.has(u.oldId)) return false;
    return true;
  });
  if (!missing.length) {
    console.log('[db] Semua akun awal sudah ada; seed user dilewati.');
    return;
  }

  const passwordMap = readPasswordMap();
  const fallbacks = {
    owner: process.env.OWNER_SEED_PASSWORD,
    karyawan: process.env.EMPLOYEE_SEED_PASSWORD
  };

  let added = 0;
  for (const u of missing) {
    const plain = resolvePassword(u, passwordMap, fallbacks[u.role] || fallbacks.karyawan);
    const hash = await bcrypt.hash(plain, 10);
    const [result] = await conn.execute(
      `INSERT IGNORE INTO users (id, name, email, wa, role, password_hash, active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [u.id, u.name, u.email || null, u.wa || null, u.role, hash]
    );
    added += result.affectedRows;
  }
  console.log(`[db] ${added} user baru ditambahkan (yang sudah ada tidak diubah).`);
}

// Sekali migrate nama tempat kerja lama ke branding baru (aman dijalankan ulang).
async function refreshWorkplace(conn) {
  // Schema lama hasil dump masih menyimpan DEFAULT typo lama, jadi ikut diubah.
  await conn.query(
    `ALTER TABLE users MODIFY COLUMN workplace VARCHAR(100) NOT NULL DEFAULT '${WORKPLACE}'`
  );
  const [result] = await conn.execute(
    "UPDATE users SET workplace = ? WHERE workplace IN ('Kantin KIta', 'Kanti Kita', 'Kantin Kita')",
    [WORKPLACE]
  );
  if (result.affectedRows) console.log(`[db] ${result.affectedRows} tempat kerja diperbarui jadi "${WORKPLACE}".`);
}

// Data dummy opsional supaya dasbor/rekap langsung punya isi saat development.
async function seedDemoPresensi(conn) {
  const [year, month] = currentMonth().split('-').map(Number);
  // month sudah 1-based: Date.UTC(y, month - 3, 1) = 2 bulan sebelum bulan ini.
  const start = new Date(Date.UTC(year, month - 3, 1)).toISOString().slice(0, 10);
  const end = monthRange(currentMonth()).end;
  const today = todayWIB();
  const [staff] = await conn.execute("SELECT id FROM users WHERE role = 'karyawan' AND active = 1");

  let seed = 20241117;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let added = 0;

  for (const s of staff) {
    for (let d = start; d < end && d <= today; d = addDays(d, 1)) {
      if (rnd() < 0.05) {
        const [r] = await conn.execute(
          'INSERT IGNORE INTO presensi (user_id, date, status) VALUES (?, ?, ?)',
          [s.id, d, 'absent']
        );
        added += r.affectedRows;
        continue;
      }
      const inM = rnd() < 0.15 ? 601 + Math.floor(rnd() * 50) : 480 + Math.floor(rnd() * 115);
      const outM = 17 * 60 + Math.floor(rnd() * 90);
      const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`;
      const status = inM > 600 ? 'late' : 'ok';
      const [r] = await conn.execute(
        'INSERT IGNORE INTO presensi (user_id, date, clock_in, clock_out, status) VALUES (?, ?, ?, ?, ?)',
        [s.id, d, hh(inM), hh(outM), status]
      );
      added += r.affectedRows;
    }
  }
  console.log(`[db] ${added} baris presensi dummy ditambahkan.`);
}

// Migrasi kolom verifikasi wajah untuk database lama (schema.sql hanya
// membuat tabel baru; kolom pada tabel presensi yang sudah ada perlu ALTER).
async function ensureFaceSchema(conn) {
  const wanted = [
    ['presensi', 'face_score', 'DECIMAL(6,5) NULL AFTER photo_url'],
    ['presensi', 'face_status',
      "ENUM('match','mismatch','no_face','low_quality','no_enrollment','skipped') NULL AFTER face_score"]
  ];
  for (const [table, column, definition] of wanted) {
    const [rows] = await conn.execute(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [DB_NAME, table, column]
    );
    if (!rows.length) {
      await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
      console.log(`[db] Kolom ${table}.${column} ditambahkan.`);
    }
  }
}

async function main() {
  const seedOnly = process.argv.includes('--seed-only');
  const withDemo = process.argv.includes('--demo');
  const conn = await connect();

  try {
    await createDatabase(conn);
    if (!seedOnly) {
      await applySchema(conn);
      await ensureFaceSchema(conn);
    }
    await dropLegacyColumns(conn);
    await seedUsers(conn);
    await refreshWorkplace(conn);
    if (withDemo) await seedDemoPresensi(conn);
    console.log('[db] Selesai. Password akun awal diambil dari credentials.local.json / .env (tidak ditampilkan).');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('[db] Setup gagal:', err.message);
  console.error('[db] Pastikan MySQL berjalan dan kredensial di .env sudah benar.');
  process.exit(1);
});
