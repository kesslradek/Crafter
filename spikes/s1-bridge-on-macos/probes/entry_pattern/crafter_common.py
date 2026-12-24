# Helper module imported by job scripts; its name is prefixed so nothing on FreeCAD's sys.path shadows it.
import FreeCAD as App
def version():
    v = App.Version()
    return {"full": v, "majorMinor": f"{v[0]}.{v[1]}"}
