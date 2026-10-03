"""Exercise Blender's free rigging and an optional exported PBR material.

Generated fixtures live in ignored output/creative-tools, never in the game.
"""
import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

import bpy

parser = argparse.ArgumentParser()
parser.add_argument("--project", type=Path, required=True)
parser.add_argument("--maps", type=Path)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
output = args.project.resolve() / "output/creative-tools/blender" / datetime.now().strftime("%Y%m%d-%H%M%S-%f")
output.mkdir(parents=True, exist_ok=False)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.preferences.addon_enable(module="rigify")
bpy.ops.object.armature_human_metarig_add()
meta = bpy.context.object
assert meta.type == "ARMATURE" and len(meta.data.bones) > 20
bpy.ops.pose.rigify_generate()
rig = bpy.context.object
assert rig.type == "ARMATURE" and rig != meta
deform_bones = [bone.name for bone in rig.data.bones if bone.name.startswith("DEF-")]
assert len(deform_bones) > 20
bpy.ops.wm.save_as_mainfile(filepath=str(output / "rigify-verified.blend"))
report = {
    "blender": bpy.app.version_string,
    "output": str(output),
    "rigify": {"metarig_bones": len(meta.data.bones), "rig_bones": len(rig.data.bones), "deform_bones": len(deform_bones)},
    "material": None,
}

if args.maps:
    manifest_path = args.maps.resolve(strict=True)
    raw_maps = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
    maps = raw_maps.get("maps", raw_maps)
    assert isinstance(maps, dict) and "albedo" in maps
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    material = bpy.data.materials.new("Free material bridge")
    material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes.get("Principled BSDF")
    loaded = {}
    for role, filename in maps.items():
        if role not in {"albedo", "normal", "roughness", "metallic", "ao", "height"}:
            continue
        path = (manifest_path.parent / filename).resolve(strict=True)
        assert path.is_relative_to(manifest_path.parent), "Texture must remain within its material directory"
        image = bpy.data.images.load(str(path), check_existing=False)
        assert image.size[0] >= 64 and image.size[1] >= 64
        if role != "albedo":
            image.colorspace_settings.name = "Non-Color"
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        if role == "normal":
            normal = tree.nodes.new("ShaderNodeNormalMap")
            tree.links.new(node.outputs["Color"], normal.inputs["Color"])
            tree.links.new(normal.outputs["Normal"], shader.inputs["Normal"])
        elif role in {"albedo", "roughness", "metallic"}:
            socket = {"albedo": "Base Color", "roughness": "Roughness", "metallic": "Metallic"}[role]
            tree.links.new(node.outputs["Color"], shader.inputs[socket])
        image.pack()
        loaded[role] = {"file": path.name, "size": list(image.size)}
    bpy.ops.mesh.primitive_cube_add(size=2)
    cube = bpy.context.object
    cube.name = "Material bridge sample"
    cube.data.materials.append(material)
    bevel = cube.modifiers.new("Soft edges", "BEVEL")
    bevel.width = 0.055
    bevel.segments = 3
    bpy.ops.object.modifier_apply(modifier=bevel.name)
    cube.rotation_euler = (0.12, -0.25, 0.2)
    bpy.ops.object.camera_add(location=(4, -5, 3.5))
    camera = bpy.context.object
    camera.rotation_euler = (cube.location - camera.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = camera
    for location, energy, size in [((2, -4, 5), 800, 5), ((-3, -1, 2), 450, 4), ((2, 3, 4), 600, 3)]:
        bpy.ops.object.light_add(type="AREA", location=location)
        light = bpy.context.object
        light.data.energy, light.data.shape, light.data.size = energy, "DISK", size
        light.rotation_euler = (cube.location - light.location).to_track_quat("-Z", "Y").to_euler()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.render.resolution_x = scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(output / "material-bridge.png")
    bpy.ops.wm.save_as_mainfile(filepath=str(output / "material-bridge.blend"))
    bpy.ops.render.render(write_still=True)
    bpy.ops.object.select_all(action="DESELECT")
    cube.select_set(True)
    bpy.context.view_layer.objects.active = cube
    bpy.ops.export_scene.gltf(filepath=str(output / "material-bridge.glb"), export_format="GLB", use_selection=True)
    assert (output / "material-bridge.glb").stat().st_size > 1000
    report["material"] = {"maps": loaded, "glb": "material-bridge.glb", "render": "material-bridge.png"}

report["result"] = "passed"
(output / "validation.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print("NOCTIS_FREE_BLENDER=" + json.dumps(report))
