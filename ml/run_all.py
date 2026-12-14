#!/usr/bin/env python3
"""Satu perintah: dataset → split → deteksi → E0-E5 → results/.

Jalankan dari root repo:
    ml/.venv/bin/python ml/run_all.py
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import platform
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import cv2  # noqa: E402
import numpy as np  # noqa: E402
import sklearn  # noqa: E402

from src import config  # noqa: E402
from src.dataset import ensure_dataset  # noqa: E402
from src.evaluate import evaluate_low_light, evaluate_variant  # noqa: E402
from src.plot import plot_roc, plot_severity, plot_variants  # noqa: E402
from src.prepare import load_faces, prepare_faces  # noqa: E402
from src.split import build_split, save_split, split_summary  # noqa: E402


def _write_csv(path: Path, rows: list[dict], fields: list[str]) -> None:
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def _run_bench(variant: str, n: int) -> dict | None:
    env = dict(os.environ)
    env.setdefault("OMP_NUM_THREADS", "1")
    env.setdefault("OPENBLAS_NUM_THREADS", "1")
    cmd = [sys.executable, "-m", "src.bench_mem", "--variant", variant, "--n", str(n),
           "--results", str(config.RESULTS_DIR)]
    proc = subprocess.run(cmd, cwd=str(config.ML_DIR), env=env,
                          capture_output=True, text=True)
    if proc.returncode != 0:
        print(f"[E5] Gagal bench {variant}: {proc.stderr.strip()}")
        return None
    line = proc.stdout.strip().splitlines()[-1]
    return json.loads(line)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", default="auto",
                        choices=["auto", "lfw", "olivetti"])
    parser.add_argument("--variants", default="E0,E1,E2,E3")
    parser.add_argument("--out", default="",
                        help="Folder hasil (default: ml/results/<dataset>)")
    parser.add_argument("--refresh-detection", action="store_true")
    parser.add_argument("--skip-bench", action="store_true")
    parser.add_argument("--bench-n", type=int, default=100)
    args = parser.parse_args()

    print("=" * 64)
    print("PCD — verifikasi wajah LBPH untuk Presensi Kantin Kita")
    print("=" * 64)

    rows = ensure_dataset(args.dataset)
    source = (rows[0].get("source") if rows else "") or "dataset"

    # Hasil tiap dataset dipisah supaya LFW dan Olivetti tidak saling menimpa.
    config.RESULTS_DIR = (Path(args.out) if args.out
                          else config.RESULTS_DIR / source).resolve()
    config.RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    print(f"[out] Dataset: {source} • hasil: {config.RESULTS_DIR}")

    split_rows = build_split(rows)
    save_split(split_rows)
    summary_split = split_summary(split_rows)
    print(f"[split] {summary_split}")

    faces = prepare_faces(rows, reuse=not args.refresh_detection)
    faces_map = {r["image_index"]: r for r in faces}
    detected = sum(int(r["detected"]) for r in faces)
    face_found_rate = round(detected / max(1, len(faces)), 4)

    variants = [v.strip().upper() for v in args.variants.split(",") if v.strip()]
    results = []
    for variant in variants:
        results.append(evaluate_variant(variant, split_rows, faces_map))

    fields = list(results[0].keys())
    _write_csv(config.RESULTS_DIR / "metrics.csv", results, fields)

    # Pemilihan varian memakai dev set saja (AUC dev tertinggi, lalu EER dev),
    # supaya test set tetap bersih untuk pelaporan.
    best = max(results, key=lambda r: (r["dev_auc"], -r["dev_eer"]))
    print(f"[best] Varian terbaik (dev): {best['variant']} "
          f"(dev AUC={best['dev_auc']}, dev EER={best['dev_eer']})")

    deploy = next((r for r in results if r["variant"] == config.DEPLOY_VARIANT),
                  best)
    print(f"[deploy] Varian layanan: {deploy['variant']} "
          f"(scale={deploy['scale']}, threshold={deploy['threshold_score']})")
    severity_rows = evaluate_low_light(
        deploy["variant"], split_rows, faces_map,
        scale=deploy["scale"], threshold=deploy["threshold_score"],
    )

    latency_rows = []
    if not args.skip_bench:
        for variant in variants:
            print(f"[E5] Mengukur {variant} ({args.bench_n} citra)…")
            bench = _run_bench(variant, args.bench_n)
            if bench:
                latency_rows.append(bench)
                print(f"[E5] {variant}: {bench['mean_ms']} ms/citra, "
                      f"p95={bench['p95_ms']} ms, RSS={bench['peak_rss_mb']} MB")
        if latency_rows:
            _write_csv(config.RESULTS_DIR / "latency.csv", latency_rows,
                       list(latency_rows[0].keys()))

    plot_roc(config.RESULTS_DIR, tuple(variants))
    plot_severity(config.RESULTS_DIR)
    plot_variants(config.RESULTS_DIR)

    summary = {
        "dataset_name": source,
        "dataset": summary_split,
        "face_found_rate": face_found_rate,
        "best_variant": best["variant"],
        "best_threshold_score": best["threshold_score"],
        "best_scale": best["scale"],
        "deploy_variant": deploy["variant"],
        "deploy_threshold_score": deploy["threshold_score"],
        "deploy_scale": deploy["scale"],
        "parameters": {
            "seed": config.SEED,
            "max_image_side": config.MAX_IMAGE_SIDE,
            "crop_side": config.CROP_SIDE,
            "lbp_radius": config.LBP_RADIUS,
            "lbp_points": config.LBP_POINTS,
            "lbp_grid": list(config.LBP_GRID),
            "clahe_clip": config.CLAHE_CLIP,
            "clahe_tile": list(config.CLAHE_TILE),
            "bilateral": [config.BILATERAL_D, config.BILATERAL_SIGMA_COLOR,
                          config.BILATERAL_SIGMA_SPACE],
            "enroll_k": config.ENROLL_K,
            "dev_subject_fraction": config.DEV_SUBJECT_FRACTION,
            "low_light_severities": list(config.LOW_LIGHT_SEVERITIES),
            "low_light_noise_sigma": config.LOW_LIGHT_NOISE_SIGMA,
            "deploy_variant": config.DEPLOY_VARIANT,
            "quality_blur_min": config.QUALITY_BLUR_MIN,
            "quality_brightness": [config.QUALITY_BRIGHTNESS_MIN,
                                   config.QUALITY_BRIGHTNESS_MAX],
        },
        "environment": {
            "platform": platform.platform(),
            "python": platform.python_version(),
            "opencv": cv2.__version__,
            "numpy": np.__version__,
            "sklearn": sklearn.__version__,
            "cpu_count": os.cpu_count(),
        },
    }
    with (config.RESULTS_DIR / "summary.json").open("w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=2, ensure_ascii=False)

    print("=" * 64)
    print(f"Selesai. Hasil di {config.RESULTS_DIR}")
    print(f"  metrics.csv, severity.csv, latency.csv, roc.png, severity.png, variants.png")
    print("=" * 64)


if __name__ == "__main__":
    main()
