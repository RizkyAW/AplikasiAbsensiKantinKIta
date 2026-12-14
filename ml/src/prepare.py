"""Cache deteksi wajah + metrik kualitas untuk semua citra.

LFW funneled sudah ter-align: wajah mengisi sebagian besar frame. Deteksi Haar
dengan ambang ketat justru menolak citra kecil 94x125. Karena itu untuk dataset
ter-align bbox memakai center square deterministik, dan Haar hanya dicatat
sebagai statistik pembanding. Foto kamera produksi (face-service) tetap memakai
Haar dengan ambang ketat dan menolak wajah yang tidak terdeteksi.
"""
from __future__ import annotations

import csv

import cv2

from . import config
from .dataset import load_image
from facecore.detect import center_square, detect_face
from facecore.preprocess import quality_metrics, resize_max_side, to_gray


FIELDS = ["image_index", "bbox", "detected", "haar_found", "blur",
          "brightness", "width", "height", "source"]


def _read(path):
    with path.open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def _center_bbox(gray) -> tuple[int, int, int, int]:
    x, y, side = center_square(gray)
    return x, y, side, side


def prepare_faces(rows: list[dict], *, reuse: bool = True,
                  prealigned: bool | None = None,
                  min_size: int = 40) -> list[dict]:
    """Siapkan bbox untuk semua citra.

    ``prealigned`` default True untuk dataset LFW/olivetti (sudah ter-align),
    False untuk foto relawan. Bisa dipaksa lewat argumen.
    """
    out_path = config.RESULTS_DIR / "faces.csv"
    if reuse and out_path.exists():
        cached = _read(out_path)
        if len(cached) >= len(rows) and "haar_found" in (cached[0] if cached else {}):
            print(f"[detect] Memakai cache {out_path} ({len(cached)} citra).")
            return cached

    results = []
    total = len(rows)
    haar_hits = 0
    for i, row in enumerate(rows, start=1):
        img = load_image(row)
        img = resize_max_side(img, config.MAX_IMAGE_SIDE)
        gray = to_gray(img)
        metrics = quality_metrics(gray)

        # Haar longgar hanya untuk statistik; ambang produksi tetap ketat.
        haar = detect_face(gray, min_size=min_size, min_neighbors=3,
                           scale_factor=1.05)
        if haar is not None:
            haar_hits += 1

        use_center = prealigned
        if use_center is None:
            use_center = row.get("source", "lfw") in ("lfw", "olivetti")
        bbox = _center_bbox(gray) if use_center else haar

        results.append({
            "image_index": row["image_index"],
            "bbox": "" if bbox is None else ",".join(str(v) for v in bbox),
            "detected": 0 if bbox is None else 1,
            "haar_found": 0 if haar is None else 1,
            "blur": metrics["blur"],
            "brightness": metrics["brightness"],
            "width": gray.shape[1],
            "height": gray.shape[0],
            "source": row.get("source", ""),
        })
        if i % 500 == 0 or i == total:
            print(f"[detect] {i}/{total} citra • Haar longgar {haar_hits}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(results)
    print(f"[detect] Haar longgar (pembanding): {haar_hits}/{total} = "
          f"{haar_hits / max(1, total):.1%}; bbox eksperimen = center crop.")
    return results


def load_faces(path=None) -> dict[str, dict]:
    src = path or (config.RESULTS_DIR / "faces.csv")
    return {r["image_index"]: r for r in _read(src)}


def parse_bbox(value: str):
    if not value:
        return None
    return tuple(int(v) for v in value.split(","))
