# Eksperimen PCD — Verifikasi Wajah 1:1 (LBPH)

Folder ini berisi pipeline eksperimen untuk fitur verifikasi wajah pada
Presensi Kantin Kita. Tujuannya **bukan** mengenali siapa orangnya (1:N),
melainkan memastikan wajah yang memotret saat clock-in cocok dengan wajah
yang didaftarkan pemilik akun (1:1).

Pendekatan sengaja memakai OpenCV klasik supaya ringan di server dengan sisa
RAM ~1 GB dan tanpa GPU:

```
foto → resize (maks 640 px) → deteksi/crop wajah (Haar + margin)
     → peningkatan kontras (E0–E3) → bilateral filter
     → LBP 8-neighbor, grid 8×8, histogram 256 bin per sel
     → chi-square distance ke template enrollment
     → skor = 1 / (1 + distance/scale) → match bila skor ≥ threshold
```

## Struktur

```
ml/
  facecore/            # kode inti yang dipakai eksperimen DAN face-service
    preprocess.py      # E0–E3, bilateral, quality metrics, simulasi gelap
    detect.py          # Haar cascade, crop, center square
    lbph.py            # histogram LBP, chi-square, serialisasi base64
  src/                 # orkestrasi eksperimen
    config.py          # semua parameter yang dilaporkan
    dataset.py         # unduh/daftar LFW & Olivetti
    split.py           # split subjek dev/test, enroll/probe
    prepare.py         # cache bbox + metrik kualitas
    evaluate.py        # E0–E3, pasangan genuine/impostor, E4
    metrics.py         # ROC, EER, FAR/FRR, threshold
    plot.py            # ROC, severity, perbandingan varian
    bench_mem.py       # latency + RSS per varian
  run_all.py           # satu perintah untuk semua eksperimen
  results/<dataset>/   # artefak hasil (metrics, pairs, grafik)
  consent/             # template consent + panduan relawan
```

`ml/data/`, `ml/.venv/`, dan `ml/consent/private/` tidak masuk Git.

## Menjalankan

Dari root repo:

```bash
python3 -m venv ml/.venv
ml/.venv/bin/pip install -r ml/requirements.txt

# Olivetti (dataset terkontrol, analisis utama)
ml/.venv/bin/python ml/run_all.py --dataset olivetti --bench-n 80

# LFW (uji generalisasi, lebih sulit)
ml/.venv/bin/python ml/run_all.py --dataset lfw --bench-n 80
```

Dataset diunduh otomatis ke `ml/data/`. Hasil tiap dataset ditulis ke
`ml/results/<dataset>/` sehingga tidak saling menimpa. Opsi lain:

- `--variants E0,E1,E2,E3` — pilih varian.
- `--skip-bench` — lewati E5 (lebih cepat).
- `--refresh-detection` — hitung ulang cache bbox.
- `--out FOLDER` — tulis hasil ke folder lain.

## Varian yang diuji

| Kode | Perlakuan | Tujuan |
|---|---|---|
| **E0** | grayscale + bilateral, tanpa peningkatan kontras | baseline |
| **E1** | histogram equalization global + bilateral | pembanding HE |
| **E2** | CLAHE grayscale (clip 2.0, tile 8×8) + bilateral | usulan |
| **E3** | CLAHE kanal L pada LAB + bilateral | usulan, warna dipertahankan |
| **E4** | varian terpasang, probe disimulasikan gelap (γ) | ketahanan cahaya rendah |
| **E5** | latency + RSS per varian | kelayakan server |

Simulasi gelap memakai eksponen `1 + 2·severity` pada citra **BGR** (bukan
grayscale) ditambah noise Gaussian kecil dengan seed tetap, supaya E3 tetap
menerima informasi warna.

## Protokol evaluasi

1. **Split per subjek**, bukan per citra: 70% subjek untuk dev, 30% untuk test.
   Tidak ada subjek yang muncul di kedua sisi.
2. Untuk setiap subjek diambil **3 citra enrollment**; sisanya menjadi probe.
3. Setiap probe menghasilkan satu pasangan **genuine** (dibandingkan dengan
   template subjek sendiri) dan satu pasangan **impostor** (template subjek
   lain pada split yang sama), sehingga jumlah keduanya seimbang.
4. **Threshold dikalibrasi di dev set** (titik EER dan FAR target 5%), lalu
   angka yang dilaporkan diambil dari **test set**.
5. LFW funneled sudah ter-align sehingga bbox memakai **center crop
   deterministik**; Haar dengan ambang longgar hanya dicatat sebagai
   statistik pembanding. Foto kamera produksi tetap memakai Haar ketat.

## Hasil

### Olivetti (40 subjek, 400 citra; dev 28 / test 12 subjek)

| Varian | Dev EER | Dev AUC | Test EER | Test AUC | Akurasi | FAR | FRR | F1 |
|---|---|---|---|---|---|---|---|---|
| E0 | 6.12% | 0.9831 | 9.52% | 0.9670 | 93.45% | 2.38% | 10.71% | 0.9317 |
| E1 | 6.12% | 0.9821 | 8.33% | 0.9660 | 93.45% | 3.57% | 9.52% | 0.9325 |
| **E2** | **5.10%** | **0.9840** | **7.14%** | 0.9742 | **95.24%** | 2.38% | 7.14% | **0.9512** |
| **E3** | **5.10%** | 0.9839 | **7.14%** | **0.9759** | **95.24%** | **1.19%** | 8.33% | 0.9506 |

E2 dan E3 praktis seri di dev (selisih AUC 0.0001). **E3 dipakai untuk
layanan** karena mempertahankan warna dan memberi FAR test terendah
(1.19%), yang lebih penting untuk presensi dibanding menekan FRR.

### LFW (62 subjek, 3.023 citra; dev 43 / test 19 subjek)

| Varian | Dev EER | Dev AUC | Test EER | Test AUC | Akurasi | FAR | FRR |
|---|---|---|---|---|---|---|---|
| E0 | 32.30% | 0.7446 | 33.00% | 0.7407 | 65.46% | 43.52% | 25.57% |
| E1 | 32.06% | 0.7435 | 33.00% | 0.7350 | 64.73% | 44.33% | 26.20% |
| E2 | 31.66% | 0.7421 | 32.64% | 0.7378 | 65.28% | 43.43% | 26.02% |
| **E3** | 32.12% | **0.7460** | **32.37%** | 0.7359 | **65.59%** | **41.43%** | 27.38% |

LFW **tidak** dipakai untuk memilih model produksi. Hasil ini adalah bukti
batas LBPH pada citra unconstrained: bahkan
`cv2.face.LBPHFaceRecognizer` bawaan OpenCV hanya mencapai **31% rank-1**
pada subset yang sama. Pipeline kita tidak rusak; LBPH memang tidak cocok
untuk variasi pose/ekspresi/cahaya ekstrem.

### E4 — probe gelap (varian E3)

Olivetti:

| severity | Akurasi | FAR | FRR | EER |
|---|---|---|---|---|
| 0.35 | 95.24% | 2.38% | 7.14% | 4.76% |
| 0.50 | 95.24% | 2.38% | 7.14% | 5.95% |
| 0.65 | 96.43% | 1.19% | 5.95% | 4.76% |

LFW:

| severity | Akurasi | FAR | FRR | EER |
|---|---|---|---|---|
| 0.35 | 63.60% | 49.50% | 23.30% | 34.00% |
| 0.50 | 63.55% | 50.41% | 22.48% | 33.18% |
| 0.65 | 63.64% | 47.78% | 24.93% | 33.54% |

Pada Olivetti, CLAHE menormalkan kontras lokal sehingga penurunan cahaya
tidak banyak merusak akurasi (bahkan sedikit naik pada 0.65; sampel test
hanya 84 pasangan, jadi jangan dibaca berlebihan). Pada LFW, kegelapan
menaikkan FAR karena tekstur yang tersisa makin tidak diskriminatif.

### E5 — latency dan memori

| Dataset | Varian | Rata-rata | p95 | RSS proses |
|---|---|---|---|---|
| Olivetti | E0 / E1 / E2 / E3 | 2.04 / 2.09 / 2.36 / 2.66 ms | 2.99 / 2.82 / 3.54 / 3.52 ms | 186 MB |
| LFW | E0 / E1 / E2 / E3 | 2.93 / 2.38 / 2.71 / 3.08 ms | 3.75 / 3.25 / 3.41 / 4.25 ms | 426 MB* |

\* RSS LFW termasuk data LFW yang dimuat `scikit-learn`; angka ini bukan
RSS face-service. Face-service hanya memuat `facecore` + OpenCV, dan dibatasi
`mem_limit: 512m` di compose. Latency end-to-end lewat HTTP pada pengujian
lokal 44–377 ms (permintaan pertama lebih lambat karena cold start).

## Kalibrasi untuk layanan

Dari dev set Olivetti, varian E3:

- `scale = 29.1182` (median jarak genuine dev)
- `threshold_score = 0.4212` (titik EER dev)
- threshold FAR target 5% = `0.42187`

Nilai yang dipakai di `.env` / compose (disesuaikan ke 0,41 setelah validasi
nyata terbatas; lihat `plan/HASIL-PCD.md` bagian 8):

```env
FACE_VARIANT=E3
FACE_THRESHOLD=0.41
FACE_SCORE_SCALE=29.12
```

Skor dihitung `1 / (1 + distance/scale)`, jadi makin kecil jarak makin
mendekati 1. Threshold ini **wajib dikalibrasi ulang** dengan foto kamera
relawan; lihat `consent/README.md`.

## Artefak

Setiap folder `results/<dataset>/` berisi:

- `metrics.csv` — tabel E0–E3 (dev + test, FAR/FRR/EER/AUC/akurasi/F1)
- `severity.csv` — E4
- `latency.csv` — E5
- `pairs_E*.csv` — jarak setiap pasangan (audit)
- `roc_E*.csv` + `roc.png` — kurva ROC
- `severity.png` — akurasi vs tingkat kegelapan
- `variants.png` — perbandingan varian
- `summary.json` — parameter, environment, varian terbaik & varian deploy
- `faces.csv`, `split.csv` — cache deteksi dan split

## Catatan dan batasan

- LFW memakai `color=True` (deviasi dari HANDOFF) agar E3 benar-benar berbeda
  dari E2.
- Deteksi Haar ketat hanya menemukan 28.7% citra LFW; karena itu dataset
  ter-align memakai center crop. Untuk foto kamera, Haar ketat tetap dipakai.
- Hasil Olivetti/LFW adalah kalibrasi awal. Foto kamera nyata (jarak, pose,
  pencahayaan kantin) bisa berbeda; validasi relawan adalah langkah berikutnya.
- Jangan meng-commit foto relawan. `ml/consent/private/` sudah di-ignore.
