---
name: manual-to-blocks-example
description: >-
  Convert VEX IQ, VEX V5, VEX GO, FTC, or LEGO build instruction PDFs and reference mechanisms
  into verified, editable 8 mm standard-block pure-JSON examples under recipes/ and examples/.
  Use when the user asks to recreate, adapt, or batch-build mechanism examples from build manuals
  or reference diagrams into Blocks examples.
---

# Manual-to-Blocks Example Pipeline

Convert an official build manual (PDF) into a verified, editable 8 mm standard-block pure-JSON example (`recipes/<id>.mjs` + `examples/<id>.json` + `examples/index.json`) without creating per-example JS modules or duplicating solver logic.

## Prerequisites & Scope

- **Native 8 mm recipe primitives** ([tools/blocks-agent-api.mjs](../../../tools/blocks-agent-api.mjs)): `plate`, `bar`, `lshape`, `arms` (2–3 arms, 1°–359°), `wheel`; actuators `mg995` (rocking servo), `tt`, `n20` with `outputPlate: true`; `pins` (revolute or `locked: true`); 3D assembly `place` + `mate` (`tab-nut` / `bracket`).
- **Screen out or explicitly adapt** mechanisms relying on rubber bands, bevel gears, unmodeled contact/friction, or multi-DOF chassis drivetrains. Prefer single-actuator planar linkages (or cleanly isolatable sub-mechanisms like lifts, scoops, claws, sweepers, walkers).
- **Never commit downloaded PDFs or extracted JPEGs** into the workspace; keep them under the conversation scratch directory.

## Workflow

### Step 1: Pick Source & Extract Step Sheets

1. If working from the VEX Academy catalog, check [references/vex-catalog.md](./references/vex-catalog.md) first so you do not re-scrape the site or re-screen already-checked manuals.
2. Download the target PDF to `<scratch>/<name>.pdf`.
3. Extract embedded JPEG build steps and tiled contact sheets (no `fitz` or Poppler needed; requires only Python + PIL):
   ```powershell
   python .agents/skills/manual-to-blocks-example/scripts/extract_pdf_sheets.py "<scratch>/<name>.pdf" "<scratch>/<name>_imgs"
   ```
4. Inspect the generated `sheet_00.jpg`, `sheet_01.jpg`, … via `read_file` to locate the core mechanism steps, then read the specific full-res `img_NNN.jpg` frames to count exact hole pitches.

### Step 2: Map Geometry & Record Honest Boundaries

Before writing code, write down four things:
- **Source structure**: exact hole counts, pivot spacings, and actuator role from the manual.
- **8 mm plate adaptation**: how beams/gears map to 3 mm 8 mm-grid `plate` / `bar` / `arms` and `mg995` / `tt` / `n20` with `outputPlate: true`.
- **Expected motion & edge cases**: target stroke (`[lo, hi]`), vertical/angular travel, and dead-center margins (keep parallelograms well clear of `±90°`).
- **Unverified boundaries**: omitted gear stages, dual-sided frames, chassis, payload/torque margin, contact, and real-world machining tolerances.

### Step 3: Author Declarative Recipe (`recipes/<id>.mjs`)

Model after [recipes/vex-iq-linq-scoop-lift.mjs](../../../recipes/vex-iq-linq-scoop-lift.mjs) or [recipes/block-servo-sweeper.mjs](../../../recipes/block-servo-sweeper.mjs):
- `thicknessMm: 3`
- `sampleAngles`: sample every 5°–10° across the full stroke.
- **MG995 clearances & direct plate drive**: mount on a grounded `plate` (`face: 'back'`), orient `angleDeg` so the servo body points away from moving links, and leave margin for the cutout + 4 ear screws (validated automatically by `planActuatorPlateHoles`). When rotating a carrier/turntable plate directly, drive a standard `plate` grid hole directly (MG995 / TT hub or shaft / N20 spec=1) instead of inserting a redundant intermediate output bar.
- **90° orthogonal joints (`tab-nut`)**: both fixed and moving standard plates support M3 `tab-nut` joints (`contactMode: 'actual'`). Every load-bearing 90° mating interface must have real hardware (no floating face-only placement); use at least `setCount: 2` to resist twisting whenever the mating straight edge is ≥ 83.15 mm (e.g., odd symmetric 11-hole / 93 mm width lets central MG995 horn screws sit cleanly between twin tab-nut sets).
- **Bent links / scoops / jaws**: use `kind: 'arms'` (e.g. `arms: [{ holes: 7, angleDeg: 0 }, { holes: 8, angleDeg: 270 }]`).
- **Zero-wheel-reinvention rule**: always build via `tools/blocks-agent-api.mjs` (`buildRecipe`); never hand-edit raw snapshot JSON or bypass normalization.

### Before accepting a whole machine

- Compare the final manual image and subassemblies with the same oblique and side views. Record the base footprint, arm segments, paired supports, end-tool orientation, and which axis carries each child. Document substitutions and omitted transmissions. A moving subassembly alone does not demonstrate the whole machine.
- For paired arms, verify the actual exported holes on both sides at home and combined extremes. Compare world-space hole axes and face clearance. A collision-free gap can still be a disconnected joint. Distinguish aligned holes from installed pins.
- Try the built-in 90° metal brackets on perpendicular seams. Verify both wings, screw heads and actual holes after reload. Reserve lattice points unless a joint needs them. For assemblies using only rear-mounted MG995s, export `auditServoCount` with their number to include the preview housing boxes in the recipe audit. Sample combined extremes as well as individual axes. This does not verify cabling, ears or shaft hardware.
- Freeze other motors at home. Measure a downstream point in world coordinates, jaw spacing, and clearance at combined extremes. For repeatability export a synchronous `auditMotion({ pose, comps })` from the recipe. See `recipes/vex-iq-armbot-desktop-3d.mjs`. Keep assertions out of the runtime.
- For multiple motors the audit also compares sequential and cold solves in both directions at up to 12° per frame, and runs a combined cross-axis 3D interference grid (e.g., `M1 × M2`) rather than single-axis sweeps alone. Check actual playback and pause after switching motors on desktop and mobile. Inspect warnings after base rotation. State which joints only have face placement and which have hardware.
- Close-up 3D & 2D hole audit: verify that standard plates drill only physical holes (motor/horn/pin/fastener) with zero stray corner holes or unshared 3D corner pins, matching the 2D side-panel drill count and exported DXF circle counts.

### Step 4: Run Full Recipe Audit (Kinematics, Machining, 3D Layers, Export)

Run the bundled audit script to verify everything in one pass and export the raw work JSON:

```powershell
node .agents/skills/manual-to-blocks-example/scripts/audit_recipe.mjs recipes/<id>.mjs --out "<scratch>/<id>.raw.json"
```

Confirm ALL checks pass before ingesting:
1. Expected DOF (one for a single linkage, verify each independent input for a full machine), `motion.initialValid = true`, motor range `ok = true`.
2. **Cold-start & sequential branch stability** across `[lo..hi]` (no unexpected branch flip).
3. **Strict machining** (`planActuatorPlateHoles` 1 mm web & hole clearance) = `ok`.
4. **3D Z-layer separation**: inspect the printed root layer table and pin holes. Nested faces can leave this table empty. Use world-space material checks and record unsupported hardware separately. Parts sharing any primary or local pin hole MUST have distinct layers (no coplanar Z-fighting).
5. **SVG & DXF export**: `ok = true`, expected plate count, 0 notices/NaN.

### Step 5: Ingest into Pure-JSON Catalog & Run Tests

1. Ingest using the official CLI:
   ```powershell
   node tools/add-example.mjs "<scratch>/<id>.raw.json" `
     --id <id> `
     --title "<中文標題>" `
     --capability "可試動" `
     --mode motion `
     --use "<來源對照＋8 mm 改製說明＋未納入範圍>" `
     --learn "<核心機構概念與可量測數值>" `
     --try "<觀察播放步驟>" `
     --try "<改一個變數比較、復原並存檔重開>"
   ```
2. Run the data-driven acceptance test (requires zero test edits):
   ```powershell
   node test/json-examples.mjs
   ```
3. Only if you also modified any JS module under `js/` (rare for pure-JSON examples), regenerate and check the import map:
   ```powershell
   node tools/load-graph.mjs
   node test/load-graph.mjs
   ```

### Step 6: Browser UI Verification (Desktop 2D + 3D + Mobile)

Node passing does NOT replace browser verification:
1. Serve the repo root over HTTP (`python -m http.server 8000 --bind 127.0.0.1`, outside sandbox if the browser pane or user will connect).
2. Open `http://127.0.0.1:8000/blocks.html?example=<id>`:
   - Confirm entry appears under `專案 → 範例… → 積木範例` with badge `可試動`.
   - Play/Pause across full stroke in 2D; verify smooth motion and 0 console errors.
   - Switch to **3D**, inspect both **`頂` (top-down)** and **`立體` (oblique)** views to confirm **zero Z-fighting or coplanar collisions** and clean pins/servo seating.
   - Select a part, test a reversible edit + **復原 (Undo)**, and check mobile viewport (`390×844`).
3. For geared examples, use **standard 8 mm modular gears** (`module: 4`, tooth count multiple of 4 so pitch center spacing lands cleanly on the 8 mm grid; `16T` is the default standard gear with **12 fixed symmetric 8 mm web holes** at `(±16, 0), (0, ±16), (±16, ±8), (±8, ±16)` via `standardGearHoles`, Option 2: drills only used holes by default with 0 unused `PIN_HOLE` and supports the side-panel `全部格孔` switch). Do NOT define ad-hoc `mountHoles` unless reproducing a special legacy layout—pin jaws/arms directly to standard `[u, v]` gear holes (e.g. `[-16, 8]` & `[-16, -8]`). Compare the motor-to-finger transmission in the exploded view, confirm fixed centers, opposite rotation, mirrored tips, positive clearance at the closed limit after reopening, and sweep the exported tooth outlines between full-assembly samples. A 5° step missed tooth crossings on the first Armbot pair. For the 64 mm Armbot wrist the verified alternative is 20T × module 3.2 with the same 8 mm grid and 16 candidate web holes per gear. Keep both mating modules equal. Label any direct-drive substitution. For cross-design shafts, use existing drilled holes, check coaxiality and plate spacing after reopening, and test a displaced seat. Count unverified geometry separately from collisions. Sweep joint combinations and check servo housings, spacers and stops before reporting sampled clearance.
4. Update [references/vex-catalog.md](./references/vex-catalog.md) with the newly completed or screened manual status.
5. Commit only task files locally; do **not** push until the user confirms locally.
