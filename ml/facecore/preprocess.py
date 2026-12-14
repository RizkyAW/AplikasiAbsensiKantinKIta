"""Operasi pra-pemrosesan citra yang dipakai eksperimen dan face-service.

Fungsi di modul ini sengaja tidak bergantung pada state global supaya mudah
diuji dan dipakai ulang di FastAPI.
"""
from __future__ import annotations

import cv2
import numpy as np


def to_gray(img: np.ndarray) -> np.ndarray:
    """Ubah BGR/gray menjadi grayscale uint8."""
    if img is None:
        raise ValueError("Citra kosong.")
    if img.ndim == 2:
        return img.astype(np.uint8, copy=False)
    if img.shape[2] == 4:
        img = cv2.cvtColor(img, cv2.COLOR_BGRA2BGR)
    return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)


def resize_max_side(img: np.ndarray, max_side: int = 640) -> np.ndarray:
    """Perkecil citra agar sisi terpanjang <= max_side. Tidak memperbesar."""
    h, w = img.shape[:2]
    longest = max(h, w)
    if longest <= max_side:
        return img
    scale = max_side / float(longest)
    size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
    interp = cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR
    return cv2.resize(img, size, interpolation=interp)


def clahe_gray(gray: np.ndarray, clip: float = 2.0,
               tile: tuple[int, int] = (8, 8)) -> np.ndarray:
    return cv2.createCLAHE(clipLimit=clip, tileGridSize=tile).apply(gray)


def clahe_lab(img: np.ndarray, clip: float = 2.0,
              tile: tuple[int, int] = (8, 8)) -> np.ndarray:
    """CLAHE pada kanal L di ruang warna LAB, lalu kembalikan BGR."""
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l_chan, a_chan, b_chan = cv2.split(lab)
    l_chan = cv2.createCLAHE(clipLimit=clip, tileGridSize=tile).apply(l_chan)
    return cv2.cvtColor(cv2.merge((l_chan, a_chan, b_chan)), cv2.COLOR_LAB2BGR)


def bilateral(gray: np.ndarray, d: int = 5,
              sigma_color: float = 60.0,
              sigma_space: float = 60.0) -> np.ndarray:
    return cv2.bilateralFilter(gray, d, sigma_color, sigma_space)


def enhance(img: np.ndarray, variant: str, *, apply_bilateral: bool = True) -> np.ndarray:
    """Terapkan skema peningkatan kontras E0-E3 dan kembalikan grayscale.

    Bilateral dipakai di semua varian supaya perbandingan hanya mengisolasi
    skema kontras. E0 = tanpa peningkatan kontras.
    """
    gray = to_gray(img)
    variant = variant.upper()

    if variant == "E0":
        out = gray
    elif variant == "E1":
        out = cv2.equalizeHist(gray)
    elif variant == "E2":
        out = clahe_gray(gray)
    elif variant == "E3":
        out = to_gray(clahe_lab(img))
    else:
        raise ValueError(f"Varian tidak dikenal: {variant}")

    if apply_bilateral:
        out = bilateral(out)
    return out


def simulate_low_light(img: np.ndarray, severity: float,
                       noise_sigma: float = 0.0,
                       seed: int | None = None) -> np.ndarray:
    """Redupkan citra secara non-linear dan (opsional) tambahkan noise.

    severity 0 = terang, 1 = sangat gelap. Eksponen 1 + 2*severity dipilih
    supaya 0.35/0.5/0.65 memberi tiga tingkat kegelapan yang terpisah jelas.
    Bekerja untuk grayscale maupun BGR supaya E3 (LAB) tetap punya informasi
    warna saat diuji pada kondisi gelap.
    """
    if not 0.0 <= severity <= 1.0:
        raise ValueError("severity harus di antara 0 dan 1.")
    exponent = 1.0 + 2.0 * float(severity)
    norm = img.astype(np.float32) / 255.0
    out = (norm ** exponent) * 255.0
    if noise_sigma > 0:
        rng = np.random.default_rng(seed)
        out = out + rng.normal(0.0, float(noise_sigma), out.shape)
    return np.clip(out, 0, 255).astype(np.uint8)


def quality_metrics(gray: np.ndarray) -> dict:
    """Metrik kualitas ringan yang juga bisa dihitung di browser."""
    lap = cv2.Laplacian(gray, cv2.CV_64F)
    return {
        "blur": round(float(lap.var()), 2),
        "brightness": round(float(gray.mean()), 2),
    }


def quality_pass(metrics: dict, *, blur_min: float = 40.0,
                 brightness_min: float = 45.0,
                 brightness_max: float = 220.0) -> bool:
    return (
        metrics["blur"] >= blur_min
        and brightness_min <= metrics["brightness"] <= brightness_max
    )
