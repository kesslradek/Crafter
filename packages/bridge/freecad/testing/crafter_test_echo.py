# Test-only job: returns its input and the process id. Proves the queue runs the next job.
import os


def run(job):
    return {"echo": job["input"], "pid": os.getpid()}
