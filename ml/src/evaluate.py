"""Evaluasi E0-E3, ROC/EER, dan simulasi cahaya rendah E4."""
from __future__ import annotations

import csv
from collections import defaultdict

import numpy as np

from . import config
from .dataset import load_image
from .metrics import (
    eer, metrics_at_threshold, roc_curve, threshold_for_far,
)
from .prepare import parse_bbox
from facecore.detect import crop_face
from facecore.lbph import (
    chi_square, distance_to_score, lbp_histogram, mean_histogram,
)
from facecore.preprocess import (
    enhance, resize_max_side, simulate_low_light,
)


def _hist_for_row(row: dict, faces: dict, variant: str,
                  severity: float | None = None) -> np.ndarray:
    img = resize_max_side(load_image(row), config.MAX_IMAGE_SIDE)
    if severity is not None:
        # Redupkan citra BGR apa adanya supaya E3 (LAB) tetap punya informasi
        # warna; jangan diubah ke grayscale lebih dulu.
        img = simulate_low_light(img, severity,
                                 noise_sigma=config.LOW_LIGHT_NOISE_SIGMA,
                                 seed=config.SEED + int(severity * 1000))
    bbox = parse_bbox(faces[row["image_index"]]["bbox"])
    enhanced = enhance(img, variant)
    crop = crop_face(enhanced, bbox, side=config.CROP_SIDE,
                     margin=0.15, fallback_center=True)
    if crop is None:
        raise RuntimeError(f"Crop gagal untuk citra {row['image_index']}")
    return lbp_histogram(crop, grid=config.LBP_GRID)


def compute_histograms(split_rows: list[dict], faces: dict, variant: str,
                       severity: float | None = None) -> dict[str, np.ndarray]:
    hists = {}
    total = len(split_rows)
    for i, row in enumerate(split_rows, start=1):
        hists[row["image_index"]] = _hist_for_row(row, faces, variant, severity)
        if i % 500 == 0 or i == total:
            print(f"[{variant}] histogram {i}/{total}")
    return hists


def build_pairs(hists: dict[str, np.ndarray], split_rows: list[dict],
                seed: int = config.SEED) -> list[dict]:
    by_subject = defaultdict(lambda: {"enroll": [], "probe": []})
    split_of = {}
    for row in split_rows:
        sid = int(row["subject_id"])
        by_subject[sid][row["role"]].append(row["image_index"])
        split_of[sid] = row["split"]

    templates = {}
    for sid, group in by_subject.items():
        if not group["enroll"]:
            continue
        templates[sid] = mean_histogram(
            [hists[i] for i in group["enroll"]], grid=config.LBP_GRID
        )

    rng = np.random.default_rng(seed)
    subjects_by_split = defaultdict(list)
    for sid in templates:
        subjects_by_split[split_of[sid]].append(sid)
    for sid in subjects_by_split:
        subjects_by_split[sid].sort()

    pairs = []
    for sid in sorted(by_subject):
        if sid not in templates:
            continue
        own_split = split_of[sid]
        others = [s for s in subjects_by_split[own_split] if s != sid]
        if not others:
            others = [s for s in templates if s != sid]
        for probe_idx in by_subject[sid]["probe"]:
            probe_hist = hists[probe_idx]
            pairs.append({
                "genuine": 1,
                "distance": chi_square(probe_hist, templates[sid]),
                "subject_id": sid,
                "template_subject": sid,
                "image_index": probe_idx,
                "split": own_split,
            })
            imp_subject = int(rng.choice(others))
            pairs.append({
                "genuine": 0,
                "distance": chi_square(probe_hist, templates[imp_subject]),
                "subject_id": sid,
                "template_subject": imp_subject,
                "image_index": probe_idx,
                "split": own_split,
            })
    return pairs


def _scores(pairs: list[dict], scale: float) -> tuple[np.ndarray, np.ndarray]:
    scores = np.array([distance_to_score(p["distance"], scale) for p in pairs])
    labels = np.array([p["genuine"] for p in pairs], dtype=np.int32)
    return scores, labels


def evaluate_variant(variant: str, split_rows: list[dict], faces: dict,
                     out_dir=None) -> dict:
    out = out_dir or config.RESULTS_DIR
    out.mkdir(parents=True, exist_ok=True)

    hists = compute_histograms(split_rows, faces, variant)
    pairs = build_pairs(hists, split_rows)

    dev = [p for p in pairs if p["split"] == "dev"]
    test = [p for p in pairs if p["split"] == "test"]
    dev_genuine = [p["distance"] for p in dev if p["genuine"] == 1]
    scale = float(np.median(dev_genuine)) if dev_genuine else config.SCORE_SCALE_FALLBACK

    dev_scores, dev_labels = _scores(dev, scale)
    test_scores, test_labels = _scores(test, scale)
    dev_eer = eer(dev_scores, dev_labels)
    far_cal = threshold_for_far(dev_scores, dev_labels, config.TARGET_FAR)
    test_metrics = metrics_at_threshold(test_scores, test_labels, dev_eer["threshold"])
    test_far_metrics = metrics_at_threshold(test_scores, test_labels, far_cal["threshold"])
    _, _, _, dev_auc = roc_curve(dev_scores, dev_labels)
    fpr, tpr, _, auc = roc_curve(test_scores, test_labels)
    test_eer = eer(test_scores, test_labels)

    # Simpan pasangan untuk audit/reproduksi.
    pair_path = out / f"pairs_{variant}.csv"
    with pair_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(
            fh, fieldnames=["genuine", "distance", "subject_id",
                            "template_subject", "image_index", "split", "score"]
        )
        writer.writeheader()
        for p in pairs:
            writer.writerow({**p, "score": round(distance_to_score(p["distance"], scale), 6)})

    # Simpan ROC test untuk plot gabungan.
    with (out / f"roc_{variant}.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["fpr", "tpr"])
        writer.writerows(zip(fpr, tpr))

    result = {
        "variant": variant,
        "description": config.VARIANTS[variant],
        "scale": round(scale, 4),
        "threshold_score": round(dev_eer["threshold"], 4),
        "threshold_distance": round(scale * (1 / dev_eer["threshold"] - 1), 4)
        if dev_eer["threshold"] > 0 else None,
        "dev_eer": dev_eer["eer"],
        "dev_auc": round(dev_auc, 4),
        "dev_far": dev_eer["far_at_eer"],
        "dev_frr": dev_eer["frr_at_eer"],
        "test_eer": test_eer["eer"],
        "test_auc": round(auc, 4),
        "threshold_far_target": far_cal["threshold"],
        "test_accuracy": test_metrics["accuracy"],
        "test_precision": test_metrics["precision"],
        "test_recall": test_metrics["recall"],
        "test_f1": test_metrics["f1"],
        "test_far": test_metrics["far"],
        "test_frr": test_metrics["frr"],
        "test_far_at_target": test_far_metrics["far"],
        "test_frr_at_target": test_far_metrics["frr"],
        "n_test_genuine": test_metrics["n_genuine"],
        "n_test_impostor": test_metrics["n_impostor"],
        "n_dev_genuine": sum(1 for p in dev if p["genuine"] == 1),
        "n_dev_impostor": sum(1 for p in dev if p["genuine"] == 0),
    }
    print(f"[{variant}] dev EER={result['dev_eer']:.3f} • "
          f"test Acc={result['test_accuracy']:.3f} • "
          f"FAR={result['test_far']:.3f} FRR={result['test_frr']:.3f}")
    return result


def evaluate_low_light(variant: str, split_rows: list[dict], faces: dict,
                       scale: float, threshold: float,
                       out_dir=None) -> list[dict]:
    """E4: probe digelapkan, enrollment tetap normal."""
    out = out_dir or config.RESULTS_DIR
    hists = compute_histograms(split_rows, faces, variant)
    pairs = build_pairs(hists, split_rows)
    test_probe = {p["image_index"] for p in pairs if p["split"] == "test"}
    # Bangun ulang pasangan dengan probe yang sama, tapi memakai histogram gelap.
    pair_meta = [p for p in pairs if p["split"] == "test"]
    subjects_by_split = defaultdict(set)
    for row in split_rows:
        subjects_by_split[row["split"]].add(int(row["subject_id"]))

    rows = []
    for severity in config.LOW_LIGHT_SEVERITIES:
        dark_hists = {}
        for idx in test_probe:
            row = next(r for r in split_rows if r["image_index"] == idx)
            dark_hists[idx] = _hist_for_row(row, faces, variant, severity)
        # Gunakan template enrollment yang sama (normal).
        by_subject = defaultdict(list)
        for row in split_rows:
            if row["role"] == "enroll":
                by_subject[int(row["subject_id"])].append(row["image_index"])
        templates = {
            sid: mean_histogram([hists[i] for i in idxs], grid=config.LBP_GRID)
            for sid, idxs in by_subject.items()
        }
        scores, labels = [], []
        for p in pair_meta:
            d = chi_square(dark_hists[p["image_index"]], templates[p["template_subject"]])
            scores.append(distance_to_score(d, scale))
            labels.append(p["genuine"])
        m = metrics_at_threshold(scores, labels, threshold)
        e = eer(scores, labels)
        rows.append({
            "variant": variant,
            "severity": severity,
            "accuracy": m["accuracy"],
            "f1": m["f1"],
            "far": m["far"],
            "frr": m["frr"],
            "eer": e["eer"],
            "n_genuine": m["n_genuine"],
            "n_impostor": m["n_impostor"],
        })
        print(f"[{variant}] low-light severity={severity}: "
              f"Acc={m['accuracy']:.3f} FRR={m['frr']:.3f} EER={e['eer']:.3f}")

    path = out / "severity.csv"
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    return rows
