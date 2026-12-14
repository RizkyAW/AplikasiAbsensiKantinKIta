# HANDOFF — Tugas PCD: Verifikasi Wajah untuk Presensi Kantin Kita

> **Dokumen ini untuk sesi OpenCode di OS satunya (dual-boot).**
> Jangan mengulang perencanaan dari awal. Semua keputusan, temuan, dan batasan
> sudah dikunci di sini. Tugas sesi berikutnya: **eksekusi**, bukan diskusi.
>
> Terakhir diperbarui: Minggu, 13 Desember 2026, 23:40 WIB
> Deadline kelas: **Kamis, 17 Desember 2026, 19:00**
> Sisa waktu saat dokumen dibuat: ±3 hari 19 jam

---

## 0. Cara memakai dokumen ini

1. **Jangan rencanakan ulang.** Baca §1–§5, lalu langsung ke §12 (urutan eksekusi).
2. Kalau ada konflik antara dokumen ini dan kondisi nyata di OS satunya
   (mis. Docker tidak ada, Python versi lain), **ikuti kondisi nyata** dan
   catat penyimpangannya di bagian bawah dokumen.
3. Kalau waktu makin mepet, potong sesuai §5 (daftar cut), **jangan** memotong §6.
4. Semua path di dokumen ini relatif terhadap root repo `Project RPL`,
   kecuali ditulis absolut.

---

## 1. Konteks: dua mata kuliah, satu proyek

| | PCD (Pengolahan Citra Digital) | RPL (Rekayasa Perangkat Lunak) |
|---|---|---|
| Luaran | Artikel ilmiah + model | Produk MVP + SRS |
| Bobot | Artikel 40%, Produk 35%, Presentasi 25% | — |
| Inti | Eksperimen CLAHE vs HE vs baseline pada LBPH | Fitur verifikasi wajah di aplikasi presensi |
| Bukti | Tabel metrik, ROC, ablation, latensi, memori | Demo, integrasi, DB, test, dokumentasi |

**Keputusan yang sudah dikunci:**

| Topik | Keputusan |
|---|---|
| Strategi | **Satukan** PCD dengan proyek RPL "Presensi Kantin Kita", bukan bikin proyek pertanian dari nol |
| Metode | OpenCV klasik: **CLAHE + bilateral + deteksi wajah + LBPH** (bukan deep learning) |
| Mode verifikasi | **1:1 setelah login** (bukan 1:N identifikasi) |
| Dataset | Publik (LFW/Olivetti) + 10–15 relawan dengan consent |
| Server | Server teman, **sisa RAM 1 GB**, GPU AMD RX 6600 **tidak dipakai** |
| Git | **Branch di repo RPL**, bukan clone |
| Urutan pipeline | quality gate → resize 640px → CLAHE → deteksi → crop/align → histogram LBP |
| Kebijakan service mati | **Fail-open + flag** (`face_status='skipped'`), jangan blokir absensi |

**Masalah yang dijual di artikel (framing):**
Foto clock-in sekarang hanya bukti pasif. Foto bisa dikirim dari galeri atau
difoto teman, sehingga **titip absen / buddy punching** tidak terdeteksi.
Solusi: verifikasi wajah 1:1 saat clock-in + penolakan otomatis foto gelap/buram.

---

## 2. Fakta repo RPL (SUDAH DIVERIFIKASI — jangan eksplor ulang)

**Lokasi:** `C:\Project RPL`
**Git:** repo valid, branch `main`, remote `https://github.com/RizkyAW/AplikasiAbsensiKantinKIta.git`
**Docker project name:** `presensi-kanti-kita`

### Stack
- **Backend:** Node.js ≥18, Express 4, MySQL 8, JWT (`jsonwebtoken`), bcrypt, `node-cron`, multer
- **Frontend:** HTML/CSS/JS vanilla (bukan framework), `Frontend/script.js` ±1.100 baris
- **Infra:** nginx 1.27, Docker Compose, Cloudflare Tunnel, GitHub Actions CI

### Titik integrasi yang akan disentuh

| File | Baris / isi | Perubahan |
|---|---|---|
| `Backend/src/controllers/presensi.controller.js` | `clockIn` di baris 35–76; `resolvePhoto(req, userId)` di baris 53; `INSERT` di baris 63 | Sisipkan verifikasi wajah **sebelum** INSERT |
| `Backend/src/utils/photo.js` | `resolvePhoto`, `decodeDataUrl`, `savePhoto`; multer `memoryStorage` | **Penting:** buffer foto sudah ada di `req.file.buffer`, jadi tidak perlu baca ulang dari disk untuk dikirim ke face-service |
| `Backend/src/routes/index.js` | 8 baris, daftar `router.use` | Tambah `router.use('/face', require('./face.routes'))` |
| `Backend/src/app.js` | CORS (baris 18–36), `express.json({limit:'12mb'})` (baris 38) | Tambah `FACE_SERVICE_URL` ke env; limit 12 MB sudah cukup untuk foto |
| `Backend/src/db/schema.sql` | tabel `users` (12 baris), `presensi` (14–27) | Tambah 2 tabel + 2 kolom (lihat §8) |
| `Frontend/script.js` | clock-in POST di baris **851**; kamera `getUserMedia` di baris **1022**; render beranda di 403–406 | Quality gate di browser, badge hasil verifikasi, kolom owner |
| `docker-compose.yml` | service: mysql, backend, frontend | Tambah `face-service` (§10) |
| `.env.example` | 37 baris | Tambah variabel `FACE_*` |

### Endpoint yang sudah ada (jangan diubah)
`/api/auth/login`, `/api/auth/me`, `/api/auth/logout`,
`/api/presensi/clock-in`, `/api/presensi/clock-out`, `/api/presensi/today`, `/api/presensi/history`,
`/api/owner/dashboard`, `/api/owner/recap`, `/api/owner/recap/export`, `/api/owner/employees/:id`,
`/api/employees*`, `/api/health`

### Aturan bisnis yang sudah jalan (jangan diubah)
- Clock-in ditolak sebelum 08:00 WIB (`OPEN_FROM_MINUTES=480`)
- 08:00–10:00 = `ok`, setelah 10:00 = `late` (`LATE_AFTER_MINUTES=600`)
- Satu baris per `(user_id, date)` — `UNIQUE`
- Cron 18:00 WIB menandai `absent`, catch-up 00:10 WIB
- Foto maks 5 MB, JPG/PNG/WEBP

### Status deployment
- Produksi: `https://presensi-kk.my.id` via Cloudflare Tunnel
- `main` = versi demo yang **aman**. Jangan merge fitur baru sebelum Kamis setelah demo.

---

## 3. Kondisi mesin (hasil cek di OS Windows ini)

| Tool | Hasil | Catatan |
|---|---|---|
| Node + npm | ✅ ada (`C:\Program Files\nodejs`) | |
| Python | ⚠️ **3.14** (`C:\Python314`) | `cv2.face` lebih teruji di 4.10; wheel `cp37-abi3` tersedia untuk win_amd64, jadi kemungkinan jalan. Kalau error → pakai Python 3.12 |
| Docker | ❌ **tidak ada** | tes lokal pakai `uvicorn` langsung |
| Git | ❌ **tidak ada di PATH** | repo tetap valid (`.git` ada) |
| GitHub Desktop | ❌ tidak ada | |

**Di OS satunya: cek ulang semuanya dulu (30 detik):**

```bash
node -v; npm -v; python3 -V; git --version; docker --version; docker compose version
```

Kalau Linux: `docker` biasanya ada; pastikan user masuk grup `docker`
(`sudo usermod -aG docker $USER`, lalu logout/login).

---

## 4. Arsitektur final & batas memori

```
Browser (kamera)
   │  quality gate ringan di JS: Laplacian variance + brightness
   │  (foto gelap/buram ditolak SEBELUM dikirim → hemat RAM server)
   ▼
Node API (sumber kebenaran presensi, JWT, cron)
   │  POST /analyze  (buffer foto + user_id)
   ▼
face-service (Python + FastAPI + OpenCV headless)   ← 1 container, ±200 MB
   │  resize 640 → CLAHE(LAB) → bilateral → Haar/DNN → crop → histogram LBP
   ▼
MySQL: face_enrollments (histogram), face_verifications (skor, keputusan, latensi)
```

**Kenapa LBPH/OpenCV, bukan deep learning:**
1. Server hanya sisa **1 GB RAM** → `import torch` saja 250–350 MB sebelum model.
2. GPU **RX 6600 = gfx1032**, bukan CUDA; ROCm rapuh di Arch; dan VRAM tidak bisa
   menambah system RAM.
3. Eksperimen tetap boleh membandingkan metode berat **di laptop**; server hanya inference.

**Anggaran memori target:**

| Komponen | Estimasi RSS |
|---|---|
| MySQL 8 (tuned) | 250–350 MB |
| Node backend | 80–120 MB |
| nginx | 10–15 MB |
| cloudflared | 30–50 MB |
| **face-service (batas)** | **≤ 300 MB** |

**Kriteria lulus uji beban:** p95 RSS ≤ 300 MB · p95 latency ≤ 800 ms (640 px, CPU) ·
cold start ≤ 5 s · sisa RAM server ≥ 150 MB.

---

## 5. Scope 4 hari — yang dipotong, yang dijaga

### DIPOTONG (jangan dipaksakan)
| Rencana awal | Ganti jadi | Hemat |
|---|---|---|
| 25–30 relawan | **10–15 relawan**, 3 foto/orang | ±1 hari |
| Anotasi 50 bbox + metrik deteksi presisi | cukup **face-found rate** (ketemu/tidak) | 4 jam |
| Eksperimen E4 quality gate formal | implementasi + 20 foto bukti kualitatif | 3 jam |
| ONNX ArcFace sebagai pembanding | **dibahas saja** di diskusi | 1 hari |
| Docker lokal | `uvicorn` langsung; containerisasi Rabu | 2 jam |
| SRS v1.1 penuh | 1 halaman addendum FR baru | 2 jam |
| Uji 5 pengguna formal | 2 orang + catatan singkat | 2 jam |
| Deteksi berbasis DNN vs Haar (full eval) | 1 tabel kecil kalau sempat | — |

### DIJAGA (tidak boleh dipotong)
- Baseline **tanpa preprocessing** sebagai pembanding
- Perbandingan **HE vs CLAHE**
- **FAR / FRR / EER + kalibrasi threshold**
- **Split enroll/probe terpisah** (anti-kebocoran)
- **Tabel hasil + minimal 1 grafik**
- **Pembahasan kegagalan**
- **Consent relawan**

### Jadwal (jam mati)

| Waktu | Target | Gate |
|---|---|---|
| Minggu 23.20–00.00 | Install Git, buat branch, folder kosong `ml/` + `ml-service/`, tulis judul & rumusan masalah | **tidur** |
| Senin siang | Install Python 3.12 bila perlu, `pip install opencv-contrib-python-headless==4.10.0.84 numpy scikit-learn fastapi uvicorn`; tes CLAHE+LBPH 20 baris | import cv2 & `cv2.face` jalan |
| Senin malam | Dataset (LFW via sklearn, fallback Olivetti) + simulasi low-light + **baseline** | **Selasa 01.00 baseline keluar angkanya** |
| Selasa | HE vs CLAHE, threshold, FAR/FRR/EER, ROC, latency; tulis Metode + Hasil | **Rabu 01.00 tabel lengkap** |
| Rabu | `face-service` + `faceClient.js` + DB + badge frontend + deploy + ukur RSS; tulis Pendahuluan/Tinjauan/Pembahasan | **Rabu 23.00 demo end-to-end** |
| Kamis 12.00 | **FREEZE KODE** | tidak ada fitur baru |
| Kamis 12.00–17.00 | Rapikan artikel, 7 slide, latihan demo 2× | **17.00 PDF + repo siap** |
| Kamis 19.00 | Kelas | — |

---

## 6. Protokol eksperimen (bagian yang dinilai 25 + 20 poin)

### Dataset
| Komponen | Isi |
|---|---|
| Publik (utama) | `sklearn.datasets.fetch_lfw_people(min_faces_per_person=20, resize=1.0, color=False)` → ±3.000 citra / 62 orang |
| Fallback cepat | `sklearn.datasets.fetch_olivetti_faces` → 400 citra / 40 orang (4 MB) |
| Relawan | 10–15 orang × 3 foto, HP, kondisi cahaya berbeda |
| Simulasi low-light | gamma γ ∈ {0.35, 0.5}, plus Gaussian noise kecil; **seed tetap** |
| Split verifikasi | **enrollment pakai citra ke-1..k, probe pakai citra sisanya** (image-disjoint per subjek). Simpan `ml/results/split.csv` |

### Matriks eksperimen
| Eksp | Variabel | Tetap | Metrik |
|---|---|---|---|
| **E0** | Tanpa preprocessing (baseline) | LBPH chi-square | Acc, P, R, F1, FAR, FRR, EER, waktu |
| **E1** | Histogram Equalization (HE) global | idem | idem |
| **E2** | **CLAHE grayscale** (usulan) | idem | idem |
| **E3** | **CLAHE kanal L (LAB)** (usulan+) | idem | idem |
| **E4** | Tingkat kegelapan γ = 0.35 / 0.5 / 0.65 | pipeline terbaik | Akurasi vs severity (1 grafik) |
| **E5** | Latensi & peak RSS per pipeline | CPU, 640 px | ms/citra, MB |

### Parameter WAJIB dilaporkan (syarat replikasi)
`clipLimit` (mis. 2.0), `tileGridSize` (mis. 8×8), radius/neighbors/grid LBP (mis. R=1, P=8, 8×8),
ukuran crop (mis. 100×100), ukuran resize (640 px sisi terpanjang), jarak chi-square,
threshold + cara memilihnya, versi library, seed, spesifikasi CPU.

### Aturan metodologis
1. **Jangan** pakai citra yang sama untuk enroll dan probe → akurasi palsu ~100%.
2. Kalibrasi threshold di **dev set**, laporkan angka di **test set**.
3. Pasangan uji: ±100 genuine (orang sama, citra beda) + ±100 impostor (orang beda), seimbang.
4. Laporkan `n` pasangan secara eksplisit.
5. Siapkan narasi kalau hasilnya **CLAHE tidak signifikan** — LBP sudah tahan cahaya,
   dan CLAHE bisa memperkuat noise. Ini bahan "pembahasan kegagalan" (15 poin).

### Tabel/gambar minimum di artikel
1. Tabel perbandingan E0–E3 (semua metrik)
2. Grafik akurasi vs tingkat kegelapan (E4)
3. Grafik ROC atau threshold sweep
4. Tabel latensi + memori (E5)
5. 3–4 contoh kegagalan (wajah tidak terdeteksi, blur, backlight, terhalang)

---

## 7. Kontrak API `face-service`

```
GET  /health
  → 200 {"status":"ok","model":"lbph","version":"1.0.0"}

POST /analyze        (multipart/form-data: image=<file>, user_id=<string>)
  → 200 {
      "face_found": true,
      "quality": {"blur": 142.7, "brightness": 98.3, "pass": true},
      "enhanced": "clahe-lab",
      "score": 0.87,                    // 0..1, makin tinggi makin mirip
      "decision": "match",              // match|mismatch|no_face|low_quality
      "latency_ms": 214,
      "model_version": "lbph-2026-12-16"
    }
  → 400 {"error":"Foto wajib dikirim (field image)."}

POST /enroll         (multipart/form-data: image=<file>, user_id=<string>)
  → 201 {"user_id":"25312002","histogram_size":16384,"model_version":"..."}
  // Idempoten: enroll ulang = timpa histogram user tersebut
```

**Catatan implementasi:**
- **Jangan** pakai `cv2.face.LBPHFaceRecognizer.train()` untuk verifikasi.
  `train()` mengumpulkan semua orang sekaligus → setiap karyawan baru harus retrain.
  Yang benar: hitung histogram LBP per citra, simpan per user, bandingkan dengan
  chi-square (implementasi manual numpy, ±5 baris — jangan import `scipy` demi hemat RAM).
- `decision` dihitung dari threshold yang dikalibrasi (`FACE_THRESHOLD`).
- Service **stateless**: histogram disimpan di MySQL oleh Node, bukan di RAM service.

---

## 8. Perubahan database

```sql
CREATE TABLE IF NOT EXISTS face_enrollments (
  user_id VARCHAR(50) NOT NULL PRIMARY KEY,
  histogram LONGBLOB NOT NULL,          -- float32[] hasil LBP, ±16 KB
  image_side SMALLINT NOT NULL,         -- ukuran crop saat enroll (mis. 100)
  model_version VARCHAR(50) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_face_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS face_verifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  presensi_id BIGINT UNSIGNED NULL,
  user_id VARCHAR(50) NOT NULL,
  score DECIMAL(6,5) NULL,
  decision ENUM('match','mismatch','no_face','low_quality','skipped') NOT NULL,
  blur_score DECIMAL(10,2) NULL,
  brightness DECIMAL(10,2) NULL,
  latency_ms INT NULL,
  model_version VARCHAR(50) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fv_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  KEY idx_fv_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE presensi
  ADD COLUMN face_score DECIMAL(6,5) NULL,
  ADD COLUMN face_status ENUM('match','mismatch','no_face','low_quality','skipped') NULL;
```

Tambahan `.env`:
```env
FACE_SERVICE_URL=http://face-service:8000
FACE_TIMEOUT_MS=3000
FACE_THRESHOLD=0.62
FACE_FAIL_POLICY=open          # open | closed
MAX_IMAGE_SIDE=640
```

---

## 9. Integrasi Node & Frontend

### `Backend/src/utils/faceClient.js` (baru)
```js
// Pseudocode — sesuaikan dengan gaya kode yang ada (async/await, AppError)
async function analyze({ buffer, mime, filename, userId }) {
  // 1. AbortController dengan timeout dari FACE_TIMEOUT_MS
  // 2. fetch(`${FACE_SERVICE_URL}/analyze`, { method:'POST', body: formData })
  // 3. Sukses → return { decision, score, quality, latencyMs, modelVersion }
  // 4. Gagal/timeout:
  //    FACE_FAIL_POLICY=open   → return { decision:'skipped', score:null }
  //    FACE_FAIL_POLICY=closed → throw AppError(503, 'Verifikasi wajah sedang tidak tersedia.')
}
```

### `presensi.controller.js` — sisipkan sebelum INSERT (baris ±53)
```js
const photoUrl = await resolvePhoto(req, userId);          // kode lama
const face = await faceClient.analyze({ ... });            // BARU

if (face.decision === 'mismatch') {
  throw badRequest('Wajah tidak cocok dengan data terdaftar. Coba lagi atau hubungi owner.');
}
if (face.decision === 'no_face') {
  throw badRequest('Wajah tidak terdeteksi. Pastikan wajah terlihat jelas di kamera.');
}
if (face.decision === 'low_quality') {
  throw badRequest('Foto terlalu gelap atau buram. Ambil ulang di tempat yang lebih terang.');
}
// INSERT/UPDATE ditambah kolom face_score, face_status
```
> Catatan: `resolvePhoto` sudah menyimpan file & mengembalikan URL. Ambil buffer
> sebelum/ketika memanggil service agar tidak membaca disk dua kali.

### Frontend (quality gate + badge)
- Sebelum POST, ukur di `<canvas>`:
  - **brightness**: rata-rata channel abu-abu; tolak < 45 / > 220
  - **blur**: variansi Laplacian (implementasi konvolusi 3×3 manual, ±20 baris)
  - Tampilkan pesan: "Foto terlalu gelap, ambil ulang" + tombol Coba lagi
- Setelah clock-in sukses: badge "Wajah terverifikasi (0.87)" di kartu presensi hari ini.
- Dasbor owner: kolom `face_status` + filter "Perlu ditinjau" + skor di lightbox.

---

## 10. Docker Compose (tambahan)

```yaml
  face-service:
    build:
      context: ./ml-service
      dockerfile: Dockerfile
    restart: unless-stopped
    mem_limit: 384m
    mem_reservation: 128m
    pids_limit: 128
    environment:
      FACE_MODEL: lbph
      MAX_IMAGE_SIDE: ${MAX_IMAGE_SIDE:-640}
      FACE_THRESHOLD: ${FACE_THRESHOLD:-0.62}
      TZ: ${TZ:-Asia/Jakarta}
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/health')"]
      interval: 30s
      timeout: 5s
      retries: 3
```

Dockerfile minimal:
```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8000","--workers","1","--limit-concurrency","4"]
```

`requirements.txt` (versi dipin):
```
opencv-contrib-python-headless==4.10.0.84
numpy==2.1.3
fastapi==0.115.6
uvicorn==0.34.0
python-multipart==0.0.20
```

**Deploy versi baru tanpa mengganggu demo lama:**
```bash
docker compose -p presensi-pcd -f docker-compose.yml -f docker-compose.pcd.yml up -d --build
docker stats --no-stream
```

---

## 11. Strategi Git (jangan clone)

```bash
# di OS satunya, sekali saja
git --version || (sudo apt install -y git)     # Windows: winget install --id Git.Git -e

cd "path/ke/Project RPL"
git status
git tag rpl-demo-final                          # titik balik darurat
git checkout -b feat/pcd-face
```

Aturan:
- Commit kecil & sering, prefix jelas: `feat(face):`, `feat(pcd):`, `docs(artikel):`
- **Jangan merge ke `main` sebelum demo Kamis selesai.**
- Jangan commit: `ml/dataset/`, foto relawan, `models/*.onnx` besar, `.env`
- CI: pakai **stub service** untuk tes, jangan model asli (hindari OOM)

---

## 12. Urutan eksekusi (untuk sesi berikutnya)

**Langkah 0 — verifikasi lingkungan (10 menit)**
```bash
node -v; python3 -V; git --version; docker --version
git -C "Project RPL" checkout -b feat/pcd-face     # atau buat tag + branch
```

**Langkah 1 — kerangka `ml/`**
```
ml/
├── README.md            # judul, RQ, cara jalan, parameter, hasil ringkas
├── requirements.txt
├── data/                # (gitignored) dataset & relawan
├── consent/template.txt
├── src/preprocess.py    # gamma, HE, CLAHE-gray, CLAHE-LAB, bilateral, resize
├── src/lbph.py          # histogram LBP + chi-square (numpy manual)
├── src/split.py         # enroll/probe split → results/split.csv
├── src/evaluate.py      # metrik + ROC + CSV
├── run_all.py           # satu perintah: data → E0..E5 → results/
└── results/             # metrics.csv, roc.png, severity.png, examples/
```

**Langkah 2 — dataset + baseline (target: Selasa 01.00)**
**Langkah 3 — HE vs CLAHE + threshold + EER (target: Rabu 01.00)**
**Langkah 4 — `ml-service/` + integrasi Node + frontend (target: Rabu 23.00)**
**Langkah 5 — deploy + ukur RSS/latency**
**Langkah 6 — artikel + slide (target: Kamis 17.00)**

---

## 13. Artikel: kerangka & rujukan

**Judul (pilih 1, jangan yang mengklaim hasil):**
1. *Pengaruh Pra-pemrosesan Citra terhadap Akurasi Verifikasi Wajah LBPH pada Presensi Karyawan dengan Pencahayaan Rendah*
2. *Perbandingan Histogram Equalization dan CLAHE untuk Verifikasi Wajah Berbasis LBPH pada Sistem Presensi*

**Struktur (4–6 hlm individu / ±8–10 hlm kelompok):**
Abstrak (150 kata) → 1 Pendahuluan (titip absen, tujuan, kontribusi) →
2 Tinjauan Pustaka (6–8 rujukan) → 3 Metode (pipeline, parameter, split, metrik) →
4 Hasil (E0–E5) → 5 Pembahasan (termasuk kegagalan & batasan 1 GB RAM) →
6 Kesimpulan → Pustaka.

**Rujukan siap pakai:**
1. Ahonen, Hadid, Pietikäinen (2006). *Face Description with Local Binary Patterns: Application to Face Recognition.* IEEE TPAMI.
2. Ahonen, Hadid, Pietikäinen (2004). *Face Recognition with Local Binary Patterns.* ECCV.
3. Ojala, Pietikäinen, Mäenpää (2002). *Multiresolution Gray-Scale and Rotation Invariant Texture Classification with LBP.* IEEE TPAMI.
4. Zuiderveld (1994). *Contrast Limited Adaptive Histogram Equalization.* Graphics Gems IV.
5. Viola & Jones (2001). *Rapid Object Detection using a Boosted Cascade of Simple Features.* CVPR.
6. Pizer dkk. (1987). *Adaptive Histogram Equalization and Its Variations.*
7. Guo, Li, Ling (2016). *LIME: Low-Light Image Enhancement via Illumination Map Estimation.* IEEE TIP.
8. Deng dkk. (2019). *ArcFace: Additive Angular Margin Loss for Deep Face Recognition.* CVPR. (untuk diskusi pembanding)

**Kalimat kontribusi yang aman ditulis:**
> Kami membandingkan tiga skema pra-pemrosesan (tanpa, HE, CLAHE) pada verifikasi
> wajah LBPH untuk presensi, mengevaluasi ketahanannya terhadap tingkat pencahayaan
> rendah, dan melaporkan biaya komputasi serta memori pada perangkat CPU dengan
> sumber daya terbatas (≤ 300 MB).

---

## 14. Etika & consent (5 poin, jangan dilewat)

- Data wajah = data pribadi. Wajib izin untuk **setiap** relawan.
- Gunakan dataset publik (LFW/Olivetti) untuk eksperimen utama; foto relawan hanya untuk validasi kondisi nyata.
- **Jangan** pakai foto karyawan mitra tanpa izin tertulis.
- Jangan commit foto siapa pun ke GitHub.
- Teks consent minimal (kirim via WhatsApp, simpan screenshot):

> Saya bersedia fotoku digunakan untuk penelitian tugas kuliah Pengolahan Citra
> Digital (verifikasi wajah pada sistem presensi). Foto hanya dipakai untuk
> eksperimen, tidak dipublikasikan, dan akan dihapus setelah penilaian selesai.
> Saya dapat meminta penghapusan kapan saja.

---

## 15. Peran tim & faktor kontribusi

Nilai artikel & produk dikali faktor **0,8–1,0** berdasarkan penilaian sejawat
**dan riwayat commit**. Semua anggota wajib punya commit nyata.

| Peran | Pegang | Commit di |
|---|---|---|
| Data & etika | consent, relawan, split, anotasi | `ml/data/`, `ml/consent/`, `ml/results/split.csv` |
| Model & eksperimen | preprocess, lbph, evaluate, E0–E5 | `ml/src/`, `ml/run_all.py` |
| Produk & integrasi | FastAPI, faceClient, DB, frontend, compose | `ml-service/`, `Backend/src/`, `Frontend/` |
| Evaluasi & artikel | metrik, tabel/gambar, artikel, slide | `ml/results/`, `draf-artikel/` |

> **Belum dikonfirmasi:** apakah PCD ini **individu** (form menulis 4–6 halaman
> individu) atau **kelompok 4–5 orang**. Aturan PCD menyebut kelompok 3–4 orang,
> jadi 5 orang perlu izin dosen. Tanyakan besok pagi; rencana ini jalan di keduanya.

---

## 16. Checklist luaran Kamis 17.00

- [ ] `ml/results/metrics.csv` berisi E0–E5
- [ ] 3 gambar: ROC/threshold, akurasi vs severity, contoh kegagalan
- [ ] `ml/README.md` → parameter + cara reproduksi
- [ ] `ml-service/` jalan, `/health` OK, RSS ≤ 300 MB terukur
- [ ] Clock-in menolak wajah tidak cocok & foto gelap
- [ ] Dasbor owner menampilkan status verifikasi
- [ ] SRS addendum (FR baru) 1 halaman
- [ ] Artikel PDF 4–6 halaman (atau 8–10 bila kelompok)
- [ ] 7 slide + skrip demo 5 menit
- [ ] Repo rapi, `.gitignore` benar, tidak ada foto/data pribadi
- [ ] Consent relawan tersimpan (tidak di repo publik)

---

## 17. Prompt siap tempel untuk sesi OpenCode di OS satunya

```text
Saya lanjutkan tugas PCD yang digabung dengan proyek RPL "Presensi Kantin Kita".
Baca dokumen handoff berikut dan EKSEKUSI, jangan rencanakan ulang:
<tempel seluruh isi HANDOFF-PCD-PRESENSI.md, atau tunjuk path filenya>

Konteks singkat:
- Repo: Project RPL (Node/Express/MySQL, frontend vanilla JS), branch main bersih.
- Tugas: tambah verifikasi wajah 1:1 (CLAHE + LBPH + OpenCV) ke clock-in.
- Batasan: server teman hanya sisa 1 GB RAM; GPU AMD tidak dipakai; deadline Kamis 19:00.
- Keputusan sudah dikunci (lihat §1): branch bukan clone, fail-open + flag,
  pipeline quality gate → resize 640 → CLAHE(LAB) → deteksi → crop → histogram LBP.
- Prioritas: (1) ml/ + eksperimen E0-E4, (2) ml-service FastAPI, (3) integrasi
  backend/frontend, (4) artikel 4-6 halaman.

Mulai dari "Langkah 0 — verifikasi lingkungan" di §12. Setelah itu langsung
buat kerangka ml/ dan jalankan baseline. Laporkan hasil per langkah, dan
jangan menambah fitur di luar daftar §5.
```
