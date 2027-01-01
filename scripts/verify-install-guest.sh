#!/bin/sh
# One install check, run ON the system under test, as an ordinary user: in a container (scripts/verify-install.mjs starts
# it there) or on the Mac itself with a temporary HOME. It uses nothing but what the installer's own README promises: sh,
# curl, tar. Everything it needs comes from the folder FB_M (no internet, so nothing here counts as a download):
#
#   FB_M/install.sh, install-old.sh      the installer of the version under test, and of the release before it
#   FB_M/new.tar.xz[.sha256], old.tar.xz  the two builds
#   FB_M/node/v<version>/                 a mirror of nodejs.org for FOLKBRANCH_NODE_DIST
#
#   FB_PORT                  a free port;   FB_DIR  the install folder (default ~/folkbranch)
#
# Modes (each prints PASS/FAIL lines, then "TIME <seconds>", and exits non-zero when anything failed):
#   fresh     a clean install; a family with a photo; stop, start; run the command again
#   upgrade   the release before, with a family and a photo; then the version under test over it: people and photo kept
#   refuse    a system the build is not for: the install says so, names Docker, and puts nothing in place
#   docker    the same as upgrade, through `install.sh --docker`, with the images FB_IMAGE_OLD and FB_IMAGE_NEW
set -u
mode=${1:?fresh, upgrade, refuse or docker}
M=${FB_M:?folder with the builds}
PORT=${FB_PORT:?a port}
D=${FB_DIR:-$HOME/folkbranch}
B=http://localhost:$PORT
JAR=${TMPDIR:-/tmp}/fbic-jar.$$
export FOLKBRANCH_TELEMETRY=off FOLKBRANCH_NO_OPEN=1 DO_NOT_TRACK=1 FOLKBRANCH_UPDATE_CHECK=off
export FOLKBRANCH_NODE_DIST="file://$M/node"
fails=0
start=$(date +%s)
one() { tr '\n' ' ' | cut -c1-"${1:-500}"; }
ok() { # name, exit status, what to show when it failed
  if [ "$2" = 0 ]; then echo "PASS $1"; else echo "FAIL $1 :: $(printf '%s' "${3:-}" | one 600)"; fails=$((fails + 1)); fi
}
finish() { rm -f "$JAR" "${TMPDIR:-/tmp}/fbic-photo.png"; echo "TIME $(($(date +%s) - start))"; [ "$fails" = 0 ]; exit $?; }
api() { curl -s -m 60 -b "$JAR" -c "$JAR" -H "origin: $B" "$@"; }
# `curl | sh`, as the README says, with the build named the way the tests of the installer name it.
run_install() { # installer, build, extra arguments
  cat "$M/$1" | FOLKBRANCH_BUNDLE="file://$M/$2" sh -s -- --dir "$D" --port "$PORT" ${3:-} 2>&1
}
people() {
  if [ "$mode" = docker ]; then (cd "$D" && docker compose exec -T folkbranch node folkbranch.mjs doctor </dev/null 2>/dev/null)
  else (cd "$D" && ./folkbranch doctor </dev/null 2>/dev/null); fi | sed -n 's/^People: *//p'
}
healthy() { curl -fs -m 5 "$B/api/health" | grep -q '"ok":true'; }
wait_healthy() { i=0; while [ "$i" -lt 60 ]; do healthy && return 0; sleep 1; i=$((i + 1)); done; return 1; }
build_of() { curl -s -m 5 "$B/api/health" | sed -n 's/.*"build":"\([^"]*\)".*/\1/p'; }
sum_of() { if command -v sha256sum >/dev/null 2>&1; then sha256sum | cut -d' ' -f1; else shasum -a 256 | cut -d' ' -f1; fi; }
setup_family() { # demo true or false
  code=$(sed -n 's/^SETUP_TOKEN=//p' "$D/.env")
  api -X POST -H 'content-type: application/json' -o /dev/null -w '%{http_code}' \
    -d "{\"name\":\"Anna\",\"familyName\":\"Check\",\"language\":\"en\",\"demo\":$1,\"code\":\"$code\"}" "$B/api/auth/family/setup"
}
add_person() { api -X POST -H 'content-type: application/json' -d "{\"person\":{\"givenName\":\"$1\",\"surname\":\"Check\",\"living\":false}}" "$B/api/v1/persons" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p' | head -n 1; }
# A one-pixel picture, the same bytes every time.
photo_file() {
  f=${TMPDIR:-/tmp}/fbic-photo.png
  printf '%s' 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpQ0wAAAABJRU5ErkJggg==' | { base64 -d 2>/dev/null || base64 -D; } > "$f"
  echo "$f"
}
add_photo() { api -X POST -F "file=@$(photo_file);type=image/png" -F "personId=$1" "$B/api/v1/media" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p' | head -n 1; }
photo_sum() { api "$B/api/v1/media/$1/file" | sum_of; }

case "$mode" in
refuse)
  out=$(run_install install.sh new.tar.xz)
  rc=$?
  ok "the install stops" "$([ "$rc" != 0 ] && echo 0 || echo 1)" "exit $rc: $out"
  ok "and names Docker" "$(printf '%s' "$out" | grep -qi docker && echo 0 || echo 1)" "$out"
  ok "and does not call a build that never comes late" "$(printf '%s' "$out" | grep -qiE 'still being published|try again in a few' && echo 1 || echo 0)" "$out"
  ok "and puts no app in place" "$([ ! -d "$D/app" ] && [ ! -d "$D/app.new" ] && echo 0 || echo 1)" "$(ls "$D" 2>&1)"
  echo "NOTE $(printf '%s' "$out" | tail -n 2 | one 300)"
  finish ;;

fresh)
  out=$(run_install install.sh new.tar.xz)
  rc=$?
  link=$(printf '%s' "$out" | sed -n "s|.*\\(http://localhost:$PORT/setup?code=[A-Za-z0-9]*\\).*|\\1|p" | head -n 1)
  ok "one command installs and prints the setup link" "$([ "$rc" = 0 ] && [ -n "$link" ] && echo 0 || echo 1)" "exit $rc: $out"
  [ "$rc" = 0 ] || finish
  ok "the app answers" "$(wait_healthy && echo 0 || echo 1)" "$(tail -n 5 "$D/logs/folkbranch.log" 2>&1)"
  ok "settings are private" "$([ "$(ls -ld "$D/.env" | cut -c5-10)" = '------' ] && echo 0 || echo 1)" "$(ls -ld "$D/.env")"
  ok "it listens on this computer only" "$(grep -q '^BIND=127.0.0.1$' "$D/.env" && echo 0 || echo 1)" "$(grep BIND "$D/.env")"
  code=$(setup_family true)
  ok "the setup link creates the family, with the demo family" "$([ "$code" = 200 ] && echo 0 || echo 1)" "status $code"
  n0=$(people)
  ok "the demo family has people" "$([ "${n0:-0}" -gt 5 ] 2>/dev/null && echo 0 || echo 1)" "People: $n0"
  pid=$(add_person Zoe)
  ok "a person can be added" "$([ -n "$pid" ] && echo 0 || echo 1)" "no id"
  mid=$(add_photo "$pid")
  ok "and a photo" "$([ -n "$mid" ] && echo 0 || echo 1)" "no media id"
  s0=$(photo_sum "$mid")
  n1=$(people)
  (cd "$D" && ./folkbranch stop </dev/null >/dev/null 2>&1)
  ok "it stops" "$(healthy && echo 1 || echo 0)" "still answering"
  (cd "$D" && ./folkbranch start </dev/null >/dev/null 2>&1)
  ok "and starts again" "$(wait_healthy && echo 0 || echo 1)" "$(tail -n 5 "$D/logs/folkbranch.log" 2>&1)"
  ok "with all its people" "$([ "$(people)" = "$n1" ] && echo 0 || echo 1)" "$n1 then $(people)"
  ok "and its photo, byte for byte" "$([ "$(photo_sum "$mid")" = "$s0" ] && [ -n "$s0" ] && echo 0 || echo 1)" "$s0"
  again=$(run_install install.sh new.tar.xz)
  ok "running the command again keeps it" "$(printf '%s' "$again" | grep -q 'Running at' && ! printf '%s' "$again" | grep -q 'setup?code' && [ "$(people)" = "$n1" ] && echo 0 || echo 1)" "$again"
  (cd "$D" && ./folkbranch stop </dev/null >/dev/null 2>&1)
  finish ;;

upgrade|docker)
  if [ "$mode" = docker ]; then
    export FOLKBRANCH_IMAGE=${FB_IMAGE_OLD:?image of the release before}
    out=$(cat "$M/install-old.sh" | sh -s -- --docker --dir "$D" --port "$PORT" 2>&1)
  else
    out=$(run_install install-old.sh old.tar.xz)
  fi
  rc=$?
  link=$(printf '%s' "$out" | sed -n "s|.*\\(http://localhost:$PORT/setup?code=[A-Za-z0-9]*\\).*|\\1|p" | head -n 1)
  ok "the release before installs" "$([ "$rc" = 0 ] && [ -n "$link" ] && echo 0 || echo 1)" "exit $rc: $out"
  [ "$rc" = 0 ] || finish
  ok "and answers" "$(wait_healthy && echo 0 || echo 1)" "no health"
  code=$(setup_family false)
  ok "a family is created on it" "$([ "$code" = 200 ] && echo 0 || echo 1)" "status $code"
  first=""
  for name in Zoe Ivan Mila; do last=$(add_person $name); [ -n "$last" ] && first=${first:-$last}; done
  mid=$(add_photo "$first")
  ok "with people and a photo" "$([ -n "$first" ] && [ -n "$mid" ] && echo 0 || echo 1)" "person '$first' photo '$mid'"
  n0=$(people); s0=$(photo_sum "$mid"); b0=$(build_of)
  ok "that are counted" "$([ "${n0:-0}" -ge 3 ] 2>/dev/null && [ -n "$s0" ] && echo 0 || echo 1)" "People: $n0, photo sum '$s0'"
  if [ "$mode" = docker ]; then
    export FOLKBRANCH_IMAGE=${FB_IMAGE_NEW:?image under test}
    up=$(cat "$M/install.sh" | sh -s -- --docker --dir "$D" --port "$PORT" 2>&1)
  else
    up=$(run_install install.sh new.tar.xz)
  fi
  rc=$?
  ok "the version under test installs over it" "$([ "$rc" = 0 ] && printf '%s' "$up" | grep -q 'Running at' && echo 0 || echo 1)" "exit $rc: $up"
  [ "$rc" = 0 ] || finish
  ok "and answers, as a different build" "$(wait_healthy && [ "$(build_of)" != "$b0" ] && echo 0 || echo 1)" "before '$b0', now '$(build_of)'"
  ok "with every person" "$([ "$(people)" = "$n0" ] && echo 0 || echo 1)" "$n0 before, $(people) now"
  ok "and the photo, byte for byte" "$([ "$(photo_sum "$mid")" = "$s0" ] && echo 0 || echo 1)" "$s0 before, $(photo_sum "$mid") now"
  if [ "$mode" = upgrade ]; then
    ok "the version before is kept for going back" "$([ -f "$D/app.old/server.js" ] && echo 0 || echo 1)" "$(ls "$D")"
    (cd "$D" && ./folkbranch stop </dev/null >/dev/null 2>&1)
  else
    (cd "$D" && docker compose down -v </dev/null >/dev/null 2>&1)
  fi
  finish ;;
*) echo "FAIL unknown mode $mode"; exit 2 ;;
esac
