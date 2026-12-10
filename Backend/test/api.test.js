const test = require('node:test');
const assert = require('node:assert/strict');

const API = (process.env.TEST_API || 'http://localhost:3000/api').replace(/\/$/, '');
const enabled = process.env.RUN_API_TESTS === 'true';
const username = process.env.TEST_OWNER_USERNAME || 'owner';
const password = process.env.TEST_OWNER_PASSWORD;
if (enabled && !password) {
  throw new Error('TEST_OWNER_PASSWORD wajib diisi saat RUN_API_TESTS=true.');
}

test('integrasi API (butuh server + DB berjalan)', { skip: !enabled && 'set RUN_API_TESTS=true' }, async (t) => {
  await t.test('health check', async () => {
    const res = await fetch(`${API}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
  });

  await t.test('login owner mengembalikan JWT', async () => {
    const res = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.user.role, 'owner');
    assert.equal(body.data.user.workplace, 'Kantin Kita');
    assert.ok(body.data.token);
  });

  await t.test('endpoint terlindungi menolak request tanpa token', async () => {
    const res = await fetch(`${API}/auth/me`);
    assert.equal(res.status, 401);
  });

  await t.test('origin yang tidak diizinkan ditolak', async () => {
    const res = await fetch(`${API}/health`, { headers: { Origin: 'https://domain-jahat.example' } });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.error.code, 'CORS_DENIED');
  });

  await t.test('daftar karyawan bisa diambil dengan token', async () => {
    const login = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const { data } = await login.json();
    const res = await fetch(`${API}/employees`, {
      headers: { Authorization: `Bearer ${data.token}` }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.data.employees));
    assert.ok(body.data.employees.length > 0);
  });
});
