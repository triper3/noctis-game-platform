"""Build the original temple key, export a game mesh, and render its 2D icon.

Run through Blender: --background --factory-startup --python-exit-code 1
--python tools/blender/build_stone_key.py -- --project-root <path>
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project-root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--size", type=int, default=512)
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def material(name, color, metallic, roughness, stone_noise=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*color, 1)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if stone_noise:
        noise = mat.node_tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 36
        noise.inputs["Detail"].default_value = 3
        bump = mat.node_tree.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.18
        bump.inputs["Distance"].default_value = 0.035
        mat.node_tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        mat.node_tree.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def finish(obj, name, mat, bevel=0):
    obj.name = name
    obj.data.materials.append(mat)
    obj["asset_id"] = "gate-key"
    if bevel:
        modifier = obj.modifiers.new("Worn carved edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 3
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    normal = obj.modifiers.new("Stone weighted normals", "WEIGHTED_NORMAL")
    normal.keep_sharp = True
    return obj


def block(name, xyz, scale, mat, bevel=0.035):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, name, mat, bevel)


def ring(name, xyz, radius, tube, mat, segments=48):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=segments, minor_segments=8,
        major_radius=radius, minor_radius=tube, location=xyz,
    )
    return finish(bpy.context.object, name, mat)


def wire(name, points, mat, radius=0.012):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 1
    curve.bevel_depth = radius
    curve.bevel_resolution = 2
    line = curve.splines.new("POLY")
    line.points.add(len(points) - 1)
    for vertex, coords in zip(line.points, points):
        vertex.co = (*coords, 1)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.object
    obj["asset_id"] = "gate-key"
    obj.select_set(False)
    return obj


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def light(name, location, color, energy, size):
    data = bpy.data.lights.new(name, "AREA")
    data.color, data.energy, data.shape, data.size = color, energy, "DISK", size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    aim(obj, (0, 0, 0))


def main():
    args = arguments()
    root = args.project_root.resolve()
    blend_path = root / "assets/blender/temple-stone-key.blend"
    model_path = root / "public/models/temple/stone-key.glb"
    image_path = root / "public/images/temple/stone-key.png"
    manifest_path = root / "assets/blender/stone-key.manifest.json"
    for path in (blend_path, model_path, image_path, manifest_path):
        path.parent.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    stone = material("Weathered temple limestone", (0.25, 0.30, 0.33), 0.02, 0.76, True)
    gold = material("Ancient brushed gold inlay", (0.68, 0.40, 0.105), 0.82, 0.31)
    dark = material("Recess shadow stone", (0.09, 0.12, 0.14), 0, 0.82)

    # A carved doorway ring and asymmetrical teeth remain readable at icon size.
    ring("Doorway ring stone", (0, 0.77, 0), 0.43, 0.125, stone, 32)
    ring("Gold inner doorway rim", (0, 0.77, 0.10), 0.40, 0.022, gold, 32)
    block("Stone key shaft", (0, -0.17, 0), (0.27, 1.29, 0.22), stone)
    block("Stone key foot", (0.08, -0.89, 0), (0.43, 0.31, 0.22), stone)
    block("Upper lock tooth", (0.26, -0.64, 0), (0.41, 0.17, 0.22), stone)
    block("Lower lock tooth", (0.31, -0.94, 0), (0.48, 0.18, 0.22), stone)
    block("Upper ceremonial collar", (0, 0.23, 0.012), (0.33, 0.08, 0.25), gold, 0.012)
    block("Lower ceremonial collar", (0, -0.48, 0.012), (0.30, 0.065, 0.25), gold, 0.01)
    # Door outline, small celestial diamond and worn stone seams are actual meshes.
    wire("Raised doorway crest", [(-0.085, -0.13, 0.123), (-0.085, 0.05, 0.123),
         (0, 0.125, 0.123), (0.085, 0.05, 0.123), (0.085, -0.13, 0.123)], gold)
    wire("Celestial diamond", [(0, -0.23, 0.125), (0.049, -0.30, 0.125),
         (0, -0.37, 0.125), (-0.049, -0.30, 0.125), (0, -0.23, 0.125)], gold)
    for i in range(8):
        angle = math.tau * i / 8
        points = [(r * math.sin(angle), 0.77 + r * math.cos(angle), 0.106) for r in (0.425, 0.505)]
        wire(f"Ring radial inlay {i + 1}", points, gold, 0.009)
    wire("Shaft weathering seam", [(-0.11, -0.17, 0.112), (-0.065, -0.21, 0.113),
         (-0.08, -0.27, 0.113)], dark, 0.007)
    wire("Tooth weathering seam", [(0.19, -0.92, 0.115), (0.25, -0.90, 0.116),
         (0.30, -0.96, 0.116)], dark, 0.006)

    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    for obj in meshes:
        obj.select_set(False)
    camera_data = bpy.data.cameras.new("Item portrait camera")
    camera = bpy.data.objects.new("Item portrait camera", camera_data)
    bpy.context.collection.objects.link(camera)
    camera.location = (2.4, -3.1, 8.5)
    aim(camera, (0.02, 0.10, 0))
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 2.8
    bpy.context.scene.camera = camera
    light("Warm doorway light", (-3, 2, 6), (1, 0.81, 0.61), 500, 4)
    light("Cool temple bounce", (3, 1, 4), (0.42, 0.65, 1), 260, 3)
    light("Gold rim light", (0, -4, 2), (1, 0.66, 0.30), 180, 2)
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Muted temple studio")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.10, 0.13, 0.18, 1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.25
    scene.render.engine = "CYCLES"
    scene.cycles.samples = args.samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = args.size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(image_path)
    scene.view_settings.view_transform = "AgX"
    # Convenient initial camera view when the saved source is opened interactively.
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.region_3d.view_perspective = "CAMERA"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.export_scene.gltf(
        filepath=str(model_path), export_format="GLB", use_selection=True,
        export_apply=True, export_animations=False, export_cameras=False,
        export_lights=False, export_extras=True,
    )
    bpy.ops.render.render(write_still=True)
    manifest = {
        "asset_id": "gate-key", "title": "门廊石钥", "origin": "Original Blender mesh and render",
        "blender_version": bpy.app.version_string, "source": "assets/blender/temple-stone-key.blend",
        "generator": "tools/blender/build_stone_key.py", "model": "public/models/temple/stone-key.glb",
        "icon": "public/images/temple/stone-key.png", "icon_resolution": [args.size, args.size],
        "render_samples": args.samples, "mesh_objects": len(meshes),
        "materials": [stone.name, gold.name, dark.name],
        "license": "Original project asset; no external mesh or texture used",
        "gltf_material_note": "glTF uses the PBR base colors; the tiny procedural stone bump is render-only.",
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("NOCTIS_BLENDER_BUILD=" + json.dumps(manifest, ensure_ascii=False))


if __name__ == "__main__":
    main()
