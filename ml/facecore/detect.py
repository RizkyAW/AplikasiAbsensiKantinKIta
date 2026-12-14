"""Deteksi wajah Haar Cascade dan crop wajah."""
from __future__ import annotations

import cv2
import numpy as np

_CASCADE_PATH = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
_CASCADE = cv2.CascadeClassifier(_CASCADE_PATH)


def cascade_ready() -> bool:
    return not _CASCADE.empty()


def detect_face(gray: np.ndarray, min_size: int = 40,
                min_neighbors: int = 5,
                scale_factor: float = 1.1) -> tuple[int, int, int, int] | None:
    """Kembalikan bbox wajah terbesar (x, y, w, h) atau None.

    ``min_neighbors`` boleh diturunkan untuk citra kecil yang sudah ter-align
    seperti LFW; untuk foto kamera produksi tetap 5 supaya false positive
    ditekan.
    """
    faces = _CASCADE.detectMultiScale(
        gray,
        scaleFactor=scale_factor,
        minNeighbors=min_neighbors,
        minSize=(min_size, min_size),
    )
    if len(faces) == 0:
        return None
    x, y, w, h = max(faces, key=lambda b: int(b[2]) * int(b[3]))
    return int(x), int(y), int(w), int(h)


def center_square(gray: np.ndarray) -> tuple[int, int, int]:
    h, w = gray.shape[:2]
    side = min(h, w)
    x = (w - side) // 2
    y = (h - side) // 2
    return x, y, side


def crop_face(gray: np.ndarray, bbox: tuple[int, int, int, int] | None,
              side: int = 100, margin: float = 0.15,
              fallback_center: bool = False) -> np.ndarray | None:
    """Crop wajah + margin, lalu resize ke side x side.

    fallback_center dipakai untuk dataset LFW yang sudah ter-align: kalau Haar
    gagal, crop tengah tetap memberi perbandingan yang adil. Untuk citra kamera
    produksi, fallback harus False supaya wajah yang tidak terdeteksi ditolak.
    """
    h, w = gray.shape[:2]
    if bbox is None:
        if not fallback_center:
            return None
        x, y, base = center_square(gray)
        bbox = (x, y, base, base)

    x, y, bw, bh = bbox
    pad_x = int(round(bw * margin))
    pad_y = int(round(bh * margin))
    x0 = max(0, x - pad_x)
    y0 = max(0, y - pad_y)
    x1 = min(w, x + bw + pad_x)
    y1 = min(h, y + bh + pad_y)
    if x1 <= x0 or y1 <= y0:
        return None
    crop = gray[y0:y1, x0:x1]
    return cv2.resize(crop, (side, side), interpolation=cv2.INTER_AREA)
