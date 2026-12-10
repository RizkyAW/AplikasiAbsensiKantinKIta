# Presensi Kantin Kita

Sistem absensi digital karyawan (mobile-first) dengan dua peran: **karyawan** dan **owner**.
Nama aplikasi ini diambil dari mitra kami, **Kantin Kita**.

## Isi repositori

```
.
├── Frontend/            # Antarmuka (HTML, CSS, JS) — terhubung ke API
├── Backend/             # REST API Node.js + Express + MySQL + JWT + node-cron
│   └── test/            # Unit test + test integrasi API
├── docker/nginx/        # Konfigurasi nginx (proxy /api & /uploads)
├── scripts/backup.sh    # Backup database + foto otomatis
├── .github/workflows/   # CI: unit test, audit, smoke test Docker
├── docker-compose.yml      # MySQL + backend + frontend
├── docker-compose.prod.yml # Tambahan cloudflared (Cloudflare Tunnel, HTTPS via Cloudflare)
└── .env.example            # Contoh konfigurasi Docker Compose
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

**Tidak ada password default.** Isi `OWNER_SEED_PASSWORD` dan
`EMPLOYEE_SEED_PASSWORD` di `.env` (minimal 8 karakter) untuk instalasi baru.
Untuk password unik per user, isi `Backend/credentials.local.json` (gitignored)
dan jalankan sync (lihat bagian *Ganti password akun*). Tidak ada keterangan akun
demo di UI login.

Perintah yang berguna:

```bash
docker compose logs -f backend     # lihat log API + cron
docker compose restart backend
docker compose down                # stop container, VOLUME TETAP ada
docker compose down -v             # HATI-HATI: hapus semua data MySQL & foto
```

### Ganti password & data akun

Daftar akun ada di `Backend/src/db/seedUsers.js` (tanpa password). Password unik
per user disimpan di `Backend/credentials.local.json` yang sudah di-gitignore:

```bash
cd Backend
cp credentials.local.example.json credentials.local.json
# edit: { "owner": "...", "NIM": "...", ... } (minimal 8 karakter)
```

Terapkan ke database yang sudah berjalan (nama/email/WA/role + password, dan
pemetaan NIM lama → baru lewat `oldId`):

```bash
# dari dalam folder Backend, dengan akses ke MySQL
npm run db:sync-users -- --dry-run   # lihat rencana
npm run db:sync-users                # terapkan
```

Atau lewat Docker:

```bash
docker compose cp Backend/credentials.local.json backend:/app/credentials.local.json
docker compose exec backend npm run db:sync-users -- --dry-run
docker compose exec backend npm run db:sync-users
```

Opsional `-- --wipe-history` menghapus riwayat presensi user yang ada di daftar
seed (pakai sebelum NIM dummy dipakai orang baru). Mengganti ID memakai
`ON UPDATE CASCADE`, jadi riwayat presensi ikut pindah.

Ganti password satu akun saja tanpa file:

```bash
docker compose exec backend npm run db:password -- owner 'PasswordOwnerYangKuat!'
```

Password minimal 8 karakter dan tidak dicetak ke log. Kolom **Jabatan/position**
sudah dihapus; `db:setup` membersihkan kolom lama itu saat container start.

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
#    dan mengubah label tempat kerja lama "Kantin KIta"/"Kanti Kita" jadi "Kantin Kita".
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

## Deploy publik via Cloudflare Tunnel (server tanpa IP publik)

Pakai ini kalau server-nya numpang di tempat teman / di belakang Tailscale dan
**tidak punya IP publik**. HTTPS ditangani Cloudflare, jadi tidak perlu Caddy,
Let's Encrypt, atau buka port 80/443 di router. Tailscale tetap dipakai untuk
akses admin (SSH) ke server.

1. **Cloudflare → One Dashboard → Networks → Tunnels → Create a tunnel.**
   Pilih environment Docker, copy token yang diberikan, lalu simpan di `.env`:

   ```env
   CLOUDFLARE_TUNNEL_TOKEN=token-dari-dashboard
   BIND_HOST=127.0.0.1
   CORS_ORIGIN=https://presensi-kk.my.id
   OWNER_SEED_PASSWORD=password-owner-yang-kuat
   EMPLOYEE_SEED_PASSWORD=password-karyawan-yang-kuat
   ```

   `CORS_ORIGIN` **wajib** diisi. Kalau kosong di mode production, semua request
   dari browser ditolak 403 (cek `Backend/src/app.js`). Dua password seed juga
   wajib (min. 8 karakter) — tidak ada password default.

2. **Tambahkan Public Hostname** di tunnel yang sama:

   | Hostname | Service | URL |
   |---|---|---|
   | `presensi-kk.my.id` | HTTP | `http://frontend:80` |

   Tambahkan `www.presensi-kk.my.id` dengan URL yang sama kalau mau keduanya aktif.
   Cloudflare otomatis membuat record `CNAME → <id>.cfargotunnel.com` (proxied).
   Hapus record `A` lama yang mengarah ke IP, supaya tidak bentrok.

3. **Jalankan stack:**

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
   docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
   ```

4. **Cek:** buka `https://presensi-kk.my.id`, lalu:

   ```bash
   curl -s https://presensi-kk.my.id/api/health
   docker compose logs -f cloudflared
   ```

   Di dashboard, status tunnel harus **HEALTHY**.

5. **Cloudflare → SSL/TLS → Overview:** pakai mode **Full** (atau *Full (Strict)*
   kalau sudah pasang Origin CA certificate). Jangan pakai *Flexible* — rawan
   redirect loop. Aktifkan juga **Always Use HTTPS**.

`docker-compose.prod.yml` sekarang **hanya** berisi `cloudflared`. Caddy sudah
dihapus karena tidak dipakai — HTTPS ditangani Cloudflare di edge. Firewall server
tidak perlu membuka 80/443; cukup akses SSH lewat Tailscale.

### Pasang Docker di server teman (Arch Linux)

```bash
sudo pacman -Syu docker git
sudo systemctl enable --now docker
sudo usermod -aG docker $USER   # logout/login lagi supaya grup docker aktif
git clone https://github.com/RizkyAW/AplikasiAbsensiKantinKIta.git
cd AplikasiAbsensiKantinKIta
cp .env.example .env
# isi .env: password, JWT_SECRET, seed password, CORS_ORIGIN, token tunnel
```

Kalau mau bawa data lama dari XAMPP, lakukan langkah dump/import di atas
**sebelum** menjalankan backend (lihat bagian *Pindah data lama dari XAMPP ke Docker*).

## Keamanan

- `JWT_SECRET` **wajib** diisi minimal 16 karakter — aplikasi akan gagal start kalau kosong (tidak ada secret cadangan).
- CORS hanya mengizinkan origin yang terdaftar di `CORS_ORIGIN` (default Docker: `http://localhost:8080`). Origin lain ditolak 403.
- Login dibatasi **10 percobaan / 10 menit per IP** (`429` + header `Retry-After`). Di balik nginx, `TRUST_PROXY=true` dipakai supaya IP asli yang terhitung.
- Setiap request dengan JWT dicek ulang ke DB: akun nonaktif atau role yang berubah langsung ditolak, walau token masih berlaku.
- **Tidak ada password default.** Password akun dibaca dari `Backend/credentials.local.json` (gitignored) atau fallback `OWNER_SEED_PASSWORD` / `EMPLOYEE_SEED_PASSWORD`. Kalau akun baru perlu dibuat dan keduanya kosong, `db:setup` gagal dengan pesan jelas.
- Transport HTTPS dijamin oleh Cloudflare Tunnel; container hanya dengar di `127.0.0.1`.

### Ganti password akun yang sudah ada

Cara utama: isi `Backend/credentials.local.json`, lalu jalankan `db:sync-users`
(lihat bagian *Ganti password & data akun*). Untuk satu akun saja:

```bash
docker compose exec backend npm run db:password -- owner 'PasswordOwnerYangKuat!'
```

## Test & CI

```bash
cd Backend
npm test          # unit test + test API (test API otomatis di-skip)
TEST_OWNER_PASSWORD='password-owner' npm run test:api  # butuh server berjalan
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
