# Probe: a script that does not compile.
import os
open(os.environ["PROBE_OUT"], "w").write("never written\n"
