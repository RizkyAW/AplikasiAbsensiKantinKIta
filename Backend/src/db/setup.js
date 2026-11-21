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

const DB_NAME = process.env.DB_NAME || 'presensi_kanti_kita';
const WORKPLACE = 'Kanti Kita';

// Tidak ada password default. Seed hanya jalan kalau password disediakan lewat .env.
function readSeedPasswords() {
  const result = {};
  for (const key of ['OWNER_SEED_PASSWORD', 'EMPLOYEE_SEED_PASSWORD']) {
    const value = process.env[key];
    if (!value || value.length < 8) {
      throw new Error(`${key} wajib diisi minimal 8 karakter di .env sebelum db:setup.`);
    }
    result[key] = value;
  }
  return result;
}

const baseUsers = [
  { id: 'owner', name: 'Budi Santoso', position: 'Owner • Pemilik usaha', email: 'budi@contoh.com', wa: '+62 811-2345-6789', role: 'owner' },
  { id: '25312002', name: 'Danu Wirya', position: 'Kasir', email: 'danuwirya@teknokrat.ac.id', wa: '+62 812-3456-7890', role: 'karyawan' },
  { id: '25312003', name: 'Siti Rahmawati', position: 'Koki', email: '', wa: '', role: 'karyawan' },
  { id: '25312004', name: 'Agus Prasetyo', position: 'Pelayan', email: '', wa: '', role: 'karyawan' },
  { id: '25312005', name: 'Maya Lestari', position: 'Barista', email: '', wa: '', role: 'karyawan' },
  { id: '25312006', name: 'Rendi Saputra', position: 'Pelayan', email: '', wa: '', role: 'karyawan' },
  { id: '25312007', name: 'Putri Anggraini', position: 'Asisten dapur', email: '', wa: '', role: 'karyawan' }
];

async function connect(createDb) {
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

async function seedUsers(conn, passwords) {
  let added = 0;
  for (const u of baseUsers) {
    const plain = u.role === 'owner' ? passwords.OWNER_SEED_PASSWORD : passwords.EMPLOYEE_SEED_PASSWORD;
    const hash = await bcrypt.hash(plain, 10);
    const [result] = await conn.execute(
      `INSERT IGNORE INTO users (id, name, position, email, wa, role, password_hash, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [u.id, u.name, u.position, u.email || null, u.wa || null, u.role, hash]
    );
    added += result.affectedRows;
  }
  console.log(`[db] ${added} user baru ditambahkan (yang sudah ada tidak diubah).`);
}

// Sekali migrate nama tempat kerja lama ke branding baru (aman dijalankan ulang).
async function refreshWorkplace(conn) {
  // Schema lama hasil dump masih menyimpan DEFAULT 'Kantin KIta', jadi ikut diubah.
  await conn.query(
    `ALTER TABLE users MODIFY COLUMN workplace VARCHAR(100) NOT NULL DEFAULT '${WORKPLACE}'`
  );
  const [result] = await conn.execute(
    "UPDATE users SET workplace = ? WHERE workplace IN ('Kantin KIta', 'Kantin Kita')",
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

async function main() {
  const passwords = readSeedPasswords();
  const seedOnly = process.argv.includes('--seed-only');
  const withDemo = process.argv.includes('--demo');
  const conn = await connect();

  try {
    await createDatabase(conn);
    if (!seedOnly) await applySchema(conn);
    await seedUsers(conn, passwords);
    await refreshWorkplace(conn);
    if (withDemo) await seedDemoPresensi(conn);
    console.log('[db] Selesai. Password akun awal diambil dari .env (tidak ditampilkan).');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('[db] Setup gagal:', err.message);
  console.error('[db] Pastikan MySQL berjalan dan kredensial di .env sudah benar.');
  process.exit(1);
});
