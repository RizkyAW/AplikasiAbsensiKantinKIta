"""Grafik hasil eksperimen (ROC, akurasi vs kegelapan, perbandingan varian)."""
from __future__ import annotations

import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402


def _read_csv(path: Path):
    with path.open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def plot_roc(results_dir: Path, variants=("E0", "E1", "E2", "E3")) -> None:
    plt.figure(figsize=(6, 5))
    for variant in variants:
        path = results_dir / f"roc_{variant}.csv"
        if not path.exists():
            continue
        rows = _read_csv(path)
        fpr = [float(r["fpr"]) for r in rows]
        tpr = [float(r["tpr"]) for r in rows]
        plt.plot(fpr, tpr, label=variant, linewidth=1.6)
    plt.plot([0, 1], [0, 1], "k--", linewidth=0.8)
    plt.xlabel("False Acceptance Rate (FAR)")
    plt.ylabel("True Acceptance Rate (1 - FRR)")
    plt.title("ROC verifikasi LBPH (test set)")
    plt.legend()
    plt.grid(alpha=0.3)
    plt.tight_layout()
    plt.savefig(results_dir / "roc.png", dpi=160)
    plt.close()


def plot_severity(results_dir: Path) -> None:
    path = results_dir / "severity.csv"
    if not path.exists():
        return
    rows = _read_csv(path)
    x = [float(r["severity"]) for r in rows]
    acc = [float(r["accuracy"]) for r in rows]
    eer = [float(r["eer"]) for r in rows]
    plt.figure(figsize=(6, 4))
    plt.plot(x, acc, "o-", label="Accuracy")
    plt.plot(x, eer, "s--", label="EER")
    plt.xlabel("Tingkat kegelapan (severity)")
    plt.ylabel("Nilai")
    plt.ylim(0, 1)
    plt.title("Ketahanan pipeline terbaik terhadap cahaya rendah")
    plt.legend()
    plt.grid(alpha=0.3)
    plt.tight_layout()
    plt.savefig(results_dir / "severity.png", dpi=160)
    plt.close()


def plot_variants(results_dir: Path) -> None:
    path = results_dir / "metrics.csv"
    if not path.exists():
        return
    rows = _read_csv(path)
    variants = [r["variant"] for r in rows]
    acc = [float(r["test_accuracy"]) for r in rows]
    f1 = [float(r["test_f1"]) for r in rows]
    eer = [float(r["test_eer"]) for r in rows]
    idx = range(len(variants))
    width = 0.26
    plt.figure(figsize=(7, 4))
    plt.bar([i - width for i in idx], acc, width, label="Accuracy")
    plt.bar(idx, f1, width, label="F1")
    plt.bar([i + width for i in idx], eer, width, label="EER")
    plt.xticks(list(idx), variants)
    plt.ylim(0, 1)
    plt.title("Perbandingan varian pra-pemrosesan (test set)")
    plt.legend()
    plt.grid(axis="y", alpha=0.3)
    plt.tight_layout()
    plt.savefig(results_dir / "variants.png", dpi=160)
    plt.close()
