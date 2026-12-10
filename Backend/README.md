# Presensi Kantin Kita — Backend API

Backend untuk aplikasi presensi karyawan: **Node.js + Express + MySQL**, login dengan **bcrypt + JWT**, clock in/out dengan foto, rekap owner, CRUD karyawan, dan **cron** untuk menandai "tidak hadir".

API ini sengaja dibuat mengikuti model data yang sudah ada di `Frontend/script.js` (status `ok`/`late`/`absent`/`wait`, NIP seperti `25312002`, jam `HH:mm`, foto dari kamera).

> Menjalankan seluruh aplikasi (MySQL + backend + frontend) lewat Docker Compose:
> lihat [`README.md`](../README.md) di folder root. File `.env` di sini dipakai untuk
> development lokal dengan MySQL/XAMPP; di dalam container variabelnya diset oleh
> `docker-compose.yml`.

---

## 1. Struktur folder

```
Backend/
├── src/
│   ├── app.js                  # setup Express, CORS, static /uploads, error handler
│   ├── server.js               # start server + koneksi DB + cron
│   ├── config/db.js            # MySQL pool
│   ├── controllers/            # logika tiap endpoint
│   │   ├── auth.controller.js
│   │   ├── presensi.controller.js
│   │   ├── owner.controller.js
│   │   └── employee.controller.js
│   ├── db/
│   │   ├── schema.sql          # tabel users + presensi
│   │   ├── seedUsers.js        # daftar akun awal (tanpa password)
│   │   ├── passwords.js        # baca credentials.local.json
│   │   ├── setup.js            # pembuat DB + data awal
│   │   ├── syncUsers.js        # sinkron akun + ganti NIM/password
│   │   └── resetPassword.js    # ganti password satu akun
│   ├── jobs/cron.js            # B8: tandai tidak hadir otomatis
│   ├── middleware/
│   │   ├── auth.js             # verifikasi JWT + role owner
│   │   └── error.js
│   ├── routes/
│   └── utils/                  # waktu WIB, error, foto, rate limit
├── test/                       # unit test + test integrasi API
├── uploads/                    # foto clock in (jangan di-commit)
├── .env.example
└── package.json
```

---

## 2. Cara jalanin (B1–B2)

```bash
cd Backend
npm install
cp .env.example .env        # Linux/Mac
# Windows: copy .env.example .env
```

Edit `.env`, terutama:

```env
DB_USER=root
DB_PASSWORD=password_mysql_kamu
DB_NAME=presensi_kanti_kita
JWT_SECRET=ganti-dengan-kunci-acak-panjang
```

Lalu buat tabel + akun awal:

```bash
npm run db:setup
```

Opsional — isi riwayat 3 bulan supaya dasbor/rekap langsung ada isinya:

```bash
npm run db:demo
```

Jalankan server:

```bash
npm run dev     # dengan nodemon (auto-reload)
# atau
npm start
```

Cek: `http://localhost:3000/api/health` → harus balas `"Server dan database OK."`

### Akun awal & password per user

Daftar akun diatur di `src/db/seedUsers.js`. **Password tidak disimpan di git** —
salin template lalu isi password tiap user:

```bash
cp credentials.local.example.json credentials.local.json
# edit credentials.local.json: { "owner": "...", "NIM": "...", ... }
```

`credentials.local.json` sudah masuk `.gitignore`, jadi tidak akan ter-commit.

- **Instalasi baru:** `npm run db:setup` membuat akun memakai password dari file itu.
- **Database yang sudah berjalan:** `npm run db:sync-users` memperbarui nama/email/WA/
  role dan mengganti password. Untuk mengganti NIM, isi `oldId` (NIM lama) dan `id`
  (NIM baru) di `seedUsers.js`; riwayat presensi ikut pindah karena FK
  `ON UPDATE CASCADE`.
- `npm run db:sync-users -- --dry-run` melihat rencana tanpa mengubah data.
- `npm run db:sync-users -- --wipe-history` menghapus riwayat presensi user yang ada
  di daftar seed (berguna sebelum NIM lama dipakai orang baru).
- Kalau `credentials.local.json` tidak ada, seed memakai fallback
  `OWNER_SEED_PASSWORD` / `EMPLOYEE_SEED_PASSWORD` di `.env` (mis. untuk CI).

Ganti password satu akun saja tanpa file:

```bash
npm run db:password -- owner 'PasswordBaruYangKuat!'
```

Di server yang berjalan lewat Docker, salin file lalu jalankan di container:

```bash
docker compose cp Backend/credentials.local.json backend:/app/credentials.local.json
docker compose exec backend npm run db:sync-users
```

Field **Jabatan/position** sudah dihapus dari aplikasi. `db:setup` otomatis
menghapus kolom lama `position` di database yang masih memilikinya.

**Catatan XAMPP:** bawaan XAMPP adalah `DB_USER=root`, `DB_PASSWORD=` (kosong), port `3306`. Itu nilai yang sudah dipakai di `.env` mesin ini. Kalau MySQL kamu pakai password, edit `DB_PASSWORD` lalu jalankan ulang `npm run db:setup`.

Nama database sekarang `presensi_kanti_kita`. Kalau kamu masih punya data lama di
`presensi_io`, ikuti langkah dump/import di [`README.md`](../README.md#pindah-data-lama-dari-xampp-ke-docker). Saat `db:setup` dijalankan, label tempat kerja lama
`Kantin KIta`/`Kanti Kita` otomatis diperbarui jadi `Kantin Kita`.

### Test

```bash
npm test          # unit test; test API otomatis di-skip
npm run test:api  # butuh server berjalan; TEST_API bisa di-set ke alamat lain
```

Keamanan: `JWT_SECRET` wajib diisi, CORS mengikuti `CORS_ORIGIN`, login dibatasi
10 percobaan/10 menit per IP, dan tiap request JWT diverifikasi ulang ke DB.

---

## 3. Daftar API

Semua response berbentuk:

```json
{ "success": true, "message": "...", "data": { } }
```

Kalau error:

```json
{ "success": false, "error": { "code": "BAD_REQUEST", "message": "..." } }
```

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/api/health` | publik | Cek server + DB |
| POST | `/api/auth/login` | publik | Login → JWT |
| GET | `/api/auth/me` | token | Ambil profil dari token |
| PATCH | `/api/auth/me` | token | Simpan perubahan profil sendiri |
| POST | `/api/auth/logout` | token | Konfirmasi logout (token dihapus di klien) |
| POST | `/api/presensi/clock-in` | karyawan | Clock in + foto |
| POST | `/api/presensi/clock-out` | karyawan | Clock out |
| GET | `/api/presensi/today` | karyawan | Presensi hari ini |
| GET | `/api/presensi/history?month=2026-11` | karyawan | Riwayat + statistik |
| GET | `/api/owner/dashboard?date=2026-11-17` | owner | Dasbor harian |
| GET | `/api/owner/recap?month=2026-11` | owner | Rekap bulanan |
| GET | `/api/owner/recap/export?month=2026-11` | owner | Unduh CSV |
| GET | `/api/owner/employees/:id?month=2026-11` | owner | Detail + riwayat karyawan |
| GET | `/api/employees?includeInactive=true` | owner | Daftar karyawan |
| POST | `/api/employees` | owner | Tambah karyawan |
| GET | `/api/employees/:id` | owner | Detail karyawan |
| PUT | `/api/employees/:id` | owner | Edit (password opsional) |
| PATCH | `/api/employees/:id/active` | owner | Aktifkan / nonaktifkan |
| DELETE | `/api/employees/:id` | owner | Nonaktifkan (soft delete) |

**Header untuk semua endpoint yang butuh login:**

```
Authorization: Bearer <token dari /api/auth/login>
```

### Contoh login

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"owner","password":"PASSWORD_DARI_ENV"}'
```

### Contoh clock in (JSON + foto base64 dari `<canvas>`)

```js
await fetch('http://localhost:3000/api/presensi/clock-in', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  },
  body: JSON.stringify({ photo: state.photo }) // state.photo = canvas.toDataURL('image/jpeg', .85)
});
```

Bisa juga multipart: `FormData` dengan field `photo` berisi file gambar (JPG/PNG/WEBP, maksimal 5 MB).

Foto tersimpan di `Backend/uploads/` dan bisa diakses di `http://localhost:3000/uploads/nama-file.jpg` (field `photoUrl` dari response).

---

## 4. Aturan bisnis yang dipakai

- **Jam masuk valid** mulai `08:00` WIB (`OPEN_FROM_MINUTES=480`). Sebelum itu ditolak.
- **Tepat waktu** kalau masuk `08:00–10:00`; **terlambat** kalau lewat `10:00` (`LATE_AFTER_MINUTES=600`).
- Semua perhitungan tanggal/jam memakai **Asia/Jakarta**, jadi aman walau server berada di UTC.
- Satu karyawan hanya punya **satu baris per tanggal** (`UNIQUE(user_id, date)`).
- `wait` (belum hadir) bukan baris di DB — dihitung saat response untuk tanggal hari ini / masa depan.
- Jam 18:00 WIB, cron mengisi baris `absent` untuk karyawan aktif yang belum clock in. Kalau mereka clock in setelahnya, baris `absent` itu ditimpa dengan data asli.
- Jam 00:10 ada cron catch-up untuk kemarin (jaga-jaga kalau server mati jam 18:00).
- `DELETE /api/employees/:id` **tidak menghapus data**, hanya `active = 0` supaya riwayat presensi tetap ada (sama seperti perilaku tombol "Nonaktifkan" di frontend).
- Karyawan nonaktif tidak bisa login, tidak muncul di dasbor/rekap/ekspor.

Menonaktifkan cron saat development: tambahkan `DISABLE_CRON=true` di `.env`.

---

## 5. B7: frontend sudah tersambung

`Frontend/script.js` sudah memakai API ini — semua data dummy (`USERS`, `STAFF`, `LOG`, `PHOTOS`) sudah dihapus.

- token JWT disimpan di `localStorage` (`presensi_token`) dan dikirim sebagai `Authorization: Bearer ...`;
- saat halaman dibuka, token diverifikasi lewat `GET /api/auth/me` (auto-logout kalau tidak valid);
- clock in mengirim `photo` berupa data URL dari `<canvas>` (field JSON `photo`), foto ditampilkan dari `photoUrl` server;
- semua layar (dasbor, rekap, detail karyawan, kelola, riwayat) mengambil data dari endpoint di atas;
- ekspor CSV mengunduh blob dengan header token;
- ada overlay loading dan banner error + tombol "Coba lagi" di semua request.

Kalau backend tidak berada di `http://localhost:3000`, tambahkan sebelum `script.js` di `Frontend/index.html`:

```html
<script>window.PRESENSI_API = 'https://alamat-api-kamu/api';</script>
```

Frontend dan backend bisa dijalankan di origin berbeda — CORS sudah diaktifkan di backend.

---

## 6. Catatan Git (B0)

Identitas Git **boleh nanti**, yang penting sebelum `git commit` pertama:

```bash
git config --global user.name "Nama Kamu"
git config --global user.email "email@kamu.com"
```

Inisialisasi & hubungkan ke repositori kelompok (dari folder `Project RPL`):

```bash
git init
git remote add origin https://github.com/<org>/<nama-repo>.git
git add .
git commit -m "Initial commit: frontend + backend presensi"
git branch -M main
git push -u origin main
```

File `.env` dan `uploads/` sudah masuk `.gitignore` — jangan pernah di-commit.
