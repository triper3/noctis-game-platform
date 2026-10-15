"""Copy verified engine captures; crop/encode the cover, never fabricate art."""
from pathlib import Path
import hashlib
import json
import shutil
from PIL import Image

platform = Path(__file__).resolve().parents[2]
native = Path("E:/GodotProjects/FrontierEra")
target = platform / "public/images/frontier"
target.mkdir(parents=True, exist_ok=True)
sources = {
    "settlement.png": "output/upgrade02/release-upgrade02-final/upgrade02-house-stage-4.png",
    "construction.png": "output/upgrade02/release-upgrade02-final/upgrade02-farm-stage-3.png",
    "creator.png": "output/upgrade02/creator-gui-final2/01-creator-map.png",
    "management.png": "output/upgrade02/release-upgrade02-final/upgrade02-05-management.png",
}
records = []
for filename, relative in sources.items():
    source = native / relative
    with Image.open(source) as image:
        image.verify()
    shutil.copyfile(source, target / filename)
    records.append({"file": filename, "source_project": "FrontierEra", "source": relative,
                    "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                    "sha256": hashlib.sha256((target / filename).read_bytes()).hexdigest(),
                    "changes": "none; original engine PNG"})
with Image.open(target / "settlement.png") as image:
    crop = (410, 72, 1510, 733)
    image.crop(crop).convert("RGB").save(target / "settlement-cover.webp", quality=90, method=6)
records.append({"file": "settlement-cover.webp", "source": "settlement.png", "crop": crop,
                "sha256": hashlib.sha256((target / "settlement-cover.webp").read_bytes()).hexdigest(),
                "changes": "rectangular crop excluding HUD; WebP encoding only, no repaint/color replacement"})
(target / "capture-sources.json").write_text(json.dumps({"schema": 1, "captures": records}, indent=2) + "\n", encoding="utf-8")
print(json.dumps(records, ensure_ascii=False))
