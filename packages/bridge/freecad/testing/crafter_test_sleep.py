# Test-only job: sleeps for input["seconds"], to prove the wrapper's timeout stops it.
import time


def run(job):
    time.sleep(float(job["input"]["seconds"]))
    return {"slept": True}
