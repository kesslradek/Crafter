#!/bin/sh
# Repeat spike S5 from the repository root:  spikes/s5-large-model/repeat.sh [scratch folder]
#
# 1. Builds the three chandeliers headless (9, 24 and 82 arms: 254, 614 and 2006 parts) and
#    copies the hex pendant and the wave shelf as baselines (never opened in place).
# 2. Runs the bridge's import job directly on each, three times, for its own timings.
# 3. Writes coarser parts.glb files for the chandeliers (angular deflection 0.5 and 0.26 rad).
# 4. Starts the spike's server and web app (servers.sh; ports 47510 to 47512, a temporary library).
# 5. Server: three designs per model, import, adopt, every read ten times.
# 6. Browser, development build: three loads per design at device pixel ratio 1 and 2; then the
#    chandeliers again with the coarser GLB served instead of the server's.
# 7. Browser, production build: three loads per design at ratio 1 (no probe: list and panel only).
# 8. The breakdown bench, an interleaved A/B of the two GLBs, the pick check, pictures, the CPU
#    profiles.
# 9. Stops the servers (their temporary library goes with the server) and prints the tables.
# Every FreeCAD run gets an empty FREECAD_USER_HOME and a hard timeout (spike S1). About 75 min.
set -eu
ROOT=$(pwd)
S=${1:-$(mktemp -d)}
FC=${CRAFTER_FREECADCMD:-/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd}
HERE="$ROOT/spikes/s5-large-model"
RUN="$ROOT/spikes/s1-bridge-on-macos/run_fc.py"
mkdir -p "$S/models" "$S/runs" "$S/glb-a050" "$S/glb-a026"
echo "scratch: $S"

fc() { # fc OUTDIR MACRO, with the job's variables already in the environment
  rm -rf "$S/home"; mkdir "$S/home"
  FREECAD_USER_HOME="$S/home" python3 "$RUN" --fc "$FC" --out "$1" --timeout 900 -- "$2" > /dev/null
}

for a in 9 24 82; do
  S5_OUT="$S/models" S5_ARMS=$a fc "$S/runs/build$a" "$HERE/s5_chandelier_build.FCMacro"
  tail -1 "$S/models/build-$a.log"
done
cp fixtures/hex-pendant/hex_pendant_test.FCStd fixtures/wave-shelf/wave_shelf_test.FCStd "$S/models/"

node "$HERE/bridge-import.mjs" "$S/models" "$S" 3 hex_pendant_test.FCStd wave_shelf_test.FCStd \
  s5_chandelier_254.FCStd s5_chandelier_614.FCStd s5_chandelier_2006.FCStd

for pair in SA-001:s5_chandelier_254 SB-001:s5_chandelier_614 SC-001:s5_chandelier_2006; do
  c=${pair%%:*}; m=${pair##*:}
  S5_BRIDGE_DIR="$ROOT/packages/bridge/freecad" S5_MODEL="$S/models/$m.FCStd" S5_GLB="$S/glb-a050/$c.glb" \
    S5_ANGULAR_RAD=0.5 fc "$S/runs/coarse-$c-050" "$HERE/s5_coarse_glb.FCMacro"
  S5_BRIDGE_DIR="$ROOT/packages/bridge/freecad" S5_MODEL="$S/models/$m.FCStd" S5_GLB="$S/glb-a026/$c.glb" \
    S5_ANGULAR_RAD=0.2618 fc "$S/runs/coarse-$c-026" "$HERE/s5_coarse_glb.FCMacro"
done

"$HERE/servers.sh" start "$S" prod
trap '"$HERE/servers.sh" stop "$S"' EXIT
node "$HERE/server-reads.mjs" "$S/models" "$S/server-reads.json" 3 10 HX:hex_pendant_test.FCStd \
  WS:wave_shelf_test.FCStd SA:s5_chandelier_254.FCStd SB:s5_chandelier_614.FCStd SC:s5_chandelier_2006.FCStd
DESIGNS="HX-001:28 WS-001:79 SA-001:254 SB-001:614 SC-001:2006"
node "$HERE/browser-model.mjs" "$S/browser-dev.json" http://127.0.0.1:47511 3 1,2 $DESIGNS
S5_GLB_DIR="$S/glb-a050" node "$HERE/browser-model.mjs" "$S/browser-coarse.json" http://127.0.0.1:47511 3 1,2 \
  SA-001:254 SB-001:614 SC-001:2006
S5_MODE=prod node "$HERE/browser-model.mjs" "$S/browser-prod.json" http://127.0.0.1:47512 3 1 $DESIGNS
node "$HERE/bench.mjs" "$S/bench.json" http://127.0.0.1:47511 1,2 120 HX-001 WS-001 SA-001 SB-001 SC-001 \
  "SA-001=$S/glb-a050/SA-001.glb" "SB-001=$S/glb-a050/SB-001.glb" "SC-001=$S/glb-a050/SC-001.glb" \
  "SC-001=$S/glb-a026/SC-001.glb"
# The bridge's GLB against the coarser one in the app, interleaved (A, B, A) so that a change in the
# machine's state during the run shows up in both.
S5_SKIP_PAGES=1 node "$HERE/browser-model.mjs" "$S/ab-full-1.json" http://127.0.0.1:47511 2 1 SA-001:254 SC-001:2006
S5_SKIP_PAGES=1 S5_GLB_DIR="$S/glb-a050" node "$HERE/browser-model.mjs" "$S/ab-coarse.json" http://127.0.0.1:47511 2 1 SA-001:254 SC-001:2006
S5_SKIP_PAGES=1 node "$HERE/browser-model.mjs" "$S/ab-full-2.json" http://127.0.0.1:47511 1 1 SA-001:254 SC-001:2006
node "$HERE/pick-check.mjs" "$S/pick-check.json" http://127.0.0.1:47511 HX-001:28 SA-001:254 SB-001:614
mkdir -p "$S/shots"
node "$HERE/screenshots.mjs" "$S/shots" http://127.0.0.1:47511 SA-001:254 "$S/glb-a050/SA-001.glb"
node "$HERE/profile.mjs" "$S/profile-SC.json" http://127.0.0.1:47511 SC-001:2006
node "$HERE/profile.mjs" "$S/profile-SA.json" http://127.0.0.1:47511 SA-001:254
node "$HERE/report.mjs" "$S"
git status --short -- apps packages e2e fixtures
