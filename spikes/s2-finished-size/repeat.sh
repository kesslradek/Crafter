#!/bin/sh
# Repeat spike S2 from the repository root:  spikes/s2-finished-size/repeat.sh
# Copies both fixtures into a scratch folder, runs s2_table.FCMacro on each copy with an empty
# FREECAD_USER_HOME, prints the Markdown tables used in docs/spikes/S2-finished-size.md, and checks
# that the fixtures are unchanged.
set -eu
ROOT=$(pwd)
FC=${CRAFTER_FREECADCMD:-/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd}
S=$(mktemp -d)
cp fixtures/hex-pendant/hex_pendant_test.FCStd "$S/hex.FCStd"
cp fixtures/pinwheel-lamp/pinwheel_lamp_test.FCStd "$S/pinwheel.FCStd"
for m in hex pinwheel; do
  mkdir -p "$S/home-$m"
  FREECAD_USER_HOME="$S/home-$m" S2_MODEL="$S/$m.FCStd" S2_OUT="$S/$m.json" S2_BRIDGE="$ROOT/packages/bridge/freecad" \
    python3 spikes/s1-bridge-on-macos/run_fc.py --out "$S/run-$m" --timeout 120 --fc "$FC" -- "$ROOT/spikes/s2-finished-size/s2_table.FCMacro" >/dev/null
  python3 spikes/s2-finished-size/table.py "$S/$m.json"
done
shasum -a 256 fixtures/hex-pendant/hex_pendant_test.FCStd fixtures/pinwheel-lamp/pinwheel_lamp_test.FCStd
git status --short -- fixtures/
echo "scratch: $S"
