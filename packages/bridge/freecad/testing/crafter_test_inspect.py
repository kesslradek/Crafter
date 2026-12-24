# Test-only job: what a .FCStd holds, for tests that compare files before and after a stamp.
#
# Input: modelPath, objectNames (list). Returns the zip's comment and entries in file order
# (name, size, SHA-256 of the uncompressed bytes), and for each named object that has one, how
# its CrafterId property is declared (type, group, tooltip, status) and its value. Reads only.
import hashlib
import zipfile

import FreeCAD as App


def _entries(path):
    """Comment and entries of the zip, in file order."""
    with zipfile.ZipFile(path) as archive:
        return archive.comment.decode("utf-8", "replace"), [
            {"name": i.filename, "size": i.file_size, "sha256": hashlib.sha256(archive.read(i)).hexdigest()}
            for i in archive.infolist()
        ]


def _property(obj):
    """How the CrafterId property of an object is declared, or None without one."""
    if obj is None or not hasattr(obj, "CrafterId"):
        return None
    return {
        "type": obj.getTypeIdOfProperty("CrafterId"),
        "group": obj.getGroupOfProperty("CrafterId"),
        "doc": obj.getDocumentationOfProperty("CrafterId"),
        "status": [str(s) for s in obj.getPropertyStatus("CrafterId")],
        "value": str(obj.CrafterId),
    }


def run(job):
    """Read the model's zip entries, the named objects' CrafterId declarations and the document label."""
    spec = job["input"]
    comment, entries = _entries(spec["modelPath"])
    doc = App.openDocument(spec["modelPath"])
    try:
        properties = {name: _property(doc.getObject(name)) for name in spec["objectNames"]}
        label = doc.Label
    finally:
        App.closeDocument(doc.Name)
    return {"comment": comment, "entries": entries, "properties": properties, "documentLabel": label}
