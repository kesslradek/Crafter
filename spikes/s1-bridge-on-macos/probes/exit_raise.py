# Probe: raises an uncaught Python exception after writing a marker file.
import os
open(os.environ["PROBE_OUT"], "w").write("before raise\n")
raise RuntimeError("probe: uncaught exception")
