"""Bridge real Material Maker PBR exports to browser-readable PNG maps."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import bpy

parser = argparse.ArgumentParser()
parser.add_argument("--manifest", type=Path, required=True)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
source = args.manifest.resolve(strict=True)
folder = source.parent
raw = json.loads(source.read_text(encoding="utf-8-sig"))
maps = raw.get("maps", raw)
assert isinstance(maps, dict) and maps.get("albedo"), "Material export needs a real albedo map"
output = {}
conversion = []
scene = bpy.context.scene
scene.view_settings.view_transform = "Raw"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "16"
for role in ("albedo", "normal", "roughness", "metallic", "ao", "height"):
    name = maps.get(role)
    if not name:
        continue
    original = (folder / name).resolve(strict=True)
    assert original.is_relative_to(folder), "Map must remain inside its export folder"
    if original.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}:
        output[role] = original.relative_to(folder).as_posix()
        continue
    assert original.suffix.lower() == ".exr", "Unsupported exported map type"
    generated = folder / f"web-{role}.png"
    receipt = folder / f"web-{role}.source.json"
    source_hash = hashlib.sha256(original.read_bytes()).hexdigest()
    if generated.exists():
        assert receipt.is_file(), "Existing output is not a generated conversion; choose another export folder"
        previous = json.loads(receipt.read_text(encoding="utf-8"))
        assert previous["source_sha256"] == source_hash, "Source changed; use a new export folder to preserve prior output"
        assert previous["output_sha256"] == hashlib.sha256(generated.read_bytes()).hexdigest(), "Converted image was edited; preserve it"
    else:
        image = bpy.data.images.load(str(original), check_existing=False)
        image.colorspace_settings.name = "Non-Color"
        image.save_render(str(generated), scene=scene)
        assert generated.stat().st_size > 100
        receipt.write_text(json.dumps({
            "source": original.name, "source_sha256": source_hash,
            "output_sha256": hashlib.sha256(generated.read_bytes()).hexdigest(),
            "transform": "Raw", "output": "16-bit RGBA PNG",
        }, indent=2), encoding="utf-8")
    output[role] = generated.name
    conversion.append({"role": role, "source": original.name, "png": generated.name})
destination = folder / "maps.json"
if destination.exists():
    assert json.loads(destination.read_text(encoding="utf-8-sig")) == output, "Existing maps.json differs; choose a new export folder to preserve it"
else:
    destination.write_text(json.dumps(output, indent=2), encoding="utf-8")
print("NOCTIS_PBR_BRIDGE=" + json.dumps({"maps": output, "conversions": conversion, "result": "passed"}))
