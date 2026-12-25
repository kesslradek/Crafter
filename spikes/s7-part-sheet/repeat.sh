#!/bin/sh
# Repeat spike S7 from the repository root:  spikes/s7-part-sheet/repeat.sh [--render]
#
# Copies the fixtures into a new scratch folder (never opens them in place), then for each subject:
#   s7_extract.FCMacro  (freecadcmd, headless)  geometry -> extract JSON + BREP of the part
#   s7_sheet.py         (any Python 3)          extract JSON -> A4 SVG sheet
#   s7_rebuild.FCMacro  (freecadcmd, headless)  sheet text only -> solid, compared with the model
# then the TechDraw probe (question 8), the report tables, and the fixture hashes.
# --render also draws each SVG to a PNG with the installed Google Chrome (headless, throwaway
# profile). Every FreeCAD run gets an empty FREECAD_USER_HOME and a hard timeout (spike S1).
set -eu
RENDER=${1:-}
ROOT=$(pwd)
FC=${CRAFTER_FREECADCMD:-/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd}
HERE="$ROOT/spikes/s7-part-sheet"
RUN="$ROOT/spikes/s1-bridge-on-macos/run_fc.py"
S=$(mktemp -d)
mkdir -p "$S/models" "$S/x" "$S/rb" "$S/sheets" "$S/png" "$S/td"
cp fixtures/hex-pendant/hex_pendant_test.FCStd "$S/models/hex.FCStd"
cp fixtures/square-beam-pendant/square_beam_pendant_test.FCStd "$S/models/beam.FCStd"
cp fixtures/arc-floor-lamp/arc_floor_lamp_test.FCStd "$S/models/arc.FCStd"
cp fixtures/twist-floor-lamp/twist_floor_lamp_test.FCStd "$S/models/twist.FCStd"
cp fixtures/wave-shelf/wave_shelf_test.FCStd "$S/models/wave.FCStd"

fc() { # fc JOBVAR JOBFILE MACRO OUTDIR
  rm -rf "$S/home"; mkdir "$S/home"
  env FREECAD_USER_HOME="$S/home" "$1=$2" python3 "$RUN" --fc "$FC" --out "$4" --timeout 300 -- "$3" >/dev/null
  if [ -s "$4/stderr.txt" ]; then echo "stderr of $3:"; head -c 400 "$4/stderr.txt"; fi
}

for j in "hex P-002 hexP002" "hex P-001 hexP001" "beam P-001 beamP001" "beam P-002 beamP002" \
         "wave P-030 waveP030" "arc P-002 arcP002" "twist P-002 twistP002"; do
  set -- $j
  printf '{"model":"%s","crafterId":"%s","bridgeDir":"%s","out":"%s","brep":"%s"}' \
    "$S/models/$1.FCStd" "$2" "$ROOT/packages/bridge/freecad" "$S/x/$3.json" "$S/x/$3.brep" > "$S/x/$3.job.json"
  fc S7_JOB "$S/x/$3.job.json" "$HERE/s7_extract.FCMacro" "$S/x/run-$3"
  case $3 in arcP002|twistP002) continue ;; esac  # not prismatic: no cuts, no sheet
  python3 "$HERE/s7_sheet.py" "$S/x/$3.json" "$S/sheets/$3.svg"
  FSU=$(python3 -c "import json,sys; print(str(json.load(open(sys.argv[1]))['references']['faceSideUp']).lower())" "$S/x/$3.json")
  printf '{"svg":"%s","brep":"%s","faceSideUp":%s,"extract":"%s","out":"%s"}' \
    "$S/sheets/$3.svg" "$S/x/$3.brep" "$FSU" "$S/x/$3.json" "$S/rb/$3.json" > "$S/rb/$3.job.json"
  fc S7_REBUILD "$S/rb/$3.job.json" "$HERE/s7_rebuild.FCMacro" "$S/rb/run-$3"
done

rm -rf "$S/home"; mkdir "$S/home"
FREECAD_USER_HOME="$S/home" S7_MODEL="$S/models/hex.FCStd" S7_OUT="$S/td" \
  python3 "$RUN" --fc "$FC" --out "$S/td/run" --timeout 120 -- "$HERE/s7_techdraw_probe.FCMacro" >/dev/null
python3 -c "import json,sys; d=json.load(open(sys.argv[1])); d.pop('techDrawFunctions'); print(json.dumps(d, indent=1))" "$S/td/techdraw.json"

python3 "$HERE/s7_report.py" "$S" hexP002 hexP001 beamP001 beamP002 waveP030 arcP002 twistP002

if [ "$RENDER" = "--render" ]; then
  for f in "$S"/sheets/*.svg; do
    python3 "$HERE/s7_render.py" "$f" "$S/png/$(basename "$f" .svg).png" "$S/chrome"
  done
  rm -rf "$S/chrome"
fi

shasum -a 256 fixtures/hex-pendant/hex_pendant_test.FCStd fixtures/square-beam-pendant/square_beam_pendant_test.FCStd
git status --short -- fixtures/
echo "scratch: $S"
