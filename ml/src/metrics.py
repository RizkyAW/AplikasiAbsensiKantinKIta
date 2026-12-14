"""Metrik verifikasi: ROC, FAR/FRR, EER, dan threshold."""
from __future__ import annotations

import numpy as np


def roc_curve(scores: np.ndarray, labels: np.ndarray):
    """ROC tanpa sklearn. labels: 1 genuine, 0 impostor."""
    scores = np.asarray(scores, dtype=np.float64)
    labels = np.asarray(labels, dtype=np.int32)
    pos = int(labels.sum())
    neg = int(len(labels) - pos)
    if pos == 0 or neg == 0:
        raise ValueError("ROC membutuhkan genuine dan impostor.")

    order = np.argsort(-scores, kind="mergesort")
    s = scores[order]
    y = labels[order]

    tpr = [0.0]
    fpr = [0.0]
    thresholds = [float("inf")]
    tp = fp = 0
    for i in range(len(s)):
        if y[i] == 1:
            tp += 1
        else:
            fp += 1
        if i + 1 == len(s) or s[i + 1] != s[i]:
            tpr.append(tp / pos)
            fpr.append(fp / neg)
            thresholds.append(float(s[i]))
    tpr.append(1.0)
    fpr.append(1.0)
    thresholds.append(float("-inf"))

    fpr = np.asarray(fpr)
    tpr = np.asarray(tpr)
    auc = float(np.trapz(tpr, fpr)) if hasattr(np, "trapz") else float(np.trapezoid(tpr, fpr))
    return fpr, tpr, np.asarray(thresholds), auc


def _rates(scores, labels, threshold):
    pred = np.asarray(scores) >= float(threshold)
    labels = np.asarray(labels, dtype=bool)
    tp = int(np.sum(pred & labels))
    tn = int(np.sum(~pred & ~labels))
    fp = int(np.sum(pred & ~labels))
    fn = int(np.sum(~pred & labels))
    pos = tp + fn
    neg = tn + fp
    far = fp / neg if neg else 0.0
    frr = fn / pos if pos else 0.0
    return tp, tn, fp, fn, far, frr


def eer(scores, labels):
    """Equal Error Rate + threshold + FAR/FRR pada titik itu."""
    scores = np.asarray(scores, dtype=np.float64)
    labels = np.asarray(labels, dtype=np.int32)
    candidates = np.unique(scores)
    # Sertakan titik di atas skor tertinggi (tolak semua).
    candidates = np.concatenate(([np.nextafter(candidates.max(), np.inf)], candidates))

    best = None
    for thr in candidates:
        _, _, _, _, far, frr = _rates(scores, labels, thr)
        gap = abs(far - frr)
        if best is None or gap < best[0]:
            best = (gap, float(thr), float(far), float(frr))
    assert best is not None
    _, threshold, far, frr = best
    return {
        "eer": round((far + frr) / 2.0, 4),
        "threshold": round(threshold, 6),
        "far_at_eer": round(far, 4),
        "frr_at_eer": round(frr, 4),
    }


def threshold_for_far(scores, labels, target_far: float = 0.05):
    """Threshold paling longgar yang masih menahan FAR <= target pada dev set."""
    scores = np.asarray(scores, dtype=np.float64)
    labels = np.asarray(labels, dtype=np.int32)
    candidates = np.unique(scores)[::-1]  # dari ketat ke longgar
    chosen = None
    for thr in candidates:
        _, _, _, _, far, frr = _rates(scores, labels, thr)
        if far <= target_far:
            chosen = (float(thr), float(far), float(frr))
        else:
            break
    if chosen is None:
        # Bahkan menolak semua tidak memenuhi target (mis. tidak ada impostor).
        thr = float(np.nextafter(candidates.max(), np.inf))
        _, _, _, _, far, frr = _rates(scores, labels, thr)
        chosen = (thr, float(far), float(frr))
    return {"threshold": round(chosen[0], 6),
            "far": round(chosen[1], 4),
            "frr": round(chosen[2], 4)}


def metrics_at_threshold(scores, labels, threshold: float) -> dict:
    scores = np.asarray(scores, dtype=np.float64)
    labels = np.asarray(labels, dtype=np.int32)
    tp, tn, fp, fn, far, frr = _rates(scores, labels, threshold)
    total = tp + tn + fp + fn
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
    return {
        "threshold": round(float(threshold), 6),
        "n_genuine": int(tp + fn),
        "n_impostor": int(tn + fp),
        "tp": tp, "tn": tn, "fp": fp, "fn": fn,
        "accuracy": round((tp + tn) / total, 4) if total else 0.0,
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        "far": round(far, 4),
        "frr": round(frr, 4),
    }


def accuracy_at_threshold(scores, labels, threshold: float) -> float:
    return metrics_at_threshold(scores, labels, threshold)["accuracy"]
