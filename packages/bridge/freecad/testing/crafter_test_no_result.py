# Test-only job: ends the process at once with exit code 0, before the entry macro can write a
# result file. Proves the wrapper reports "no result file" whatever the exit code says.
import os


def run(job):
    os._exit(0)
