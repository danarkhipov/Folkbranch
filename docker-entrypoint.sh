#!/bin/sh
# Hosting platforms mount a new volume as root, but the app must not run as root.
# So the container starts as root only to hand the data over, then drops to the node user for good.
set -e
if [ "$(id -u)" = 0 ]; then
  dir="${RAILWAY_VOLUME_MOUNT_PATH:-${DATA_DIR:-/data}}"
  mkdir -p "$dir"
  find "$dir" \! -user node -exec chown node:node {} +
  # Pages opened before an update still ask for the files of their own build (a part loaded only when used). They are kept on the
  # volume for two weeks and served beside the new ones, so such a page keeps working until it is reloaded (docs/UPDATE-SAFETY.md).
  # Every build's files have their own hashed names, so nothing of the new build is replaced.
  if [ -d /app/.next/static ]; then
    keep="$dir/.static-of-earlier-builds"
    mkdir -p "$keep"
    find "$keep" -type f -mtime +14 -delete 2>/dev/null || true
    cp -Rn "$keep/." /app/.next/static/ 2>/dev/null || true
    cp -Rn /app/.next/static/. "$keep/" 2>/dev/null || true
    chown -R node:node "$keep" /app/.next/static 2>/dev/null || true
  fi
  HOME=/home/node exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
