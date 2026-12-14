"""Konfigurasi eksperimen PCD.

Semua parameter yang dilaporkan di artikel diambil dari sini supaya mudah
direproduksi. Jangan mengubah nilai setelah eksperimen final dijalankan tanpa
memperbarui tabel hasil.
"""
from pathlib import Path

ML_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = ML_DIR / "data"
LFW_DIR = DATA_DIR / "lfw"
VOLUNTEER_DIR = DATA_DIR / "volunteers"
RESULTS_DIR = ML_DIR / "results"

SEED = 42

# ---- Dataset ---------------------------------------------------------------
LFW_MIN_FACES_PER_PERSON = 20
LFW_COLOR = True          # warna agar E3 (CLAHE kanal L LAB) berbeda dari E2
LFW_RESIZE = 1.0
ENROLL_K = 3              # jumlah citra enrollment per subjek
DEV_SUBJECT_FRACTION = 0.7

# ---- Pipeline (parameter wajib dilaporkan) --------------------------------
MAX_IMAGE_SIDE = 640
CROP_SIDE = 100
LBP_RADIUS = 1
LBP_POINTS = 8
LBP_GRID = (8, 8)
CLAHE_CLIP = 2.0
CLAHE_TILE = (8, 8)
BILATERAL_D = 5
BILATERAL_SIGMA_COLOR = 60.0
BILATERAL_SIGMA_SPACE = 60.0

# ---- Quality gate (dipakai service & browser) -----------------------------
QUALITY_BLUR_MIN = 40.0       # variansi Laplacian pada citra asli
QUALITY_BRIGHTNESS_MIN = 45.0
QUALITY_BRIGHTNESS_MAX = 220.0

# ---- Simulasi cahaya rendah ------------------------------------------------
# severity 0..1; makin besar makin gelap. Eksponen = 1 + 2*severity.
LOW_LIGHT_SEVERITIES = (0.35, 0.5, 0.65)
# Noise Gaussian kecil (skala 0-255) supaya simulasi tidak terlalu bersih.
LOW_LIGHT_NOISE_SIGMA = 6.0

# ---- Varian yang dipakai layanan -------------------------------------------
# E2 dan E3 berbagi dev EER yang sama; E3 dipilih karena mempertahankan warna
# (CLAHE pada kanal L) dan memberi FAR test terendah.
DEPLOY_VARIANT = "E3"

# ---- Threshold -------------------------------------------------------------
TARGET_FAR = 0.05
SCORE_SCALE_FALLBACK = 20.0

VARIANTS = {
    "E0": "tanpa peningkatan kontras (grayscale + bilateral)",
    "E1": "histogram equalization global + bilateral",
    "E2": "CLAHE grayscale (clip=2.0, tile=8x8) + bilateral",
    "E3": "CLAHE kanal L pada LAB (clip=2.0, tile=8x8) + bilateral",
}
