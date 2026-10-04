# First-person temple architecture

This is an original Blender architectural kit, created to bring the ten existing
NOCTIS illustration environments into an actual first-person space. Editable
source, generator and self-contained GLB are retained separately from the older
0.4.0 assets. No paid model, plug-in, texture or subscription is required.

`temple-cinematic.blend` opens on a real player-eye-height courtyard composition.
The original named templates remain in the source, hidden from the proof view;
enable them in the Outliner to edit their geometry. Rebuilding replaces only the
new generator's own named outputs; preserve hand edits before rebuilding.

```powershell
& $env:BLENDER_EXE --background --factory-startup --python-exit-code 1 --python tools/blender/build_temple_cinematic.py
& $env:BLENDER_EXE --background --factory-startup --python-exit-code 1 --python tools/blender/validate_temple_cinematic.py
```

The existing Blender 4.5.12 LTS installation can be selected with `BLENDER_EXE`.
If the root project entry is used, it reads the existing `blender.local` path.
The game consumes exported GLB; it does not call Blender or depend on this PC.

All roots use metres, glTF Y-up, +Z front. Walkable floor Y=0. The kit has 18
independent templates and nine shared material families for runtime batching:

| Root | Actual purpose / placement contract |
| --- | --- |
| `cinematic_column` | 1.1 × 1.1 m ground plinth; 7.5 m tall fluted shaft, acanthus crown, volutes and gold bands |
| `cinematic_gate` | Monumental layered celestial frame; 5.6 m wide, about 7.4 m tall, 3.3 m clear opening |
| `cinematic_door_left/right` | Independent roots at the whole gate origin, half doors with arched tops; slide local X by −1.8/+1.8 m to open |
| `cinematic_wall` | 4 m wide coursed stone bay, carved astronomy panel, sun/moon/stars and wave horizon inlay |
| `cinematic_window` | 4 m wide open arched window bay; sky remains genuinely visible through the opening |
| `cinematic_water_window` | Independent 4 m water-gallery bay; actual central sill top Y=0.85 m so a player near the railing can look down onto exterior water; upper arch/side frames retained |
| `cinematic_arch` | Only an overhead radial arch, 8.8 m wide; bottom Y=6.0, top Y=10.4; no hidden pillars |
| `cinematic_floor` | 2 × 2 m limestone tile, beveled rim, real hairline engraving; top at Y=0 |
| `cinematic_medallion` | 4.8 m diameter celestial inlay; thin metal lines sit at floor Y≈0.01 |
| `cinematic_banner` | Indigo folded cloth with actual gold celestial embroidery; hang top Y=6.8 |
| `ivy_cluster` | Layered hanging vines, broad folded leaves and geometric raised central folds; top Y≈4.4 |
| `fern_cluster` | 15 arching fronds, paired serrated leaflets, individual stem geometry |
| `balustrade` | 4 m moulded stone railing with turned balusters, Y≈1.25 |
| `cornice` | 4 m layered dentil cornice, gold lip |
| `cinematic_rubble` | Low individual worn stone fragments and plants; decorative boundary placement |
| `cinematic_astrolabe` | Detailed five-axis intersecting celestial rings and calibrated graduation marks |
| `cinematic_obelisk` | Carved celestial monolith with pyramidal cap and physical gold relief |

The limestone maps are authored in the Blender Python generator, using seeded
tileable mineral variation, pores and fine veins. They are real embedded texture
maps rather than palette replacement: albedo 1024², normal 512² and roughness
512². Albedo is sRGB; normal/roughness use Non-Color. UVs preserve approximately
2.5 m texture density and avoid stretching one texture over a full tall wall.
The source packs the same originals for editing. Floor uses a lower roughness
value; the gold is metallic and leaves are double-sided actual shaped geometry.

The default game export preserves all ivy/fern leaf shapes, their raised central
folds, hanging vines and real stems. It omits redundant 2.8 mm radius tubes laid
over every leaf's already-folded centre: these were subpixel from the playable
area but multiplied the botanical triangle budget. For extreme close-up source
art, `--fine-leaf-veins` restores those extra pipes when deliberately rebuilding.
It is not the shipped game default and is recorded in the manifest.

`environment-kit.manifest.json` records hashes, real export counts and all root
bounds. `validate_temple_cinematic.py` reimports the actual GLB, checks every root,
finite geometry, floor/column/arch/door contracts, embedded maps and budgets.
QA render and validator output are under ignored `output/blender/temple-cinematic`.
These are working proof images, not local release rollback backups.
`--skip-render` rebuilds/export/packs the source composition and skips Cycles
sampling, allowing browser QA to retain the GPU. It does not flatten the scene.

Geometry, textures and celestial ornament are original work for this project;
the existing illustration scenes are visual art direction, not flattened 3D
backdrops. Natural daylight, water, sky, effects and runtime quality settings are
implemented separately in the game renderer.
