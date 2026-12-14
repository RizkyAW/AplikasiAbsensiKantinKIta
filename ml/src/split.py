"""Split enrollment/probe yang bebas kebocoran (image-disjoint per subjek)."""
from __future__ import annotations

import csv
from collections import defaultdict

import numpy as np

from . import config


FIELDS = ["image_index", "subject_id", "subject_name", "role", "split", "path"]


def build_split(rows: list[dict], k: int = config.ENROLL_K,
                seed: int = config.SEED) -> list[dict]:
    groups: dict[int, list[dict]] = defaultdict(list)
    for row in rows:
        groups[int(row["subject_id"])].append(row)

    usable = {sid: items for sid, items in groups.items() if len(items) >= k + 1}
    if len(usable) < 2:
        raise ValueError("Subjek yang bisa dipakai kurang dari 2; dataset terlalu kecil.")

    subjects = sorted(usable)
    rng = np.random.default_rng(seed)
    rng.shuffle(subjects)
    n_dev = max(1, min(len(subjects) - 1,
                       int(round(len(subjects) * config.DEV_SUBJECT_FRACTION))))
    dev_subjects = set(subjects[:n_dev])

    split_rows = []
    for sid in subjects:
        items = usable[sid]
        order = rng.permutation(len(items))
        chosen = [items[i] for i in order]
        for pos, row in enumerate(chosen):
            split_rows.append({
                "image_index": row["image_index"],
                "subject_id": sid,
                "subject_name": row["subject_name"],
                "role": "enroll" if pos < k else "probe",
                "split": "dev" if sid in dev_subjects else "test",
                "path": row["path"],
            })

    split_rows.sort(key=lambda r: int(r["image_index"]))
    return split_rows


def save_split(split_rows: list[dict], path=None) -> None:
    out = path or (config.RESULTS_DIR / "split.csv")
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(split_rows)


def split_summary(split_rows: list[dict]) -> dict:
    subjects = {int(r["subject_id"]) for r in split_rows}
    dev = {int(r["subject_id"]) for r in split_rows if r["split"] == "dev"}
    test = subjects - dev
    return {
        "subjects": len(subjects),
        "dev_subjects": len(dev),
        "test_subjects": len(test),
        "images": len(split_rows),
        "enroll_images": sum(1 for r in split_rows if r["role"] == "enroll"),
        "probe_images": sum(1 for r in split_rows if r["role"] == "probe"),
    }


def load_split(path=None) -> list[dict]:
    src = path or (config.RESULTS_DIR / "split.csv")
    with src.open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))
