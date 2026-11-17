# Presensi.io

Sistem absensi digital karyawan (mobile-first) dengan dua peran: **karyawan** dan **owner**.

## Isi repositori

```
.
├── Frontend/   # Antarmuka (HTML, CSS, JS) — sudah terhubung ke API
└── Backend/    # REST API Node.js + Express + MySQL + JWT + node-cron
```

## Jalankan

1. Nyalakan Apache/MySQL lewat XAMPP.
2. Lihat panduan lengkap dan daftar endpoint di [`Backend/README.md`](Backend/README.md).
3. Singkatnya:

```bash
cd Backend
npm install
cp .env.example .env       # isi kredensial MySQL & JWT_SECRET
npm run db:setup           # tabel + akun awal
npm run dev                # http://localhost:3000
```

Akun awal: `owner / owner123` dan `25312002 / 12345678`.

Frontend bisa dibuka langsung lewat `Frontend/index.html` (atau di-serve Apache). Kalau backend bukan di `localhost:3000`, set sebelum script dimuat:

```html
<script>window.PRESENSI_API = 'https://alamat-api-kamu/api';</script>
<script src="script.js"></script>
```

## Fitur

- Login dengan bcrypt + JWT, role owner/karyawan
- Clock in dengan foto, clock out, riwayat per bulan
- Dasbor harian & rekap bulanan owner, ekspor CSV
- CRUD karyawan + nonaktifkan (riwayat tetap tersimpan)
- Cron otomatis menandai "tidak hadir" pukul 18:00 WIB (plus catch-up 00:10)
- Loading & error state di seluruh layar frontend
