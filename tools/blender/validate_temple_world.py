"""Actually reimport all temple GLBs; verify skeleton deformation and icons."""
import hashlib
import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_temple_world import ITEMS, glb_info

ROOT = Path(__file__).resolve().parents[2]


def action_set(rig, action):
    rig.animation_data_create()
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    rig.animation_data.action = action
    if action.slots:
        rig.animation_data.action_slot = action.slots[0]


def evaluated_vertices(mesh):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = mesh.evaluated_get(depsgraph)
    data = eval_obj.to_mesh()
    result = [(eval_obj.matrix_world @ v.co).copy() for v in data.vertices]
    eval_obj.to_mesh_clear()
    return result


def main():
    reports = {}
    expected = {"environment-kit": {"floor_tile", "column", "wall", "arch", "door", "door_left", "door_right", "brazier", "altar", "rune_stone", "mirror", "balance", "water_basin", "star_dial", "lantern", "statue", "root", "crystal", "portal_ring", "chest", "bookshelf", "obelisk"}, "relic-kit": set(ITEMS), "traveler": {"traveler", "AsterRig", "AsterSkinnedMesh"}, "backpack": {"backpack-icon"}}
    for stem in expected:
        path = ROOT / "public/models/temple3d" / f"{stem}.glb"
        info = glb_info(path)
        assert expected[stem] <= set(info["named_nodes"]), (stem, expected[stem] - set(info["named_nodes"]))
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path))
        # The Blender importer creates a hidden Icosphere bone-control widget;
        # it is not in the GLB and must not be measured as character geometry.
        meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and (stem != "traveler" or o.name.startswith("AsterSkinnedMesh"))]
        assert meshes, stem
        info["reimported_meshes"] = len(meshes)
        assert info["triangles"] < 60000
        if stem == "traveler":
            rigs = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
            assert len(rigs) == 1
            rig = rigs[0]
            assert len(rig.data.bones) == 16
            assert set(info["animations"]) == {"Idle", "Walk"}
            assert info["skins"] == 1
            walk = next(a for a in bpy.data.actions if "Walk" in a.name)
            action_set(rig, walk)
            bpy.context.scene.frame_set(1)
            before = {m.name: evaluated_vertices(m) for m in meshes}
            bpy.context.scene.frame_set(7)
            after = {m.name: evaluated_vertices(m) for m in meshes}
            moved = sum(1 for name in before for a, b in zip(before[name], after[name]) if (a - b).length > 0.005)
            displacement = max((a - b).length for name in before for a, b in zip(before[name], after[name]))
            assert moved > 1000, (moved, displacement)
            assert displacement > 0.08
            info["rig_bones"] = len(rig.data.bones)
            info["walk_actual_deformed_vertices"] = moved
            info["walk_max_displacement_metres"] = displacement
            action_set(rig, next(a for a in bpy.data.actions if "Idle" in a.name))
            bpy.context.scene.frame_set(1)
            rest_points = [v for m in meshes for v in evaluated_vertices(m)]
            lo = min(v.z for v in rest_points)
            hi = max(v.z for v in rest_points)
            assert -0.03 < lo < 0.1 and 1.7 < hi < 1.9, (lo, hi)
            info["rest_vertical_extent_metres"] = [lo, hi]
        reports[stem] = info
    icons = {}
    for stem in ITEMS + ["backpack", "traveler-portrait", "traveler-full"]:
        path = ROOT / "public/images/temple/items" / f"{stem}.png"
        image = bpy.data.images.load(str(path), check_existing=False)
        assert tuple(image.size) == ((512, 512) if stem.startswith("traveler-") else (256, 256))
        assert image.channels == 4
        # Transparent background and actual rendered object must both exist.
        alpha = list(image.pixels)[3::4]
        assert min(alpha) == 0 and max(alpha) > 0.99
        assert sum(v > 0.01 for v in alpha) > 1500
        icons[stem] = {"bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "resolution": list(image.size), "opaque_pixels": sum(v > 0.99 for v in alpha)}
        bpy.data.images.remove(image)
    result = {"blender": bpy.app.version_string, "result": "passed", "models": reports, "icons": icons}
    output = ROOT / "output/blender/temple3d"
    output.mkdir(parents=True, exist_ok=True)
    (output / "validation.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("NOCTIS_TEMPLE3D_VALIDATED=" + json.dumps({"result": "passed", "models": {k: {x: v[x] for x in ("bytes", "triangles", "animations", "skins") if x in v} for k, v in reports.items()}, "rig_walk_moved_vertices": reports["traveler"]["walk_actual_deformed_vertices"], "icons": len(icons)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
