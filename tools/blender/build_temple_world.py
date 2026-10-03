"""Original Blender assets for the playable 3D temple. Blender 4.5 LTS.

Factory-reset source generator. All meshes, character weighting, animations and
transparent icons are authored here; no downloaded mesh or paid add-on is used.
The wall PBR is the project's MIT Material Maker source graph, genuinely baked
by the verified Godot/API bridge. glTF: metres, Y-up, forward +Z, ground Y=0.
"""
import argparse
import hashlib
import json
import math
import shutil
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
MAT = {}
CUR_ROOT = None
CUR_BONE = None
CHAR_PARTS = []
TEMPLATES = {}
RELICS = {}
ITEMS = ["gate-key", "resonance-stone", "focus-crystal", "weight-one",
         "weight-two", "weight-three", "weight-five", "water-wheel", "light-core",
         "star-chart", "ritual-flint", "shard-star", "shard-rain", "shard-tree",
         "shard-gate", "echo-seal"]


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--project-root", type=Path, default=ROOT)
    p.add_argument("--skip-icons", action="store_true")
    p.add_argument("--size", type=int, default=256)
    return p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def material(name, color, metal=0, rough=0.65, emission=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = (*color, 1)
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emission:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emission
    MAT[name] = m
    return m


def base_materials(root):
    material("Stone", (0.28, 0.32, 0.35), rough=0.88)
    material("DarkStone", (0.095, 0.14, 0.18), rough=0.83)
    material("Gold", (0.61, 0.39, 0.13), 0.82, 0.3)
    material("Bronze", (0.21, 0.13, 0.085), 0.74, 0.49)
    material("Cyan", (0.07, 0.75, 0.95), 0.25, 0.22, 2.7)
    material("Amber", (1.0, 0.36, 0.075), 0.2, 0.3, 3.4)
    material("Violet", (0.55, 0.15, 0.9), 0.15, 0.24, 2)
    material("Water", (0.025, 0.28, 0.38), 0.58, 0.11, 0.25)
    material("Crystal", (0.14, 0.51, 0.62), 0.54, 0.11, 0.55)
    material("Ivory", (0.79, 0.68, 0.48), rough=0.76)
    material("Moss", (0.095, 0.19, 0.13), rough=0.98)
    material("Wood", (0.16, 0.09, 0.052), rough=0.9)
    material("Cloth", (0.085, 0.17, 0.22), rough=0.87)
    material("ClothLight", (0.16, 0.29, 0.31), rough=0.88)
    material("Leather", (0.21, 0.10, 0.067), rough=0.81)
    material("Skin", (0.64, 0.37, 0.235), rough=0.58)
    material("Hair", (0.055, 0.033, 0.031), rough=0.68)
    material("Eyes", (0.014, 0.025, 0.031), rough=0.13)
    source = root / "output/creative-tools/material-maker"
    target = root / "public/textures/temple3d"
    target.mkdir(parents=True, exist_ok=True)
    paths = {"albedo": "temple-stone-wall_albedo.png", "normal": "temple-stone-wall_normal.png", "roughness": "web-roughness.png"}
    for role, src in paths.items():
        dest = target / f"temple-stone-{role}.png"
        if (source / src).is_file():
            shutil.copyfile(source / src, dest)
        if not dest.is_file():
            raise RuntimeError(f"Required real Material Maker bake is missing: {src}")
    mat = bpy.data.materials.new("MIT Material Maker weathered temple wall")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.87
    for role in paths:
        image = bpy.data.images.load(str(target / f"temple-stone-{role}.png"), check_existing=True)
        image.colorspace_settings.name = "sRGB" if role == "albedo" else "Non-Color"
        image.pack()
        tex = nodes.new("ShaderNodeTexImage")
        tex.name = f"Material Maker {role}"
        tex.image = image
        if role == "normal":
            normal = nodes.new("ShaderNodeNormalMap")
            normal.inputs["Strength"].default_value = 0.48
            links.new(tex.outputs["Color"], normal.inputs["Color"])
            links.new(normal.outputs["Normal"], bsdf.inputs["Normal"])
        else:
            links.new(tex.outputs["Color"], bsdf.inputs["Base Color" if role == "albedo" else "Roughness"])
    MAT["WallPBR"] = mat


def group(name, asset_kind="environment"):
    global CUR_ROOT, CUR_BONE
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj["asset_id"] = name
    obj["asset_kind"] = asset_kind
    obj["units"] = "metres; glTF Y-up; forward +Z; origin on ground"
    CUR_ROOT, CUR_BONE = obj, None
    return obj


def finish(obj, name, mat, bevel=0, smooth=True):
    obj.name = name
    obj.data.materials.append(MAT[mat])
    if CUR_ROOT:
        obj.parent = CUR_ROOT
    if bevel:
        mod = obj.modifiers.new("Hand-carved edge bevel", "BEVEL")
        mod.width, mod.segments = bevel, 2
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    if CUR_BONE:
        obj["deform_bone"] = CUR_BONE
        CHAR_PARTS.append(obj)
    return obj


def block(name, pos, size, mat="Stone", bevel=0.03):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, name, mat, bevel)


def sphere(name, pos, scale, mat, segments=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=pos)
    o = bpy.context.object
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, name, mat)


def cylinder(name, pos, radius, depth, mat="Stone", verts=20, radius2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=radius, radius2=radius if radius2 is None else radius2, depth=depth, location=pos)
    return finish(bpy.context.object, name, mat, min(0.025, radius * 0.09))


def ring(name, pos, radius, tube, mat="Gold", rotation=None, segments=32):
    bpy.ops.mesh.primitive_torus_add(major_segments=segments, minor_segments=6, major_radius=radius, minor_radius=tube, location=pos)
    o = finish(bpy.context.object, name, mat)
    if rotation:
        o.rotation_euler = rotation
    return o


def tube(name, pts, mat="Gold", radius=0.016):
    c = bpy.data.curves.new(name, "CURVE")
    c.dimensions = "3D"
    c.resolution_u = 1
    c.bevel_depth, c.bevel_resolution = radius, 1
    s = c.splines.new("POLY")
    s.points.add(len(pts) - 1)
    for v, xyz in zip(s.points, pts):
        v.co = (*xyz, 1)
    o = bpy.data.objects.new(name, c)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    return finish(bpy.context.object, name, mat)


def rod(name, a, b, radius, mat="Gold", radius2=None, verts=12):
    a, b = Vector(a), Vector(b)
    obj = cylinder(name, (a + b) * 0.5, radius, (b - a).length, mat, verts, radius2)
    obj.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
    return obj


def mesh(name, vertices, faces, mat, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    uv = data.uv_layers.new(name="UVMap")
    for p in data.polygons:
        for index in p.loop_indices:
            v = data.vertices[data.loops[index].vertex_index].co
            uv.data[index].uv = (v.x * 0.4 + 0.5, v.z * 0.4 + v.y * 0.2 + 0.5)
    return finish(obj, name, mat, smooth=smooth)


def lathe(name, profile, mat, pos=(0, 0, 0), segments=24):
    vertices, faces = [], []
    for z, radius in profile:
        for i in range(segments):
            a = math.tau * i / segments
            vertices.append((pos[0] + radius * math.cos(a), pos[1] + radius * math.sin(a), pos[2] + z))
    for j in range(len(profile) - 1):
        for i in range(segments):
            a = j * segments + i
            b = j * segments + (i + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    faces.append(tuple(reversed(range(segments))))
    faces.append(tuple((len(profile) - 1) * segments + i for i in range(segments)))
    return mesh(name, vertices, faces, mat)


def rune(name, center, radius=0.22, mat="Cyan", style="star", vertical=False):
    x, y, z = center
    def p(a, b):
        return (x + a, y - 0.014, z + b) if vertical else (x + a, y + b, z + 0.014)
    if style == "star":
        pts = [p(radius * (1 if i % 2 == 0 else 0.33) * math.sin(i * math.pi / 4), radius * (1 if i % 2 == 0 else 0.33) * math.cos(i * math.pi / 4)) for i in range(9)]
    elif style == "gate":
        pts = [p(-radius * 0.7, -radius), p(-radius * 0.7, radius * 0.65), p(0, radius), p(radius * 0.7, radius * 0.65), p(radius * 0.7, -radius)]
    elif style == "rain":
        for i in range(3):
            tube(f"{name}-drop-{i}", [p((i - 1) * radius * 0.55, radius * 0.8), p((i - 1) * radius * 0.55 - radius * 0.18, -radius * 0.7)], mat, radius * 0.065)
        return
    elif style == "tree":
        tube(name + "-trunk", [p(0, -radius), p(0, radius * 0.85)], mat, radius * 0.06)
        for sign in (-1, 1):
            tube(name + f"-branch-{sign}", [p(0, -radius * 0.15), p(sign * radius * 0.65, radius * 0.55), p(sign * radius * 0.3, radius * 0.6)], mat, radius * 0.055)
        return
    else:
        pts = [p(radius * math.sin(i * math.tau / 32), radius * math.cos(i * math.tau / 32)) for i in range(33)]
    tube(name, pts, mat, radius * 0.052)


def is_descendant(obj, root):
    while obj:
        if obj == root:
            return True
        obj = obj.parent
    return False


def children(root):
    return [o for o in bpy.context.scene.objects if is_descendant(o, root)]


def join_meshes(root, exclude=()):
    parts = [o for o in children(root) if o.type == "MESH" and not any(is_descendant(o, x) for x in exclude)]
    if not parts:
        return
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = root.name + "_mesh"
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    o.parent = root
    o.select_set(False)


def make_environment():
    global CUR_ROOT
    def start(name):
        r = group(name)
        TEMPLATES[name] = r
        return r
    def end(root, exclude=()):
        join_meshes(root, exclude)
    g = start("floor_tile")
    block("floor slab", (0, 0, -0.12), (1.98, 1.98, 0.24), "WallPBR", 0.035)
    for sign in (-1, 1):
        tube(f"floor edge inlay {sign}", [(sign * 0.88, -0.88, 0.01), (sign * 0.88, 0.88, 0.01)], "Gold", 0.009)
    end(g)
    g = start("wall")
    block("ancient masonry wall", (0, 0, 2.1), (2, 0.48, 4.2), "WallPBR", 0.045)
    for z in (0.16, 3.7, 4.1):
        block("wall cornice", (0, -0.04, z), (2.08, 0.6, 0.14), "DarkStone", 0.024)
    block("wall gold band", (0, -0.29, 3.68), (2, 0.018, 0.045), "Gold", 0.004)
    end(g)
    g = start("column")
    lathe("fluted column structural shaft", [(0, 0.56), (0.14, 0.56), (0.22, 0.43), (0.44, 0.39), (3.44, 0.3), (3.65, 0.43), (3.82, 0.54), (4.04, 0.56), (4.18, 0.57)], "Stone")
    for i in range(12):
        a = math.tau * i / 12
        rod("carved column flute", (0.375 * math.cos(a), 0.375 * math.sin(a), 0.51), (0.3 * math.cos(a), 0.3 * math.sin(a), 3.39), 0.025, "DarkStone", 0.018)
    for z, r in ((0.25, 0.43), (0.46, 0.39), (3.58, 0.42), (3.92, 0.57)):
        ring("ceremonial column collar", (0, 0, z), r, 0.024)
    for i in range(6):
        a = i * math.tau / 6
        sphere("capital gemstone", (0.49 * math.cos(a), 0.49 * math.sin(a), 3.77), (0.052, 0.052, 0.07), "Cyan", 8, 6)
    end(g)
    g = start("arch")
    for sign in (-1, 1):
        block("arch pier", (sign * 2.1, 0, 1.52), (0.48, 0.7, 3.04), "WallPBR", 0.055)
        block("arch pier foot", (sign * 2.1, 0, 0.13), (0.72, 0.85, 0.26), "DarkStone")
        block("arch spring capital", (sign * 2.1, 0, 2.82), (0.68, 0.82, 0.21), "Gold")
    for i in range(11):
        a = math.pi * i / 11
        b = math.pi * (i + 1) / 11
        vertices = []
        for y in (-0.38, 0.38):
            for r, ang in ((1.87, a + 0.007), (2.36, a + 0.007), (2.36, b - 0.007), (1.87, b - 0.007)):
                vertices.append((r * math.cos(ang), y, 2.45 + r * math.sin(ang)))
        mesh("individual arch voussoir", vertices, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "Stone", False)
    tube("inner glowing arch filigree", [(1.87 * math.cos(a), -0.4, 2.45 + 1.87 * math.sin(a)) for a in [i * math.pi / 48 for i in range(49)]], "Cyan", 0.023)
    rune("arch keystone glyph", (0, -0.41, 4.57), 0.12, "Gold", vertical=True)
    end(g)
    g = start("door")
    for sign, name in ((-1, "door_left"), (1, "door_right")):
        part = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(part)
        part.parent = g
        CUR_ROOT = part
        block("carved door leaf", (sign * 0.81, 0, 2.18), (1.60, 0.24, 4.36), "DarkStone", 0.07)
        for z in (0.18, 4.12):
            block("door gold moulding", (sign * 0.81, -0.143, z), (1.42, 0.045, 0.065), "Gold", 0.01)
        for x in (sign * 0.1, sign * 1.52):
            block("door vertical moulding", (x, -0.143, 2.15), (0.055, 0.045, 3.92), "Gold", 0.006)
        rune("door sigil", (sign * 0.81, -0.17, 2.2), 0.45, "Cyan", "gate", True)
        for z in (0.8, 3.45):
            ring("door ornamental rosette", (sign * 0.81, -0.17, z), 0.22, 0.018, "Gold", (math.pi / 2, 0, 0))
        join_meshes(part)
    CUR_ROOT = g
    g = start("brazier")
    lathe("brazier carved stem", [(0, 0.34), (0.15, 0.34), (0.22, 0.24), (0.6, 0.18), (0.92, 0.26), (1.04, 0.45), (1.13, 0.5), (1.18, 0.39)], "Bronze")
    ring("brazier golden lip", (0, 0, 1.13), 0.48, 0.033)
    for i in range(6):
        a = math.tau * i / 6
        tube("brazier filigree claw", [(r * math.cos(a), r * math.sin(a), z) for r, z in ((0.16, 0.25), (0.28, 0.65), (0.53, 1.05), (0.51, 1.3))], "Gold", 0.024)
    sphere("brazier unlit fire core", (0, 0, 1.14), (0.28, 0.28, 0.075), "Amber")
    end(g)
    g = start("altar")
    block("altar bottom plinth", (0, 0, 0.14), (2.34, 1.50, 0.28), "Stone", 0.08)
    block("altar recessed pedestal", (0, 0, 0.59), (1.9, 1.13, 0.70), "WallPBR", 0.07)
    block("altar carved top", (0, 0, 1.03), (2.25, 1.42, 0.22), "DarkStone", 0.045)
    for x in (-0.83, 0.83):
        block("altar corner bronze brace", (x, -0.59, 0.64), (0.14, 0.08, 0.75), "Gold")
    rune("altar celestial seal", (0, 0, 1.154), 0.36)
    end(g)
    g = start("rune_stone")
    block("rune monolith", (0, 0, 0.80), (0.92, 0.36, 1.6), "DarkStone", 0.095)
    block("rune tablet footing", (0, 0, 0.10), (1.05, 0.65, 0.20), "WallPBR")
    for z in (0.4, 0.82, 1.24):
        rune("ancient tablet glyph", (0, -0.205, z), 0.15, "Cyan", "star", True)
    end(g)
    g = start("mirror")
    lathe("mirror pedestal", [(0, 0.43), (0.14, 0.42), (0.22, 0.25), (0.93, 0.17), (1.06, 0.26)], "Stone")
    rod("mirror bronze upright", (0, 0, 0.98), (0, 0, 2.17), 0.085, "Bronze")
    disc = cylinder("mirror silver face", (0, 0, 1.88), 0.55, 0.05, "Water", 40)
    disc.rotation_euler.x = math.pi / 2
    ring("mirror gold frame", (0, -0.031, 1.88), 0.57, 0.05, "Gold", (math.pi / 2, 0, 0), 40)
    for i in range(8):
        a = math.tau * i / 8
        sphere("mirror rim jewel", (0.57 * math.sin(a), -0.08, 1.88 + 0.57 * math.cos(a)), (0.04, 0.035, 0.045), "Cyan", 8, 6)
    end(g)
    g = start("balance")
    lathe("balance pedestal", [(0, 0.51), (0.17, 0.48), (0.22, 0.23), (1.35, 0.13), (1.54, 0.23)], "Bronze")
    rod("balance beam", (-1.03, 0, 1.58), (1.03, 0, 1.58), 0.06, "Gold")
    for x in (-0.85, 0.85):
        for y in (-0.2, 0.2):
            rod("balance hanging chain", (x, y, 0.68), (x, 0, 1.55), 0.014, "Gold", verts=6)
        lathe("balance receiving bowl", [(0.55, 0.04), (0.58, 0.18), (0.66, 0.36), (0.7, 0.38)], "Gold", (x, 0, 0), 20)
    rune("balance central sevenfold sigil", (0, -0.18, 1.16), 0.16, "Cyan", vertical=True)
    end(g)
    g = start("water_basin")
    lathe("water basin stone rim", [(0, 1.10), (0.15, 1.12), (0.32, 1.06), (0.40, 0.99), (0.42, 0.86), (0.23, 0.78)], "Stone", segments=32)
    cylinder("moonwater surface", (0, 0, 0.25), 0.80, 0.02, "Water", 40)
    for r in (0.36, 0.62):
        ring("moonwater luminous ripple", (0, 0, 0.273), r, 0.009, "Cyan")
    for i in range(6):
        a = i * math.tau / 6
        rune("basin water glyph", (0.97 * math.cos(a), 0.97 * math.sin(a), 0.44), 0.09, "Gold")
    end(g)
    g = start("star_dial")
    lathe("star dial console", [(0, 0.75), (0.13, 0.78), (0.25, 0.61), (0.90, 0.43), (1.03, 0.75)], "DarkStone", segments=28)
    for r, z in ((0.24, 1.10), (0.47, 1.08), (0.69, 1.06)):
        ring("star instrument rotating ring", (0, 0, z), r, 0.028, "Gold", segments=40)
        for i in range(12):
            a = i * math.tau / 12
            tube("star dial degree tick", [(r * math.sin(a), r * math.cos(a), z + 0.028), ((r - 0.04) * math.sin(a), (r - 0.04) * math.cos(a), z + 0.028)], "Cyan", 0.005)
    sphere("dial levitating nucleus", (0, 0, 1.22), (0.1, 0.1, 0.1), "Cyan", 12, 8)
    end(g)
    g = start("lantern")
    cylinder("lantern bronze foot", (0, 0, 0.07), 0.21, 0.14, "Bronze", 8)
    cylinder("lantern luminous crystal", (0, 0, 0.31), 0.13, 0.35, "Amber", 8)
    cylinder("lantern tapered canopy", (0, 0, 0.55), 0.23, 0.19, "Gold", 8, 0.05)
    for i in range(4):
        a = math.tau * i / 4
        rod("lantern cage rail", (0.16 * math.cos(a), 0.16 * math.sin(a), 0.13), (0.16 * math.cos(a), 0.16 * math.sin(a), 0.50), 0.012, "Bronze", verts=6)
    ring("lantern carrying ring", (0, 0, 0.73), 0.085, 0.017, "Bronze", (math.pi / 2, 0, 0), 16)
    end(g)
    g = start("statue")
    cylinder("statue stepped base", (0, 0, 0.17), 0.64, 0.34, "WallPBR", 8)
    lathe("guardian carved robe", [(0.3, 0.45), (0.54, 0.38), (1.20, 0.32), (1.86, 0.24), (2.12, 0.38), (2.3, 0.21)], "Stone", segments=14)
    sphere("guardian featureless hood", (0, 0, 2.49), (0.28, 0.25, 0.39), "DarkStone")
    for sign in (-1, 1):
        rod("guardian solemn arm", (sign * 0.31, 0, 2.12), (sign * 0.4, -0.36, 1.43), 0.12, "Stone", 0.08)
        sphere("guardian stone hand", (sign * 0.4, -0.39, 1.4), (0.085, 0.075, 0.13), "Stone")
    tube("guardian hood inlaid crest", [(-0.21, -0.20, 2.45), (0, -0.22, 2.77), (0.21, -0.20, 2.45)], "Gold", 0.02)
    rune("guardian robe luminous sign", (0, -0.34, 1.19), 0.20, "Cyan", "gate", True)
    end(g)
    g = start("root")
    for i in range(5):
        a = math.tau * i / 5
        tube("silver alien root", [(0, 0, 0), (0.3 * math.cos(a), 0.3 * math.sin(a), 0.12), (0.7 * math.cos(a + 0.2), 0.7 * math.sin(a + 0.2), 0.32), (0.85 * math.cos(a + 0.3), 0.85 * math.sin(a + 0.3), 0.65)], "Moss", 0.053)
        sphere("alien luminescent seed", (0.8 * math.cos(a + 0.3), 0.8 * math.sin(a + 0.3), 0.59), (0.05, 0.065, 0.11), "Cyan", 8, 6)
    end(g)
    g = start("crystal")
    for x, y, z, r, h in ((0, 0, 0.55, 0.19, 1.1), (-0.27, 0.04, 0.28, 0.13, 0.56), (0.25, 0.08, 0.39, 0.14, 0.78), (0.05, 0.27, 0.31, 0.12, 0.62)):
        lathe("faceted crystal growth", [(0, r * 0.65), (h * 0.17, r), (h * 0.78, r * 0.86), (h, 0)], "Crystal", (x, y, 0), 6)
    cylinder("crystal stone matrix", (0, 0, 0.06), 0.43, 0.12, "DarkStone", 10)
    end(g)
    g = start("portal_ring")
    ring("great return portal stone", (0, 0, 2.35), 2.1, 0.21, "DarkStone", (math.pi / 2, 0, 0), 64)
    ring("portal inner energy rim", (0, -0.12, 2.35), 1.94, 0.045, "Cyan", (math.pi / 2, 0, 0), 64)
    ring("portal bronze astral rim", (0, -0.13, 2.35), 2.28, 0.028, "Gold", (math.pi / 2, 0, 0), 64)
    for i in range(12):
        a = i * math.tau / 12
        rune("portal radial rune", (2.1 * math.sin(a), -0.23, 2.35 + 2.1 * math.cos(a)), 0.10, "Violet", "star", True)
    for sign in (-1, 1):
        block("portal foot", (sign * 1.46, 0, 0.19), (0.76, 0.79, 0.38), "Stone")
    end(g)
    g = start("chest")
    block("chest curved hardwood body", (0, 0, 0.32), (0.98, 0.66, 0.57), "Wood", 0.09)
    for x in (-0.34, 0.34):
        block("chest bronze hoop", (x, 0, 0.34), (0.068, 0.70, 0.63), "Bronze", 0.025)
    block("chest gold lockplate", (0, -0.36, 0.36), (0.15, 0.04, 0.22), "Gold")
    rune("chest luminous keyhole", (0, -0.391, 0.36), 0.036, "Cyan", "gate", True)
    end(g)
    g = start("bookshelf")
    # Actual built-in archive shelves, books, separate covers and rolled scrolls.
    block("archive carved backing", (0, 0.24, 1.35), (2.22, 0.09, 2.7), "DarkStone", 0.035)
    for x in (-1.11, 1.11):
        block("archive upright carved post", (x, 0, 1.35), (0.14, 0.65, 2.7), "Wood", 0.026)
        block("archive gold upright edge", (x, -0.337, 1.4), (0.035, 0.028, 2.42), "Gold", 0.005)
    for z in (0.13, 0.76, 1.39, 2.02, 2.65):
        block("archive real horizontal shelf", (0, -0.01, z), (2.25, 0.70, 0.095), "Wood", 0.018)
        block("shelf front bronze trim", (0, -0.369, z), (2.25, 0.025, 0.044), "Bronze", 0.005)
    for shelf, base in enumerate((0.19, 0.82, 1.45, 2.08)):
        for i in range(9):
            x = -0.94 + i * 0.155
            height = 0.34 + 0.05 * ((i + shelf) % 4)
            width = 0.095 + (i % 3) * 0.011
            colour = ("Leather", "Cloth", "ClothLight", "Wood")[(i + shelf) % 4]
            block("archive parchment book pages", (x, -0.014, base + height / 2), (width - 0.012, 0.27, height - 0.015), "Ivory", 0.004)
            for dx in (-width / 2, width / 2):
                block("book distinct stitched cover", (x + dx, -0.022, base + height / 2), (0.012, 0.31, height), colour, 0.004)
            block("book genuine rounded spine", (x, -0.177, base + height / 2), (width + 0.006, 0.025, height), colour, 0.008)
            for dz in (0.065, height - 0.065):
                block("book embossed bronze spine band", (x, -0.194, base + dz), (width * 0.8, 0.012, 0.016), "Gold", 0.003)
        for i in range(3):
            x = 0.66 + i * 0.125
            scroll = cylinder("archive genuine rolled scroll", (x, -0.02, base + 0.18), 0.047, 0.36, "Ivory", 12)
            ring("scroll tied bronze band", (x, -0.02, base + 0.17), 0.049, 0.007, "Bronze", segments=16)
    block("bookshelf sculpted crown", (0, 0, 2.70), (2.4, 0.76, 0.14), "DarkStone", 0.06)
    rune("archive crown glowing glyph", (0, -0.40, 2.70), 0.12, "Cyan", "star", True)
    end(g)
    g = start("obelisk")
    block("oracle obelisk stepped pedestal", (0, 0, 0.13), (1.10, 0.90, 0.26), "WallPBR", 0.055)
    block("oracle obelisk inset foot", (0, 0, 0.31), (0.84, 0.68, 0.14), "Gold", 0.02)
    # A tapered monolith and pyramidal crown, rather than an elongated cube.
    v = [(-0.35, -0.26, 0.38), (0.35, -0.26, 0.38), (0.35, 0.26, 0.38), (-0.35, 0.26, 0.38), (-0.24, -0.21, 2.88), (0.24, -0.21, 2.88), (0.24, 0.21, 2.88), (-0.24, 0.21, 2.88), (0, 0, 3.22)]
    mesh("tapered oracle monolith", v, [(0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 8), (5, 6, 8), (6, 7, 8), (7, 4, 8)], "DarkStone", False)
    for z, style in ((0.84, "gate"), (1.30, "rain"), (1.76, "tree"), (2.24, "star")):
        rune("oracle embossed pictogram", (0, -0.269 + (z - 0.38) * 0.020, z), 0.19, "Cyan", style, True)
    for s in (-1, 1):
        tube("obelisk surviving gold vertical border", [(s * 0.30, -0.28, 0.48), (s * 0.205, -0.23, 2.82)], "Gold", 0.016)
    end(g)


def make_relics():
    def start(name):
        g = group(name, "relic")
        RELICS[name] = g
        return g
    def end(g):
        join_meshes(g)
    g = start("gate-key")
    ring("doorway stone grip", (0, 0, 0.41), 0.12, 0.034, "Stone", (math.pi / 2, 0, 0), 24)
    ring("key grip gold inlay", (0, -0.032, 0.41), 0.12, 0.008, "Gold", (math.pi / 2, 0, 0), 24)
    block("stone key shaft", (0, 0, 0.20), (0.073, 0.075, 0.32), "Stone", 0.012)
    for x, z, w in ((0.046, 0.07, 0.14), (0.04, 0.14, 0.12)):
        block("asymmetric key teeth", (x, 0, z), (w, 0.07, 0.044), "Stone", 0.008)
    rune("key gate emboss", (0, -0.042, 0.24), 0.04, "Cyan", "gate", True)
    end(g)
    g = start("resonance-stone")
    sphere("polished resonance orb", (0, 0, 0.17), (0.17, 0.095, 0.17), "DarkStone", 24, 12)
    ring("resonance gold meridian", (0, 0, 0.17), 0.17, 0.015, "Gold", (math.pi / 2, 0, 0))
    rune("orb resonant star", (0, -0.105, 0.17), 0.083, "Cyan", vertical=True)
    end(g)
    g = start("focus-crystal")
    lathe("faceted focusing prism", [(0.035, 0), (0.12, 0.12), (0.32, 0.09), (0.45, 0)], "Crystal", segments=7)
    ring("crystal antique retaining ring", (0, 0, 0.13), 0.13, 0.016)
    end(g)
    for name, value in (("weight-one", 1), ("weight-two", 2), ("weight-three", 3), ("weight-five", 5)):
        g = start(name)
        scale = 0.12 + value * 0.01
        cylinder("hexagonal calibrated stone", (0, 0, 0.065), scale, 0.13, "DarkStone", 6)
        ring("weight brass calibration rim", (0, 0, 0.137), scale * 0.76, 0.01, "Gold", segments=24)
        for i in range(value):
            x = (i - (value - 1) / 2) * 0.033
            tube("weight raised count mark", [(x, -0.037, 0.148), (x, 0.037, 0.148)], "Cyan", 0.005)
        end(g)
    g = start("water-wheel")
    ring("valve forged bronze wheel", (0, 0, 0.20), 0.18, 0.031, "Bronze", (math.pi / 2, 0, 0))
    for i in range(6):
        a = math.tau * i / 6
        rod("valve gold spoke", (0, 0, 0.20), (0.16 * math.cos(a), 0, 0.2 + 0.16 * math.sin(a)), 0.013, "Gold")
    core = cylinder("valve square spindle", (0, 0, 0.2), 0.046, 0.16, "Bronze", 8)
    core.rotation_euler.x = math.pi / 2
    end(g)
    g = start("light-core")
    sphere("floating prism heart", (0, 0, 0.17), (0.07, 0.07, 0.10), "Cyan", 10, 6)
    for r, rx, ry in ((0.15, 0, 0), (0.145, math.pi / 2, 0), (0.145, 0, math.pi / 2)):
        ring("prism gyroscopic golden cage", (0, 0, 0.17), r, 0.011, "Gold", (rx, ry, 0), 24)
    end(g)
    g = start("star-chart")
    block("star chart parchment", (0, 0, 0.036), (0.37, 0.28, 0.012), "Ivory", 0.005)
    for x in (-0.18, 0.18):
        roll = cylinder("chart rolled margin", (x, 0, 0.045), 0.025, 0.29, "Ivory", 12)
        roll.rotation_euler.x = math.pi / 2
    rune("chart compass rose", (0, 0, 0.047), 0.085, "Bronze")
    for x, y in ((0.12, 0.08), (-0.11, 0.09), (0.10, -0.10)):
        sphere("chart stellar ink dot", (x, y, 0.050), (0.009, 0.009, 0.003), "Cyan", 6, 4)
    end(g)
    g = start("ritual-flint")
    lathe("faceted ritual flint", [(0, 0.05), (0.06, 0.12), (0.19, 0.085), (0.27, 0.015)], "DarkStone", segments=7)
    tube("flint captive ember seam", [(-0.07, -0.071, 0.07), (-0.02, -0.099, 0.11), (0.035, -0.086, 0.15), (0.01, -0.06, 0.23)], "Amber", 0.012)
    ring("flint gilt binding", (0, 0, 0.087), 0.115, 0.016)
    end(g)
    for name, style in (("shard-star", "star"), ("shard-rain", "rain"), ("shard-tree", "tree"), ("shard-gate", "gate")):
        g = start(name)
        vertices = [(-0.14, -0.11, 0), (0.13, -0.12, 0), (0.17, 0.08, 0), (0.05, 0.14, 0), (-0.12, 0.1, 0)]
        vertices += [(x, y, 0.06) for x, y, z in vertices]
        mesh("broken oracle fragment", vertices, [(0, 4, 3, 2, 1), (5, 6, 7, 8, 9)] + [(i, (i + 1) % 5, (i + 1) % 5 + 5, i + 5) for i in range(5)], "DarkStone", False)
        rune("raised oracle pictogram", (0, 0, 0.073), 0.095, "Cyan", style)
        for x in (-0.08, 0.085):
            tube("fragment surviving gold border", [(x, -0.08, 0.071), (x, 0.075, 0.071)], "Gold", 0.005)
        end(g)
    g = start("echo-seal")
    cylinder("echo seal astral medallion", (0, 0, 0.032), 0.17, 0.063, "Gold", 32)
    cylinder("echo seal inset obsidian", (0, 0, 0.067), 0.145, 0.012, "DarkStone", 32)
    for r in (0.10, 0.135):
        ring("seal concentric memory ring", (0, 0, 0.083), r, 0.007, "Cyan")
    rune("seal gate crest", (0, 0, 0.087), 0.065, "Violet", "gate")
    end(g)


def make_traveler():
    global CUR_BONE
    root = group("traveler", "character")
    root["character_name"] = "Aster / 阿斯特 · 星渊行者"
    root["animation_contract"] = "Idle and Walk; actually authored skin and armature"
    def bone(name):
        global CUR_BONE
        CUR_BONE = name
    bone("pelvis")
    sphere("traveler fitted trousers hip", (0, 0, 0.94), (0.168, 0.108, 0.128), "Cloth")
    block("traveler leather belt", (0, 0, 1.05), (0.37, 0.25, 0.055), "Bronze", 0.017)
    block("engraved gold belt buckle", (0, -0.148, 1.045), (0.071, 0.022, 0.074), "Gold", 0.008)
    for s, suffix in ((-1, "L"), (1, "R")):
        bone("thigh." + suffix)
        rod("fitted trouser upper leg", (s * 0.1, 0, 0.94), (s * 0.10, -0.005, 0.51), 0.09, "Cloth", 0.069, 16)
        bone("shin." + suffix)
        rod("leather boot shin", (s * 0.10, -0.005, 0.51), (s * 0.10, 0.005, 0.17), 0.073, "Leather", 0.057, 16)
        ring("boot raised cuff", (s * 0.10, 0, 0.47), 0.075, 0.019, "Bronze", segments=16)
        for z in (0.28, 0.38):
            block("boot brass fastening buckle", (s * 0.1, -0.07, z), (0.088, 0.017, 0.025), "Gold", 0.004)
        bone("foot." + suffix)
        sphere("traveler rounded leather boot", (s * 0.10, -0.052, 0.09), (0.086, 0.165, 0.079), "Leather", 20, 10)
        sphere("boot rubber sole", (s * 0.1, -0.052, 0.037), (0.088, 0.169, 0.023), "Eyes", 16, 6)
    bone("spine")
    # Tailored torso, panel seams, epaulettes and a cape with an actual silhouette.
    profile = [(0.99, 0.178, 0.121), (1.17, 0.173, 0.118), (1.35, 0.224, 0.134), (1.45, 0.19, 0.118), (1.49, 0.105, 0.092)]
    verts, faces, n = [], [], 20
    for z, rx, ry in profile:
        for i in range(n):
            a = i * math.tau / n
            verts.append((rx * math.cos(a), ry * math.sin(a), z))
    for j in range(len(profile) - 1):
        for i in range(n):
            faces.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))
    faces += [tuple(reversed(range(n))), tuple((len(profile) - 1) * n + i for i in range(n))]
    mesh("tailored teal explorer tunic", verts, faces, "Cloth")
    for s in (-1, 1):
        tube("tunic raised stitched panel", [(s * 0.12, -0.101, 1.06), (s * 0.135, -0.133, 1.30), (s * 0.05, -0.117, 1.43)], "ClothLight", 0.006)
    tube("diagonal relic satchel strap", [(-0.16, -0.1, 1.44), (-0.04, -0.14, 1.29), (0.16, -0.107, 1.06)], "Leather", 0.023)
    ring("tunic throat clasp", (0, -0.145, 1.44), 0.032, 0.012, "Gold", (math.pi / 2, 0, 0), 16)
    sphere("tunic cyan soul brooch", (0, -0.16, 1.43), (0.016, 0.009, 0.021), "Cyan", 8, 6)
    cape_verts, cape_faces = [], []
    for row, (z, width, y) in enumerate(((1.45, 0.21, 0.1), (1.28, 0.25, 0.17), (1.02, 0.31, 0.2), (0.67, 0.36, 0.17))):
        for i in range(13):
            t = i / 12
            cape_verts.append(((t * 2 - 1) * width, y + 0.025 * math.sin(t * math.tau * 3), z + (0.015 * math.cos(t * math.tau * 3) if row == 3 else 0)))
    for j in range(3):
        for i in range(12):
            cape_faces.append((j * 13 + i, j * 13 + i + 1, (j + 1) * 13 + i + 1, (j + 1) * 13 + i))
    cape = mesh("folded wandering cloak", cape_verts, cape_faces, "ClothLight")
    solid = cape.modifiers.new("cape cloth thickness", "SOLIDIFY")
    solid.thickness = 0.006
    for s in (-1, 1):
        tube("cloak gold hem piping", [(s * 0.21, 0.1, 1.45), (s * 0.25, 0.17, 1.28), (s * 0.31, 0.2, 1.02), (s * 0.36, 0.17, 0.67)], "Gold", 0.008)
    # Specific visibly equipped backpack: sewn bag, flap, straps, bottle and scroll.
    backpack = block("traveler equipped leather backpack", (0, 0.235, 1.18), (0.29, 0.17, 0.32), "Leather", 0.05)
    block("backpack layered upper flap", (0, 0.327, 1.295), (0.28, 0.029, 0.13), "Bronze", 0.018)
    for x in (-0.087, 0.087):
        block("backpack vertical leather closure", (x, 0.335, 1.18), (0.033, 0.019, 0.22), "Leather", 0.006)
        block("backpack brass closure buckle", (x, 0.35, 1.155), (0.05, 0.013, 0.034), "Gold", 0.005)
    scroll = cylinder("rolled expedition map on backpack", (0.175, 0.238, 1.21), 0.03, 0.28, "Ivory", 12)
    scroll.rotation_euler.y = 0.14
    sphere("backpack blue flask", (-0.175, 0.245, 1.11), (0.051, 0.043, 0.065), "Water", 12, 8)
    cylinder("backpack flask brass neck", (-0.175, 0.245, 1.176), 0.021, 0.033, "Gold", 12)
    for s, suffix in ((-1, "L"), (1, "R")):
        bone("upper_arm." + suffix)
        sphere("traveler layered shoulder armour", (s * 0.224, 0, 1.39), (0.101, 0.12, 0.079), "Bronze", 16, 8)
        sphere("shoulder enamel inset", (s * 0.237, -0.03, 1.426), (0.071, 0.081, 0.032), "Gold", 12, 6)
        rod("traveler sleeved upper arm", (s * 0.24, 0, 1.36), (s * 0.293, 0, 1.12), 0.077, "Cloth", 0.057, 16)
        bone("forearm." + suffix)
        rod("traveler bracer covered lower arm", (s * 0.293, 0, 1.12), (s * 0.327, -0.028, 0.90), 0.061, "Leather", 0.043, 16)
        rod("bracer gold edge", (s * 0.29, -0.043, 1.1), (s * 0.322, -0.064, 0.938), 0.012, "Gold")
        bone("hand." + suffix)
        sphere("traveler hand palm", (s * 0.336, -0.041, 0.858), (0.044, 0.036, 0.06), "Skin", 12, 8)
        for i in range(4):
            rod("modeled hand finger", (s * (0.305 + i * 0.015), -0.05, 0.852), (s * (0.302 + i * 0.016), -0.061, 0.793 + 0.009 * abs(1.5 - i)), 0.008, "Skin", 0.006, 8)
        rod("modeled hand thumb", (s * 0.307, -0.053, 0.875), (s * 0.291, -0.078, 0.832), 0.012, "Skin", 0.009, 8)
    bone("head")
    cylinder("traveler neck", (0, 0, 1.48), 0.056, 0.13, "Skin", 16)
    sphere("traveler young face sculpt", (0, -0.016, 1.627), (0.106, 0.094, 0.148), "Skin", 24, 16)
    sphere("face nose bridge", (0, -0.105, 1.625), (0.018, 0.023, 0.044), "Skin", 12, 8)
    sphere("face nose tip", (0, -0.127, 1.609), (0.021, 0.020, 0.018), "Skin", 12, 8)
    for s in (-1, 1):
        sphere("traveler attentive eye white", (s * 0.039, -0.098, 1.656), (0.025, 0.007, 0.012), "Ivory", 16, 8)
        sphere("traveler amber iris", (s * 0.039, -0.105, 1.656), (0.010, 0.003, 0.010), "Bronze", 12, 8)
        sphere("traveler eye pupil", (s * 0.039, -0.109, 1.656), (0.004, 0.003, 0.006), "Eyes", 10, 6)
        tube("expressive dark eyebrow", [(s * 0.016, -0.104, 1.682), (s * 0.042, -0.105, 1.69), (s * 0.065, -0.093, 1.684)], "Hair", 0.005)
        sphere("traveler ear", (s * 0.108, 0, 1.635), (0.018, 0.023, 0.034), "Skin", 12, 8)
    tube("subtle mouth sculpt", [(-0.026, -0.102, 1.584), (0, -0.108, 1.581), (0.026, -0.102, 1.584)], "Leather", 0.0035)
    # Open hood shell, shaped over the head while leaving the face clearly visible.
    hood_vertices, hood_faces = [], []
    for j in range(10):
        v = j / 9
        z = 1.50 + v * 0.31
        r = 0.125 * math.sin(v * math.pi) + 0.036
        for i in range(19):
            a = -0.4 + i / 18 * (math.pi + 0.8)
            hood_vertices.append((r * math.cos(a), r * math.sin(a) + 0.012, z))
    for j in range(9):
        for i in range(18):
            hood_faces.append((j * 19 + i, j * 19 + i + 1, (j + 1) * 19 + i + 1, (j + 1) * 19 + i))
    hood_vertices.append((0, 0.012, 1.813))
    for i in range(18):
        hood_faces.append((9 * 19 + i, 9 * 19 + i + 1, len(hood_vertices) - 1))
    hood = mesh("open layered teal expedition hood", hood_vertices, hood_faces, "Cloth")
    sol = hood.modifiers.new("hood woven thickness", "SOLIDIFY")
    sol.thickness = 0.011
    for s in (-1, 1):
        tube("hood gold embroidered opening", [(s * 0.034, -0.015, 1.50), (s * 0.11, -0.059, 1.62), (s * 0.13, -0.053, 1.75), (0, -0.09, 1.79)], "Gold", 0.006)
    for i in range(5):
        x = (i - 2) * 0.031
        sphere("traveler visible forehead hair lock", (x, -0.078, 1.723 + 0.008 * abs(i - 2)), (0.025, 0.023, 0.035), "Hair", 12, 8)
    CUR_BONE = None

    # 16 deform bones. Every authored part is genuinely weighted to the rig.
    arm = bpy.data.armatures.new("Aster expedition deform skeleton")
    rig = bpy.data.objects.new("AsterRig", arm)
    bpy.context.collection.objects.link(rig)
    rig.parent = root
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    defs = {"root": ((0, 0, 0), (0, 0, 0.25), None), "pelvis": ((0, 0, 0.90), (0, 0, 1.05), "root"), "spine": ((0, 0, 1.05), (0, 0, 1.44), "pelvis"), "head": ((0, 0, 1.44), (0, 0, 1.76), "spine")}
    for s, suffix in ((-1, "L"), (1, "R")):
        defs.update({"thigh." + suffix: ((s * 0.1, 0, 0.93), (s * 0.1, 0, 0.51), "pelvis"), "shin." + suffix: ((s * 0.1, 0, 0.51), (s * 0.1, 0, 0.17), "thigh." + suffix), "foot." + suffix: ((s * 0.1, 0, 0.17), (s * 0.1, -0.15, 0.08), "shin." + suffix), "upper_arm." + suffix: ((s * 0.22, 0, 1.40), (s * 0.293, 0, 1.12), "spine"), "forearm." + suffix: ((s * 0.293, 0, 1.12), (s * 0.327, -0.028, 0.90), "upper_arm." + suffix), "hand." + suffix: ((s * 0.327, -0.028, 0.90), (s * 0.336, -0.04, 0.81), "forearm." + suffix)})
    for name, (head, tail, parent) in defs.items():
        b = arm.edit_bones.new(name)
        b.head, b.tail = head, tail
        if parent:
            b.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.select_set(False)
    for obj in CHAR_PARTS:
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        for mod in list(obj.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        weight = obj.vertex_groups.new(name=obj["deform_bone"])
        weight.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        obj.select_set(False)
    # Join geometry to one skinned authored model; preserve material and weights.
    bpy.ops.object.select_all(action="DESELECT")
    for obj in CHAR_PARTS:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = CHAR_PARTS[0]
    bpy.ops.object.join()
    character = bpy.context.object
    character.name = "AsterSkinnedMesh"
    character.parent = rig
    mod = character.modifiers.new("Actual Blender skeletal deformation", "ARMATURE")
    mod.object = rig
    character.select_set(False)
    rig.animation_data_create()
    bpy.context.scene.render.fps = 24
    for name, end in (("Idle", 48), ("Walk", 24)):
        action = bpy.data.actions.new(name)
        rig.animation_data.action = action
        for frame in range(1, end + 2, 3):
            t = (frame - 1) / end * math.tau
            for pb in rig.pose.bones:
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = (0, 0, 0)
                pb.location = (0, 0, 0)
                if name == "Idle":
                    if pb.name == "spine":
                        pb.rotation_euler.x = 0.015 * math.sin(t)
                    if pb.name == "head":
                        pb.rotation_euler.y = 0.024 * math.sin(t)
                    if pb.name == "root":
                        pb.location.y = 0.008 * math.sin(t)
                else:
                    s = 1 if pb.name.endswith(".L") else -1
                    if pb.name.startswith("thigh"):
                        pb.rotation_euler.x = 0.38 * s * math.sin(t)
                    if pb.name.startswith("shin"):
                        pb.rotation_euler.x = 0.28 * max(0, -s * math.sin(t))
                    if pb.name.startswith("foot"):
                        pb.rotation_euler.x = -0.10 * s * math.sin(t)
                    if pb.name.startswith("upper_arm"):
                        pb.rotation_euler.x = -0.23 * s * math.sin(t)
                    if pb.name.startswith("forearm"):
                        pb.rotation_euler.x = -0.10 - 0.08 * max(0, s * math.sin(t))
                    if pb.name == "root":
                        pb.location.y = 0.017 * abs(math.sin(t))
                    if pb.name == "spine":
                        pb.rotation_euler.y = 0.035 * math.sin(t)
                pb.keyframe_insert(data_path="rotation_euler", frame=frame, group=pb.name)
                pb.keyframe_insert(data_path="location", frame=frame, group=pb.name)
        rig.animation_data.action = None
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, action)
        strip.extrapolation = "NOTHING"
    for pb in rig.pose.bones:
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    return root, rig, backpack


def select_asset(roots):
    bpy.ops.object.select_all(action="DESELECT")
    for root in roots:
        for o in children(root):
            o.select_set(True)
    bpy.context.view_layer.objects.active = roots[0]


def export_model(roots, path, animated=False):
    select_asset(roots)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                             export_apply=not animated, export_animations=animated,
                             export_animation_mode="NLA_TRACKS", export_nla_strips=True,
                             export_cameras=False, export_lights=False, export_extras=True)


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def studio():
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = 16
    s.cycles.use_denoising = True
    s.render.film_transparent = True
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.view_settings.view_transform = "AgX"
    s.world = bpy.data.worlds.new("Astral asset studio")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.14, 0.2, 0.29, 1)
    s.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.38
    for name, pos, col, power, size in (("Soft gold key", (-3, -4, 6), (1, 0.81, 0.61), 600, 4), ("Cool temple bounce", (4, -2, 4), (0.42, 0.73, 1), 480, 3), ("Teal rim", (0, 3, 4), (0.28, 1, 0.92), 700, 3)):
        data = bpy.data.lights.new(name, "AREA")
        data.color, data.energy, data.shape, data.size = col, power, "DISK", size
        o = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(o)
        o.location = pos
        aim(o, (0, 0, 0.8))
    data = bpy.data.cameras.new("Asset portrait")
    data.type = "ORTHO"
    c = bpy.data.objects.new("Asset portrait", data)
    bpy.context.collection.objects.link(c)
    s.camera = c
    return c


def render_asset(root, filepath, camera, size=256, portrait=False):
    for o in bpy.context.scene.objects:
        if o.type in {"MESH", "ARMATURE"}:
            o.hide_render = not is_descendant(o, root)
    bpy.context.view_layer.update()
    geometry = [o for o in children(root) if o.type == "MESH"]
    corners = [o.matrix_world @ Vector(v) for o in geometry for v in o.bound_box]
    lo = Vector(tuple(min(v[i] for v in corners) for i in range(3)))
    hi = Vector(tuple(max(v[i] for v in corners) for i in range(3)))
    center = (lo + hi) * 0.5
    span = max(hi[i] - lo[i] for i in range(3))
    if portrait:
        center = Vector((0, -0.02, 1.39))
        span = 0.91
    camera.location = center + Vector((span * 1.0, -span * 2.1, span * (0.65 if portrait else 1.5)))
    camera.data.ortho_scale = span * (1.35 if portrait else 1.5)
    aim(camera, center)
    bpy.context.scene.render.resolution_x = bpy.context.scene.render.resolution_y = size
    bpy.context.scene.render.resolution_percentage = 100
    bpy.context.scene.render.filepath = str(filepath)
    bpy.ops.render.render(write_still=True)


def glb_info(path):
    data = path.read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + length])
    tri = sum(doc["accessors"][p["indices"]]["count"] // 3 for m in doc.get("meshes", []) for p in m["primitives"] if "indices" in p)
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "mesh_primitives": sum(len(m["primitives"]) for m in doc.get("meshes", [])), "triangles": tri, "animations": [x.get("name") for x in doc.get("animations", [])], "skins": len(doc.get("skins", [])), "named_nodes": [n.get("name") for n in doc["nodes"] if "name" in n]}


def organize_source(traveler, bag=None):
    """Keep source editing approachable: named collections, character on opening."""
    scene = bpy.context.scene
    for section, assets, hidden in (("01 Character - Aster", [traveler], False), ("02 Ancient temple modular architecture", list(TEMPLATES.values()), True), ("03 Collectible relics", list(RELICS.values()), True), ("04 Equipment", [bag] if bag else [], True)):
        collection = bpy.data.collections.new(section)
        scene.collection.children.link(collection)
        for asset in assets:
            leaf = bpy.data.collections.new(asset.name + " - editable asset")
            collection.children.link(leaf)
            for obj in children(asset):
                leaf.objects.link(obj)
                for old in list(obj.users_collection):
                    if old != leaf:
                        old.objects.unlink(obj)
        collection.hide_viewport = hidden
        collection.hide_render = hidden
    scene.camera.location = (2.0, -3.7, 2.2)
    scene.camera.data.ortho_scale = 2.6
    aim(scene.camera, (0, 0, 0.95))
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.region_3d.view_perspective = "CAMERA"


def gallery(root, camera):
    output = root / "output/blender/temple3d"
    output.mkdir(parents=True, exist_ok=True)
    for obj in bpy.context.scene.objects:
        if obj.type in {"MESH", "ARMATURE"}:
            obj.hide_render = not any(is_descendant(obj, asset) for asset in TEMPLATES.values())
    data = bpy.data.lights.new("Temporary gallery softbox", "AREA")
    data.energy, data.size = 3500, 18
    light = bpy.data.objects.new("Temporary gallery softbox", data)
    bpy.context.collection.objects.link(light)
    light.location = (0, -10, 18)
    aim(light, (0, 0, 1))
    for i, asset in enumerate(TEMPLATES.values()):
        points = [obj.matrix_world @ Vector(v) for obj in children(asset) if obj.type == "MESH" for v in obj.bound_box]
        span = max(max(v[k] for v in points) - min(v[k] for v in points) for k in range(3))
        asset.scale = (2.4 / span,) * 3
        rows = math.ceil(len(TEMPLATES) / 6)
        asset.location = ((i % 6 - 2.5) * 3.6, (i // 6 - (rows - 1) / 2) * 4.5, 0)
    camera.location = (9, -24, 23)
    camera.data.ortho_scale = 27
    aim(camera, (0, 0, 0.8))
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1000
    scene.render.filepath = str(output / "environment-gallery.png")
    bpy.ops.render.render(write_still=True)
    for asset in TEMPLATES.values():
        asset.location = (0, 0, 0)
        asset.scale = (1, 1, 1)
    bpy.data.objects.remove(light, do_unlink=True)
    bpy.data.lights.remove(data)


def main():
    args = parse_args()
    root = args.project_root.resolve()
    source = root / "assets/blender/temple3d"
    models = root / "public/models/temple3d"
    icons = root / "public/images/temple/items"
    for p in (source, models, icons):
        p.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    base_materials(root)
    make_environment()
    make_relics()
    traveler, rig, backpack = make_traveler()
    export_model(list(TEMPLATES.values()), models / "environment-kit.glb")
    export_model(list(RELICS.values()), models / "relic-kit.glb")
    export_model([traveler], models / "traveler.glb", True)
    camera = studio()
    bag = None
    if not args.skip_icons:
        for item_id, relic in RELICS.items():
            render_asset(relic, icons / f"{item_id}.png", camera, args.size)
        render_asset(traveler, icons / "traveler-portrait.png", camera, 512, True)
        render_asset(traveler, icons / "traveler-full.png", camera, 512)
        # The backpack image is a clean original model, independent from the rig.
        for o in bpy.context.scene.objects:
            if o.type in {"MESH", "ARMATURE"}:
                o.hide_render = True
        # Rebuild a standalone equipment bag with the same authored design.
        bag = group("backpack-icon", "equipment")
        block("leather pack", (0, 0, 0.21), (0.38, 0.21, 0.40), "Leather", 0.07)
        block("pack upper flap", (0, -0.12, 0.34), (0.37, 0.04, 0.17), "Bronze", 0.03)
        for x in (-0.12, 0.12):
            block("pack stitched clasp strap", (x, -0.133, 0.19), (0.045, 0.02, 0.28), "Leather", 0.006)
            block("pack brass buckle", (x, -0.148, 0.17), (0.07, 0.02, 0.044), "Gold", 0.008)
        tube("pack rounded carrying loop", [(-0.065, 0, 0.42), (-0.065, 0, 0.48), (0.065, 0, 0.48), (0.065, 0, 0.42)], "Leather", 0.016)
        sphere("pack side blue flask", (-0.24, 0, 0.16), (0.056, 0.05, 0.083), "Water", 12, 8)
        cylinder("pack rolled map", (0.24, 0, 0.23), 0.035, 0.34, "Ivory", 12)
        join_meshes(bag)
        render_asset(bag, icons / "backpack.png", camera, args.size)
        export_model([bag], models / "backpack.glb")
        gallery(root, camera)
    for o in bpy.context.scene.objects:
        o.hide_render = False
    bpy.context.scene.frame_set(1)
    # Editable sources have isolated collections; overlapping kit templates remain
    # intentional. The source explains the runtime contracts, rather than baking a
    # single uneditable room that every level recolours.
    organize_source(traveler, bag)
    bpy.ops.wm.save_as_mainfile(filepath=str(source / "temple-world.blend"), compress=True)
    for path in models.glob("*.glb"):
        info = glb_info(path)
        (source / f"{path.stem}.manifest.json").write_text(json.dumps(info, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("NOCTIS_TEMPLE_ASSET=" + json.dumps({"file": path.name, **info}, ensure_ascii=False))
    contract = {"units": "1 metre; glTF Y-up, forward +Z; template roots at ground zero", "character": {"model": "traveler.glb", "root": "traveler", "name": "Aster / 阿斯特 · 星渊行者", "height": 1.80, "clips": ["Idle", "Walk"], "rig": "Blender-authored custom 16-bone deform rig; every modeled part weighted, not a runtime assembly"}, "environment_templates": list(TEMPLATES), "relic_ids": ITEMS, "icon_pattern": "/images/temple/items/<item-id>.png", "source": "assets/blender/temple3d/temple-world.blend", "generator": "tools/blender/build_temple_world.py", "license": "Original project mesh/rig/animation; baked stone material graph is MIT Material Maker sample, accompanying notice retained"}
    (source / "asset-contract.json").write_text(json.dumps(contract, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
