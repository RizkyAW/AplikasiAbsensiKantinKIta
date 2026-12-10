/* Sinkronkan akun di database yang SUDAH BERJALAN dengan daftar di seedUsers.js.
   Dipakai untuk mengganti NIM/ID, nama, email, WA, role, dan password per user.

   Jalankan:
     npm run db:sync-users                 # terapkan perubahan
     npm run db:sync-users -- --dry-run    # lihat rencana tanpa mengubah apa pun
     npm run db:sync-users -- --wipe-history  # hapus presensi lama user di daftar

   Password dibaca dari Backend/credentials.local.json (gitignored). Kalau password
   untuk sebuah user tidak diisi, password lama di database dibiarkan.
   Mengganti ID memakai ON UPDATE CASCADE, jadi riwayat presensi ikut pindah.
*/
require('dotenv').config();
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const users = require('./seedUsers');
const { FILE, readPasswordMap } = require('./passwords');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const wipeHistory = args.includes('--wipe-history');

const DB_NAME = process.env.DB_NAME || 'presensi_kanti_kita';

function log(...parts) {
  console.log('[sync-users]', ...parts);
}

async function connect() {
  return mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: DB_NAME
  });
}

function validate(usersList) {
  const ids = new Set();
  for (const u of usersList) {
    if (!u.id) throw new Error('Setiap user wajib punya field id.');
    if (!u.name) throw new Error(`User "${u.id}" wajib punya field name.`);
    if (!['owner', 'karyawan'].includes(u.role)) {
      throw new Error(`Role user "${u.id}" harus "owner" atau "karyawan".`);
    }
    if (ids.has(u.id)) throw new Error(`ID ganda di seedUsers.js: "${u.id}".`);
    ids.add(u.id);
  }
}

async function findUser(conn, id) {
  if (!id) return null;
  const [rows] = await conn.execute('SELECT * FROM users WHERE id = ?', [id]);
  return rows[0] || null;
}

async function main() {
  validate(users);
  const passwordMap = readPasswordMap();
  if (!passwordMap) {
    log(`File password tidak ditemukan (${FILE}). Password lama tidak akan diubah.`);
  } else if (!dryRun) {
    log(`Membaca password dari ${FILE}.`);
  }

  const conn = await connect();
  try {
    if (wipeHistory) {
      const ids = [...new Set(users.flatMap((u) => [u.oldId, u.id]).filter(Boolean))];
      const placeholders = ids.map(() => '?').join(', ');
      if (dryRun) {
        const [rows] = await conn.execute(
          `SELECT COUNT(*) AS n FROM presensi WHERE user_id IN (${placeholders})`,
          ids
        );
        log(`[dry-run] Akan menghapus ${rows[0].n} baris presensi user lama.`);
      } else {
        const [result] = await conn.execute(
          `DELETE FROM presensi WHERE user_id IN (${placeholders})`,
          ids
        );
        log(`${result.affectedRows} baris presensi lama dihapus.`);
      }
    }

    if (!dryRun) await conn.beginTransaction();

    let created = 0;
    let renamed = 0;
    let updated = 0;
    let passwords = 0;

    for (const u of users) {
      const oldId = u.oldId || u.id;
      let row = await findUser(conn, oldId);
      let currentId = oldId;

      // Kalau baris lama tidak ada, mungkin migrasi sudah pernah dijalankan.
      if (!row && u.id !== oldId) {
        row = await findUser(conn, u.id);
        currentId = u.id;
      }

      const plain = passwordMap ? (passwordMap[u.id] ?? passwordMap[oldId]) : undefined;
      if (plain != null && String(plain).length < 8) {
        throw new Error(`Password untuk "${u.id}" minimal 8 karakter.`);
      }
      const hash = plain ? await bcrypt.hash(String(plain), 10) : null;

      if (!row) {
        if (!hash) {
          throw new Error(
            `User "${u.id}" belum ada dan password-nya tidak diisi di credentials.local.json.`
          );
        }
        if (dryRun) {
          log(`[dry-run] Tambah user ${u.id} (${u.name}).`);
        } else {
          await conn.execute(
            `INSERT INTO users (id, name, email, wa, role, password_hash, active)
             VALUES (?, ?, ?, ?, ?, ?, 1)`,
            [u.id, u.name, u.email || null, u.wa || null, u.role, hash]
          );
        }
        created++;
        continue;
      }

      const newId = u.id;
      const changingId = currentId !== newId;
      if (changingId) {
        const conflict = await findUser(conn, newId);
        if (conflict) {
          throw new Error(
            `Tidak bisa memindahkan "${currentId}" ke "${newId}": ID tujuan sudah dipakai.`
          );
        }
      }

      if (dryRun) {
        log(`[dry-run] Update ${currentId}${changingId ? ` -> ${newId}` : ''} (${u.name})` +
          `${hash ? ' + password baru' : ''}.`);
      } else {
        await conn.execute(
          `UPDATE users
           SET id = ?, name = ?, email = ?, wa = ?, role = ?${hash ? ', password_hash = ?' : ''}
           WHERE id = ?`,
          hash
            ? [newId, u.name, u.email || null, u.wa || null, u.role, hash, currentId]
            : [newId, u.name, u.email || null, u.wa || null, u.role, currentId]
        );
      }

      if (changingId) renamed++;
      else updated++;
      if (hash) passwords++;
    }

    if (!dryRun) {
      await conn.commit();
      log(`Selesai: ${created} ditambah, ${updated} diperbarui, ${renamed} ID dipindah, ${passwords} password diganti.`);
    } else {
      log(`[dry-run] Rencana: ${created} ditambah, ${updated} diperbarui, ${renamed} ID dipindah, ${passwords} password diganti.`);
      log('[dry-run] Tidak ada perubahan yang disimpan.');
    }
  } catch (err) {
    if (!dryRun) await conn.rollback().catch(() => {});
    throw err;
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('[sync-users] Gagal:', err.message);
  process.exit(1);
});
