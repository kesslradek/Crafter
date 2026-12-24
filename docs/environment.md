# Development machine

Last checked on 24 December 2026. One machine: the owner's Mac, Apple silicon, macOS 26.7.3.

This is the home for what is installed and where. Which library versions the code uses is decided by `pnpm-lock.yaml`.

## Tools

| Tool | Version | Where | Needed for |
| --- | --- | --- | --- |
| FreeCAD | 26.3.0 | `/Applications/FreeCAD.app` | The bridge and the fixture checks. This is the supported version (guidelines section 3) |
| `freecadcmd` | 26.3.0 | `/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd` | Not on the PATH; always called by its full path |
| FreeCAD's Python | 3.13.18 | Inside the app bundle | Bridge scripts must run on 3.13 |
| Node.js | 26.15.1, Active LTS | Through `fnm`, in `bash` and `zsh` | Everything in TypeScript. `.nvmrc` says `26` |
| pnpm | 12.30.1 | Homebrew | The workspace |
| Git | 2.39.5 (Apple) | `/usr/bin/git` | Works as is. Homebrew has a newer one |
| GitHub CLI | 2.103.3 | Homebrew | Optional |
| Command Line Tools | clang 16.0.0 | `/Library/Developer/CommandLineTools` | Only if a native module ships no prebuilt binary. `better-sqlite3` 13.2.0 and `sharp` 0.35.6 both ship one for this machine |
| Google Chrome | 159.0.8154.113 | `/Applications/Google Chrome.app` | The browser tests. Playwright drives it directly; no browser is downloaded |
| Docker Desktop | Installed | | Not used by Crafter (guidelines section 1) |

## Things to know

- **Two Node installations.** `fnm` provides Node 26. An older Node 22 sits in `/usr/local/bin` and is what a shell gets if `fnm` is not initialised in it. If `node -v` does not say 26, that is why.
- **FreeCAD settings.** The owner's settings are in `~/Library/Preferences/FreeCAD/v26-3/` and `~/Library/Application Support/FreeCAD/v26-3/`. Running `freecadcmd` without `FREECAD_USER_HOME` rewrites them on every exit. To keep a run from touching them, point `FREECAD_USER_HOME` at an empty folder, as the fixture command in `CLAUDE.md` does. The bridge always does this (guidelines section 7.2).
- **Python bytecode.** FreeCAD writes `__pycache__/` beside any script it runs. The folder is ignored by git.
- **No virtual display.** Scripts that need FreeCAD's interface open a real window on macOS; there is no `xvfb`.

## Ports

All bound to `127.0.0.1`.

| Port | Used by |
| --- | --- |
| 4310 | The server in development (`CRAFTER_SERVER_PORT`) |
| 5173 | The web app in development (`CRAFTER_WEB_PORT`) |
| 47310, 47311 | The server and the web app while the browser tests run |

## Checking the machine

```
node -v          # v26.x
pnpm -v          # 12.x
/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd --version   # FreeCAD 26.3.x
```

Then the fixture check in `CLAUDE.md`.
