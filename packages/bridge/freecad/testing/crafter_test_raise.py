# Test-only job: raises, to prove an uncaught exception is reported as a failure even though
# freecadcmd itself would exit 0.


def run(job):
    raise ValueError("deliberate failure from crafter_test_raise")
