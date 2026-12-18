"""face-service: verifikasi wajah 1:1 (CLAHE + Haar + LBP histogram).

Stateless: service tidak menyimpan histogram. Node mengirim histogram user
(base64 float32) saat memanggil /analyze; service hanya menghitung dan
membandingkan. Histogram disimpan di MySQL oleh backend.
"""
from __future__ import annotations

import logging
import os
import time

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile

from facecore.detect import crop_face, detect_face
from facecore.lbph import (
    HIST_SIZE, chi_square, distance_to_score, histogram_from_b64,
    histogram_to_b64, lbp_histogram,
)
from facecore.preprocess import (
    enhance, quality_metrics, quality_pass, resize_max_side, to_gray,
)

logging.basicConfig(level=os.getenv("LOG_LEVEL", "info").upper())
log = logging.getLogger("face-service")

MODEL_VERSION = os.getenv("FACE_MODEL_VERSION", "lbph-2026-12-14")
VARIANT = os.getenv("FACE_VARIANT", "E3").upper()
MAX_IMAGE_SIDE = int(os.getenv("FACE_MAX_IMAGE_SIDE", "640"))
CROP_SIDE = int(os.getenv("FACE_CROP_SIDE", "100"))
MAX_UPLOAD_MB = float(os.getenv("FACE_MAX_UPLOAD_MB", "8"))
SCORE_SCALE = float(os.getenv("FACE_SCORE_SCALE", "29.12"))
THRESHOLD = float(os.getenv("FACE_THRESHOLD", "0.41"))
BLUR_MIN = float(os.getenv("FACE_QUALITY_BLUR_MIN", "40"))
BRIGHTNESS_MIN = float(os.getenv("FACE_QUALITY_BRIGHTNESS_MIN", "45"))
BRIGHTNESS_MAX = float(os.getenv("FACE_QUALITY_BRIGHTNESS_MAX", "220"))
MIN_FACE_PX = int(os.getenv("FACE_MIN_FACE_PX", "60"))

cv2.setNumThreads(int(os.getenv("FACE_CV_THREADS", "1")))

app = FastAPI(title="Presensi Kantin Kita — face-service", version=MODEL_VERSION)


def _decode(data: bytes) -> np.ndarray:
    if not data:
        raise HTTPException(status_code=400, detail="Foto wajib dikirim (field image).")
    if len(data) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Ukuran foto terlalu besar.")
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Foto tidak dapat dibaca.")
    return img


def _pipeline(img: np.ndarray) -> dict:
    img = resize_max_side(img, MAX_IMAGE_SIDE)
    gray = to_gray(img)
    quality = quality_metrics(gray)
    ok_quality = quality_pass(
        quality, blur_min=BLUR_MIN,
        brightness_min=BRIGHTNESS_MIN, brightness_max=BRIGHTNESS_MAX,
    )

    enhanced = enhance(img, VARIANT)
    # Deteksi pada citra asli (grayscale) supaya bbox tidak berubah karena
    # peningkatan kontras; bbox yang sama dipakai semua varian.
    bbox = detect_face(gray, min_size=MIN_FACE_PX)
    crop = None
    if bbox is not None:
        crop = crop_face(enhanced, bbox, side=CROP_SIDE, margin=0.15,
                         fallback_center=False)
    hist = lbp_histogram(crop, grid=(8, 8)) if crop is not None else None
    return {
        "face_found": bbox is not None,
        "quality": quality,
        "quality_pass": ok_quality,
        "histogram": hist,
        "enhanced": f"clahe-lab+bilateral ({VARIANT})" if VARIANT == "E3"
                    else f"{VARIANT}+bilateral",
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model": "lbph",
        "version": MODEL_VERSION,
        "variant": VARIANT,
        "threshold": THRESHOLD,
        "histogram_size": HIST_SIZE,
    }


@app.post("/enroll")
async def enroll(
    image: UploadFile = File(...),
    user_id: str = Form(...),
):
    started = time.perf_counter()
    if not user_id.strip():
        raise HTTPException(status_code=400, detail="user_id wajib diisi.")
    raw = await image.read()
    result = _pipeline(_decode(raw))

    if not result["quality_pass"]:
        raise HTTPException(
            status_code=422,
            detail="Foto terlalu gelap atau buram. Ambil ulang di tempat yang lebih terang.",
        )
    if not result["face_found"] or result["histogram"] is None:
        raise HTTPException(
            status_code=422,
            detail="Wajah tidak terdeteksi. Pastikan wajah terlihat jelas di kamera.",
        )

    log.info("enroll user=%s face_found=%s latency=%.0fms",
             user_id, result["face_found"], (time.perf_counter() - started) * 1000)
    return {
        "user_id": user_id,
        "histogram": histogram_to_b64(result["histogram"]),
        "histogram_size": int(result["histogram"].size),
        "image_side": CROP_SIDE,
        "model_version": MODEL_VERSION,
        "quality": result["quality"],
    }


@app.post("/analyze")
async def analyze(
    image: UploadFile = File(...),
    user_id: str = Form(...),
    histogram: str | None = Form(None),
):
    started = time.perf_counter()
    raw = await image.read()
    result = _pipeline(_decode(raw))
    face_found = result["face_found"]
    quality = result["quality"]

    base = {
        "face_found": face_found,
        "quality": {**quality, "pass": result["quality_pass"]},
        "enhanced": result["enhanced"],
        "score": None,
        "distance": None,
        "threshold": THRESHOLD,
        "latency_ms": 0,
        "model_version": MODEL_VERSION,
    }

    if not result["quality_pass"]:
        base["decision"] = "low_quality"
    elif not face_found or result["histogram"] is None:
        base["decision"] = "no_face"
    elif not histogram:
        base["decision"] = "no_enrollment"
    else:
        try:
            enrolled = histogram_from_b64(histogram)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        distance = chi_square(result["histogram"], enrolled)
        score = distance_to_score(distance, SCORE_SCALE)
        base.update({
            "decision": "match" if score >= THRESHOLD else "mismatch",
            "score": round(score, 5),
            "distance": round(distance, 4),
        })

    base["latency_ms"] = int(round((time.perf_counter() - started) * 1000))
    log.info("analyze user=%s decision=%s score=%s latency=%sms",
             user_id, base["decision"], base["score"], base["latency_ms"])
    return base
