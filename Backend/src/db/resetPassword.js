/* Ganti password akun yang sudah ada di database.
   Jalankan: npm run db:password -- <username> <password-baru>
   Contoh : npm run db:password -- owner 'PasswordOwnerYangKuat!'

   Password juga bisa lewat env: NEW_PASSWORD='...' npm run db:password -- owner
*/
require('dotenv').config();
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

const [username, argPassword] = process.argv.slice(2);
const password = argPassword || process.env.NEW_PASSWORD;

if (!username || !password) {
  console.error('Pemakaian: npm run db:password -- <username> <password-baru>');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Password minimal 8 karakter.');
  process.exit(1);
}

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || ''
  });

  try {
    await conn.query('USE ??', [process.env.DB_NAME || 'presensi_kanti_kita']);
    const [rows] = await conn.execute('SELECT id FROM users WHERE id = ?', [username]);
    if (!rows.length) {
      console.error(`User "${username}" tidak ditemukan.`);
      process.exitCode = 1;
      return;
    }
    const hash = await bcrypt.hash(password, 10);
    await conn.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, username]);
    console.log(`[db] Password user "${username}" berhasil diganti.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('[db] Gagal mengganti password:', err.message);
  process.exit(1);
});
