# Presensi Kanti Kita

Sistem absensi digital karyawan (mobile-first) dengan dua peran: **karyawan** dan **owner**.
Nama aplikasi ini diambil dari mitra kami, **Kanti Kita**.

## Isi repositori

```
.
├── Frontend/            # Antarmuka (HTML, CSS, JS) — terhubung ke API
├── Backend/             # REST API Node.js + Express + MySQL + JWT + node-cron
│   └── test/            # Unit test + test integrasi API
├── docker/              # Konfigurasi nginx untuk frontend
├── scripts/backup.sh    # Backup database + foto otomatis
├── .github/workflows/   # CI: unit test, audit, smoke test Docker
├── docker-compose.yml   # MySQL + backend + frontend dalam satu perintah
└── .env.example         # Contoh konfigurasi Docker Compose
```

## Jalankan dengan Docker Compose (disarankan)

Data MySQL dan foto clock in disimpan di **named volume**, jadi tidak ikut terhapus
saat container di-recreate.

```bash
cp .env.example .env       # kalau belum ada; isi MYSQL_ROOT_PASSWORD & JWT_SECRET
docker compose up -d --build
docker compose ps          # tunggu semua service Healthy
```

Akses:

| Layanan | Alamat |
|---|---|
| Aplikasi (frontend) | http://localhost:8080 |
| API | http://localhost:3000/api |
| Health check | http://localhost:3000/api/health |
| MySQL (host) | `127.0.0.1:3307`, user `root`, password dari `.env` |

Backend otomatis menjalankan `npm run db:setup` setiap kali container start
(tabel + akun awal dibuat memakai `INSERT IGNORE`, aman diulang).

Akun awal **untuk demo**: `owner / owner123` dan `25312002 / 12345678`.
Sebelum dipakai mitra, ganti `OWNER_SEED_PASSWORD` dan `EMPLOYEE_SEED_PASSWORD`
di `.env` lalu jalankan `docker compose up -d --build` pada database yang masih kosong
(`db:setup` memakai `INSERT IGNORE`, jadi password lama tidak akan ditimpa).
Field login juga tidak lagi diisi otomatis.

Perintah yang berguna:

```bash
docker compose logs -f backend     # lihat log API + cron
docker compose restart backend
docker compose down                # stop container, VOLUME TETAP ada
docker compose down -v             # HATI-HATI: hapus semua data MySQL & foto
```

### Pindah data lama dari XAMPP ke Docker

Nama database baru adalah `presensi_kanti_kita`. Untuk membawa akun + riwayat lama
dari database `presensi_io`:

```bash
# 1) Dump dari MySQL/XAMPP (port 3306). Tambah -p kalau root kamu ada password.
mysqldump -u root presensi_io > backup-presensi_io.sql
#    Jangan pakai flag --databases, supaya dump tidak memaksa nama DB lama.

# 2) Nyalakan MySQL container dulu, tunggu sampai Healthy.
docker compose up -d mysql
docker compose ps

# 3) Import ke database baru (SQL lewat stdin, tidak perlu password di-host).
docker compose exec -T mysql sh -c \
  'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" presensi_kanti_kita' < backup-presensi_io.sql

# 4) Baru nyalakan backend + frontend. db:setup akan menambah akun yang belum ada
#    dan mengubah label tempat kerja lama "Kantin KIta" jadi "Kanti Kita".
docker compose up -d --build
```

### Backup rutin

```bash
bash scripts/backup.sh
```

Hasilnya masuk ke folder `backups/<tanggal-jam>/` berisi `database.sql` dan
`uploads.tar.gz`. Folder `backups/` sudah masuk `.gitignore`.
Contoh jadwal harian pukul 23:00 lewat crontab:

```cron
0 23 * * * cd /path/Project\ RPL && bash scripts/backup.sh >> backups/cron.log 2>&1
```

Restore manual (sebelum import DB, matikan backend dulu):

```bash
# Database
docker compose exec -T mysql sh -c \
  'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" presensi_kanti_kita' < backups/<tanggal-jam>/database.sql

# Foto
docker run --rm \
  -v presensi-kanti-kita_uploads_data:/data \
  -v "$PWD/backups/<tanggal-jam>":/backup alpine \
  sh -c 'tar xzf /backup/uploads.tar.gz -C /data'
```

## Jalankan tanpa Docker (development lokal)

```bash
cd Backend
npm install
cp .env.example .env       # isi kredensial MySQL & JWT_SECRET
npm run db:setup           # tabel + akun awal
npm run dev                # http://localhost:3000
```

Detail endpoint dan aturan bisnis ada di [`Backend/README.md`](Backend/README.md).

Frontend bisa dibuka langsung lewat `Frontend/index.html` (memakai API
`http://localhost:3000/api`), atau di-serve lewat web server. Kalau backend ada di
alamat lain, set sebelum `script.js` dimuat:

```html
<script>window.PRESENSI_API = 'https://alamat-api-kamu/api';</script>
<script src="script.js"></script>
```

Saat frontend di-serve lewat nginx (Docker), API memakai path relatif `/api` dan
nginx meneruskannya ke container backend — jadi tidak perlu hardcode alamat.

## Keamanan

- `JWT_SECRET` **wajib** diisi minimal 16 karakter — aplikasi akan gagal start kalau kosong (tidak ada secret cadangan).
- CORS hanya mengizinkan origin yang terdaftar di `CORS_ORIGIN` (default Docker: `http://localhost:8080`). Origin lain ditolak 403.
- Login dibatasi **10 percobaan / 10 menit per IP** (`429` + header `Retry-After`). Di balik nginx, `TRUST_PROXY=true` dipakai supaya IP asli yang terhitung.
- Setiap request dengan JWT dicek ulang ke DB: akun nonaktif atau role yang berubah langsung ditolak, walau token masih berlaku.
- Password akun awal bisa diatur lewat `OWNER_SEED_PASSWORD` / `EMPLOYEE_SEED_PASSWORD`.

Untuk produksi, tetap tambahkan HTTPS/domain (misal lewat reverse proxy) — belum disiapkan di repo ini.

## Test & CI

```bash
cd Backend
npm test          # unit test + test API (test API otomatis di-skip)
npm run test:api  # test API, harus ada server yang berjalan
```

`.github/workflows/ci.yml` otomatis menjalankan unit test, `npm audit --omit=dev`,
dan smoke test Docker Compose (login, health, CORS, daftar karyawan) pada setiap push/PR.

## Fitur

- Login dengan bcrypt + JWT, role owner/karyawan
- Clock in dengan foto, clock out, riwayat per bulan
- Dasbor harian & rekap bulanan owner, ekspor CSV
- CRUD karyawan + nonaktifkan (riwayat tetap tersimpan)
- Cron otomatis menandai "tidak hadir" pukul 18:00 WIB (plus catch-up 00:10)
- MySQL + uploads tersimpan di Docker volume, health check, auto-restart
- CORS whitelist, rate limit login, dan validasi akun per request
- Unit test + test integrasi API + CI GitHub Actions
- Backup database & foto otomatis lewat `scripts/backup.sh`
- Loading & error state di seluruh layar frontend
