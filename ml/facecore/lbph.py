"""LBP 8-neighbor + histogram grid + chi-square.

Implementasi manual ini sengaja tidak memakai ``cv2.face.LBPHFaceRecognizer``
untuk verifikasi. ``train()`` mengumpulkan semua identitas sekaligus sehingga
setiap karyawan baru memaksa retrain. Di sini histogram dihitung per citra,
disimpan per user, lalu dibandingkan dengan chi-square.
"""
from __future__ import annotations

import base64

import numpy as np

HIST_BINS = 256
DEFAULT_GRID = (8, 8)
HIST_SIZE = DEFAULT_GRID[0] * DEFAULT_GRID[1] * HIST_BINS


def lbp_codes(gray: np.ndarray) -> np.ndarray:
    """Kode LBP 8 tetangga (P=8, R=1), bentuk (h-2, w-2), uint8."""
    if gray.ndim != 2:
        raise ValueError("lbp_codes membutuhkan citra grayscale 2D.")
    g = gray.astype(np.int16)
    h, w = g.shape
    if h < 3 or w < 3:
        raise ValueError("Citra terlalu kecil untuk LBP.")

    center = g[1:h - 1, 1:w - 1]
    code = np.zeros(center.shape, dtype=np.uint8)
    # Urutan tetangga searah jarum jam mulai kiri-atas.
    offsets = ((-1, -1), (-1, 0), (-1, 1), (0, 1),
               (1, 1), (1, 0), (1, -1), (0, -1))
    for bit, (dy, dx) in enumerate(offsets):
        neighbor = g[1 + dy:h - 1 + dy, 1 + dx:w - 1 + dx]
        code |= ((neighbor >= center).astype(np.uint8) << bit)
    return code


def lbp_histogram(gray: np.ndarray, grid: tuple[int, int] = DEFAULT_GRID,
                  normalize: bool = True) -> np.ndarray:
    """Histogram LBP per sel grid, digabung menjadi vektor float32.

    Ukuran default 8x8 sel x 256 bin = 16.384 nilai (16 KB saat float32),
    sama seperti ukuran histogram LBPH OpenCV pada demo.
    """
    codes = lbp_codes(gray)
    h, w = codes.shape
    gh, gw = grid
    if gh <= 0 or gw <= 0:
        raise ValueError("grid harus positif.")
    ys = np.linspace(0, h, gh + 1).astype(int)
    xs = np.linspace(0, w, gw + 1).astype(int)

    parts = []
    for i in range(gh):
        for j in range(gw):
            cell = codes[ys[i]:ys[i + 1], xs[j]:xs[j + 1]]
            hist = np.bincount(cell.ravel(), minlength=HIST_BINS).astype(np.float32)
            if normalize:
                total = float(hist.sum())
                hist = hist / total if total > 0 else np.full(HIST_BINS, 1.0 / HIST_BINS, np.float32)
            parts.append(hist)
    return np.concatenate(parts).astype(np.float32, copy=False)


def normalize_histogram(hist: np.ndarray, grid: tuple[int, int] = DEFAULT_GRID) -> np.ndarray:
    out = np.asarray(hist, dtype=np.float32).reshape(grid[0] * grid[1], HIST_BINS).copy()
    sums = out.sum(axis=1, keepdims=True)
    sums[sums == 0] = 1.0
    out /= sums
    return out.ravel()


def mean_histogram(hists: list[np.ndarray],
                   grid: tuple[int, int] = DEFAULT_GRID) -> np.ndarray:
    """Rata-rata beberapa histogram enrollment, lalu normalisasi per sel."""
    if not hists:
        raise ValueError("Tidak ada histogram untuk dirata-rata.")
    stacked = np.stack([np.asarray(h, dtype=np.float32) for h in hists], axis=0)
    return normalize_histogram(stacked.mean(axis=0), grid)


def chi_square(a: np.ndarray, b: np.ndarray) -> float:
    """Jarak chi-square; makin kecil makin mirip."""
    a = np.asarray(a, dtype=np.float64)
    b = np.asarray(b, dtype=np.float64)
    if a.shape != b.shape:
        raise ValueError("Ukuran histogram tidak sama.")
    diff = a - b
    return float(np.sum((diff * diff) / (a + b + 1e-10)))


def distance_to_score(distance: float, scale: float = 20.0) -> float:
    """Petakan jarak (makin kecil makin mirip) ke skor 0..1 (makin besar mirip)."""
    if scale <= 0:
        raise ValueError("scale harus > 0.")
    return float(1.0 / (1.0 + max(0.0, float(distance)) / float(scale)))


def histogram_to_b64(hist: np.ndarray) -> str:
    raw = np.asarray(hist, dtype="<f4").tobytes()
    return base64.b64encode(raw).decode("ascii")


def histogram_from_b64(value: str) -> np.ndarray:
    try:
        raw = base64.b64decode(value, validate=True)
    except Exception as exc:  # noqa: BLE001
        raise ValueError("Histogram base64 tidak valid.") from exc
    hist = np.frombuffer(raw, dtype="<f4")
    if hist.size != HIST_SIZE:
        raise ValueError(f"Ukuran histogram harus {HIST_SIZE}, diterima {hist.size}.")
    return hist.astype(np.float32, copy=True)
