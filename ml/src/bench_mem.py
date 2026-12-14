"""Ukur latensi per citra dan peak RSS di proses terpisah (E5)."""
from __future__ import annotations

import argparse
import json
import resource
import statistics
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src import config  # noqa: E402
from src.evaluate import _hist_for_row  # noqa: E402
from src.prepare import load_faces  # noqa: E402
from src.split import load_split  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--variant", default="E2")
    parser.add_argument("--n", type=int, default=100)
    parser.add_argument("--results", default="",
                        help="Folder hasil (berisi split.csv & faces.csv)")
    args = parser.parse_args()

    if args.results:
        config.RESULTS_DIR = Path(args.results).resolve()

    variant = args.variant.upper()
    split_rows = load_split()
    faces = load_faces()
    probes = [r for r in split_rows if r["role"] == "probe"][: args.n]
    if not probes:
        raise SystemExit("Tidak ada probe di results/split.csv")

    for row in probes[:3]:  # warm-up
        _hist_for_row(row, faces, variant)

    timings = []
    for row in probes:
        start = time.perf_counter()
        _hist_for_row(row, faces, variant)
        timings.append((time.perf_counter() - start) * 1000.0)

    timings.sort()
    peak_kb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    result = {
        "variant": variant,
        "n": len(timings),
        "mean_ms": round(statistics.mean(timings), 2),
        "median_ms": round(statistics.median(timings), 2),
        "p95_ms": round(timings[min(len(timings) - 1, int(len(timings) * 0.95))], 2),
        "peak_rss_mb": round(peak_kb / 1024.0, 1),
        "max_side": config.MAX_IMAGE_SIDE,
        "crop_side": config.CROP_SIDE,
    }
    print(json.dumps(result))


if __name__ == "__main__":
    main()
