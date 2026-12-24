# Spike: reading a .FCStd in the browser

Result: it works. Kept for reference only; the decided path is the FreeCAD bridge (`docs/guidelines.md` section 3).

`viewer.js` unzips the `.FCStd` with `fflate`, reads `Document.xml` for objects and their shape files, tessellates each `.brp` with `occt-import-js` (`ReadBrepFile`), and draws the meshes with three.js. `freecad_vs_custom_renderer.png` shows FreeCAD's own screenshot beside this renderer for the pinwheel lamp.

How it was run: bundle `viewer.js` with esbuild to `b.js`, copy `occt-import-js.js` and `occt-import-js.wasm` from the package's `dist` folder beside `i.html`, open `i.html`, call `window.run(<base64 of the .FCStd>)`.

What it does not do, and why the bridge was chosen instead: it draws every object with a shape, including helpers; it ignores visibility and placements of nested objects; it knows nothing about `CrafterId`.

`occt-import-js` is LGPL-2.1.
