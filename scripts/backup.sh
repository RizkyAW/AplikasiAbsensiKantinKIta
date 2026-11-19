#!/usr/bin/env bash
# Backup database + foto clock in dari stack Docker Compose.
# Pemakaian: bash scripts/backup.sh
set -euo pipefail

cd "$(dirname "$0")/.."

if [ -f .env ]; then
  # shellcheck disable=SC1091
  source .env
fi

DB_NAME="${DB_NAME:-presensi_kanti_kita}"
PROJECT="${COMPOSE_PROJECT_NAME:-presensi-kanti-kita}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="backups/$STAMP"
mkdir -p "$OUT"

echo "[backup] Database $DB_NAME ..."
docker compose exec -T mysql sh -c \
  'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" "$1"' sh "$DB_NAME" > "$OUT/database.sql"

echo "[backup] Foto clock in ..."
docker run --rm \
  -v "${PROJECT}_uploads_data:/data" \
  -v "$PWD/$OUT":/backup \
  alpine:3.20 tar czf /backup/uploads.tar.gz -C /data .

echo "[backup] Selesai. Hasil ada di: $OUT"
