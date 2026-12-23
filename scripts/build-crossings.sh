#!/bin/sh
# Requires rustup target add wasm32-unknown-unknown --toolchain stable
set -eu
cd "$(dirname "$0")/.."
mkdir -p .local
rustup run stable rustc --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown -C opt-level=z -C panic=abort -C strip=symbols rust/crossings.rs -o .local/crossings.wasm
node -e 'const fs = require("node:fs"); fs.writeFileSync("lib/graph/crossings-wasm.ts", "// Generated from rust/crossings.rs by scripts/build-crossings.sh.\nexport const binary = " + JSON.stringify(fs.readFileSync(".local/crossings.wasm").toString("base64")) + "\n")'
