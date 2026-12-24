#!/bin/sh
# Repeat the P0.6 writer comparison from the repository root:  spikes/glb-writer-choice/repeat.sh
set -eu
ROOT=$(pwd)
FC=${CRAFTER_FREECADCMD:-/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd}
S=$(mktemp -d)
cp fixtures/hex-pendant/hex_pendant_test.FCStd "$S/hex.FCStd"
mkdir -p "$S/home" "$S/out"
FREECAD_USER_HOME="$S/home" CMP_MODEL="$S/hex.FCStd" CMP_OUT="$S/out" CMP_BRIDGE="$ROOT/packages/bridge/freecad" \
  python3 spikes/s1-bridge-on-macos/run_fc.py --out "$S/run" --timeout 120 --fc "$FC" -- "$ROOT/spikes/glb-writer-choice/compare.FCMacro" >/dev/null
cat "$S/out/compare.json"
python3 spikes/s1-bridge-on-macos/glb_inspect.py "$S/out/own.glb" | head -40
shasum -a 256 "$S/hex.FCStd" fixtures/hex-pendant/hex_pendant_test.FCStd
echo "scratch: $S"
