require('dotenv').config();
const app = require('./app');
const { testConnection } = require('./config/db');
const { startCron, stopCron } = require('./jobs/cron');
const { pool } = require('./config/db');

const PORT = Number(process.env.PORT) || 3000;

async function main() {
  try {
    await testConnection();
    console.log('[db] MySQL terhubung.');
  } catch (err) {
    console.error('[db] Gagal terhubung ke MySQL:', err.message);
    console.error('[db] Cek DB_HOST/DB_USER/DB_PASSWORD/DB_NAME di file .env');
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`[api] Presensi Kantin Kita jalan di http://localhost:${PORT}`);
    console.log(`[api] Health check: http://localhost:${PORT}/api/health`);
  });

  startCron();

  const shutdown = async (signal) => {
    console.log(`\n[server] ${signal} diterima, menutup koneksi...`);
    stopCron();
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
