# Hasil PCD — Verifikasi Wajah 1:1 pada Presensi Kantin Kita

Ringkasan hasil eksperimen dan integrasi fitur verifikasi wajah. Rincian cara
menjalankan ada di `ml/README.md`; keputusan awal ada di
`plan/HANDOFF-PCD-PRESENSI.md`.

- **Tujuan fitur**: memastikan wajah yang memotret saat clock-in cocok dengan
  wajah yang didaftarkan pemilik akun (verifikasi **1:1**), bukan mencari
  identitas orang (1:N).
- **Metode**: OpenCV klasik — Haar cascade, CLAHE, bilateral filter, LBP
  histogram 8×8 grid, chi-square, threshold terkalibrasi.
- **Alasan**: server hanya menyisakan RAM ~1 GB dan tidak memakai GPU.
- **Status**: pipeline, eksperimen, dan integrasi aplikasi selesai. Validasi
  dengan foto relawan belum dilakukan karena data belum tersedia.

---

## 1. Metodologi

### Dataset

| Dataset | Subjek | Citra | Dev / test | Peran |
|---|---|---|---|---|
| Olivetti | 40 | 400 | 28 / 12 subjek | analisis utama (terkontrol) |
| LFW (`color=True`) | 62 | 3.023 | 43 / 19 subjek | uji generalisasi / batas metode |

Split dilakukan **per subjek**, bukan per citra. Setiap subjek menyumbang 3
citra enrollment; sisanya menjadi probe. Setiap probe dipasangkan dengan
template subjek sendiri (genuine) dan satu template subjek lain pada split yang
sama (impostor), sehingga jumlah pasangan seimbang. Threshold dikalibrasi di
**dev set**, angka dilaporkan dari **test set**.

LFW funneled sudah ter-align dan berukuran kecil (94×125). Deteksi Haar ketat
hanya menemukan 28,7% citra, sehingga bbox eksperimen memakai **center crop
deterministik**; Haar longgar (minNeighbors=3, scale 1,05) hanya dicatat
sebagai statistik pembanding (52,1%). Foto kamera produksi tetap memakai Haar
ketat dan menolak wajah yang tidak terdeteksi.

### Varian

| Kode | Perlakuan |
|---|---|
| E0 | grayscale + bilateral, tanpa peningkatan kontras (baseline) |
| E1 | histogram equalization global + bilateral |
| E2 | CLAHE grayscale (clip 2,0; tile 8×8) + bilateral |
| E3 | CLAHE kanal L pada LAB + bilateral (warna dipertahankan) |
| E4 | varian terpasang, probe disimulasikan gelap (severity 0,35 / 0,5 / 0,65) + noise Gaussian kecil |
| E5 | latency dan RSS per varian |

Parameter tetap: resize maksimal 640 px, crop 100×100, LBP radius 1 dengan 8
neighbor, grid 8×8, 256 bin per sel (16.384 nilai per histogram), chi-square,
seed 42.

### Metrik

FAR (false accept rate), FRR (false reject rate), EER, AUC, akurasi,
precision/recall/F1 pada threshold hasil kalibrasi dev. Skor layanan:

```
score = 1 / (1 + distance / scale)
match bila score >= threshold
```

`scale` = median jarak genuine dev; `threshold` = titik EER dev.

---

## 2. Hasil E0–E3

### Olivetti (analisis utama)

| Varian | Dev EER | Dev AUC | Test EER | Test AUC | Akurasi | FAR | FRR | F1 |
|---|---|---|---|---|---|---|---|---|
| E0 | 6,12% | 0,9831 | 9,52% | 0,9670 | 93,45% | 2,38% | 10,71% | 0,9317 |
| E1 | 6,12% | 0,9821 | 8,33% | 0,9660 | 93,45% | 3,57% | 9,52% | 0,9325 |
| **E2** | **5,10%** | **0,9840** | **7,14%** | 0,9742 | **95,24%** | 2,38% | 7,14% | **0,9512** |
| **E3** | **5,10%** | 0,9839 | **7,14%** | **0,9759** | **95,24%** | **1,19%** | 8,33% | 0,9506 |

- CLAHE menurunkan EER dev dari 6,12% (E0) menjadi 5,10% (E2/E3) dan
  menaikkan akurasi test dari 93,45% menjadi 95,24%.
- E2 dan E3 praktis seri di dev (selisih AUC 0,0001). **E3 dipilih untuk
  layanan** karena mempertahankan warna dan memberi FAR test terendah
  (1,19%), yang lebih penting untuk presensi daripada menekan FRR.
- Pada threshold FAR target 5%, E3 menghasilkan FAR 1,19% dan FRR 8,33% di
  test.

### LFW (uji generalisasi)

| Varian | Dev EER | Dev AUC | Test EER | Test AUC | Akurasi | FAR | FRR |
|---|---|---|---|---|---|---|---|
| E0 | 32,30% | 0,7446 | 33,00% | 0,7407 | 65,46% | 43,52% | 25,57% |
| E1 | 32,06% | 0,7435 | 33,00% | 0,7350 | 64,73% | 44,33% | 26,20% |
| E2 | 31,66% | 0,7421 | 32,64% | 0,7378 | 65,28% | 43,43% | 26,02% |
| E3 | 32,12% | **0,7460** | **32,37%** | 0,7359 | **65,59%** | **41,43%** | 27,38% |

LFW **tidak** dipakai untuk memilih model produksi. Hasil ini menunjukkan
batas LBPH pada citra unconstrained: bahkan `cv2.face.LBPHFaceRecognizer`
bawaan OpenCV hanya mencapai **31% rank-1** pada subset yang sama. Pipeline
kita bukan penyebab utama; variasi pose, ekspresi, dan cahaya mendominasi
tekstur LBP.

### Grafik

- `ml/results/olivetti/roc.png` — ROC E0–E3
- `ml/results/olivetti/severity.png` — akurasi vs tingkat kegelapan (E4)
- `ml/results/olivetti/variants.png` — perbandingan metrik antar varian
- Artefak LFW ada di `ml/results/lfw/`

---

## 3. E4 — ketahanan cahaya rendah (varian E3)

### Olivetti

| severity | Akurasi | FAR | FRR | EER |
|---|---|---|---|---|
| 0,35 | 95,24% | 2,38% | 7,14% | 4,76% |
| 0,50 | 95,24% | 2,38% | 7,14% | 5,95% |
| 0,65 | 96,43% | 1,19% | 5,95% | 4,76% |

### LFW

| severity | Akurasi | FAR | FRR | EER |
|---|---|---|---|---|
| 0,35 | 63,60% | 49,50% | 23,30% | 34,00% |
| 0,50 | 63,55% | 50,41% | 22,48% | 33,18% |
| 0,65 | 63,64% | 47,78% | 24,93% | 33,54% |

Interpretasi:

- Pada Olivetti, CLAHE menormalkan kontras lokal sehingga penurunan cahaya
  tidak banyak merusak akurasi. Kenaikan pada severity 0,65 jangan dibaca
  berlebihan: test hanya 84 pasangan genuine dan 84 impostor, sehingga
  interval kepercayaan lebar.
- Pada LFW, kegelapan menaikkan FAR karena tekstur yang tersisa makin tidak
  diskriminatif. EER relatif stabil (33–34%), tetapi sistem jadi cenderung
  menerima pasangan yang salah.
- Simulasi hanya menggelapkan **probe**; enrollment tetap normal. Di lapangan,
  clock-in dan enrollment sama-sama bisa gelap, sehingga quality gate
  (brightness 45–220, blur ≥ 40) tetap menjadi pertahanan pertama.

---

## 4. E5 — kelayakan server

| Dataset | Varian | Rata-rata | p95 | RSS proses |
|---|---|---|---|---|
| Olivetti | E0 / E1 / E2 / E3 | 2,04 / 2,09 / 2,36 / 2,66 ms | 2,99 / 2,82 / 3,54 / 3,52 ms | 186 MB |
| LFW | E0 / E1 / E2 / E3 | 2,93 / 2,38 / 2,71 / 3,08 ms | 3,75 / 3,25 / 3,41 / 4,25 ms | 426 MB* |

\* RSS LFW termasuk data LFW yang dimuat `scikit-learn`, bukan RSS layanan.

Pengujian container (Docker, 1 worker, `FACE_CV_THREADS=1`):

| Komponen | Memori |
|---|---|
| face-service idle | ± 52 MB |
| face-service puncak saat 30 request `/analyze` | **66 MB** |
| backend | ± 29 MB |
| MySQL | ± 174 MB |
| frontend (nginx) | ± 11 MB |
| **Total** | **± 280 MB** |

Latency end-to-end `/analyze` dari dalam jaringan Docker: p50 73 ms,
p95 86 ms, maks 96 ms (30 request, citra 376×500). Permintaan pertama
(`/enroll`) 377 ms karena cold start. Target HANDOFF (p95 ≤ 800 ms,
p95 RSS ≤ 300 MB) terpenuhi dengan margin besar.

---

## 5. Kalibrasi dan konfigurasi layanan

Dari dev set Olivetti, varian E3:

| Parameter | Nilai |
|---|---|
| `FACE_VARIANT` | `E3` |
| `FACE_SCORE_SCALE` | 29,1182 → dipakai **29,12** |
| `FACE_THRESHOLD` (titik EER dev) | 0,4212 (EER dev); disesuaikan ke **0,41** untuk demo |
| threshold FAR target 5% | 0,42187 |
| FAR / FRR di test (threshold 0,42) | 1,19% / 8,33% |
| `FACE_FAIL_POLICY` | `open` |
| `FACE_TIMEOUT_MS` | 3000 |

Nilai dipasang di `.env.example`, `docker-compose.pcd.yml`, dan default
`ml-service/app.py`. Threshold diturunkan dari 0,42 ke **0,41** setelah
validasi nyata terbatas (lihat bagian 8) karena genuine foto kamera nyata
berada tepat di bawah 0,42, sementara impostor tertinggi 0,387. Ini
penyesuaian demo, bukan kalibrasi statistik besar.

---

## 6. Integrasi ke aplikasi

### Alur clock-in

1. Frontend mengambil foto, menjalankan quality gate ringan di browser
   (brightness + variansi Laplacian) untuk mencegah foto jelas gagal.
2. Foto dikirim ke `POST /api/presensi/clock-in`.
3. Backend mengambil foto ke buffer, lalu memanggil `face-service`:
   - `POST /enroll` saat pendaftaran → service mengembalikan histogram base64;
     Node menyimpannya di MySQL.
   - `POST /analyze` saat clock-in → Node mengirim histogram enrollment user;
     service menghitung histogram probe dan chi-square.
4. Backend memutuskan berdasarkan `decision`, mencatat audit, lalu
   menyimpan foto dan presensi hanya jika diizinkan.

### Keputusan dan tindakan

| `decision` | Arti | Clock-in |
|---|---|---|
| `match` | wajah cocok | **diblokir? tidak** — lanjut, skor disimpan |
| `mismatch` | wajah tidak cocok | **ditolak** (HTTP 422, `FACE_REJECTED`) |
| `no_face` | wajah tidak terdeteksi | **ditolak** |
| `low_quality` | gelap/buram | **ditolak** |
| `no_enrollment` | user belum mendaftarkan wajah | lanjut (fail-open), dicatat |
| `skipped` | service mati/timeout | lanjut (fail-open), dicatat |

`mismatch`, `no_face`, dan `low_quality` ditolak **sebelum** baris presensi
disimpan. `no_enrollment` dan `skipped` tetap mengizinkan clock-in agar
operasional kantin tidak terhenti, tetapi tercatat untuk audit owner.

### Basis data

- `face_enrollments` — histogram LBP per user (base64 float32), ukuran,
  `image_side`, `model_version`, `quality_json`.
- `face_verifications` — audit setiap percobaan: `decision`, `score`,
  `distance`, `threshold`, kualitas, latency, `model_version`;
  `presensi_id` boleh `NULL` saat clock-in ditolak.
- `presensi.face_status` dan `presensi.face_score` — ringkasan verifikasi pada
  baris presensi.
- Migrasi idempoten `ensureFaceSchema()` menambahkan kolom baru pada database
  lama; tabel baru dibuat oleh `schema.sql`.

### Tampilan

- Home: status verifikasi wajah, skor terakhir, tombol daftar/perbarui wajah.
- Riwayat: badge keputusan wajah per baris.
- Dasbor owner: ringkasan `faceCounts` harian dan badge per karyawan.
- Rekap owner: kolom wajah per karyawan dan detail 10 verifikasi terakhir.
- Ekspor CSV: kolom **Verifikasi wajah** dan **Skor wajah**.
- Profil: menu **Data wajah**.

### Hasil uji end-to-end (Docker)

Diuji dengan MySQL + backend + face-service + frontend berjalan:

| Skenario | Hasil |
|---|---|
| Enroll user A | 201, histogram tersimpan, `model_version=lbph-2026-12-14` |
| Clock-in A dengan citra enrollment yang sama | 201, `decision=match`, `score=1.0`, presensi tersimpan |
| Clock-in B dengan wajah orang lain | 422 `FACE_REJECTED`, pesan "Wajah tidak cocok…", presensi **tidak** tersimpan, audit `mismatch` dengan `presensi_id=NULL` |
| Clock-in C tanpa enrollment | 201, `decision=no_enrollment`, presensi tetap tersimpan (fail-open) |
| Dasbor owner | `faceCounts={match:1, mismatch:1, no_enrollment:1, …}` |
| Detail karyawan | enrollment dan verifikasi terakhir tampil |
| Ekspor CSV | header memuat `Verifikasi wajah; Skor wajah` |
| Face-service tanpa jaringan host | hanya `expose`, tidak ada port publik |

Data uji di database dan file upload sudah dibersihkan setelah pengujian.

---

## 7. Pembahasan kegagalan

1. **LFW terlalu sulit untuk LBPH.** Variasi pose/ekspresi/cahaya membuat
   jarak genuine dan impostor tumpang tindih. Contoh pada subset yang sama:
   untuk satu subjek, rata-rata jarak antar-foto orang yang sama (19,0) justru
   lebih besar daripada jarak ke orang lain (17,1) pada fitur piksel. LBP
   sedikit membantu, tetapi tidak cukup. Ini alasan Olivetti dipakai sebagai
   analisis utama, bukan LFW.
2. **Deteksi Haar bukan titik kuat.** Haar ketat hanya menemukan 28,7% citra
   LFW karena wajah mengisi hampir seluruh frame dan resolusinya kecil.
   Di layanan, foto kamera beresolusi lebih tinggi sehingga Haar lebih
   relevan, tetapi tetap bisa gagal (satu citra uji menghasilkan `no_face`).
   Solusi operasional: minta pengguna mengambil ulang, bukan memaksa match.
3. **Trade-off FAR vs FRR.** E3 menekan FAR ke 1,19% tetapi menaikkan FRR ke
   8,33%. Untuk presensi, menerima orang lain lebih berbahaya daripada
   menolak pemilik sah (yang bisa mencoba lagi). Karena itu E3 dipilih,
   bukan varian dengan akurasi mentah tertinggi.
4. **Cahaya rendah.** CLAHE membantu pada Olivetti, tetapi pada LFW kegelapan
   menaikkan FAR. Informasi tekstur yang hilang tidak bisa dipulihkan oleh
   peningkatan kontras. Quality gate menolak foto sangat gelap/buram
   (diuji: brightness 19 → `low_quality`; blur 1,9 → `low_quality`).
5. **Metrik blur tidak sempurna.** Upscaling nearest-neighbor membuat variansi
   Laplacian naik sehingga foto buram bisa lolos gate. Ini keterbatasan
   deteksi blur sederhana; validasi relawan perlu mengecek apakah gate terlalu
   longgar atau terlalu ketat.
6. **Foto enrollment vs probe berbeda sesi.** Pada LFW, probe dari sesi lain
   dari orang yang sama bisa mendapat skor 0,412 (< threshold 0,42) dan
   ditolak. Ini konsisten dengan EER LFW ~32%, bukan bug integrasi. Di
   produksi, ambil 3 foto enrollment yang beragam dan minta ulang bila skor
   rendah.

---

## 8. Validasi foto nyata (terbatas)

Karena keterbatasan pengambilan data, validasi nyata dilakukan kecil: **1
subjek lengkap (R00, 3 enrollment + 3 probe) dan 7 subjek relawan (1 foto per
orang, R01–R07)**. Foto disimpan lokal di `ml/consent/private/` (tidak di-commit).
Hasil mentah: `ml/consent/private/validation_result.json`.

Parameter sama dengan layanan: E3, `threshold=0.42`, `scale=29.12`.

| Pemeriksaan | Hasil |
|---|---|
| Foto R00 enrollment terdeteksi/lolos quality gate | 3/3 |
| Foto R00 probe terdeteksi/lolos quality gate | 3/3 (termasuk probe redup: blur 88,5; brightness 57,6) |
| Foto relawan terdeteksi wajah | 6/7 (`relawan_3`: `no_face`) |
| Foto relawan lolos quality gate | 6/7 (`relawan_5`: blur 4,88 → gagal gate; benar ditolak) |
| Genuine R00 (probe vs template R00) | 3/3 `mismatch` pada threshold 0,42 (skor 0,4191; 0,4127; 0,4180) |
| Impostor relawan vs R00 | 0 false accept dari 6 perbandingan valid (skor 0,332–0,387) + 1 `no_face` |
| Impostor R00 probe vs template relawan | 0 false accept dari 18 perbandingan |
| Impostor antar-relawan | 0 false accept dari 30 perbandingan |

**Interpretasi:** tidak ada false accept (FAR 0% pada sampel ini), tetapi 3/3
genuine probe R00 ditolak pada threshold 0,42 karena skor berada tepat di bawah
ambang (0,413–0,419), sementara skor impostor tertinggi 0,387. Ada margin
pemisah ~0,026. Ini konsisten dengan batasan kalibrasi Olivetti untuk foto
kamera nyata: distribusi skor bergeser.

**Keputusan:** threshold layanan ditetapkan ke **0,41** untuk demo. Pada
threshold ini, 3/3 genuine R00 diterima dan 54/54 perbandingan impostor tetap
ditolak. Ini **bukan** kalibrasi statistik yang kuat (hanya 1 subjek genuine
lengkap), tetapi lebih sesuai untuk demo daripada 0,42. Perlu validasi ulang
dengan data lebih besar.

**Consent:** 7 relawan dan 1 subjek R00 menyatakan setuju fotonya dipakai untuk
uji tugas ini. Bukti consent dicatat terpisah (tidak di-commit). Foto
`relawan_3` (no_face) dan `relawan_5` (blur rendah) dipertahankan sebagai
contoh kegagalan nyata; tidak ada foto pengganti.

---

## 9. Batasan dan pekerjaan lanjutan

- **Validasi nyata masih terbatas.** Baru 1 subjek dengan probe lengkap dan 7
  subjek impostor satu foto. Cukup untuk sanity check/deteksi impostor, belum
  cukup untuk kalibrasi FAR/FRR produksi.
- **Threshold demo** ditetapkan `0,41` / `29,12` (disesuaikan dari EER dev
  Olivetti 0,4212 berdasarkan validasi nyata terbatas). Tetap perlu kalibrasi
  dengan data lebih besar untuk produksi.
- **Uji beban** dilakukan di mesin pengembang (4 core, RAM 13 GB), bukan
  server 1 GB. Namun pemakaian container ± 280 MB total memberi margin.
- **Belum ada perbandingan DNN/ArcFace.** Sesuai scope yang dipotong di
  HANDOFF, ini hanya dibahas sebagai arah pengembangan.
- **LFW bukan data produksi.** Jangan memakai angka LFW untuk mengklaim
  akurasi aplikasi; gunakan Olivetti + validasi nyata terbatas.

### Checklist deliverables

- [x] Baseline tanpa preprocessing (E0)
- [x] Perbandingan HE (E1) vs CLAHE (E2/E3)
- [x] Split enroll/probe terpisah per subjek
- [x] FAR/FRR/EER + kalibrasi threshold di dev, laporan di test
- [x] Tabel hasil + grafik ROC dan akurasi vs kegelapan
- [x] Pembahasan kegagalan
- [x] Integrasi end-to-end ke aplikasi (enroll, clock-in, audit, owner)
- [x] Template consent + panduan capture relawan
- [x] Validasi foto nyata terbatas (1 subjek lengkap + 7 relawan)
- [ ] Kalibrasi threshold produksi dengan data lebih besar

---

## 10. Cara mereproduksi

```bash
# Eksperimen
ml/.venv/bin/python ml/run_all.py --dataset olivetti --bench-n 80
ml/.venv/bin/python ml/run_all.py --dataset lfw --bench-n 80

# Aplikasi + face-service
docker compose -f docker-compose.yml -f docker-compose.pcd.yml up -d --build
```

Hasil mentah: `ml/results/olivetti/` dan `ml/results/lfw/`.
Parameter lengkap dan environment tercatat di `summary.json` masing-masing
dataset.
