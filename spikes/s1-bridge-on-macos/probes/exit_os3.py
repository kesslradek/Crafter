# Probe: calls os._exit(3) after writing a marker file.
import os
open(os.environ["PROBE_OUT"], "w").write("before os._exit(3)\n")
os._exit(3)
