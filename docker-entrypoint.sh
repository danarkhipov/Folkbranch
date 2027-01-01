#!/bin/sh
# Hosting platforms mount a new volume as root, but the app must not run as root.
# So the container starts as root only to hand the data over, then drops to the node user for good.
set -e
# With nothing mounted the archive lives inside the container and goes with it. It starts all the same, and says so.
mounts=${FOLKBRANCH_MOUNTINFO:-/proc/self/mountinfo}
at="${RAILWAY_VOLUME_MOUNT_PATH:-${DATA_DIR:-/data}}"
if [ -r "$mounts" ]; then
  while [ "$at" != / ] && [ "$at" != . ] && ! grep -q " $at " "$mounts"; do at=$(dirname "$at"); done
  if [ "$at" = / ] || [ "$at" = . ]; then
    echo "WARNING: no volume is mounted for the data folder, ${DATA_DIR:-/data}. The archive is inside this container and is lost when it is removed." >&2
    echo "Run it with one: docker run -v folkbranch-data:/data ..." >&2
  fi
fi
# The ceiling of Node's heap: a quarter of the memory there is, from 256 MB (enough for a family of ten thousand) to 2 GB
# (tens of thousands). One set by hand in NODE_OPTIONS stays.
case "${NODE_OPTIONS:-}" in
  *max-old-space-size*) ;;
  *)
    memory=$(sed -n 's/^MemTotal: *\([0-9]*\) kB$/\1/p' "${FOLKBRANCH_MEMINFO:-/proc/meminfo}" 2>/dev/null || true)
    memory=$(( ${memory:-0} / 1024 ))
    for limit in ${FOLKBRANCH_CGROUP:-/sys/fs/cgroup/memory.max /sys/fs/cgroup/memory/memory.limit_in_bytes}; do
      given=$(cat "$limit" 2>/dev/null) || continue
      case "$given" in ''|*[!0-9]*) continue ;; esac
      given=$(( given / 1048576 ))
      if [ "$given" -gt 0 ] && { [ "$memory" = 0 ] || [ "$given" -lt "$memory" ]; }; then memory=$given; fi
    done
    heap=$(( memory / 4 ))
    [ "$heap" -ge 256 ] || heap=256
    [ "$heap" -le 2048 ] || heap=2048
    export NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=$heap"
    ;;
esac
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
