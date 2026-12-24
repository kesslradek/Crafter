# Probe: finishes normally after writing a marker file to $PROBE_OUT.
import os
open(os.environ["PROBE_OUT"], "w").write("reached end\n")
