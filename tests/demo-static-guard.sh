#!/bin/sh
# Offline-only rate and method checks. Never send bursts to the public demo.
set -eu
docker run --rm --network none -i --entrypoint sh nginx:1.27-alpine -ec '
  cat >/etc/nginx/conf.d/default.conf
  mkdir -p /usr/share/nginx/html/browser-demo
  echo "fixture" >/usr/share/nginx/html/browser-demo/worker.js
  cp /usr/share/nginx/html/browser-demo/worker.js /usr/share/nginx/html/browser-demo/chunk-ABCDEFGH.js
  nginx
  url=http://127.0.0.1:8080
  wget -qO- "$url/health" |grep -q ok
  wget -S -O- --post-data=x "$url/browser-demo/worker.js" 2>&1 |grep -q "405"
  wget -S -O- "$url/api/v1/graph" 2>&1 |grep -q "404"
  wget -S -O- "$url/browser-demo/worker.js?v=abcd" 2>&1 |grep -q immutable
  # (before the burst below: the shared "heavy" zone is spent by it for a second)
  # One honest first visit (about 70 files for the tree, about 360 more ahead) must never be refused.
  refused=$(for i in $(seq 1 450); do
    wget -S -O /dev/null --header "CF-Connecting-IP: 192.0.2.3" "$url/browser-demo/chunk-ABCDEFGH.js?v=h$i" 2>&1 || true
  done | grep -c " 429 " || true)
  [ "$refused" = 0 ]
  for i in $(seq 1 1500); do
    wget -S -O- --header "CF-Connecting-IP: 192.0.2.1" "$url/browser-demo/chunk-ABCDEFGH.js?v=abcd" 2>&1 || true
  done |grep -q "429"
  wget -qO- --header "CF-Connecting-IP: 192.0.2.2" "$url/browser-demo/worker.js" |grep -q fixture
  echo "Static demo: method, API, cache and isolated request limits passed"
' < scripts/demo-static/nginx.conf
