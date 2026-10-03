"""Validate the exported game mesh by importing its actual GLB in Blender."""
import json
import sys
from pathlib import Path

import bpy

root = Path(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else Path(__file__).resolve().parents[2]
model = root / "public/models/temple/stone-key.glb"
icon = root / "public/images/temple/stone-key.png"
source = root / "assets/blender/temple-stone-key.blend"
assert model.is_file() and icon.is_file() and source.is_file(), "Missing generated asset"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(model))
objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
assert len(objects) >= 8, "Model must contain the carved key and gold details"
assert all(obj.data.vertices for obj in objects), "Empty mesh found"
assert not any(obj.type in {"CAMERA", "LIGHT"} for obj in bpy.context.scene.objects)
assert all(obj.get("asset_id") == "gate-key" for obj in objects), "Stable item ID missing"
image = bpy.data.images.load(str(icon), check_existing=False)
assert tuple(image.size) == (512, 512) and image.channels == 4, "Expected RGBA icon"
pixels = image.pixels[:]
alphas = pixels[3::4]
assert min(alphas) < 0.01 and max(alphas) > 0.99, "Transparent background or opaque item missing"
report = {
    "blender": bpy.app.version_string, "meshes": len(objects),
    "vertices": sum(len(obj.data.vertices) for obj in objects),
    "triangles": sum(len(obj.data.polygons) for obj in objects),
    "materials": len(bpy.data.materials), "icon": [*image.size, image.channels],
    "bytes": {"blend": source.stat().st_size, "glb": model.stat().st_size, "png": icon.stat().st_size},
    "result": "passed",
}
print("NOCTIS_BLENDER_VALIDATION=" + json.dumps(report))
