# Helpers shared by every bridge job script.
#
# The file name carries the crafter_ prefix so that nothing on FreeCAD's sys.path can shadow it
# (spike S1: FreeCAD imports scripts by file name, and a bundled module of the same name wins).
# FreeCAD's bundled Python 3.13 and its standard library only.

import hashlib


class JobFailure(Exception):
    """An expected failure of a job: bad input or a model the job cannot work with.

    The entry macro turns it into a result with outcome "job-failed", the given code and details,
    so the Node wrapper can report it as a typed result. Any other exception is a bug in a job
    script and is reported as "script-error".
    """

    def __init__(self, code, message, details=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details if details is not None else {}


def sha256_of_file(path):
    """SHA-256 of a file's bytes, as lowercase hex. Reads in blocks so large models are fine."""
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def short_hash(text):
    """First 16 hex digits (64 bits) of the SHA-256 of a text. Used for fingerprints."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def rounded(value, places=6):
    """Round a float for output, so tiny noise below a nanometre does not show in the files.

    Rounding happens once, on the way out; computations use full precision. -0.0 becomes 0.0 so
    that two runs never differ by the sign of a zero.
    """
    result = round(float(value), places)
    return 0.0 if result == 0 else result
