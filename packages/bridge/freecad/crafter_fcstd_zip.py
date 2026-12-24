# The interface data of a .FCStd, and carrying it from one file into another (roadmap V1.4).
#
# A .FCStd is a zip. FreeCAD's interface writes its part last: GuiDocument.xml (visibility,
# colours, display modes, the camera, the tree state), then the files GuiDocument.xml refers to
# (ShapeAppearance*, LineColorArray*, PointColorArray*, ...), then thumbnails/Thumbnail.png.
# freecadcmd has no interface, so a headless save writes none of it: the stamped file would open
# in FreeCAD with every colour, the camera and the thumbnail gone.
#
# This module copies that tail, entry by entry and byte for byte, from the original file into
# the headless output, after the output's own entries, which is where the interface writes it.
# It does not read or change what the entries say. It refuses when a carried entry name is also
# an entry of the output, because then the split between "written by the document" and "written
# by the interface" is not the one this code assumes.
#
# Order matters: FreeCAD reads the entries of a .FCStd in one forward pass and matches them, in
# order, to the files the XML asks for, so the interface entries must stay after the document's.

import os
import zipfile

import crafter_common

GUI_DOCUMENT = "GuiDocument.xml"


def interface_entries(path):
    """The interface's entries of a .FCStd, in file order: GuiDocument.xml and every entry after it.

    An empty list when the file has no GuiDocument.xml (a file only ever saved headless).
    """
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
    names = [info.filename for info in infos]
    if GUI_DOCUMENT not in names:
        return []
    return names[names.index(GUI_DOCUMENT):]


def _copy_info(info):
    """A new ZipInfo with the same name, time, compression and attributes as an existing entry."""
    copy = zipfile.ZipInfo(info.filename, date_time=info.date_time)
    copy.compress_type = info.compress_type
    copy.external_attr = info.external_attr
    copy.create_system = info.create_system
    return copy


def carry_over(original_path, headless_path, target_path):
    """Write target_path: every entry of headless_path, then the interface entries of original_path.

    target_path must not exist. Returns the names of the carried entries (empty when the original
    has none, in which case target_path is a copy of headless_path's entries). Fails with
    "interface-data-conflict" when a carried name is already an entry of the headless output.
    """
    carried = interface_entries(original_path)
    with zipfile.ZipFile(original_path) as original, zipfile.ZipFile(headless_path) as headless:
        own = headless.infolist()
        own_names = {info.filename for info in own}
        clashes = [name for name in carried if name in own_names]
        if clashes:
            raise crafter_common.JobFailure(
                "interface-data-conflict",
                "The model's interface data could not be told apart from its document data, so it was not carried over. Nothing was written.",
                {"entryNames": clashes},
            )
        with zipfile.ZipFile(target_path, "x") as target:
            target.comment = headless.comment
            for info in own:
                target.writestr(_copy_info(info), headless.read(info))
            for name in carried:
                info = original.getinfo(name)
                target.writestr(_copy_info(info), original.read(info))
    return carried


def entries_equal(path_a, path_b, names):
    """True when every named entry has the same bytes, uncompressed, in both files."""
    with zipfile.ZipFile(path_a) as a, zipfile.ZipFile(path_b) as b:
        a_names, b_names = set(a.namelist()), set(b.namelist())
        return all(name in a_names and name in b_names and a.read(name) == b.read(name) for name in names)


def move_into_place(source, target):
    """Rename source to target, refusing to replace a file that exists."""
    if os.path.exists(target):
        raise crafter_common.JobFailure("invalid-input", "The output path already exists.", {"field": "outputPath"})
    os.replace(source, target)
