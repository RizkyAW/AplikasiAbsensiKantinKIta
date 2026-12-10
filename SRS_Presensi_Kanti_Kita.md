# Software Requirements Specification (SRS)

## Sistem Informasi Absensi Pegawai Berbasis Web "Kantin Kita" — Kantin Kita

| Identitas Dokumen | Keterangan |
|---|---|
| **Nama sistem** | Kantin Kita (Sistem Informasi Absensi Pegawai) |
| **Mitra** | Kantin Kita — Sentul Tower Apartment |
| **Versi dokumen** | 1.0 |
| **Tanggal** | 30 November 2026 |
| **Status** | Final — menggambarkan sistem yang telah diimplementasikan (*as-built*) |
| **Standar** | IEEE 830 (dimodifikasi sesuai kebutuhan mitra) |
| **Bahasa** | Bahasa Indonesia |

> **Catatan pembaca:** Dokumen ini disusun berdasarkan sistem yang **sudah jadi** di repositori proyek. Beberapa butir dalam template panduan (QR code, GPS, role HRD/Admin/Pimpinan, modul jadwal shift, radius ≤ 50 meter) **tidak diimplementasikan**. Penjelasan dan alasannya ada di **Lampiran A**.

---

## Daftar Isi

1. [Introduction](#1-introduction)
2. [Overall Description](#2-overall-description)
3. [Specific Requirements](#3-specific-requirements)
4. [External Interface Requirements](#4-external-interface-requirements)
5. [System Models](#5-system-models)
6. [Acceptance Criteria](#6-acceptance-criteria)
7. [Lampiran A — Catatan Penyesuaian Template](#lampiran-a--catatan-penyesuaian-template)
8. [Lampiran B — Traceability Matrix](#lampiran-b--traceability-matrix)

---

## 1. Introduction

### 1.1 Purpose

Dokumen ini menjelaskan kebutuhan **fungsional** dan **nonfungsional** dari Sistem Informasi Absensi Pegawai Berbasis Web yang dikembangkan untuk mitra **Kantin Kita**. Sistem ini menggantikan pencatatan absensi manual menggunakan formulir kertas dan rekapitulasi spreadsheet (Excel).

Dokumen ini berfungsi sebagai:

- acuan pengembangan dan pemeliharaan sistem;
- dasar pengujian penerimaan (*acceptance testing*) oleh mitra;
- dokumentasi kesesuaian antara studi kasus, desain, dan implementasi akhir.

Dokumen ini **tidak** merencanakan fitur baru. Seluruh kebutuhan yang tertulis sudah tersedia pada kode program saat dokumen ini dibuat.

### 1.2 Scope

**Termasuk dalam ruang lingkup (*in scope*):**

- Aplikasi web responsif (*mobile-first*) yang diakses melalui browser smartphone maupun komputer.
- Autentikasi dengan dua peran: **Karyawan** dan **Owner**.
- Clock-in dengan foto dari kamera perangkat dan clock-out.
- Penentuan status kehadiran: **Tepat waktu**, **Terlambat**, **Tidak hadir**, dan **Belum hadir**.
- Validasi waktu absolut di server menggunakan zona waktu **Asia/Jakarta (WIB)**.
- Penandaan otomatis "Tidak hadir" melalui *cron job* pukul 18:00 WIB dan *catch-up* 00:10 WIB.
- Riwayat kehadiran per karyawan dan rekapitulasi bulanan untuk Owner.
- Ekspor rekap ke format **CSV**.
- Pengelolaan data karyawan (tambah, edit, aktif/nonaktif, *soft delete*).
- Penyimpanan data di MySQL dan foto Clock-in pada Docker volume.
- Deploy menggunakan Docker Compose dan HTTPS melalui **Cloudflare Tunnel**.
- Backup database dan foto, pengujian otomatis, serta CI.

**Tidak termasuk dalam ruang lingkup (*out of scope*):**

- Absensi berbasis **QR code** atau **GPS/geofencing**.
- Validasi radius lokasi absen (misalnya ≤ 50 meter).
- Modul **penjadwalan shift** atau algoritma *priority-based greedy load balancing*.
- Peran **HRD/Admin** dan **Pimpinan** sebagai aktor terpisah; fungsinya digabung ke dalam peran **Owner**.
- Aplikasi **native** Android/iOS; sistem hanya berupa aplikasi web.
- Antrean absensi offline dan sinkronisasi otomatis saat koneksi kembali (tersedia penanganan error dengan tombol "Coba lagi", bukan *offline queue*).

### 1.3 Definitions, Acronyms, and Abbreviations

| Istilah | Definisi |
|---|---|
| **Kantin Kita** | Nama aplikasi absensi yang dikembangkan. |
| **Kantin Kita** | Nama mitra UMKM pengguna sistem. |
| **Karyawan** | Pengguna dengan role `karyawan`; melakukan clock-in/out dan melihat riwayat pribadi. |
| **Owner** | Pengguna dengan role `owner`; memantau dasbor, rekap, foto, dan mengelola karyawan. |
| **NIP / ID Pegawai** | Identifier unik karyawan, disimpan sebagai `users.id` (contoh: `25312002`). |
| **Clock-in** | Proses pencatatan jam masuk kerja beserta foto bukti kehadiran. |
| **Clock-out** | Proses pencatatan jam pulang kerja. |
| **WIB** | *Western Indonesia Time*, zona waktu `Asia/Jakarta`, digunakan untuk seluruh perhitungan tanggal dan jam. |
| **JWT** | *JSON Web Token*, token otentikasi berbentuk `Bearer <token>` yang dikirim pada header `Authorization`. |
| **bcrypt** | Algoritma hashing password yang digunakan sebelum password disimpan ke database. |
| **`photo_url`** | Path/URL foto bukti clock-in yang tersimpan di server. |
| **Status `ok`/`late`/`absent`/`wait`** | Status internal; ditampilkan sebagai Tepat waktu / Terlambat / Tidak hadir / Belum hadir. |
| **`wait`** | Status turunan yang dihitung saat response, bukan baris tersimpan di database. |
| **Cron** | Penjadwal tugas otomatis (`node-cron`) untuk menandai ketidakhadiran. |
| **Catch-up** | Kron tambahan pukul 00:10 WIB untuk mengantisipasi server mati saat cron utama. |
| **CSV** | *Comma-Separated Values*, format ekspor rekap kehadiran. |
| **CORS** | *Cross-Origin Resource Sharing*; pembatasan origin yang boleh memanggil API. |
| **Docker volume** | Penyimpanan persisten `mysql_data` dan `uploads_data` yang tidak hilang saat container di-recreate. |
| **Cloudflare Tunnel** | Layanan tunnel yang memberikan HTTPS tanpa membuka port 80/443 di server. |
| **SRS** | *Software Requirements Specification*. |
| **IEEE 830** | Standar penyusunan spesifikasi kebutuhan perangkat lunak. |

### 1.4 References

1. Studi Kasus 2 — Sistem Informasi Absensi Pegawai Berbasis Web/Mobile pada Kantin Kita (dokumen tugas).
2. `README.md` — dokumentasi instalasi, deploy, keamanan, dan daftar fitur sistem.
3. `Backend/README.md` — dokumentasi endpoint API, aturan bisnis, dan integrasi frontend.
4. `Backend/src/db/schema.sql` — struktur tabel `users` dan `presensi`.
5. `Backend/src/utils/time.js` — aturan waktu WIB dan penentuan status.
6. `Frontend/script.js` — layar, alur kamera, dan konsumsi API.
7. `docker-compose.yml`, `docker-compose.prod.yml`, `scripts/backup.sh` — arsitektur deploy dan backup.
8. IEEE Std 830-1998, *IEEE Recommended Practice for Software Requirements Specifications*.
9. Sommerville, I. — *Software Engineering*, bab mengenai *requirements engineering* dan SRS.

---

## 2. Overall Description

### 2.1 Product Perspective

Kantin Kita adalah sistem **web responsif** yang terdiri dari tiga lapis:

1. **Client (browser)** — antarmuka untuk Karyawan dan Owner. Built dengan HTML, CSS, dan JavaScript murni. Token JWT disimpan di `localStorage`.
2. **Backend API** — Node.js + Express, MySQL, JWT, dan `node-cron`. Semua perhitungan waktu dilakukan di server agar tidak bergantung pada jam perangkat pengguna.
3. **Infrastruktur** — nginx sebagai static server sekaligus proxy `/api` dan `/uploads`; MySQL 8.0; Docker volume; `cloudflared` untuk HTTPS di produksi.

```mermaid
flowchart LR
    K((Karyawan)) -->|browser| F[Frontend responsif]
    O((Owner)) -->|browser| F
    F -->|HTTPS / REST + JWT| N[nginx]
    N --> B[Backend Express]
    B --> D[(MySQL 8.0)]
    B --> U[(Uploads / foto)]
    B --> C[node-cron]
    T[Cloudflare Tunnel] --> N
```

Sistem bersifat **terpusat**: satu database MySQL menjadi sumber kebenaran tunggal. Frontend tidak menyimpan data absensi secara permanen; hanya token sesi yang disimpan di sisi klien.

### 2.2 Product Functions

| No | Fungsi |
|---|---|
| F1 | Login Karyawan dan Owner dengan username, password, dan penerbitan JWT. |
| F2 | Ambil dan perbarui profil pengguna; logout. |
| F3 | Clock-in dengan foto kamera perangkat atau unggah berkas gambar. |
| F4 | Validasi jam masuk: ditolak sebelum 08:00 WIB; Tepat waktu 08:00–10:00; Terlambat setelah 10:00. |
| F5 | Clock-out dengan pemeriksaan urutan dan pencegahan duplikasi. |
| F6 | Melihat presensi hari ini dan riwayat per bulan beserta statistik. |
| F7 | Menampilkan dan memperbesar foto bukti kehadiran. |
| F8 | Menandai otomatis "Tidak hadir" pukul 18:00 WIB dengan cron *catch-up* 00:10. |
| F9 | Dasbor harian Owner: jumlah hadir/total, filter status, navigasi tanggal. |
| F10 | Rekap bulanan Owner: tingkat kehadiran, total per status, dan per karyawan. |
| F11 | Ekspor rekap bulanan ke CSV. |
| F12 | Detail karyawan: total jam kerja, rata-rata jam masuk, statistik, dan riwayat berfoto. |
| F13 | Mengelola data karyawan: tambah, ubah, aktif/nonaktifkan, dan *soft delete*. |
| F14 | Pemantauan kesehatan sistem, penanganan error, backup, dan pengujian otomatis. |

### 2.3 User Characteristics

| Aktor | Karakteristik | Kebutuhan utama |
|---|---|---|
| **Karyawan** | Terbiasa menggunakan smartphone; mungkin kurang teknis; sering bekerja di area dapur dengan sinyal terbatas. | Tombol absensi yang besar dan jelas, foto cepat, riwayat pribadi yang mudah dipahami. |
| **Owner** | Fokus pada hasil, tidak melakukan input data teknis; membaca ringkasan kehadiran dan keterlambatan. | Dasbor terpusat, rekap bulanan, foto bukti, ekspor CSV, dan kelola karyawan. |

Catatan: tidak ada aktor **Admin/HRD/Pimpinan** terpisah. Seluruh fungsi administratif dan pelaporan berada pada **Owner**. Administrator teknis (DevOps) bukan aktor bisnis sistem.

### 2.4 Constraints

1. Kamera hanya dapat diakses browser melalui HTTPS atau `localhost` (`getUserMedia`).
2. Seluruh waktu harus dihitung dalam zona **Asia/Jakarta**, walau server berada di UTC.
3. Satu karyawan hanya boleh memiliki **satu baris presensi per tanggal** (`UNIQUE(user_id, date)`).
4. Clock-in minimum pukul 08:00 WIB dan dianggap terlambat setelah 10:00 WIB, dapat diubah lewat variabel lingkungan.
5. Ukuran foto maksimal **5 MB** dengan format JPG, PNG, atau WEBP.
6. `JWT_SECRET` wajib diisi minimal 16 karakter; aplikasi gagal start jika kosong.
7. Tidak ada password default; `OWNER_SEED_PASSWORD` dan `EMPLOYEE_SEED_PASSWORD` wajib minimal 8 karakter.
8. Di produksi, `CORS_ORIGIN` wajib diisi; jika kosong, request browser ditolak 403.
9. Container produksi diikat ke `127.0.0.1`; HTTPS ditangani Cloudflare Tunnel, port 80/443 tidak dibuka.
10. Data dan foto disimpan pada Docker volume, bukan pada direktori yang ikut terhapus saat `docker compose down`.
11. Sistem tidak memiliki data lokasi/GPS, sehingga tidak dapat memvalidasi absensi berbasis radius.
12. Koneksi internet diperlukan saat absensi; bila gagal, pengguna mendapat pesan error dan tombol "Coba lagi".

### 2.5 Assumptions and Dependencies

1. Setiap karyawan memiliki akun aktif dengan NIP sebagai username.
2. Perangkat karyawan memiliki browser modern dan kamera; jika kamera tidak tersedia, tersedia fallback unggah gambar.
3. Backend dan frontend diakses melalui origin yang terdaftar di `CORS_ORIGIN`.
4. MySQL 8.0 tersedia dan sehat sebelum backend menerima request (`depends_on: service_healthy`).
5. Deploy produksi menggunakan akun Cloudflare dengan tunnel aktif dan hostname yang sudah dipetakan ke `frontend:80`.
6. Jam operasional dan batas keterlambatan dapat berubah; keduanya dikonfigurasi melalui environment variable tanpa mengubah kode.
7. Owner melakukan backup berkala dengan `scripts/backup.sh` yang dijadwalkan melalui crontab.

---

## 3. Specific Requirements

### 3.1 Functional Requirements

#### 3.1.1 Autentikasi dan Profil

| Kode | Kebutuhan Fungsional | Deskripsi |
|---|---|---|
| FR1 | Login pengguna | Sistem menyediakan `POST /api/auth/login` untuk Karyawan dan Owner. Password diverifikasi dengan bcrypt; sistem mengembalikan JWT bertanda `Bearer` beserta data pengguna. Username yang tidak ditemukan, password salah, atau akun nonaktif ditolak. |
| FR2 | Ambil profil dari token | Sistem menyediakan `GET /api/auth/me`. Frontend memanggil endpoint ini saat halaman dibuka; bila token tidak valid, sesi dibersihkan dan pengguna diarahkan ke login. |
| FR3 | Perbarui profil sendiri | Sistem menyediakan `PATCH /api/auth/me` agar pengguna mengubah data profilnya sendiri tanpa mengubah role. |
| FR4 | Logout | Sistem menyediakan `POST /api/auth/logout`. Token dihapus dari `localStorage` pada klien. |

#### 3.1.2 Presensi Karyawan

| Kode | Kebutuhan Fungsional | Deskripsi |
|---|---|---|
| FR5 | Clock-in dengan validasi waktu server | Sistem menyediakan `POST /api/presensi/clock-in`. Waktu diambil dari server dalam WIB. Sebelum `OPEN_FROM_MINUTES` (default 480 = 08:00) ditolak dengan pesan "Presensi masuk dibuka mulai 08:00 WIB". Antara 08:00 dan `LATE_AFTER_MINUTES` (default 600 = 10:00) berstatus `ok`; setelahnya berstatus `late`. Jam disimpan dalam format `HH:mm:ss`. |
| FR6 | Pencegahan duplikasi presensi | Sistem menjamin satu baris per `user_id` dan `date` melalui constraint `UNIQUE`. Clock-in kedua pada hari yang sama ditolak (409). Jika baris `absent` dari cron sudah ada, baris tersebut ditimpa dengan data clock-in asli. |
| FR7 | Foto bukti clock-in | Sistem menerima foto sebagai *data URL* dari `<canvas>` (field JSON `photo`) atau `FormData` multipart (field `photo`). Format yang diterima: JPG/PNG/WEBP, maksimal `MAX_PHOTO_MB` (default 5 MB). Foto disimpan di `uploads/` dan `photo_url` dikembalikan dalam response. Frontend memakai `getUserMedia` dengan kamera depan dan menyediakan fallback unggah berkas. |
| FR8 | Clock-out | Sistem menyediakan `POST /api/presensi/clock-out`. Request ditolak bila belum clock-in (400) atau clock-out sudah dilakukan (409). Jam pulang disimpan dalam WIB. |
| FR9 | Presensi hari ini | Sistem menyediakan `GET /api/presensi/today`. Bila belum ada baris, sistem mengembalikan status `wait` ("Belum hadir") beserta tanggal WIB. |
| FR10 | Riwayat dan statistik bulanan | Sistem menyediakan `GET /api/presensi/history?month=YYYY-MM`. Sistem mengembalikan daftar presensi terurut terbaru beserta jumlah `ok`, `late`, dan `absent`. Bulan di luar format `YYYY-MM` jatuh ke bulan berjalan. |
| FR11 | Melihat foto bukti | Sistem menampilkan thumbnail foto pada riwayat Karyawan dan detail karyawan Owner, serta membuka tampilan perbesar (*lightbox*) saat thumbnail diketuk. |

#### 3.1.3 Dasbor dan Rekap Owner

| Kode | Kebutuhan Fungsional | Deskripsi |
|---|---|---|
| FR12 | Dasbor harian Owner | Sistem menyediakan `GET /api/owner/dashboard?date=YYYY-MM-DD`. Response memuat `total`, `counts` (`ok`, `late`, `absent`, `wait`), dan daftar karyawan beserta jam masuk/pulang dan status. Frontend menyediakan filter status dan navigasi tanggal. |
| FR13 | Rekap bulanan Owner | Sistem menyediakan `GET /api/owner/recap?month=YYYY-MM`. Response memuat tingkat kehadiran (`rate`), jumlah data tercatat, jumlah karyawan aktif, total per status, dan ringkasan per karyawan. Karyawan nonaktif tidak dihitung. |
| FR14 | Ekspor CSV | Sistem menyediakan `GET /api/owner/recap/export?month=YYYY-MM`. Frontend mengunduh file CSV menggunakan blob dengan header `Authorization`. Isi CSV mengikuti rekap bulan yang dipilih. |
| FR15 | Detail karyawan untuk Owner | Sistem menyediakan `GET /api/owner/employees/:id?month=YYYY-MM`. Response memuat profil, status aktif, statistik bulanan, total jam kerja, rata-rata jam masuk, dan riwayat beserta `photo_url`. |

#### 3.1.4 Pengelolaan Karyawan

| Kode | Kebutuhan Fungsional | Deskripsi |
|---|---|---|
| FR16 | Daftar karyawan | Sistem menyediakan `GET /api/employees?includeInactive=true` untuk Owner. Data meliputi ID, nama, jabatan, email, WhatsApp, tempat kerja, role, dan status aktif. |
| FR17 | Tambah karyawan | Sistem menyediakan `POST /api/employees` untuk membuat akun karyawan baru dengan password yang di-hash bcrypt. ID/NIP harus unik. |
| FR18 | Ubah karyawan | Sistem menyediakan `PUT /api/employees/:id`. Owner dapat mengubah profil dan optionally password. |
| FR19 | Aktifkan/nonaktifkan karyawan | Sistem menyediakan `PATCH /api/employees/:id/active`. Karyawan nonaktif tidak dapat login, tidak muncul pada dasbor, rekap, maupun ekspor CSV. |
| FR20 | *Soft delete* karyawan | Sistem menyediakan `DELETE /api/employees/:id` yang hanya menetapkan `active = 0`. Data dan riwayat presensi tidak dihapus. |

#### 3.1.5 Sistem, Keamanan, dan Pemeliharaan

| Kode | Kebutuhan Fungsional | Deskripsi |
|---|---|---|
| FR21 | Penandaan tidak hadir otomatis | `node-cron` menjalankan `ABSENT_CRON` (default `0 18 * * *`, 18:00 WIB) untuk membuat baris `absent` bagi karyawan aktif yang belum clock-in. `CATCHUP_CRON` (default `10 0 * * *`) mengulang untuk hari sebelumnya bila server mati pada jam utama. Dapat dinonaktifkan dengan `DISABLE_CRON=true`. |
| FR22 | Health check | Sistem menyediakan `GET /api/health` (publik) yang memeriksa koneksi server dan database. Dipakai Docker healthcheck dan smoke test CI. |
| FR23 | Penanganan error di frontend | Setiap request menampilkan overlay "Memuat data…". Kegagalan menampilkan banner error berisi pesan dalam Bahasa Indonesia dan tombol "Coba lagi". Aksi berhasil menampilkan toast. |
| FR24 | Backup database dan foto | Sistem menyediakan `scripts/backup.sh` yang menghasilkan `database.sql` dan `uploads.tar.gz` di folder `backups/<tanggal-jam>/`. Prosedur restore didokumentasikan pada `README.md`. |
| FR25 | Verifikasi ulang JWT ke database | Setiap request ber-token memeriksa ulang akun di database. Perubahan role atau status nonaktif langsung ditolak walau token masih berlaku. |
| FR26 | Pembatasan percobaan login | Sistem membatasi login menjadi 10 percobaan per 10 menit per IP. Response ke-11 adalah 429 dengan header `Retry-After`. Di balik proxy digunakan `TRUST_PROXY=true`. |
| FR27 | Pembatasan origin (CORS) | Hanya origin yang tercantum di `CORS_ORIGIN` yang diperbolehkan. Origin lain ditolak 403. Pada mode produksi nilai wajib diisi. |
| FR28 | Konfigurasi aturan bisnis | Jam buka, batas terlambat, jadwal cron, ukuran maksimal foto, dan zona waktu diatur melalui variabel lingkungan (`OPEN_FROM_MINUTES`, `LATE_AFTER_MINUTES`, `ABSENT_CRON`, `CATCHUP_CRON`, `MAX_PHOTO_MB`, `TZ`) tanpa mengubah kode program. |

### 3.2 Non-Functional Requirements

| Kode | Jenis | Deskripsi (target terukur) |
|---|---|---|
| NFR1 | Performance | Response endpoint pembacaan (dasbor, rekap, riwayat) ≤ 2 detik pada kondisi normal. Clock-in termasuk unggah foto ≤ 5 MB selesai ≤ 3 detik. `GET /api/health` < 1 detik. |
| NFR2 | Usability | Karyawan mencapai tombol clock-in maksimal 3 ketukan dari beranda. Seluruh label menggunakan Bahasa Indonesia. Tombol utama minimal 44 × 44 px. Tampilan tetap dapat dipakai pada lebar layar 360 px. Pesan error dapat dipahami pengguna non-teknis. |
| NFR3 | Security | Password disimpan sebagai hash bcrypt. `JWT_SECRET` wajib ≥ 16 karakter; tidak ada secret cadangan. Tidak ada password default; password seed ≥ 8 karakter. JWT diverifikasi ulang per request (FR25), login dibatasi (FR26), CORS dibatasi (FR27). Transport HTTPS dijamin Cloudflare Tunnel; container produksi hanya mendengar di `127.0.0.1`. |
| NFR4 | Availability | Setiap service memiliki healthcheck dan `restart: unless-stopped`. Cron *catch-up* menutup celah bila server mati. Target availability bulanan ≥ 99% (diukur dari keberhasilan `/api/health`). Backup tersedia untuk pemulihan. |
| NFR5 | Portability | Seluruh stack dapat dijalankan dengan Docker Compose pada host Windows maupun Linux. Frontend dapat dibuka langsung sebagai berkas (`file://`) untuk pengembangan lokal atau melalui nginx. Backend dapat dijalankan tanpa Docker dengan Node.js dan MySQL/XAMPP. |
| NFR6 | Compatibility | Mendukung versi terbaru Chrome, Edge, Safari, dan Firefox. Fitur kamera memerlukan HTTPS/localhost; browser tanpa dukungan kamera tetap dapat memakai fallback unggah gambar. Kompatibel dengan MySQL 8.0 dan `utf8mb4`. |
| NFR7 | Maintainability | Kode dibagi per lapis (`controllers`, `routes`, `middleware`, `utils`, `jobs`). Tersedia unit test dan test integrasi API. CI GitHub Actions menjalankan `npm test`, `npm audit --omit=dev`, dan smoke test Docker pada setiap push/PR. |
| NFR8 | Reliability & Data Integrity | Constraint `UNIQUE(user_id, date)` mencegah duplikasi. Foreign key `user_id` menjaga integritas relasi. Status dibatasi enum `ok`/`late`/`absent`. Seluruh tanggal dan jam memakai WIB agar konsisten walau server UTC. |
| NFR9 | Auditability | Setiap baris memiliki `created_at` dan `updated_at`. Foto bukti tersimpan dan dapat ditelusuri dari riwayat. Ekspor CSV menyediakan jejak rekap bulanan. Riwayat tidak dihapus saat karyawan dinonaktifkan. |
| NFR10 | Backup & Recovery | Skrip backup menghasilkan dump database dan arsip foto. Disediakan prosedur restore manual. Target RPO ≤ 1 hari bila backup dijadwalkan harian pukul 23:00 melalui crontab. |

---

## 4. External Interface Requirements

### 4.1 User Interface

| Layar | Pengguna | Elemen utama |
|---|---|---|
| Login | Karyawan & Owner | Form username dan password, pesan error, pembatasan percobaan login. |
| Beranda Karyawan | Karyawan | Sapaan, jam kerja berjalan, kartu presensi hari ini, tombol Clock in/Clock out, thumbnail foto. |
| Kamera | Karyawan | Preview video dari kamera, tombol ambil foto, tombol unggah berkas, pesan bila izin ditolak. |
| Riwayat | Karyawan | Navigasi bulan, statistik Tepat waktu/Terlambat/Tidak hadir, daftar harian, thumbnail foto. |
| Profil | Karyawan & Owner | Data diri, form ubah profil, tombol logout. |
| Dasbor | Owner | Tanggal dengan navigasi, kartu hadir/total, progress bar, filter status, daftar karyawan. |
| Rekap | Owner | Navigasi bulan, tingkat kehadiran, statistik, ringkasan per karyawan, tombol Ekspor CSV. |
| Kelola Karyawan | Owner | Daftar karyawan + status aktif, tombol tambah, form tambah/edit, aksi nonaktifkan. |
| Detail Karyawan | Owner | Profil, statistik bulanan, total jam kerja, rata-rata masuk, riwayat berfoto, lightbox foto. |

Seluruh layar memiliki overlay loading dan banner error dengan tombol "Coba lagi".

### 4.2 Hardware Interface

| Komponen | Keterangan |
|---|---|
| Kamera perangkat | Diakses melalui `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })`. Foto diambil dari `<video>` ke `<canvas>` sebagai JPEG kualitas 0,85. |
| Penyimpanan lokal | `localStorage` hanya untuk token JWT (`presensi_token`), bukan data presensi. |
| GPS / sensor lokasi | **Tidak digunakan.** Sistem tidak meminta izin lokasi dan tidak menyimpan koordinat. |
| Perangkat pendukung | Smartphone atau komputer dengan browser modern dan koneksi internet. |

### 4.3 Software Interface

| Antarmuka | Spesifikasi |
|---|---|
| REST API | Express.js di `/api`, response JSON `{ success, message, data }` atau `{ success: false, error }`. |
| Otentikasi | Header `Authorization: Bearer <JWT>`; JWT berlaku 7 hari (`JWT_EXPIRES=7d`). |
| Database | MySQL 8.0, `utf8mb4`, database `presensi_kanti_kita`. |
| Penjadwalan | `node-cron`, zona `Asia/Jakarta`. |
| Proxy | nginx meneruskan `/api` ke `backend:3000` dan menyajikan `/uploads`. |
| Publikasi | Cloudflare Tunnel memetakan hostname ke `frontend:80` dengan HTTPS di edge. |
| Pengujian | Node test runner untuk unit test + test integrasi; GitHub Actions untuk CI. |

### 4.4 Communication Interface

- Protokol: **HTTPS** di produksi; HTTP hanya untuk pengembangan lokal (`localhost`).
- Format body: JSON untuk clock-in/out; multipart `FormData` alternatif untuk foto.
- Foto: *data URL* `data:image/jpeg;base64,...` atau berkas JPG/PNG/WEBP ≤ 5 MB.
- Format tanggal: `YYYY-MM-DD`; bulan: `YYYY-MM`; jam: `HH:mm` / `HH:mm:ss`.
- Zona waktu: selalu `Asia/Jakarta`, tidak bergantung pada zona perangkat klien.
- CORS: origin diizinkan hanya bila terdaftar di `CORS_ORIGIN`.

---

## 5. System Models

### 5.1 Use Case Diagram

```mermaid
flowchart LR
    K((Karyawan))
    O((Owner))
    UC1[Login]
    UC2[Clock-in + foto]
    UC3[Clock-out]
    UC4[Lihat riwayat & foto]
    UC5[Ubah profil]
    UC6[Lihat dasbor harian]
    UC7[Lihat rekap & ekspor CSV]
    UC8[Kelola karyawan]
    UC9[Lihat detail + foto karyawan]
    SYS[Sistem / Cron]

    K --> UC1
    K --> UC2
    K --> UC3
    K --> UC4
    K --> UC5
    O --> UC1
    O --> UC6
    O --> UC7
    O --> UC8
    O --> UC9
    O --> UC5
    SYS --> UC9
```

### 5.2 Sequence Diagram — Proses Clock-in

```mermaid
sequenceDiagram
    actor K as Karyawan
    participant F as Frontend (browser)
    participant A as API Express
    participant D as MySQL

    K->>F: Tekan Clock in (foto sudah diambil kamera)
    F->>A: POST /api/presensi/clock-in (Authorization: Bearer JWT, photo)
    A->>D: Cek akun dari token (FR25)
    D-->>A: Data user aktif + role
    A->>A: Hitung tanggal/jam WIB & status (FR5, FR28)
    A->>A: Tolak bila sebelum 08:00 (FR5)
    A->>D: SELECT baris (user_id, date)
    D-->>A: Kosong / baris absent lama
    A->>A: Simpan foto & buat photo_url (FR7)
    A->>D: INSERT atau UPDATE clock_in, status, photo_url (FR6)
    D-->>A: Baris tersimpan
    A-->>F: 201 + record {clockIn, status, photoUrl}
    F-->>K: Toast "Clock in berhasil • jam • status"
```

### 5.3 Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ PRESENSI : "memiliki"
    USERS {
        string id PK "NIP, contoh 25312002"
        string name
        string position
        string email
        string wa
        string workplace "default: Kantin Kita"
        string role "karyawan | owner"
        string password_hash "bcrypt"
        boolean active
        datetime created_at
        datetime updated_at
    }
    PRESENSI {
        bigint id PK
        string user_id FK
        date date
        time clock_in
        time clock_out
        string status "ok | late | absent"
        string photo_url
        datetime created_at
        datetime updated_at
    }
```

| Entitas | Atribut kunci | Constraint |
|---|---|---|
| `users` | `id` (VARCHAR(50), PK), `role` ENUM, `active` TINYINT(1) | ID unik; password tidak pernah disimpan plaintext. |
| `presensi` | `id` (BIGINT AUTO_INCREMENT, PK), `user_id`, `date`, `status` ENUM | `UNIQUE(user_id, date)`; FK ke `users.id`; index pada `date`. |

> Catatan: status `wait` tidak memiliki baris tersimpan; status tersebut dihitung saat response. Tidak ada entitas `Jadwal` atau `Laporan` karena modul tersebut tidak diimplementasikan; laporan dibangun dari query `presensi`.

---

## 6. Acceptance Criteria

| ID | Kriteria penerimaan | Cara uji | FR/NFR |
|---|---|---|---|
| AC1 | Karyawan dan Owner dapat login dengan kredensial yang benar; password salah atau akun nonaktif ditolak. | Coba login dengan akun seed dan akun yang dinonaktifkan. | FR1, FR19 |
| AC2 | Request tanpa token atau dengan token tidak valid ditolak 401; akun yang dinonaktifkan ditolak walau token belum kedaluwarsa. | Hilangkan header `Authorization`, lalu nonaktifkan akun dan ulangi request. | FR2, FR25 |
| AC3 | Clock-in pukul 07:59 ditolak; pukul 09:00 berstatus `ok`; pukul 10:01 berstatus `late`; jam tersimpan sesuai WIB. | Uji dengan variasi jam melalui pengubahan `OPEN_FROM_MINUTES`/`LATE_AFTER_MINUTES` atau lingkungan pengujian. | FR5, FR28 |
| AC4 | Foto JPG ≤ 5 MB tersimpan di `uploads/`, `photo_url` dapat dibuka, dan thumbnail dapat diperbesar. | Clock-in dengan foto, lalu buka URL dan klik thumbnail di riwayat. | FR7, FR11 |
| AC5 | Clock-in kedua pada tanggal yang sama ditolak dengan kode 409. | Ulangi clock-in setelah berhasil. | FR6 |
| AC6 | Clock-out tanpa clock-in ditolak 400; clock-out kedua ditolak 409. | Coba clock-out pada akun baru, lalu dua kali berturut-turut. | FR8 |
| AC7 | Riwayat bulanan menampilkan tanggal, jam masuk/pulang, status, dan statistik yang sesuai dengan data. | Bandingkan response `history` dengan isi tabel `presensi`. | FR10 |
| AC8 | Pukul 18:00 WIB cron menandai karyawan yang belum absen sebagai `absent`; clock-in setelahnya menimpa baris tersebut. | Jalankan cron dengan jadwal uji/`DISABLE_CRON`, lalu clock-in pada hari yang sama. | FR21, FR6 |
| AC9 | Dasbor Owner menampilkan `hadir/total` dan filter status yang benar untuk tanggal terpilih. | Bandingkan angka dasbor dengan query langsung ke database. | FR12 |
| AC10 | Rekap bulanan dan file CSV memiliki isi yang konsisten, karyawan nonaktif tidak ikut dihitung. | Unduh CSV lalu cocokkan dengan response `recap`. | FR13, FR14, FR19 |
| AC11 | Detail karyawan menampilkan total jam kerja, rata-rata masuk, statistik, dan foto sesuai bulan. | Buka detail salah satu karyawan yang punya presensi. | FR15 |
| AC12 | Karyawan yang dinonaktifkan tidak bisa login dan riwayatnya tetap tersimpan. | Nonaktifkan akun, coba login, lalu cek database. | FR19, FR20 |
| AC13 | Origin di luar `CORS_ORIGIN` mendapat respons 403; percobaan login ke-11 dalam 10 menit mendapat 429 + `Retry-After`. | Uji dengan header `Origin` berbeda dan 11 kali login gagal dari satu IP. | FR26, FR27 |
| AC14 | Alur clock-in dapat diselesaikan maksimal 3 ketukan dan tampilan masih terpakai pada lebar 360 px. | Uji manual di browser dengan devtools responsive mode. | NFR2 |
| AC15 | Perubahan `LATE_AFTER_MINUTES` mengubah status tanpa mengubah kode program. | Ubah nilai di `.env`, restart backend, ulangi clock-in pada jam yang sama. | FR28 |
| AC16 | `GET /api/health` mengembalikan status sukses saat MySQL dan backend berjalan. | Panggil endpoint dan cek Docker healthcheck. | FR22 |
| AC17 | Skrip backup menghasilkan `database.sql` dan `uploads.tar.gz`. | Jalankan `bash scripts/backup.sh` dan periksa folder `backups/`. | FR24, NFR10 |

**Kriteria yang sengaja tidak diuji:** validasi radius lokasi ≤ 50 meter dan absensi QR code, karena fitur GPS/QR tidak tersedia pada sistem (lihat Lampiran A).

---

## Lampiran A — Catatan Penyesuaian Template

Tabel ini menjelaskan mengapa dokumen SRS tidak mengikuti beberapa contoh isi pada panduan secara harfiah.

| Butir dalam panduan | Realisasi pada sistem | Alasan keputusan |
|---|---|---|
| Absensi menggunakan **QR code atau GPS** | Absensi menggunakan **foto kamera** dan validasi **jam server** | Itu fitur yang benar-benar dibangun dan dapat diuji. Menuliskan QR/GPS akan membuat SRS tidak sesuai dengan kode. |
| Validasi lokasi dengan akurasi radius **≤ 50 meter** | Tidak ada pengumpulan koordinat lokasi | Tidak ada data latitude/longitude di request maupun skema database; kriteria ini tidak mungkin diverifikasi. |
| Role **pegawai, admin, pimpinan** | Role **`karyawan` dan `owner`** | Sesuai enum `users.role`. Fungsi admin/HRD dan pimpinan melekat pada Owner. |
| **HRD/Admin** mengunduh laporan | **Owner** mengunduh CSV | Tidak ada aktor HRD pada ruang lingkup studi kasus yang disepakati. |
| Pengelolaan **jadwal kerja / shift** | Aturan jam operasional + cron ketidakhadiran | Tidak ada modul shift atau algoritma *greedy load balancing* pada implementasi. |
| Data disimpan di **server internal perusahaan** | MySQL + volume di Docker; HTTPS via Cloudflare Tunnel | Sesuai arsitektur deploy aktual pada `docker-compose.yml` dan `docker-compose.prod.yml`. |
| Aplikasi **web dan mobile** | Aplikasi **web responsif, mobile-first** | Tidak ada aplikasi native Android/iOS. |
| **Sinkronisasi otomatis** saat sinyal kembali | Tombol **"Coba lagi"** saat request gagal | Belum ada *offline queue*/service worker; penulisan klaim sinkronisasi otomatis akan menyesatkan. |
| **Grafik ringkas** | Kartu statistik, progress bar, dan persentase kehadiran | Belum ada library chart; visualisasi yang ada sudah memenuhi kebutuhan Owner. |

Keputusan ini menjaga prinsip SRS IEEE 830: kebutuhan harus **jelas, dapat diuji, dan sesuai dengan produk yang aktual dibangun**.

---

## Lampiran B — Traceability Matrix

| Kode | Endpoint / File implementasi |
|---|---|
| FR1–FR4 | `/api/auth/login`, `/api/auth/me`, `/api/auth/logout` — `src/controllers/auth.controller.js` |
| FR5–FR11 | `/api/presensi/*` — `src/controllers/presensi.controller.js`, `src/utils/photo.js`, `src/utils/time.js` |
| FR12–FR15 | `/api/owner/*` — `src/controllers/owner.controller.js` |
| FR16–FR20 | `/api/employees*` — `src/controllers/employee.controller.js` |
| FR21 | `src/jobs/cron.js` |
| FR22 | `GET /api/health` — `src/app.js` |
| FR23 | `Frontend/script.js` (overlay loading, banner error, retry, toast) |
| FR24 | `scripts/backup.sh`, `README.md` bagian Backup rutin |
| FR25 | `src/middleware/auth.js` |
| FR26 | `src/utils/rateLimit.js` |
| FR27 | `src/app.js` (CORS) |
| FR28 | `.env.example`, `src/utils/time.js`, `src/jobs/cron.js` |
| NFR1–NFR4 | `Frontend/script.js`, `docker-compose.yml` healthcheck, `src/jobs/cron.js` |
| NFR5–NFR7 | `Dockerfile`, `docker-compose.yml`, `README.md`, `.github/workflows/ci.yml` |
| NFR8–NFR10 | `src/db/schema.sql`, `scripts/backup.sh`, `README.md` |

---

**Tamat dokumen SRS — Versi 1.0.**
