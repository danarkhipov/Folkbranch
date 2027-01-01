#!/bin/sh
# FOLKBRANCH_PWSH for tests/install-ps1.test.ts on a computer with Docker and no PowerShell: the arguments go to pwsh in a
# container that sees the test's temp folder (HOME) and this repository at their own paths.
#   FOLKBRANCH_PWSH="$PWD/tests/install-pwsh-docker.sh" pnpm vitest run tests/install-ps1.test.ts
set -eu
repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
# The test puts its stand-in tools first in PATH.
stand_in=${PATH%%:*}
exec docker run --rm -i --platform linux/amd64 \
  -v "$HOME:$HOME" -v "$repo:$repo:ro" \
  -e HOME -e CI -e FOLKBRANCH_DIR -e FOLKBRANCH_BUNDLE -e FOLKBRANCH_PORT -e PROCESSOR_ARCHITECTURE -e PROCESSOR_ARCHITEW6432 \
  -e "PATH=$stand_in:/usr/local/bin:/usr/bin:/bin" \
  mcr.microsoft.com/powershell:latest pwsh "$@"
