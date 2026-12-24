# Probe: records what the bridge needs to know about the interpreter it runs in.
import os, sys, json
import FreeCAD as App
cfg = {k: App.ConfigGet(k) for k in ("UserAppData", "UserConfigPath", "UserHomePath", "UserMacroPath", "AppTempPath", "BuildVersionMajor", "BuildVersionMinor", "BuildVersionPoint", "ExeVersion", "RunMode", "Console")}
json.dump({
    "App.Version()": App.Version(),
    "sys.version": sys.version,
    "sys.executable": sys.executable,
    "sys.argv": sys.argv,
    "__name__": __name__,
    "__file__": globals().get("__file__"),
    "cwd": os.getcwd(),
    "dont_write_bytecode": sys.dont_write_bytecode,
    "FREECAD_USER_HOME": os.environ.get("FREECAD_USER_HOME"),
    "getUserAppDataDir": App.getUserAppDataDir(),
    "getUserMacroDir": App.getUserMacroDir(),
    "config": cfg,
    "GuiUp": App.GuiUp,
}, open(os.environ["PROBE_OUT"], "w"), indent=1, default=str)
