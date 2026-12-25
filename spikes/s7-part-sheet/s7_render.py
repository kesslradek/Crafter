#!/usr/bin/env python3
"""Spike S7: draw an SVG sheet to a PNG with the installed Google Chrome, headless.

  s7_render.py SHEET.svg OUT.png PROFILE_DIR

PROFILE_DIR is a throwaway Chrome profile (never the owner's). A4 at 96 dpi times 2.5. Killed after
60 s. Nothing is downloaded: it uses /Applications/Google Chrome.app as installed.
"""
import os
import signal
import subprocess
import sys

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
svg, png, profile = sys.argv[1], sys.argv[2], sys.argv[3]
cmd = [CHROME, "--headless=new", "--disable-gpu", "--user-data-dir=" + profile, "--no-first-run",
       "--hide-scrollbars", "--force-device-scale-factor=2.5", "--window-size=1123,794",
       "--screenshot=" + png, "file://" + os.path.abspath(svg)]
p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL,
                     start_new_session=True)
try:
    p.wait(60)
except subprocess.TimeoutExpired:
    os.killpg(p.pid, signal.SIGKILL)
print(png, os.path.getsize(png) if os.path.exists(png) else "MISSING")
