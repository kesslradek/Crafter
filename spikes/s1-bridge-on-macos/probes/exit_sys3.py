# Probe: calls sys.exit(3) after writing a marker file.
import os, sys
open(os.environ["PROBE_OUT"], "w").write("before sys.exit(3)\n")
sys.exit(3)
