# Ancient temple 3D assets

These assets are made in Blender, with editable geometry, authored skin weights
and two actual skeletal animations. They do not require Blender on a player's
computer. The source opens on Aster; enable the other named collections to edit
the environment kit, individual relics and backpack.

Rebuild with the existing Blender installation:

```powershell
& $env:BLENDER_EXE --background --factory-startup --python-exit-code 1 --python tools/blender/build_temple_world.py
& $env:BLENDER_EXE --background --factory-startup --python-exit-code 1 --python tools/blender/validate_temple_world.py
```

If `BLENDER_EXE` is not set, use the path in `tools/blender/blender.local`. The
generator writes only this project's assets, exported models and rendered icons.
It regenerates its own named assets. Preserve manual source edits separately
before running the generator; it is not a round-trip editor for a hand-edited
`.blend` file.

All exports are self-contained, uncompressed GLB, glTF Y-up, +Z forward, metres.
Every named template root is at ground zero. `floor_tile` is 2 × 2 m with its top
at Y=0; `wall` is 2 m wide and 4.2 m high; `column` is 4.18 m high; `arch` inner
width is 3.74 m and overall height is 4.81 m; `door` is 3.3 m wide and 4.36 m high.
`door_left` and `door_right` are separate named roots so the runtime can slide the
leaves. Other environment templates are single merged meshes, with multiple PBR
material primitives. Preserve the template parent when cloning to keep offsets.
`bookshelf` is a real four-tier archive shelf with 36 separate books, modeled
covers and gold spine bands, and 12 rolled scrolls (2.4 m wide, 2.77 m high).
`obelisk` is a 3.22 m tapered stone monolith with a pyramidal crown, gold borders
and raised star/tree/rain/gate pictograms.

`traveler.glb` is Aster (阿斯特 · 星渊行者): modelled face, hair, open hood,
stitched teal tunic, shoulder armour, gloves/fingers, boots, folded cloak, actual
leather backpack with buckles, a rolled map and a water flask. This is an original
stylized character, not a photorealistic AAA character. The custom Blender deform
rig has 16 bones; all model parts have real skin weights. `Idle` is a 2 s breath
cycle and `Walk` is a 1 s in-place walking cycle. The runtime translates the
character separately. Clone with a skeleton-aware utility when duplicating.

`relic-kit.glb` contains 16 independently named roots that exactly match the
existing inventory item IDs. Their meshes distinguish keys, engraved calibrated
weights, crystals, a wheel, parchment, flint, narrative fragments and a seal;
the four fragments have different pictograms, not merely different colours.
`public/images/temple/items/<id>.png` are 256 × 256 transparent Cycles renders.
The character portraits are 512 × 512 and the backpack icon is 256 × 256.

Original meshes, weights, animations and renders were authored for NOCTIS. The
stone wall uses three actually baked Material Maker maps (albedo sRGB, normal and
roughness Non-Color), retained in `public/textures/temple3d/`. It originates from
the existing MIT sample graph `tools/creative/material-maker/temple-stone-wall.ptex`;
the software/sample copyright notice is in that folder and the public texture
attribution file. No paid mesh, texture, plug-in or software is used.

`*.manifest.json` records the real GLB hashes and geometry counts. The validator
reimports all four exports, verifies named roots/animations/skin, measures actual
Walk deformation, and loads all 19 RGBA renders to check size, visible pixels and
transparent backgrounds. Validation and the environment gallery are QA outputs
under ignored `output/blender/temple3d/`; they are not local release backups.
