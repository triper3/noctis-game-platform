"""Reimport the real new architectural GLB; validate bounds, maps and contract."""
import hashlib
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT=Path(__file__).resolve().parents[2]
ASSETS=["cinematic_column","cinematic_gate","cinematic_door_left","cinematic_door_right",
        "cinematic_wall","cinematic_window","cinematic_arch","cinematic_floor","cinematic_medallion",
        "cinematic_banner","ivy_cluster","fern_cluster","balustrade","cornice","cinematic_rubble",
        "cinematic_astrolabe","cinematic_obelisk","cinematic_water_window"]


def bounds(root):
    pts=[obj.matrix_world @ Vector(p) for obj in root.children_recursive if obj.type=="MESH" for p in obj.bound_box]
    return {"min":[min(p[i] for p in pts) for i in range(3)],"max":[max(p[i] for p in pts) for i in range(3)]}


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path=ROOT/"public/models/temple-cinematic/environment-kit.glb"
    raw=path.read_bytes();length=struct.unpack_from("<I",raw,12)[0];doc=json.loads(raw[20:20+length])
    report={"blender_version":bpy.app.version_string,"sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw),"checks":[]}
    def check(name,result):
        report["checks"].append({"name":name,"passed":bool(result)})
        if not result:raise AssertionError(name)
    check("Budget: self-contained GLB <=8 MiB",len(raw)<=8*1024*1024)
    check("No external texture/buffer dependencies",all(not x.get("uri") for x in doc.get("images",[])+doc.get("buffers",[])))
    check("Three real embedded limestone images",len(doc.get("images",[]))==3)
    for name,expected in [("ivy_cluster",321),("fern_cluster",360)]:
        root_node=next(n for n in doc["nodes"] if n.get("name")==name)
        leaf_triangles=0
        for child in root_node.get("children",[]):
            node=doc["nodes"][child]
            if "mesh" not in node:continue
            for primitive in doc["meshes"][node["mesh"]]["primitives"]:
                if doc["materials"][primitive["material"]].get("name","").startswith("Cinematic Leaf"):
                    leaf_triangles+=doc["accessors"][primitive["indices"]]["count"]//3
        check("Original shaped foliage coverage: "+name,leaf_triangles==expected*16)
    check("Original editable Blender source",(ROOT/"assets/blender/temple-cinematic/temple-cinematic.blend").is_file())
    check("Existing 0.4.0 environment remains",(ROOT/"public/models/temple3d/environment-kit.glb").is_file())
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    data={}
    for name in ASSETS:
        obj=bpy.data.objects.get(name)
        check("Reimport named root: "+name,obj is not None and obj.type=="EMPTY")
        data[name]=bounds(obj)
        check("Finite actual geometry: "+name,all(math.isfinite(x) for mesh in obj.children_recursive if mesh.type=="MESH" for v in mesh.data.vertices for x in v.co))
    col=data["cinematic_column"]
    # Crown acanthus intentionally extends overhead; only the actual player-
    # height shaft and ground plinth should match a walking collision footprint.
    ground=[obj.matrix_world @ v.co for obj in bpy.data.objects["cinematic_column"].children_recursive if obj.type=="MESH" for v in obj.data.vertices if (obj.matrix_world @ v.co).z<2.1]
    check("Column ground footprint matches 1.1m collision",max(v.x for v in ground)-min(v.x for v in ground)<=1.1001 and max(v.y for v in ground)-min(v.y for v in ground)<=1.1001)
    check("Column ground origin and 7.5m crown",abs(col["min"][2])<.01 and 7.45<col["max"][2]<7.55)
    check("Floor top precisely walk-ground 0",abs(data["cinematic_floor"]["max"][2])<.006)
    check("Arch overhead only, no extra blocking legs",data["cinematic_arch"]["min"][2]>5.95)
    water_window=bpy.data.objects["cinematic_water_window"]
    # The wide sill has vertices only at its outer ends, so test its actual
    # central surface with a real geometry ray rather than a vertex filter.
    sill_hits=[]
    for obj in water_window.children_recursive:
        if obj.type!="MESH":continue
        vertices=[obj.matrix_world @ v.co for v in obj.data.vertices]
        tree=BVHTree.FromPolygons(vertices,[tuple(p.vertices) for p in obj.data.polygons])
        hit=tree.ray_cast(Vector((0,0,1.4)),Vector((0,0,-1)),2)[0]
        if hit is not None:sill_hits.append(hit.z)
    check("Water window actual central sill <=0.85m",sill_hits and abs(max(sill_hits)-.85)<.001)
    check("Water window retains original 7.6m upper profile",abs(data["cinematic_water_window"]["max"][2]-data["cinematic_window"]["max"][2])<.001)
    check("Independent left leaf entirely left of seam",data["cinematic_door_left"]["max"][0]<.07)
    check("Independent right leaf entirely right of seam",data["cinematic_door_right"]["min"][0]>-.07)
    check("Door 1.8m opening clears centre route",data["cinematic_door_left"]["max"][0]-1.8<-.9 and data["cinematic_door_right"]["min"][0]+1.8>.9)
    tris=sum(len(obj.data.loop_triangles) for obj in bpy.data.objects if obj.type=="MESH")
    for obj in bpy.data.objects:
        if obj.type=="MESH":obj.data.calc_loop_triangles()
    tris=sum(len(obj.data.loop_triangles) for obj in bpy.data.objects if obj.type=="MESH")
    check("Actual reimport triangle budget <=125000",0<tris<=125000)
    image_checks=[]
    for role,size in [("albedo",1024),("normal",512),("roughness",512)]:
        img=bpy.data.images.load(str(ROOT/("public/textures/temple-cinematic/limestone-"+role+".png")))
        check("Real image dimensions "+role,tuple(img.size)==(size,size))
        image_checks.append({"role":role,"size":list(img.size),"bytes":Path(bpy.path.abspath(img.filepath)).stat().st_size})
    report.update({"passed":True,"triangles":tris,"roots":data,"images":image_checks})
    target=ROOT/"output/blender/temple-cinematic/validation.json";target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    print("CINEMATIC_VALIDATED "+json.dumps({"passed":True,"checks":len(report["checks"]),"bytes":len(raw),"triangles":tris,"templates":len(data)}))


if __name__=="__main__":main()
