# Verifikasi Wajah 1:1 Berbasis CLAHE dan LBP Histogram pada Sistem Presensi Kantin Kita

> Draf artikel (4–6 halaman). Ekspor ke PDF sebelum submit.  
> Gambar: `ml/results/olivetti/roc.png`, `ml/results/olivetti/severity.png`, `ml/results/olivetti/variants.png`.

## Abstrak
Penelitian/tugas ini mengintegrasikan verifikasi wajah 1:1 ke sistem presensi "Presensi Kantin Kita" untuk memastikan foto clock-in berasal dari pemilik akun. Metode yang dipakai adalah OpenCV klasik: deteksi wajah Haar cascade, peningkatan kontras CLAHE (kanal L pada ruang LAB), bilateral filter, ekstraksi fitur Local Binary Pattern (LBP) histogram, dan pencocokan chi-square dengan threshold terkalibrasi. Metode dipilih karena server memiliki keterbatasan RAM (~1 GB) dan tanpa GPU. Evaluasi pada dataset Olivetti (40 subjek, 400 citra, split per subjek) menunjukkan varian E3 (CLAHE-LAB) mencapai EER 7,14%, AUC 0,9759, akurasi 95,24%, FAR 1,19%, FRR 8,33% pada test set. Pada LFW, performa turun (EER 32,37%) sehingga LFW dipakai sebagai bukti limitasi LBPH pada kondisi unconstrained. Sistem di-deploy sebagai face-service FastAPI stateless dengan latensi p95 86 ms dan RSS puncak 66 MB.

## 1. Pendahuluan
Presensi berbasis foto masih rentan penyalahgunaan: pengguna dapat mengirim foto lama atau foto orang lain. Fitur yang dibutuhkan bukan pengenalan identitas 1:N, melainkan verifikasi 1:1: apakah wajah saat clock-in cocok dengan wajah yang didaftarkan akun tersebut.

Tantangan utama: (1) kondisi cahaya kantin tidak stabil, (2) server terbatas (RAM ~1 GB, tanpa GPU), (3) integrasi harus aman terhadap kegagalan layanan (fail-open untuk operasional). Oleh karena itu dipilih pipeline klasik berbasis CLAHE dan LBP yang ringan.

**Tujuan:** mengimplementasikan dan mengevaluasi verifikasi wajah 1:1 pada aplikasi presensi, serta mengukur dampak preprocessing terhadap akurasi, FAR/FRR, dan ketahanan cahaya rendah.

## 2. Metode

### 2.1 Pipeline
1. Input foto (resize maks. 640 px).
2. Deteksi wajah (Haar cascade) dan crop 100×100 dengan margin.
3. Preprocessing: grayscale/LAB + CLAHE + bilateral filter.
4. Ekstraksi fitur: LBP `radius=1`, `points=8`, grid `8x8`, 256 bin per sel (16.384 nilai).
5. Pencocokan: chi-square distance antara histogram probe dan template enrollment (mean histogram 3 foto).
6. Skor: `score = 1 / (1 + distance/scale)`. Keputusan `match` jika `score >= threshold`.

### 2.2 Varian eksperimen
| Kode | Perlakuan |
|---|---|
| E0 | Grayscale + bilateral (tanpa peningkatan kontras), baseline |
| E1 | Histogram Equalization global + bilateral |
| E2 | CLAHE grayscale (clip 2.0, tile 8x8) + bilateral |
| E3 | CLAHE kanal L pada LAB + bilateral |
| E4 | E3 dengan simulasi probe gelap (severity 0.35/0.5/0.65) |
| E5 | Pengukuran latency dan RSS |

### 2.3 Dataset dan protokol
- **Olivetti** (sklearn): 40 subjek, 400 citra, kondisi relatif terkontrol.
- **LFW** (sklearn, `color=True`): 62 subjek (>=20 citra/subjek), 3.023 citra, unconstrained.
- Split per subjek (bukan per citra): 70% dev / 30% test.
- Enrollment 3 citra per subjek; sisanya probe.
- Tiap probe menghasilkan 1 pasangan genuine dan 1 impostor (seimbang).
- Threshold dikalibrasi di dev set (EER); metrik dilaporkan di test set.

Metrik: FAR, FRR, EER, AUC, akurasi, precision, recall, F1.

## 3. Hasil dan Pembahasan

### 3.1 Hasil Olivetti (utama)
| Varian | Dev EER | Dev AUC | Test EER | Test AUC | Akurasi | FAR | FRR | F1 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| E0 | 6.12% | 0.9831 | 9.52% | 0.9670 | 93.45% | 2.38% | 10.71% | 0.9317 |
| E1 | 6.12% | 0.9821 | 8.33% | 0.9660 | 93.45% | 3.57% | 9.52% | 0.9325 |
| E2 | 5.10% | 0.9840 | 7.14% | 0.9742 | 95.24% | 2.38% | 7.14% | 0.9512 |
| E3 | 5.10% | 0.9839 | 7.14% | 0.9759 | 95.24% | 1.19% | 8.33% | 0.9506 |

CLAHE (E2/E3) menurunkan EER dibanding baseline E0 (9,52% → 7,14% test) dan menaikkan AUC. E3 dipilih untuk layanan karena FAR test paling rendah (1,19%) dengan warna tetap dipertahankan.

**Gambar 1.** ROC Olivetti (`ml/results/olivetti/roc.png`).  
**Gambar 2.** Perbandingan varian (`ml/results/olivetti/variants.png`).

### 3.2 Hasil LFW (limitasi)
| Varian | Test EER | Test AUC | Akurasi | FAR | FRR |
|---|---:|---:|---:|---:|---:|
| E0 | 33.00% | 0.7407 | 65.46% | 43.52% | 25.57% |
| E1 | 33.00% | 0.7350 | 64.73% | 44.33% | 26.20% |
| E2 | 32.64% | 0.7378 | 65.28% | 43.43% | 26.02% |
| E3 | 32.37% | 0.7359 | 65.59% | 41.43% | 27.38% |

LFW menunjukkan limitasi LBPH pada citra unconstrained (pose/ekspresi/cahaya bervariasi). Hasil LFW tidak dipakai sebagai klaim akurasi aplikasi.

### 3.3 E4 — Cahaya rendah (E3)
| Dataset | Severity | Akurasi | FAR | FRR | EER |
|---|---:|---:|---:|---:|---:|
| Olivetti | 0.35 | 95.24% | 2.38% | 7.14% | 4.76% |
| Olivetti | 0.50 | 95.24% | 2.38% | 7.14% | 5.95% |
| Olivetti | 0.65 | 96.43% | 1.19% | 5.95% | 4.76% |
| LFW | 0.35 | 63.60% | 49.50% | 23.30% | 34.00% |
| LFW | 0.50 | 63.55% | 50.41% | 22.48% | 33.18% |
| LFW | 0.65 | 63.64% | 47.78% | 24.93% | 33.54% |

Pada Olivetti, CLAHE menjaga performa saat probe digelapkan. Pada LFW, degradasi tetap besar karena variasi non-pencahayaan dominan.

**Gambar 3.** Akurasi vs severity (`ml/results/olivetti/severity.png`).

### 3.4 E5 — Resource/latency
| Komponen | Hasil |
|---|---|
| Latency E3 (Olivetti, proses) | rata-rata 2.66 ms, p95 3.52 ms |
| RSS proses E3 (Olivetti) | 186 MB |
| Face-service idle/puncak (Docker) | ~51 MB / 66 MB |
| End-to-end /analyze (Docker, 30 req) | p50 73 ms, p95 86 ms |
| Total stack container | ~280 MB (face-service 52 MB, backend 29 MB, MySQL 174 MB, frontend 11 MB) |

Memenuhi batas p95 <= 800 ms dan RSS service <= 300 MB.

### 3.5 Validasi nyata terbatas
Validasi dilakukan pada 8 orang (1 subjek lengkap R00: 3 enroll + 3 probe; 7 relawan 1 foto). Hasil: 0 false accept pada 54 perbandingan impostor; 3/3 genuine R00 awalnya di bawah threshold 0.42 (skor 0.4127–0.4191) sehingga threshold demo disesuaikan ke 0.41. Terdapat 1 kasus `no_face` dan 1 kasus `low_quality` (blur rendah) yang benar ditolak. Validasi ini terbatas dan bukan kalibrasi produksi.

## 4. Integrasi Sistem
Face-service FastAPI bersifat stateless. Backend Node menyimpan template histogram di MySQL (`face_enrollments`) dan mengirimnya saat `/analyze`. Keputusan disimpan sebagai audit (`face_verifications`) dan ringkasan di tabel presensi (`face_status`, `face_score`).

Kebijakan fail-open: `no_enrollment` dan `skipped` tetap mengizinkan clock-in agar operasional tidak berhenti, tetapi tercatat. `mismatch/no_face/low_quality` ditolak.

## 5. Pembahasan Kegagalan
- LBPH sensitif pada pose/ekspresi ekstrem (terlihat pada LFW).
- Haar dapat gagal deteksi pada sudut/resolusi tertentu.
- Blur gate sederhana dapat salah pada kasus upscale; perlu validasi data kamera nyata.
- Threshold sensitif terhadap domain (Olivetti vs kamera nyata).

## 6. Kesimpulan
Pipeline CLAHE-LAB + LBP histogram efektif untuk verifikasi 1:1 pada data terkontrol (Olivetti) dengan EER 7,14% dan FAR 1,19%, serta cukup ringan untuk server terbatas. Integrasi ke aplikasi presensi berhasil dengan audit dan fail-open. Keterbatasan utama adalah performa pada kondisi unconstrained dan kebutuhan kalibrasi threshold dengan data kamera nyata lebih banyak.

## Daftar Pustaka (isi sesuai format kelas)
- Ahonen, T., Hadid, A., Pietikäinen, M. (2006). Face Description with Local Binary Patterns.
- Zuiderveld, K. (1994). Contrast Limited Adaptive Histogram Equalization.
- OpenCV Documentation: Haar Cascades, LBPH, CLAHE.
- Dataset: Olivetti Faces / LFW (scikit-learn).