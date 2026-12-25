# Spike S5: performance on the largest realistic model

Result of spike S5 (guidelines section 13), roadmap V1.11, FR-54. Run and written on 25 December 2026. Last true on 25 December 2026.

**Verdict.** A large real light fitting, a nine-arm chandelier of 254 parts with every screw, nut, washer and cable modelled, works in Crafter today: turning it on screen is smooth (about 6 to 9 ms a frame against a budget of 16.7), a click on a part answers in a fifth of a second or less, and the reconcile screen, the cut list and the printed sheets open in under a third of a second. What you will feel is waiting: about 11 seconds for every import, and about 2 seconds, with the page frozen for 1.2 of them, every time the model view opens. Both waits come from one cause, and it is not the number of parts: the import draws every round thing, down to a 4 mm screw or a 9 mm chain link, with about 126 facets around, so this lamp becomes 1.2 million triangles; drawing round things only as finely as FreeCAD's own window does gives 5 times fewer triangles, looks the same on screen, and halves both waits. The fallback in the guidelines, merging the parts of a layer into one mesh, is not needed at any realistic size; it starts to pay only around 2,000 parts.

## 1. Question

As worded in guidelines section 13: is viewer performance acceptable for the largest realistic model? Widened for this spike to the whole application on that model: import, the server's reads and commands, the model view, the parts list, the reconcile screen, the cut list and its printed pages.

## 2. Method

### 2.1 Machine and versions

The owner's Mac: Apple M3, 8 cores, 16 GB, macOS 26.7.3 (25G342), on mains power. FreeCAD 26.3.0 (20261203, `freecadcmd`), Node 26.15.1, Vite 8.4.5, Google Chrome 159.0.8154.113 headless through the Playwright driver already in the repository (no browser downloaded). WebGL renderer: `ANGLE (Apple, ANGLE Metal Renderer: Apple M3)`, so frame times are this Mac's real GPU. Viewport 1440 × 900 CSS pixels; the model view's canvas is 1077 × 644 of them (682 × 584 with the part panel open). Device pixel ratio 1 and 2.

The machine was not idle: the owner's own Chrome and other programs were running, with load averages between 1.5 and 5 (9 once, at the start of the drawing bench). Two effects of that are visible in the numbers and are handled as follows:

- Times drift by up to about 50 % between passes run half an hour apart (the 254-part model turned at 5.5 ms a frame in one pass and 8.3 ms in another). Comparisons are therefore only made within one pass, or between passes run back to back in A, B, A order (section 3.7).
- One whole pass (the coarser GLB at both ratios) ran with Chrome's frames held at 30 Hz instead of 60, for a reason not established; every response in it is rounded up to 33 ms steps. That pass is not used for responses; its frame render times agree with the A/B in 3.7.

### 2.2 The largest realistic model

Crafter plans one light fitting at a time, made by one woodworker with an electrician, and every physical piece is one part: each screw, nut, washer, cable, connector and bought holder, bulb and shade. The fixtures give the anchors: the hex pendant is 28 parts, the slatted wave shelf 79. A pendant or floor lamp of the kind Crafter is for has 20 to 80 parts. The largest realistic fitting is a chandelier: 8 to 10 arms, and once every fastener is modelled one arm with its joint, cup, holder, bulb, shade, cable and connectors is about 24 pieces, plus about 40 in the ceiling plate, canopy, chain and hub; or a large slatted pendant of 100 slats with two screws each. Both land near 250. So, stated before measuring:

| Size | Parts | What it stands for |
| --- | --- | --- |
| Realistic upper bound | 254 (9 arms) | The largest single fitting the owner is likely to plan: a nine-arm chandelier, every fastener modelled |
| Stretch | 614 (24 arms, 3 tiers) | A large chandelier or a big slatted ceiling piece of 200 slats with every fastener; beyond what one person is likely to build, not absurd |
| Stress | 2006 (82 arms, 9 tiers) | Deliberately unrealistic, 8 times the realistic bound, to find where things break |

The hex pendant (28) and the wave shelf (79) were measured in the same runs as baselines.

### 2.3 The generated models

`spikes/s5-large-model/s5_chandelier_build.FCMacro`, headless: a 38-part core (ceiling plate with three holes, bracket, three screws and washers, a turned canopy, terminal block, mains cable, a safety wire and an earth terminal on the safety layer, a hook and a 16-link chain, the turned hub with one mortise per arm, a finial, a threaded rod with nuts and washers, a strain relief) and 24 parts per arm (a root block with a lap and two dowel holes, a bent-laminated arm, two dowels, four screws, a turned and filleted cup, an E14 holder, a bulb, a spherical glass shade, the cable along the arm, a gland, two wire connectors, a holder bracket with two M3 screws, washers and nuts, an earth tag). Five layers (wood, stone and metal, electrical, base, safety), `CrafterId` `P-001` onwards (`P-1000` and up past 999), a 29-row `Params` sheet with aliases and comments. Joinery and fasteners are Part primitives sized by expressions and combined by booleans, cutters as helpers; curved and turned pieces are shapes stored as `Part::Feature`, the simple copy the import supports. Every part is one valid solid, nothing is stale, the model hangs from Z = 0.

| Model | Parts (made / bought) | Objects | Helpers | Expressions | File | Build |
| --- | --- | --- | --- | --- | --- | --- |
| 254 | 49 / 205 | 665 | 410 | 555 | 0.74 MB | 1.0 s |
| 614 | 124 / 490 | 1,655 | 1,040 | 1,425 | 1.9 MB | 2.3 s |
| 2006 | 414 / 1,592 | 5,483 | 3,476 | 4,789 | 6.3 MB | 7.4 s |

The import reports `literal-dimension` warnings for primitives whose typed size equals a parameter (184, 445 and 1,459); they make the reconcile read larger, as a beginner's model would.

### 2.4 What was measured, and how often

- **Import:** the bridge's `import` job run directly through `@crafter/bridge`, 3 runs per model, for its own timings (`open`, `read`, `mesh`, `write`) and GLB summary; `importModel` through the server's HTTP command on 3 designs per model; `adoptParts` of every part on each.
- **Server reads:** after adoption, each read once to warm, then 10 times, from Node on the same machine.
- **Model view:** 3 page loads per design and ratio after one warm-up load in the same browser context (modules cached, as on a second visit). Per load: navigation to the list rendered and to the model drawn (every part mesh in the scene, then one more frame); long tasks from the browser's long-task timing; memory after a forced garbage collection (JS heap from the DevTools protocol; resident memory of the renderer and GPU processes from `ps`); frame time while orbiting exactly as `e2e/viewer.spec.ts` does it (4 drags back and forth, 240 mouse moves; each frame rendered by the viewer's development probe as `gl.render` plus a one-pixel `readPixels`, which waits for the GPU), with nothing selected, with a part selected, and with the largest layer hidden; draw calls and primitives per frame, counted by wrapping the WebGL2 draw functions in an init script; selecting a part from the list (from the click to the frame painted in the selection colour, and to the part panel filled); picking a part by a real click on the canvas at a point the probe finds; hiding a layer; each keystroke of "Arm 5 cup" in "Find a part"; scrolling the list 120 px a frame for 90 frames.
- **Production build:** the same page loads, list, panel, finder and scrolling on `vite build` served by `vite preview`, 3 loads per design. The production build has no probe, so frame times and picks are development numbers only. React's development build is 1.3 to 3.5 times slower than production for this work (3.6).
- **Other pages:** reconcile, cut list and the print page, 3 loads each: navigation to usable, the longest main-thread task, the number of sheets.
- **Why:** `parsePartsGlb` taken apart step by step, and the same parts drawn as the viewer draws them and four other ways (`bench.mjs`, in the app's own page with the app's own three.js, GLTFLoader and three-mesh-bvh, 120 frames per variant); Chrome's CPU profiler during a load, a selection, a keystroke and hiding a layer (`profile.mjs`).

### 2.5 To repeat

From the repository root, on a branch, with nothing listening on 47510 to 47512:

```
spikes/s5-large-model/repeat.sh /path/to/an/empty/scratch/folder
```

About 75 minutes. It builds the models into the scratch folder, starts the server on a temporary library (`CRAFTER_TEMP_LIBRARY=1`, port 47510) and Vite (47511) and a production preview (47512), runs every script in `spikes/s5-large-model/` (its README lists them), stops exactly the processes it started, prints the tables below and `git status` of `apps packages e2e fixtures`. Nothing under those folders is changed; the fixtures are copied, never opened in place; every FreeCAD run is headless with a fresh `FREECAD_USER_HOME` and a hard timeout (spike S1).

## 3. Result

Each cell is the median, with the smallest and largest run in brackets.

### 3.1 Import

| Model | Triangles | `parts.glb` | `geometry.json` | Open s | Read s | Mesh s | Bridge job s | `importModel` s | `adoptParts` ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hex pendant, 28 | 4,992 | 0.2 MB | 0.04 MB | 0.1 | 0.1 | 0.1 | 0.4 (0.4 to 0.7) | 0.5 (0.4 to 0.7) | 11 (10 to 13) |
| Wave shelf, 79 | 14,124 | 0.6 MB | 0.10 MB | 0.4 | 1.0 | 0.3 | 1.7 | 1.7 | 26 (26 to 27) |
| **254** | **1,164,328** | **23.6 MB** | 0.33 MB | 0.2 | 4.3 (4.3 to 4.4) | **6.5** (6.5 to 6.9) | 11.2 (11.1 to 11.6) | **11.5** (11.1 to 11.6) | 81 (79 to 83) |
| 614 | 2,108,602 | 44.6 MB | 0.81 MB | 0.4 | 3.7 | 11.5 (11.3 to 11.6) | 15.8 (15.6 to 15.8) | 16.1 (15.4 to 16.7) | 202 (198 to 267) |
| 2006 | 5,759,728 | 125.6 MB | 2.64 MB | 1.2 | 9.5 (9.4 to 9.5) | 29.6 (29.5 to 29.7) | 40.5 (40.5 to 40.7) | 41.2 (40.3 to 51.5) | 628 (616 to 651) |

The server adds about 0.3 s to the bridge job. The tessellation (`mesh`) is more than half of every chandelier import. The `read` step does not grow with the part count in these models (4.3 s for 254 parts, 3.7 s for 614); it was not broken down further. The server's job timeout is 120 s, three times the stress model's import.

### 3.2 Server reads and commands

Milliseconds, after adoption, 10 runs each; size of the answer.

| Model | Parts | Reconciliation | Cut list | Cut list print | One part's record | `parts.glb` |
| --- | --- | --- | --- | --- | --- | --- |
| 28 | 1.7; 7 kB | 0.8; 6 kB | 1.3; 12 kB | 1.4; 13 kB | 1.6 | 1.7; 0.2 MB |
| 79 | 2.6; 17 kB | 1.7; 12 kB | 2.6; 30 kB | 2.5; 30 kB | 2.5 | 3.3; 0.6 MB |
| 254 | 5.4 (5.0 to 9.1); 60 kB | 3.0; 82 kB | 4.5; 57 kB | 4.6; 57 kB | 5.2 | 23 (18 to 26); 23.6 MB |
| 614 | 11.7; 144 kB | 8.6 (6.7 to 11.4); 199 kB | 10.4; 137 kB | 10.2; 137 kB | 11.0 (10.0 to 22.4) | 41 (38 to 42); 44.6 MB |
| 2006 | 39 (38 to 58); 472 kB | 23 (22 to 24); 651 kB | 36 (34 to 45); 451 kB | 35; 452 kB | 37 (36 to 58) | 106 (102 to 123); 126 MB |

Every read grows linearly with the part count and none comes near 100 ms below the stress size. One part's record costs as much as the whole parts read (37 ms at 2006 parts), so it evidently reads the whole draft; harmless at these sizes. `adoptParts` of the whole model: 81 ms at 254 parts, 0.63 s at 2006.

### 3.3 The model view: opening and turning (development build)

| Design, ratio | Model drawn ms | List ms | Longest frozen task ms | Orbit mean ms | p95 | Worst | Frame interval | Selected | Layer hidden | Draw calls | JS heap | Renderer RSS | GPU RSS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 28, 1 | 384 (369 to 385) | 283 | 77 | 3.6 (3.4 to 3.8) | 4.4 | 8.7 | 16.7 | 3.2 | 2.9 | 56 | 15 MB | 403 MB | 110 MB |
| 79, 1 | 416 (409 to 419) | 291 | 77 | 4.4 (4.3 to 4.4) | 5.3 | 8.9 | 16.7 | 4.1 | 3.4 | 157 | 18 MB | 414 MB | 118 MB |
| **254, 1** | **1,950** (1,656 to 2,004) | 351 | **1,367** (1,141 to 1,422) | **5.5** (4.7 to 7.5) | 7.8 | 12.2 | 16.7 | 6.0 | 5.2 | 503 | 24 MB | 402 MB | 131 MB |
| 614, 1 | 2,944 (2,932 to 3,302) | 366 | 2,284 (2,282 to 2,634) | 10.8 (10.7 to 10.9) | 12.4 | 17.2 | 16.7 | 10.6 | 7.5 | 1,228 | 33 MB | 620 MB | 163 MB |
| 2006, 1 | 8,030 (7,583 to 8,551) | 517 | 6,733 (6,512 to 7,355) | **24.4** (23.3 to 26.1) | 31.8 | 42.5 | **34.1** | 23.6 | 15.2 | 4,012 | 55 MB | 905 MB | 300 MB |
| 28, 2 | 469 (388 to 475) | 340 | 87 | 3.2 | 3.7 | 11.5 | 16.7 | 2.4 | 3.0 | 56 | 15 MB | 403 MB | 99 MB |
| 79, 2 | 481 (424 to 526) | 328 | 82 | 4.1 | 6.0 | 9.9 | 16.7 | 2.7 | 3.1 | 157 | 18 MB | 409 MB | 105 MB |
| **254, 2** | 1,963 (1,733 to 1,966) | 346 | 1,375 | **8.0** (7.3 to 9.6) | 10.5 | 16.4 | 16.9 | 8.2 | 4.9 | 503 | 24 MB | 420 MB | 118 MB |
| 614, 2 | 3,264 (3,178 to 3,499) | 389 | 2,575 | 12.2 (11.9 to 13.7) | 14.5 | 20.4 | 17.6 | 12.1 | 9.7 | 1,228 | 33 MB | 555 MB | 162 MB |
| 2006, 2 | 7,827 (7,589 to 8,689) | 498 | 6,743 | 25.8 (24.0 to 27.4) | 30.3 | 47.5 | 33.6 | 25.8 | 14.7 | 4,012 | 55 MB | 762 MB | 294 MB |

"Model drawn" is from navigation; "List" is the list's rows in the page. During the longest task the page does not respond at all: no scrolling, no typing, no click. The list appears first; the drawing comes after the freeze. A frame interval of 34 ms means the drawing runs at 29 frames a second: every frame misses the 60 Hz deadline. The JS heap excludes the geometry handed to the GPU; GPU memory itself cannot be read from the page, and the GPU process's resident size is only a proxy for it.

A second set of three loads of the 254-part model, run later in A, B, A order (3.7), gave 1,739 to 1,847 ms to drawn, a 1,191 to 1,253 ms freeze and 7.2 to 8.6 ms a frame: the same picture, with the drift of 2.1.

### 3.4 Responses in the model view (development build)

Milliseconds from the click or keystroke to the painted frame.

| Design, ratio | Select from list: drawn | Select: panel filled | Pick by click | Hide a layer | Find, 1st key | Find, worst key | Scroll, p95 frame |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 28, 1 | 106 (84 to 106) | 119 | 43 (14 to 54) | 21 (21 to 39) | 23 | 33 | 17.1 |
| 79, 1 | 120 | 134 | 28 (27 to 84) | 16 | 20 | 33 | 17.4 |
| **254, 1** | **170** (144 to 177) | 183 | **108 to 192** (A/B runs, 9 clicks) | 30 to 123 | 20 | 33 | 17.0 |
| 614, 1 | 208 (200 to 214) | 216 | 169 (150 to 169), 3 clicks | 140 (128 to 140) | 40 | 58 (48 to 132) | 17.3 |
| 2006, 1 | 353 (348 to 357) | 368 | 302 to 407 (A/B runs, 9 clicks) | 234 to 267 | 118 (117 to 218) | 236 (235 to 253) | 17.5 |
| 254, 2 | 160 | 180 | 50 (45 to 153) | 29 | 20 | 34 | 17.4 |
| 614, 2 | 204 | 212 | 171 (164 to 309), 4 clicks | 133 | 40 | 138 | 17.4 |
| 2006, 2 | 349 | 384 | 337 (314 to 399), 4 clicks | 234 | 199 | 240 | 17.4 |

Scrolling stays at 60 frames a second at every size: 2,006 rows are 138,000 px of list, and the browser scrolls them without trouble. A selected part draws as fast as nothing selected (the dimming costs nothing); a hidden layer saves what its parts cost.

Picking: in the first development pass the script clicked the moment the part panel closed, before the viewer had taken its new size, and many clicks on the 614- and 2006-part models selected a neighbouring part. `pick-check.mjs` showed that a click made after the canvas has settled selects the intended part (58 of 59 clicks on the 28- and 614-part models, fresh, after the panel opened and closed, and after turning the view); the one miss, on the 28-part pendant after turning the view with the panel open, is not explained. Pick times above are from clicks that selected the intended part; for 254 and 2006 parts they come from the A/B runs, which wait for the canvas to settle. A pick costs what a selection from the list costs: the time is React's and the panel's, not the ray's.

### 3.5 The other pages (development build)

| Design | Reconcile usable ms | Its longest task | Cut list usable | Its longest task | Print usable | Its longest task | Sheets |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 28 | 259 | 78 | 170 | 57 | 167 | 0 | 6 |
| 79 | 251 | 75 | 187 | 55 | 200 | 60 | 13 |
| **254** | **292** (277 to 296) | 78 | **216** | 56 | **240** | 99 | 50 |
| 614 | 341 (313 to 398) | 82 | 235 | 66 | 377 | 187 | 125 |
| 2006 | 432 (410 to 458) | 91 | 389 | 101 | 975 (937 to 988) | 670 | 415 |

The print page measures every row and paginates correctly at every size. The sheet counts are with no identical group confirmed, so every one of the 36 identical lap screws is its own row; in real use the owner confirms groups and the list shrinks accordingly.

### 3.6 Production build

| Design | Model drawn ms | List ms | Longest task ms | Select: panel filled | Find, 1st key | Find, worst key | Reconcile | Cut list | Print (longest task) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 28 | 134 | 118 | 0 | 40 (32 to 44) | 10 | 32 | 126 | 108 | 105 (0) |
| 79 | 170 | 137 | 0 | 50 | 15 | 33 | 132 | 101 | 120 (0) |
| **254** | **1,340** (1,328 to 1,366) | 138 | **1,166** (1,156 to 1,193) | **51** (46 to 57) | 24 | 33 | 134 | 118 | 145 (0) |
| 614 | 2,322 (2,311 to 2,448) | 145 | 2,117 | 68 (65 to 69) | 31 | 33 | 146 | 130 | 224 (93) |
| 2006 | 7,190 (6,936 to 7,518) | 219 | 6,696 | 270 (233 to 271) | 57 | 80 | 190 | 175 | 546 (347) |

In production React's work is 1.3 to 3.5 times faster than in development (3.5 times for a selection at 254 parts, 1.3 times at 2006), and a keystroke or a selection is within two frames up to 614 parts. The freeze on opening the model view hardly changes (1.2 s instead of 1.4 s at 254 parts): it is three.js work, not React's (3.8).

**The production build cannot draw the model at all.** The build's CSS minifier writes the token `--viewer-seam: 0.5px` as `.5px`, and `readViewerColours` in `packages/ui/src/Viewer.tsx` accepts only `^(\d+(?:\.\d+)?)px$`, so the model view shows "The viewer cannot draw: The token --viewer-seam is not a size in pixels: .5px". The production numbers above were taken with that one value rewritten to `0.5px` as the stylesheet was served (`browser-model.mjs`, `S5_MODE=prod`). Nothing serves a production build yet (roadmap V1.11, "no single command to start the application"); the day the server serves the built app, the viewer is blank.

### 3.7 The triangles: where they come from, and the coarser mesh

The bridge tessellates at 0.1 mm linear deflection and leaves the angular deflection to `Part.Shape.tessellate`, which uses about 0.05 rad: every full circle gets about 126 segments, whatever its size. Measured in the 254-part model:

| Piece | Count | Triangles each, bridge | Triangles each, at 0.5 rad | Share of the model's triangles |
| --- | --- | --- | --- | --- |
| Chain link, a 9 mm ring of 2 mm wire | 16 | 31,752 | 1,716 | 44 % |
| Turned cup with fillets | 9 | 17,640 | 2,732 | 14 % |
| Glass shade, 140 mm sphere | 9 | 10,100 | 8,384 | 8 % |
| Cable along the arm | 9 | 8,374 | 1,712 | 6 % |
| Bulb | 9 | 7,774 | 2,142 | 6 % |
| Lap screw, 4 × 30 mm | 36 | 1,255 | 182 | 4 % |
| Ceiling hook | 1 | 31,752 | 1,864 | 3 % |
| The other 165 parts | 165 | | | 15 % |
| **Whole model** | 254 | **1,164,328 (4,584 a part)** | **213,476 (840 a part)** | |

The hex pendant averages 178 triangles a part and the wave shelf 179, because they are almost all flat faces: neither fixture ever exercised this. Sixteen chain links cost more triangles than the other 238 parts together.

`spikes/s5-large-model/s5_coarse_glb.FCMacro` writes `parts.glb` with the bridge's own writer, unchanged except that each part is first triangulated by `MeshPart.meshFromShape` with the same 0.1 mm linear deflection and an angular deflection of 0.5 rad (28.6°; FreeCAD's own window draws shapes at 28.5° by default). `face.tessellate` then returns that triangulation (checked: the counts equal MeshPart's). Large curved faces keep their density, because the 0.1 mm linear limit governs them (the shade: 10,100 to 8,384); small round things lose it.

| Model | Triangles, bridge → 0.5 rad | `parts.glb` | Mesh step of the import |
| --- | --- | --- | --- |
| 254 | 1,164,328 → 213,476 (5.5 times fewer) | 23.6 → 4.7 MB | 6.5 → 1.1 s |
| 614 | 2,108,602 → 495,744 (4.3) | 44.6 → 11.0 MB | 11.5 → 2.5 s |
| 2006 | 5,759,728 → 1,587,160 (3.6) | 125.6 → 35.4 MB | 29.6 → 8.1 s |

On screen the two are indistinguishable at the model view's normal zoom and close up: `docs/spikes/S5-large-model/chandelier-254-close-bridge-mesh.png` and `chandelier-254-close-coarse-mesh.png` (ratio 2; the whole model is `chandelier-254-whole.png`). The viewer draws flat fills with edge lines only where faces meet at more than 30°, so facets of a curved face never show.

The app with the coarser GLB served in place of the server's, run in A, B, A order at ratio 1 (5 loads of the bridge's GLB, 2 of the coarser one, per design):

| Design | Model drawn ms | Longest frozen task ms | Orbit mean / p95 ms | Renderer RSS | GPU RSS | Select from list | Pick |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 254, bridge | 1,745 (1,739 to 1,847) | 1,200 (1,191 to 1,253) | 8.3 (7.2 to 8.6) / 12.4 | 553 MB | 142 MB | 171 (169 to 186) | 108 to 192 |
| 254, 0.5 rad | **752 (744 to 761)** | **230 (227 to 232)** | **5.6 (5.3 to 5.8)** / 7.3 | 452 MB | 116 MB | 159 | 110 to 189 |
| 2006, bridge | 7,748 (7,496 to 7,828) | 6,582 (6,401 to 6,723) | 24.2 (24.0 to 26.8) / 31 | 757 MB | 301 MB | 352 | 302 to 407 |
| 2006, 0.5 rad | 2,945 (2,922 to 2,968) | 1,808 (1,799 to 1,816) | 17.2 (16.2 to 18.2) / 21 | 592 MB | 190 MB | 362 | 303 to 376 |

The coarser mesh takes the 254-part model's freeze from 1.2 s to 0.23 s and its opening from 1.7 s to 0.75 s; it does not change selection or picking, which are React's (3.8). Through the server, the import of the 254-part model would drop from about 11.5 s to about 6 s (an estimate: the bridge's other steps plus the coarse mesh step; not run through the server).

### 3.8 Where the time goes

**Opening the model view: the edge lines, then the picking index.** `parsePartsGlb` taken apart, ratio 1 (the same at ratio 2):

| Model, GLB | `parsePartsGlb` | glTF parse | Copy to world | `EdgesGeometry` at 30° | BVH for picking | Edge segments |
| --- | --- | --- | --- | --- | --- | --- |
| 28 | 6 to 15 ms | 1 | 1 | 4 | 1 | 2,358 |
| 254, bridge | 1,162 to 1,167 ms | 9 | 20 | **941** | 187 | 87,486 |
| 254, 0.5 rad | 215 to 246 ms | 4 | 5 | 145 | 32 | 23,389 |
| 614, bridge | 2,153 to 2,186 ms | 21 | 40 | 1,757 | 342 | 220,718 |
| 2006, bridge | 6,409 to 6,597 ms | 125 | 112 | 5,149 | 905 | 734,992 |
| 2006, 0.5 rad | 1,682 to 1,719 ms | 37 | 36 | 1,382 | 244 | 196,983 |

Finding the edges is 80 % of the freeze and the BVH 15 %; both are proportional to triangles, at about 0.8 µs and 0.16 µs a triangle. Reading the file is negligible. The CPU profile of the 2006-part load agrees (4,405 ms in `EdgesGeometry`, 930 ms in three-mesh-bvh) and finds nothing else above 100 ms except the first framing, which walks every vertex (58 ms).

**Turning: draw calls and triangles, about equally, only at the stress size.** The viewer draws every part as one mesh plus one line set: two draw calls a part. Drawing the same parts in the app's page, ratio 1, ms per frame (render + GPU sync), with the CPU's submit time in brackets:

| Model, GLB | As the viewer draws | Faces only | Edges only | Merged per layer (10 calls) | Merged faces, edges per part |
| --- | --- | --- | --- | --- | --- |
| 254, bridge | 7.4 [2.2], 508 calls | 7.1 | 5.2 | 5.8 [0.3] | 7.0 |
| 254, 0.5 rad | 6.5 [2.4] | 5.7 | 4.7 | 3.8 [0.3] | 5.1 |
| 614, bridge | 10.9 [2.4], 1,228 calls | 9.1 | 7.2 | 6.4 [0.3] | 9.7 |
| 2006, bridge | 16.1 [6.2], 4,012 calls | 15.0 | 11.2 | 12.5 [0.3] | 15.7 |
| 2006, 0.5 rad | 15.4 [6.8] | 12.1 | 7.4 | **6.1** [0.2] | 11.9 |

The bench frames the model a little looser than the viewer, so its absolute times are lower than the viewer's (16 against 24 ms at 2006 parts); the comparisons between variants are what it is for. At 254 and 614 parts every variant is within budget. At 2006 parts the 4,012 draw calls cost 6 ms of CPU a frame and the 5.8 million triangles and 735,000 edge segments the rest; merging alone gives 12.5 ms, the coarser mesh alone almost nothing (15.4), and both together 6.1. The edge lines are a third to a half of the frame at every size.

**Selecting, finding, hiding: React re-renders the whole list and every mesh.** A selection, a keystroke or a hidden layer re-renders all of `ImportedModel`: every row of the parts list and every `<mesh>` of the viewer, with nothing memoised. In development the profiles are dominated by React's development runtime (`jsxDEV`) and by the browser's style and layout of the rows. Selecting a part also opens the part panel, which narrows the canvas; the camera rig then frames the model again over every vertex (`framePoints`, 110 ms of the 2006-part selection's 485 ms in the profile). In production a selection costs 51 ms at 254 parts, 68 at 614 and 270 at 2006; a keystroke 33, 33 and 80 ms.

### 3.9 Where it bends

Thresholds as set for this spike: a response to a click is fine under 100 ms, noticeable above, bad at a second or more; turning is smooth under 16.7 ms a frame, acceptable under 33, bad under 15 frames a second.

| | Realistic, 254 | Stretch, 614 | Stress, 2006 |
| --- | --- | --- | --- |
| Opening the model view | **Bad**: 1.3 to 2.0 s, page frozen 1.2 to 1.4 s | **Bad**: 2.3 to 3.3 s, frozen 2.1 to 2.6 s | **Bad**: 7 to 8 s, frozen 6.5 to 7 s |
| Import | 11.5 s (a background job with a progress state, but felt after every save in FreeCAD) | 16 s | 41 s; a third of the job timeout |
| Turning | Smooth: 5.5 to 8 ms, worst 16 | Smooth: 11 to 12 ms, worst 20 | Acceptable: 24 to 26 ms, 29 frames a second, worst 48 |
| Select, pick | Fine in production (51 ms); noticeable in development (110 to 190 ms) | Fine in production (68 ms); development 170 to 210 | Noticeable: 270 ms in production |
| Hide a layer | Fine (30 to 120 ms, development) | Noticeable in development (140 ms) | Noticeable (235 to 270 ms, development) |
| Find a part, a keystroke | Fine | Fine | Fine in production (57 to 80 ms), noticeable in development (120 to 240) |
| Scrolling the list | Smooth | Smooth | Smooth |
| Reconcile, cut list, print | Fine (under 0.3 s) | Fine (under 0.4 s) | Print 0.55 s in production, a 0.35 s freeze |
| Server reads | Under 6 ms | Under 12 ms | Under 60 ms |
| Memory | 0.4 to 0.55 GB renderer, 0.13 GB GPU process | 0.6 GB, 0.16 GB | 0.9 GB, 0.3 GB |

**The slowest thing a person feels, at every size, is the model view opening frozen.** It is already over a second at the realistic size, and it scales with triangles, not parts: about 1 s of freeze per million triangles, 80 % of it finding edge lines. The import's wait has the same cause. Turning crosses 16.7 ms between 614 and 2006 parts and never reaches 33 ms on average. Responses to clicks cross 100 ms between 614 and 2006 parts in production.

### 3.10 Not covered

- **GPU memory** itself: not readable from the page; the GPU process's resident size is reported as a proxy.
- **Frame times and picks in the production build**: it has no probe. Selection, finding and the panel were measured there.
- **The import through the server with the coarser mesh**: estimated from the bridge's steps, not run, because that needs a change in `packages/bridge`.
- **The bridge's `read` step**: not broken down (why 254 parts take longer than 614).
- **A real model by the owner**: the chandelier is generated. Real PartDesign bodies would make the file larger and the open step slower; the triangle count depends on what is round in it, which is the point of 3.7.
- **Other machines**, and a phone (FR-54 on the phone is S4's ground).
- **Interaction while an import runs**, and two tabs on one design.
- **The one unexplained mis-pick** on the 28-part pendant (3.4).
- **Repeatability across time**: the machine's state moved times by up to 50 % between passes (2.1); spreads within a pass are narrow.

## 4. Consequence

**Nothing has to change before the first real design.** A fitting of up to about 250 parts, every fastener modelled, is usable as built: smooth to turn, quick to click, quick on every page. What the owner will notice is a one-to-two-second frozen page each time the model view opens and an import of about ten seconds, and both get worse with every round piece, not with every piece.

In order of value, each with the size at which it starts to matter:

1. **Give the import an angular deflection** (0.5 rad, FreeCAD's own on-screen default): call `MeshPart.meshFromShape` with it on the working copy before reading the faces in `crafter_glb.part_mesh`, and record it in `asset.extras` beside the linear deflection. It matters from the first model with round hardware: at 254 parts it takes the freeze from 1.2 to 0.23 s, the drawing from 1.7 to 0.75 s, the import's mesh step from 6.5 to 1.1 s and `parts.glb` from 24 to 5 MB, and looks the same. A few lines in the bridge, plus its tests: the GLB byte-identity test stays valid, the mesh-volume test needs its 0.2 % tolerance checked against coarser small parts, and every `parts.glb` changes once.
2. **Fix the production build's viewer** (`.5px`): make `readViewerColours` accept a leading dot (`^(\d*\.?\d+)px$`) or read the number with `parseFloat`, and add a test on the built stylesheet. Not a performance matter, but it must be done before the server serves the built app, or the viewer is blank.
3. **Take the edge lines off the opening path**, when models reach about 500,000 triangles after item 1, which is around 600 parts: compute them in the bridge and store them in the GLB (a line primitive per part), or in a worker, or only for the parts drawn on demand. They are 80 % of the remaining freeze.
4. **Stop re-rendering everything on a selection**, when selections in production pass 100 ms, which is between 614 and 2,006 parts: memoise the list rows and the meshes on their own props, and frame by bounding boxes instead of every vertex when the canvas changes size.
5. **The fallback, merging meshes per layer when nothing is selected, is not needed** at the realistic or stretch size: turning stays within 16.7 ms there with the viewer as built. It pays at about 2,000 parts (bench: 16 to 12.5 ms; with item 1, 6 ms), and costs a second copy of every geometry and a rebuild whenever something is hidden. Keep it in the table as the answer for that size, behind item 1.
6. **No list virtualisation**: 2,006 rows scroll at 60 frames a second and filter in under 100 ms in production.

The server needs nothing: its slowest read at 2,006 parts is 58 ms. The import's 120 s timeout is three times the stress model's import.

**Proposed wording for guidelines section 13, row S5** (status column):

> **Answered**, 25 December 2026, on generated chandeliers of 254 (the largest realistic fitting, every fastener a part), 614 and 2006 parts, through the real server and web app on an Apple M3. Up to 614 parts turning stays within 16.7 ms a frame (5.5 to 8 ms at 254), selections take 51 to 68 ms in a production build, and every server read is under 12 ms. What is felt is waiting, and it scales with triangles, not parts: the import tessellates every circle into about 126 segments, so the 254-part model is 1.2 million triangles (sixteen chain links are 44 % of them), its import takes 11.5 s and the model view opens in 1.3 to 2 s with the page frozen for 1.2 s, 80 % of that in finding edge lines. With an angular deflection of 0.5 rad, FreeCAD's own on-screen default, the same model is 0.21 million triangles, looks the same, freezes for 0.23 s and meshes in 1.1 s instead of 6.5. At 2006 parts turning is 24 ms a frame and selections 270 ms. Found on the way: a production build cannot draw the model (`--viewer-seam` minified to `.5px`). Evidence: `docs/spikes/S5-large-model.md`

and in the "If it fails" column:

> Set an angular deflection in the import first (0.5 rad). Merging meshes per layer when nothing is selected is not needed below about 2,000 parts

The roadmap's V1.11 "S5, still to do" paragraph and the guidelines' current S5 row are now untrue; they are left to the main session, which owns those files.
