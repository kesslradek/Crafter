#!/bin/bash
# Repeat spike S1 (docs/spikes/S1-bridge-on-macos.md) on this machine. Headless only; never opens a window.
#
#   spikes/s1-bridge-on-macos/repeat.sh                       # isolated FreeCAD settings only
#   spikes/s1-bridge-on-macos/repeat.sh --with-owner-config   # also compare against a COPY of the owner's settings
#
# Everything runs in a new scratch folder (printed at the start). Fixtures are copied, never opened in place.
# Every freecadcmd run goes through run_fc.py: own process group, hard timeout, FREECAD_USER_HOME required.
# Needs: FreeCAD 26.3.x (CRAFTER_FREECADCMD overrides the default path) and python3 for the helpers.
set -u
HERE=$(cd "$(dirname "$0")" && pwd); REPO=$(cd "$HERE/../.." && pwd)
FIX=$REPO/fixtures
S=$(mktemp -d "${TMPDIR:-/tmp}/crafter-s1.XXXXXX")
OWNER=0; [ "${1:-}" = "--with-owner-config" ] && OWNER=1
echo "scratch: $S"
mkdir -p "$S/probes" "$S/gen" "$S/runs"
cp -R "$HERE/probes/." "$S/probes/"
# The generators are copied under names that do not collide with a bundled Python module (see the spike, Q1).
cp "$FIX/hex-pendant/generator/build.py" "$S/gen/hex_build.py"
cp "$FIX/hex-pendant/generator/verify.py" "$S/gen/verify.py"
cp "$FIX/pinwheel-lamp/generator/build.py" "$S/gen/pin_build.py"
cp "$FIX/hex-pendant/generator/build.py" "$S/gen/build.py"
hashes() { shasum -a 256 "$FIX"/*/*.FCStd "$FIX"/*/*.glb "$FIX"/*/*.step "$FIX"/hex-pendant/*.json; }
hashes > "$S/hash_before.txt"

# fc NAME TIMEOUT_S [ENV=VALUE ...] -- ARGS...   (runs in $S with a fresh FREECAD_USER_HOME)
fc() {
  local name=$1 t=$2; shift 2; local envs=()
  while [ "$1" != "--" ]; do envs+=("$1"); shift; done; shift
  local home; home=$(mktemp -d "$S/home-$name.XXXXXX")
  (cd "$S" && env FREECAD_USER_HOME="$home" ${envs[@]+"${envs[@]}"} python3 "$HERE/run_fc.py" --out "$S/runs/$name" --timeout "$t" -- "$@" > /dev/null)
}
rj() { python3 -c "import json,sys;r=json.load(open('$S/runs/$1/run.json'));print(' '.join(str(r[k]) for k in sys.argv[1:]))" "${@:2}"; }

echo "== Q5 process behaviour"
fc info 60 PROBE_OUT="$S/runs/info.json" -- "$S/probes/info.py"
python3 -c "import json;d=json.load(open('$S/runs/info.json'));print('App.Version() =',d['App.Version()']);print('python',d['sys.version'].split()[0],'| __name__',d['__name__'])"
for p in exit_normal exit_raise exit_sys3 exit_os3 syntax_error; do
  fc "$p" 60 PROBE_OUT="$S/runs/$p.marker" -- "$S/probes/$p.py"
  echo "$p: exit code $(rj "$p" returncode), survivors [$(rj "$p" survivors_in_group)], stderr: $(head -c 160 "$S/runs/$p/stderr.txt")"
done
mkdir -p "$S/args" && echo hello > "$S/args/notes.txt" && cp "$FIX/pinwheel-lamp/pinwheel_lamp_test.FCStd" "$S/args/copy.FCStd"
fc arg_text 60 PROBE_OUT="$S/runs/arg_text.marker" -- "$S/probes/args.py" "$S/args/notes.txt"
echo "extra .txt argument: exit $(rj arg_text returncode); stderr last line: $(tail -1 "$S/runs/arg_text/stderr.txt")"
fc arg_flag 60 PROBE_OUT="$S/runs/arg_flag.marker" -- "$S/probes/args.py" --foo
echo "extra --foo argument: exit $(rj arg_flag returncode); script ran: $([ -f "$S/runs/arg_flag.marker" ] && echo yes || echo no)"
mkdir -p "$S/dir with spaces" && cp "$S/probes/exit_normal.py" "$S/dir with spaces/script name.py"
fc spaces 60 PROBE_OUT="$S/runs/spaces.marker" -- "$S/dir with spaces/script name.py"
echo "script path with spaces: exit $(rj spaces returncode), ran: $(cat "$S/runs/spaces.marker" 2>/dev/null || echo no)"
mkdir -p "$S/pyc" && cp "$S/probes/exit_normal.py" "$S/pyc/"
fc pyc 60 PYTHONDONTWRITEBYTECODE=1 PROBE_OUT="$S/runs/pyc.marker" -- "$S/pyc/exit_normal.py"
echo "PYTHONDONTWRITEBYTECODE=1, __pycache__ written anyway: $([ -d "$S/pyc/__pycache__" ] && echo yes || echo no)"
fc shadow 60 CRAFTER_FIXTURE_OUT="$S/runs" -- "$S/gen/build.py"
echo "generator run as build.py: exit $(rj shadow returncode), build.log written: $([ -f "$S/runs/build.log" ] && echo yes || echo no)"

echo "== Q1 generators"
mkdir -p "$S/out-hex" "$S/out-pin"
fc build_hex 600 CRAFTER_FIXTURE_OUT="$S/out-hex" -- "$S/gen/hex_build.py"
echo "hex build: exit $(rj build_hex returncode), $(rj build_hex wall_s) s, last log line: $(tail -1 "$S/out-hex/build.log")"
mkdir -p "$S/rebuilt" && cp "$S/out-hex/headless.FCStd" "$S/rebuilt/hex_pendant_test.FCStd" && cp "$FIX/hex-pendant/hex_pendant_test.parts.json" "$S/rebuilt/"
fc verify_rebuilt 300 CRAFTER_FIXTURE="$S/rebuilt/hex_pendant_test.FCStd" -- "$S/gen/verify.py"
echo "verify on rebuilt file vs committed parts list: $(tail -1 "$S/rebuilt/verify.log")"
fc build_pin 300 CRAFTER_FIXTURE_OUT="$S/out-pin" -- "$S/gen/pin_build.py"
echo "pinwheel build: exit $(rj build_pin returncode); script output:"; grep -E '^(orig|1200|back|glb)' "$S/runs/build_pin/stdout.txt"

echo "== Q2 exports"
ls -l "$S/out-pin/lamp.step" "$S/out-pin/lamp.glb" | awk '{print $5, $NF}'
grep -o -E "SI_UNIT\(\.MILLI\.,\.METRE\.\)" "$S/out-pin/lamp.step" | head -1
python3 "$HERE/glb_inspect.py" "$S/out-pin/lamp.glb" | python3 -c "import json,sys;d=json.load(sys.stdin);print('build.py GLB: meshes',d['mesh_count'],'nodes',[n['name'] for n in d['nodes']])"
mkdir -p "$S/glb-hex" && cp "$FIX/hex-pendant/hex_pendant_test.FCStd" "$S/glb-hex/"
fc glb_hex 300 PROBE_FILE="$S/glb-hex/hex_pendant_test.FCStd" PROBE_DIR="$S/glb-hex" PROBE_OUT="$S/glb-hex/probe.json" -- "$S/probes/glb_labels.py"
python3 "$HERE/glb_inspect.py" "$S/glb-hex/tessellated_labels_ids.glb" --full | python3 -c "
import json,sys;d=json.load(sys.stdin);m={n['name']:d['meshes'][n['mesh']] for n in d['nodes'] if n['mesh'] is not None}
print('hex GLB, labels = CrafterId, tessellated 0.1 mm:',d['bytes'],'bytes,',d['mesh_count'],'meshes, names',sorted(m)==['P-%03d'%i for i in range(1,29)],', P-001 extent',m['P-001']['position_extent'],'(metres; FreeCAD Z is glTF Y)')"

echo "== Q3 FREECAD_USER_HOME"
for i in 1 2 3; do
  mkdir -p "$S/iso-$i" && cp "$FIX/hex-pendant/hex_pendant_test.FCStd" "$FIX/hex-pendant/hex_pendant_test.parts.json" "$S/iso-$i/"
  fc "iso-$i" 300 CRAFTER_FIXTURE="$S/iso-$i/hex_pendant_test.FCStd" -- "$S/gen/verify.py"
  echo "isolated run $i: $(rj "iso-$i" wall_s) s, $(tail -1 "$S/iso-$i/verify.log")"
done
if [ $OWNER = 1 ]; then
  mkdir -p "$S/owner-config"
  cp -p "$HOME/Library/Preferences/FreeCAD/v26-3/user.cfg" "$S/owner-config/" 2>/dev/null
  cp -Rp "$HOME/Library/Application Support/FreeCAD/v26-3/." "$S/owner-config/" 2>/dev/null
  mkdir -p "$S/own" && cp "$FIX/hex-pendant/hex_pendant_test.FCStd" "$FIX/hex-pendant/hex_pendant_test.parts.json" "$S/own/"
  cp -Rp "$S/owner-config" "$S/own-home"
  (cd "$S" && FREECAD_USER_HOME="$S/own-home" CRAFTER_FIXTURE="$S/own/hex_pendant_test.FCStd" python3 "$HERE/run_fc.py" --out "$S/runs/own" --timeout 300 -- "$S/gen/verify.py" > /dev/null)
  echo "owner-config copy: $(rj own wall_s) s, verify.log identical to isolated: $(cmp -s "$S/own/verify.log" "$S/iso-1/verify.log" && echo yes || echo no)"
  echo "files the run changed in the config copy:"; diff -rq "$S/owner-config" "$S/own-home"
fi

echo "== Q6 open without saving"
mkdir -p "$S/nosave" && cp -p "$FIX/hex-pendant/hex_pendant_test.FCStd" "$S/nosave/"
fc nosave 120 PROBE_FILE="$S/nosave/hex_pendant_test.FCStd" PROBE_OUT="$S/runs/nosave.json" -- "$S/probes/open_nosave.py"
echo "hash after open + recompute + close: $(shasum -a 256 "$S/nosave/hex_pendant_test.FCStd" | cut -c1-16) (committed $(shasum -a 256 "$FIX/hex-pendant/hex_pendant_test.FCStd" | cut -c1-16))"
python3 -c "import json;p=json.load(open('$S/runs/nosave.json'));print('folder while open:',p['while_open'],'| open',p['open_s'],'s, recompute all',p['recompute_all_s'],'s')"

echo "== timeout kill"
mkdir -p "$S/hang" && cp "$FIX/hex-pendant/hex_pendant_test.FCStd" "$S/hang/"
fc hang 4 PROBE_FILE="$S/hang/hex_pendant_test.FCStd" PROBE_OUT="$S/runs/hang.json" -- "$S/probes/hang.py"
echo "hanging job: timed out $(rj hang timed_out), exit $(rj hang returncode), survivors [$(rj hang survivors_in_group)]"

echo "== entry pattern"
for j in job_ok job_fail; do
  printf '{"script": "%s.py", "resultPath": "%s/runs/%s.result.json"}' "$j" "$S" "$j" > "$S/runs/$j.json"
  fc "$j" 60 CRAFTER_JOB="$S/runs/$j.json" -- "$S/probes/entry_pattern/crafter_bridge.FCMacro"
  echo "$j: exit $(rj "$j" returncode), result ok=$(python3 -c "import json;print(json.load(open('$S/runs/$j.result.json'))['ok'])")"
done
echo "__pycache__ beside the entry pattern: $(ls -d "$S/probes/entry_pattern/__pycache__" 2>/dev/null || echo none)"

echo "== fixtures unchanged"
hashes | diff - "$S/hash_before.txt" > /dev/null && echo "all fixture hashes unchanged" || echo "FIXTURE HASH CHANGED"
git -C "$REPO" status --porcelain -- fixtures/ | grep . || echo "git status: no change under fixtures/"
