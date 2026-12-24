#!/usr/bin/env python3
"""Run freecadcmd once with a hard timeout and record how the process behaved.

Spike S1 helper, run with the system Python (not FreeCAD's). macOS has no `timeout`,
so this starts freecadcmd in its own session (process group), kills the whole group
after --timeout seconds, and afterwards checks whether anything in the group survived.

  run_fc.py --out DIR [--timeout 120] [--cwd DIR] [--fc PATH] -- SCRIPT [ARGS...]

FREECAD_USER_HOME must be set in the environment; the helper refuses to run without it,
so the owner's FreeCAD settings are never read or written by accident.
Writes DIR/stdout.txt, DIR/stderr.txt and DIR/run.json (exit code, signal, wall time,
timed out, survivors, files that appeared under FREECAD_USER_HOME).
"""
import argparse, json, os, signal, subprocess, sys, time

DEFAULT_FC = "/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd"


def tree(root):
    out = []
    for d, _, files in os.walk(root):
        for f in files:
            p = os.path.join(d, f)
            out.append([os.path.relpath(p, root), os.path.getsize(p)])
    return sorted(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--timeout", type=float, default=120)
    ap.add_argument("--cwd", default=None)
    ap.add_argument("--fc", default=os.environ.get("CRAFTER_FREECADCMD", DEFAULT_FC))
    ap.add_argument("cmd", nargs=argparse.REMAINDER)
    a = ap.parse_args()
    cmd = a.cmd[1:] if a.cmd[:1] == ["--"] else a.cmd
    home = os.environ.get("FREECAD_USER_HOME")
    if not home:
        sys.exit("refusing to run: FREECAD_USER_HOME is not set")
    os.makedirs(a.out, exist_ok=True)
    before = tree(home) if os.path.isdir(home) else []
    fo = open(os.path.join(a.out, "stdout.txt"), "wb")
    fe = open(os.path.join(a.out, "stderr.txt"), "wb")
    t0 = time.monotonic()
    p = subprocess.Popen([a.fc] + cmd, stdout=fo, stderr=fe, stdin=subprocess.DEVNULL,
                         cwd=a.cwd, start_new_session=True)
    timed_out = False
    try:
        rc = p.wait(a.timeout)
    except subprocess.TimeoutExpired:
        timed_out = True
        os.killpg(p.pid, signal.SIGTERM)
        try:
            rc = p.wait(5)
        except subprocess.TimeoutExpired:
            os.killpg(p.pid, signal.SIGKILL)
            rc = p.wait()
    wall = time.monotonic() - t0
    time.sleep(0.5)
    try:
        os.killpg(p.pid, 0)
        surv = subprocess.run(["pgrep", "-g", str(p.pid)], capture_output=True, text=True).stdout.split()
        os.killpg(p.pid, signal.SIGKILL)
    except ProcessLookupError:
        surv = []
    after = tree(home) if os.path.isdir(home) else []
    res = {
        "cmd": [a.fc] + cmd,
        "returncode": rc,
        "signal": -rc if rc is not None and rc < 0 else None,
        "wall_s": round(wall, 3),
        "timed_out": timed_out,
        "survivors_in_group": surv,
        "user_home_new_files": [f for f in after if f not in before],
    }
    json.dump(res, open(os.path.join(a.out, "run.json"), "w"), indent=1)
    print(json.dumps(res))


if __name__ == "__main__":
    main()
