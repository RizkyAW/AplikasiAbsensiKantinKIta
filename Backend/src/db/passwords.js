const fs = require('fs');
const path = require('path');

// File ini berisi password plaintext per user dan TIDAK boleh di-commit.
// Lokasi default: Backend/credentials.local.json
// Bisa dioverride lewat env CREDENTIALS_FILE.
const FILE = process.env.CREDENTIALS_FILE
  ? path.resolve(process.env.CREDENTIALS_FILE)
  : path.resolve(__dirname, '..', '..', 'credentials.local.json');

function readPasswordMap() {
  let raw;
  try {
    raw = fs.readFileSync(FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`File ${FILE} bukan JSON yang valid: ${err.message}`);
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`File ${FILE} harus berisi objek { "id": "password", ... }.`);
  }

  return data;
}

function assertPassword(userId, password) {
  if (!password || String(password).length < 8) {
    throw new Error(`Password untuk "${userId}" wajib diisi minimal 8 karakter.`);
  }
  return String(password);
}

// Ambil password dari credentials.local.json. Kalau tidak ada, pakai fallback
// env (mis. untuk CI) supaya instalasi baru tetap bisa berjalan.
function resolvePassword(user, map, fallback) {
  if (map && map[user.id] != null) return assertPassword(user.id, map[user.id]);
  if (fallback != null) return assertPassword(user.id, fallback);
  throw new Error(
    `Password untuk "${user.id}" belum diisi. Isi Backend/credentials.local.json ` +
    'atau set OWNER_SEED_PASSWORD / EMPLOYEE_SEED_PASSWORD.'
  );
}

module.exports = { FILE, readPasswordMap, resolvePassword };
