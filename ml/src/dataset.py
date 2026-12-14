"""Unduh dan cache dataset publik (LFW utama, Olivetti fallback)."""
from __future__ import annotations

import csv
from pathlib import Path

import cv2
import numpy as np

from . import config


def _write_manifest(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(
            fh,
            fieldnames=["image_index", "subject_id", "subject_name", "path", "source"],
        )
        writer.writeheader()
        writer.writerows(rows)


def _read_manifest(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def _save_images(images: np.ndarray, labels: np.ndarray, names: list[str],
                 out_dir: Path, source: str, color: bool) -> list[dict]:
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    for idx, (img, label) in enumerate(zip(images, labels)):
        arr = np.asarray(img)
        if arr.dtype != np.uint8:
            if float(arr.max()) <= 1.0:
                arr = np.clip(arr * 255.0, 0, 255).astype(np.uint8)
            else:
                arr = np.clip(arr, 0, 255).astype(np.uint8)
        if color and arr.ndim == 3:
            arr = cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)
        elif arr.ndim == 3 and arr.shape[2] == 3:
            arr = cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)
        fname = f"{idx:05d}.jpg"
        cv2.imwrite(str(out_dir / fname), arr, [cv2.IMWRITE_JPEG_QUALITY, 95])
        rows.append({
            "image_index": idx,
            "subject_id": int(label),
            "subject_name": names[int(label)] if int(label) < len(names) else str(label),
            "path": str((out_dir / fname).relative_to(config.ML_DIR)),
            "source": source,
        })
    return rows


def ensure_lfw() -> list[dict]:
    manifest = config.LFW_DIR / "manifest.csv"
    images_dir = config.LFW_DIR / "images"
    if manifest.exists() and images_dir.exists() and any(images_dir.iterdir()):
        return _read_manifest(manifest)

    from sklearn.datasets import fetch_lfw_people

    print("[dataset] Mengunduh LFW (min_faces_per_person="
          f"{config.LFW_MIN_FACES_PER_PERSON}, color={config.LFW_COLOR})…")
    lfw = fetch_lfw_people(
        data_home=str(config.DATA_DIR / "sklearn"),
        min_faces_per_person=config.LFW_MIN_FACES_PER_PERSON,
        resize=config.LFW_RESIZE,
        color=config.LFW_COLOR,
        funneled=True,
    )
    rows = _save_images(
        lfw.images, lfw.target, list(lfw.target_names),
        images_dir, source="lfw", color=config.LFW_COLOR,
    )
    _write_manifest(manifest, rows)
    print(f"[dataset] LFW siap: {len(rows)} citra / {len(lfw.target_names)} subjek.")
    return rows


def ensure_olivetti() -> list[dict]:
    manifest = config.DATA_DIR / "olivetti" / "manifest.csv"
    images_dir = config.DATA_DIR / "olivetti" / "images"
    if manifest.exists() and images_dir.exists() and any(images_dir.iterdir()):
        return _read_manifest(manifest)

    from sklearn.datasets import fetch_olivetti_faces

    print("[dataset] LFW gagal/ tidak dipilih; memakai Olivetti (40 subjek, 400 citra)…")
    data = fetch_olivetti_faces(data_home=str(config.DATA_DIR / "sklearn"))
    rows = _save_images(
        data.images, data.target, [f"orang-{i}" for i in range(40)],
        images_dir, source="olivetti", color=False,
    )
    _write_manifest(manifest, rows)
    print(f"[dataset] Olivetti siap: {len(rows)} citra / 40 subjek.")
    return rows


def ensure_dataset(kind: str = "auto") -> list[dict]:
    if kind == "olivetti":
        return ensure_olivetti()
    try:
        return ensure_lfw()
    except Exception as exc:  # noqa: BLE001
        print(f"[dataset] Gagal menyiapkan LFW: {exc}")
        if kind == "lfw":
            raise
        return ensure_olivetti()


def load_image(row: dict) -> np.ndarray:
    path = config.ML_DIR / row["path"]
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None:
        raise FileNotFoundError(f"Citra tidak terbaca: {path}")
    return img
