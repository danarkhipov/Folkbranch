#!/bin/sh
# Before a major release: the server install (`--server`, systemd, HTTPS) on a real Linux with its own init, rebooted.
# Containers cannot show this (their "reboot" is not one), so it is a tart virtual machine on this Mac. NOT part of the
# fast check, and not run by scripts/verify-install.mjs. One run takes about 5-8 minutes and some GB of disk.
#
#   scripts/verify-install-vm.sh [--image ghcr.io/cirruslabs/ubuntu:latest] [--bundle FILE.tar.xz] [--keep]
#
# --bundle is a Linux arm64 archive of the version under test (scripts/verify-install.mjs --prepare makes one, in
# ~/.cache/folkbranch-install-check/artifacts/<commit>/linux-arm64/). The installer is the checkout's own install.sh.
# Everything reaches the machine from this Mac over a small web server (a folder of public builds, nothing else), so no
# release asset is downloaded. Node comes from the cache of verify-install.mjs, Caddy from its own site. FOLKBRANCH_TELEMETRY=off.
# It makes a clone named fbic-vm-<id> of the image and removes only that clone. Refuses to start with less than 25 GB free.
set -eu
IMAGE=ghcr.io/cirruslabs/ubuntu:latest
BUNDLE=""
KEEP=""
while [ $# -gt 0 ]; do
  case "$1" in
    --image) IMAGE=$2; shift 2 ;;
    --bundle) BUNDLE=$2; shift 2 ;;
    --keep) KEEP=1; shift ;;
    *) echo "Unknown option: $1"; exit 2 ;;
  esac
done
command -v tart >/dev/null 2>&1 || { echo "tart is needed: brew install cirruslabs/cli/tart"; exit 2; }
[ -f "$BUNDLE" ] && [ -f "$BUNDLE.sha256" ] || { echo "--bundle FILE.tar.xz (with its .sha256) is needed: a Linux arm64 archive of the version under test."; exit 2; }
HERE=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CACHE=${FB_INSTALL_CACHE:-$HOME/.cache/folkbranch-install-check}
free_gb=$(df -k "$HOME" | awk 'NR==2 { printf "%d", $4 / 1048576 }')
[ "$free_gb" -ge 25 ] || { echo "Only $free_gb GB free, and a virtual machine needs 25: free some disk first. Nothing was started."; exit 4; }
NODE_VERSION=$(sed -n 's/^NODE_VERSION=//p' "$HERE/install.sh")
NODE_DIR=$CACHE/downloads/node/v$NODE_VERSION
[ -f "$NODE_DIR/node-v$NODE_VERSION-linux-arm64.tar.xz" ] || { echo "Node is not in the cache yet: run node scripts/verify-install.mjs --prepare once."; exit 2; }

ID=$(od -An -N3 -tx1 /dev/urandom | tr -d ' \n')
VM=fbic-vm-$ID
SERVE=$(mktemp -d "${TMPDIR:-/tmp}/$VM.XXXXXX")
WEB=""
T0=$(date +%s)
pass=0; fail=0
ok() { if [ "$2" = 0 ]; then echo "PASS $1"; pass=$((pass + 1)); else echo "FAIL $1 :: ${3:-}"; fail=$((fail + 1)); fi; }
cleanup() {
  [ -n "$WEB" ] && kill "$WEB" 2>/dev/null || true
  rm -rf "$SERVE"
  if [ -z "$KEEP" ]; then
    # Only the machine this run made.
    case "$VM" in fbic-vm-*) tart stop "$VM" >/dev/null 2>&1 || true; tart delete "$VM" >/dev/null 2>&1 || true ;; esac
  else
    echo "Kept: $VM (tart delete $VM when done)"
  fi
}
trap cleanup EXIT INT TERM

mkdir -p "$SERVE/node/v$NODE_VERSION"
cp "$HERE/install.sh" "$SERVE/install.sh"
cp "$BUNDLE" "$SERVE/bundle.tar.xz"; cp "$BUNDLE.sha256" "$SERVE/bundle.tar.xz.sha256"
ln "$NODE_DIR/SHASUMS256.txt" "$SERVE/node/v$NODE_VERSION/" 2>/dev/null || cp "$NODE_DIR/SHASUMS256.txt" "$SERVE/node/v$NODE_VERSION/"
ln "$NODE_DIR/node-v$NODE_VERSION-linux-arm64.tar.xz" "$SERVE/node/v$NODE_VERSION/" 2>/dev/null || cp "$NODE_DIR/node-v$NODE_VERSION-linux-arm64.tar.xz" "$SERVE/node/v$NODE_VERSION/"

echo "Cloning $IMAGE as $VM"
tart clone "$IMAGE" "$VM"
tart run --no-graphics "$VM" >/dev/null 2>&1 &
IP=$(tart ip "$VM" --wait 180)
vm() { tart exec "$VM" "$@"; }
wait_agent() { i=0; until vm true >/dev/null 2>&1; do i=$((i + 1)); [ "$i" -gt 90 ] && return 1; sleep 2; done; }
wait_agent || { echo "FAIL the machine did not come up"; exit 1; }
# The machine reaches this Mac at the first address of its network.
GW=$(echo "$IP" | sed 's/\.[0-9]*$/.1/')
PORT=$(python3 -c 'import socket; s = socket.socket(); s.bind(("", 0)); print(s.getsockname()[1])')
(cd "$SERVE" && python3 -m http.server "$PORT" --bind "$GW" >/dev/null 2>&1) &
WEB=$!
sleep 2

SRC="http://$GW:$PORT"
D=/opt/folkbranch
# As a first-boot script runs it: root, no HOME of interest; HTTPS with Caddy's own certificate, for a name that is not on the internet.
install="curl -fsSL $SRC/install.sh | sudo env FOLKBRANCH_TELEMETRY=off FOLKBRANCH_NO_OPEN=1 FOLKBRANCH_TLS=internal FOLKBRANCH_BUNDLE=$SRC/bundle.tar.xz FOLKBRANCH_NODE_DIST=$SRC/node sh -s -- --server --domain family.test"
out=$(vm sh -c "$install" 2>&1) && rc=0 || rc=$?
code=$(printf '%s' "$out" | sed -n 's|.*https://family.test/setup?code=\([A-Za-z0-9]*\).*|\1|p' | head -n 1)
ok "the server install runs and prints the setup link" "$([ "$rc" = 0 ] && [ -n "$code" ] && echo 0 || echo 1)" "exit $rc: $(printf '%s' "$out" | tail -n 5 | tr '\n' ' ')"
[ "$rc" = 0 ] && [ -n "$code" ] || exit 1

https() { echo "curl -sk -m 10 --resolve family.test:443:127.0.0.1 -b /tmp/fbic-jar -c /tmp/fbic-jar -H 'origin: https://family.test' $*"; }
healthy() { vm sh -c "$(https -o /dev/null -w '%{http_code}' https://family.test/api/health)" 2>/dev/null | grep -q 200; }
wait_healthy() { i=0; until healthy; do i=$((i + 1)); [ "$i" -gt 60 ] && return 1; sleep 3; done; }
ok "it answers over HTTPS" "$(wait_healthy && echo 0 || echo 1)" "no answer"
st=$(vm sh -c "$(https -X POST -H 'content-type:application/json' -o /dev/null -w '%{http_code}' -d "'{\"name\":\"Anna\",\"familyName\":\"Check\",\"language\":\"en\",\"demo\":false,\"code\":\"$code\"}'" https://family.test/api/auth/family/setup)" 2>&1 || true)
ok "the link creates the family" "$([ "$st" = 200 ] && echo 0 || echo 1)" "status $st"
# The jar must survive the reboot: it lives in the home of the account that runs the commands, not in /tmp, which is cleared.
vm sh -c "cp /tmp/fbic-jar \$HOME/fbic-jar"
vm sh -c "$(https -X POST -H 'content-type:application/json' -o /dev/null -d "'{\"person\":{\"givenName\":\"Zoe\",\"surname\":\"Check\",\"living\":false}}'" https://family.test/api/v1/persons)" >/dev/null 2>&1 || true
before=$(vm sh -c "cd $D && sudo ./folkbranch doctor" 2>/dev/null | sed -n 's/^People: *//p')
ok "a person is in the family" "$([ "${before:-0}" -ge 1 ] 2>/dev/null && echo 0 || echo 1)" "People: $before"
ok "both services start with the machine" "$(vm sh -c 'systemctl is-enabled folkbranch folkbranch-caddy' 2>/dev/null | grep -vc enabled | grep -q '^0$' && echo 0 || echo 1)" "not enabled"

echo "Rebooting"
vm sh -c "sudo systemctl reboot" >/dev/null 2>&1 || true
sleep 15
wait_agent || { ok "the machine comes back" 1 "no agent"; exit 1; }
ok "the machine comes back" 0
vm sh -c "cp \$HOME/fbic-jar /tmp/fbic-jar" >/dev/null 2>&1 || true
ok "the app answers again by itself" "$(wait_healthy && echo 0 || echo 1)" "$(vm sh -c "systemctl is-active folkbranch folkbranch-caddy" 2>&1 | tr '\n' ' ')"
after=$(vm sh -c "cd $D && sudo ./folkbranch doctor" 2>/dev/null | sed -n 's/^People: *//p')
ok "with the family as it was" "$([ "$after" = "$before" ] && echo 0 || echo 1)" "$before before, $after after"
again=$(vm sh -c "curl -fsSL $SRC/install.sh | sudo env FOLKBRANCH_TELEMETRY=off FOLKBRANCH_NO_OPEN=1 FOLKBRANCH_TLS=internal FOLKBRANCH_BUNDLE=$SRC/bundle.tar.xz FOLKBRANCH_NODE_DIST=$SRC/node sh -s --" 2>&1 || true)
ok "running the command again finds the install and keeps it" "$(printf '%s' "$again" | grep -q 'Running at https://family.test' && echo 0 || echo 1)" "$(printf '%s' "$again" | tail -n 3 | tr '\n' ' ')"
echo
echo "ubuntu (tart) → install.sh --server, reboot, again → $pass passed, $fail failed → $(($(date +%s) - T0)) s"
[ "$fail" = 0 ]
