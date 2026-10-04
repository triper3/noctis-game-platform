"""Original detailed architectural kit for NOCTIS first-person temple.

Blender is the authoring/export runtime. Geometry, leaf veins, celestial inlay,
cloth folds and tileable limestone maps are reproducible, seeded originals.
Writes only the new temple-cinematic asset namespace. glTF metres/Y-up/+Z front.
"""
import argparse
import hashlib
import json
import math
import random
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
RNG = random.Random(471903)
MATS = []
NAMES = {}
ASSETS = {}
G = None
FINE_LEAF_VEINS = False


class Geometry:
    def __init__(self, name):
        self.name, self.vertices, self.faces, self.indices = name, [], [], []

    def add(self, vertices, faces, mat):
        start = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(start + i for i in face) for face in faces)
        self.indices.extend([NAMES[mat]] * len(faces))

    def finish(self):
        data = bpy.data.meshes.new(self.name + "_carved_geometry")
        data.from_pydata(self.vertices, [], self.faces)
        data.update()
        for mat in MATS:
            data.materials.append(mat)
        for face, mat in zip(data.polygons, self.indices):
            face.material_index = mat
            face.use_smooth = mat in (NAMES["Gold"], NAMES["Bronze"], NAMES["Stem"])
        uv = data.uv_layers.new(name="Architectural metres")
        # Tileable planar projection per face. This preserves detail density on
        # tall columns and deep cornices rather than stretching one giant map.
        for face in data.polygons:
            n = face.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            a, b = ((1, 2), (0, 2), (0, 1))[ax]
            for li in face.loop_indices:
                p = data.vertices[data.loops[li].vertex_index].co
                uv.data[li].uv = (p[a] / 2.5, p[b] / 2.5)
        root = bpy.data.objects.new(self.name, None)
        bpy.context.scene.collection.objects.link(root)
        obj = bpy.data.objects.new(self.name + "_mesh", data)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = root
        root["asset_id"] = self.name
        root["units"] = "metres, glTF Y-up, +Z front, floor Y=0"
        ASSETS[self.name] = root
        return root


def begin(name):
    global G
    G = Geometry(name)


def box(pos, size, mat="Stone", bevel=0.025):
    x, y, z = pos
    w, d, h = [v * .5 for v in size]
    c = min(bevel, w * .18, d * .18)
    # Chamfered horizontal silhouette and beveled top/bottom lip.
    outline = [(-w+c, -d), (w-c, -d), (w, -d+c), (w, d-c),
               (w-c, d), (-w+c, d), (-w, d-c), (-w, -d+c)]
    zs = [-h, -h+min(c,h*.2), h-min(c,h*.2), h]
    verts = []
    for k, zz in enumerate(zs):
        inset = c*.45 if k in (0,3) else 0
        for xx, yy in outline:
            verts.append((x+xx-math.copysign(inset,xx), y+yy-math.copysign(inset,yy), z+zz))
    faces = [tuple(range(7,-1,-1)), tuple(range(24,32))]
    for k in range(3):
        for i in range(8):
            j=(i+1)%8
            faces.append((k*8+i,k*8+j,(k+1)*8+j,(k+1)*8+i))
    G.add(verts, faces, mat)


def cylinder(pos, radius, height, mat="Stone", radius2=None, segments=40, flutes=0):
    radius2 = radius if radius2 is None else radius2
    verts, faces = [], []
    for k in range(5):
        t=k/4
        rr=radius*(1-t)+radius2*t
        if k in (0,4): rr*=.975
        for i in range(segments):
            a=i*math.tau/segments
            r=rr*(1-.045*(1+math.cos(a*flutes))) if flutes else rr
            verts.append((pos[0]+r*math.cos(a),pos[1]+r*math.sin(a),pos[2]+height*(t-.5)))
    for k in range(4):
        for i in range(segments):
            j=(i+1)%segments
            faces.append((k*segments+i,k*segments+j,(k+1)*segments+j,(k+1)*segments+i))
    faces.extend([tuple(range(segments-1,-1,-1)),tuple(range(4*segments,5*segments))])
    G.add(verts, faces, mat)


def tube(points, radius=.018, mat="Gold", sides=5):
    verts, faces = [], []
    for i, p in enumerate(points):
        d=Vector(points[min(i+1,len(points)-1)])-Vector(points[max(i-1,0)])
        d.normalize()
        n=d.cross(Vector((0,0,1)))
        if n.length<.01: n=d.cross(Vector((0,1,0)))
        n.normalize(); b=d.cross(n)
        for j in range(sides):
            a=j*math.tau/sides
            q=Vector(p)+radius*(n*math.cos(a)+b*math.sin(a))
            verts.append(tuple(q))
    for i in range(len(points)-1):
        for j in range(sides):
            a=i*sides+j; b=i*sides+(j+1)%sides
            faces.append((a,b,b+sides,a+sides))
    faces.extend([tuple(range(sides-1,-1,-1)),tuple(range((len(points)-1)*sides,len(points)*sides))])
    G.add(verts, faces, mat)


def circle(center, radius, mat="Gold", tube_radius=.018, plane="front", start=0, end=math.tau, steps=72):
    points=[]
    for i in range(steps+1):
        a=start+(end-start)*i/steps
        if plane=="front": p=(center[0]+radius*math.cos(a), center[1], center[2]+radius*math.sin(a))
        elif plane=="side": p=(center[0],center[1]+radius*math.cos(a),center[2]+radius*math.sin(a))
        else: p=(center[0]+radius*math.cos(a),center[1]+radius*math.sin(a),center[2])
        points.append(p)
    tube(points,tube_radius,mat,5)


def star(center, radius=.35, mat="Gold", plane="front", points=8):
    verts=[center]
    for i in range(points*2):
        a=i*math.pi/points
        r=radius if i%2==0 else radius*.20
        if plane=="front": v=(center[0]+math.sin(a)*r,center[1]-.02,center[2]+math.cos(a)*r)
        else: v=(center[0]+math.sin(a)*r,center[1]+math.cos(a)*r,center[2]+.01)
        verts.append(v)
    faces=[(0,i+1,(i+1)%(points*2)+1) for i in range(points*2)]
    G.add(verts,faces,mat)


def half_door_star(front, side):
    # One large eight-point relief spans both independent door leaves. Clip
    # each radial triangle at the seam instead of putting two different stars
    # on the doors. The raised centre makes the relief read in glancing light.
    center=(0,front-.074,2.56)
    rays=[]
    for i in range(16):
        a=i*math.pi/8;r=.69 if i%2==0 else .14
        rays.append((math.sin(a)*r,front-.025,2.56+math.cos(a)*r))
    for i in range(16):
        poly=[center,rays[i],rays[(i+1)%16]];clipped=[]
        for j,p in enumerate(poly):
            q=poly[(j+1)%len(poly)];pi=side*p[0]>=.025;qi=side*q[0]>=.025
            if pi:clipped.append(p)
            if pi!=qi:
                t=(side*.025-p[0])/(q[0]-p[0])
                clipped.append(tuple(p[k]+(q[k]-p[k])*t for k in range(3)))
        if len(clipped)>=3:G.add(clipped,[tuple(range(len(clipped)))],"Gold")


def arch(center, inner, outer, spring, depth, mat="Stone", blocks=32):
    # Individually mortared radial voussoirs. Segmentation is visible up close.
    for i in range(blocks):
        a=i*math.pi/blocks+.007; b=(i+1)*math.pi/blocks-.007
        verts=[]
        for yy in (-depth*.5,depth*.5):
            for r,t in [(inner,a),(outer,a),(outer,b),(inner,b)]:
                verts.append((center[0]+r*math.cos(t),center[1]+yy,spring+r*math.sin(t)))
        G.add(verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat)


def leaf(pos, direction, length=.18, width=.075, mat="Leaf", serrate=False):
    # Actual folded blades with a raised midrib, not billboard squares.
    origin=Vector(pos); axis=Vector(direction).normalized()
    side=axis.cross(Vector((0,0,1)))
    if side.length<.05: side=axis.cross(Vector((0,1,0)))
    side.normalize(); normal=side.cross(axis).normalized()
    verts=[]
    sections=5
    for i in range(sections):
        t=i/(sections-1);w=width*math.sin(math.pi*t)**.72
        if serrate and i%2: w*=.73
        for j in [-1,0,1]:
            v=origin+axis*(length*t)+side*(w*j)+normal*(math.sin(math.pi*t)*length*.14*(1-abs(j)))
            verts.append(tuple(v))
    faces=[]
    for i in range(sections-1):
        for j in range(2): faces.append((i*3+j,i*3+j+1,(i+1)*3+j+1,(i+1)*3+j))
    G.add(verts,faces,mat)
    # The three vertex columns already form a physical raised central ridge.
    # Additional 2.8mm pipes are authoring-only opt-in: they were subpixel from
    # the walkable area and repeated hundreds of thousands of unnecessary tris.
    if FINE_LEAF_VEINS or mat == "Stone":
        tube([tuple(origin+axis*length*t+normal*(math.sin(math.pi*t)*length*.15)) for t in [0,.25,.5,.75,1]],.0028,"Stem",3)


def material(name, color, metal=0, rough=.72, maps=None):
    m=bpy.data.materials.new("Cinematic "+name); m.use_nodes=True
    bsdf=m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value=(*color,1)
    bsdf.inputs["Metallic"].default_value=metal;bsdf.inputs["Roughness"].default_value=rough
    if name in ("Leaf","LeafLight"):
        m.use_backface_culling=False
        bsdf.inputs["Subsurface Weight"].default_value=.065
    if maps:
        for role,path in maps.items():
            img=bpy.data.images.load(str(path),check_existing=True);img.pack()
            img.colorspace_settings.name="sRGB" if role=="albedo" else "Non-Color"
            tex=m.node_tree.nodes.new("ShaderNodeTexImage");tex.image=img;tex.extension="REPEAT"
            if role=="normal":
                normal=m.node_tree.nodes.new("ShaderNodeNormalMap");normal.inputs["Strength"].default_value=.65
                m.node_tree.links.new(tex.outputs["Color"],normal.inputs["Color"])
                m.node_tree.links.new(normal.outputs["Normal"],bsdf.inputs["Normal"])
            else:
                target="Base Color" if role=="albedo" else "Roughness"
                m.node_tree.links.new(tex.outputs["Color"],bsdf.inputs[target])
    NAMES[name]=len(MATS);MATS.append(m)


def make_textures(target):
    target.mkdir(parents=True,exist_ok=True)
    n=1024;y,x=np.mgrid[0:n,0:n].astype(np.float32)/n;np_rng=np.random.default_rng(471903)
    # Periodic Fourier mineral structure + tiny pores + branching fine cracks.
    noise=np.zeros((n,n),np.float32)
    for octave in [2,4,8,16,32,64]:
        for _ in range(3):
            a=int(np_rng.integers(1,octave+1));b=int(np_rng.integers(1,octave+1))
            noise+=np.sin(math.tau*(a*x+b*y)+np_rng.uniform(0,math.tau))*(1/octave)**.62
    noise/=3
    veins=np.abs(np.sin(math.tau*(4*x+2*y)+noise*5))
    mineral=np.exp(-veins*30)
    grit=np_rng.normal(0,.012,(n,n)).astype(np.float32)
    pores=np.maximum(0,-grit-.014)*1.2
    height=noise*.005-mineral*.008-pores*.12
    # Blender stores generated pixels in scene-linear space; this value saves
    # around 0.62 sRGB, genuinely grey limestone rather than overbright white.
    base=.35+noise*.065+grit-mineral*.075
    color=np.stack([base*1.015,base*.999,base*.963],axis=-1)
    normal=np.stack([-np.gradient(height,axis=1)*n*.50,-np.gradient(height,axis=0)*n*.50,np.ones_like(height)],axis=-1)
    normal/=np.linalg.norm(normal,axis=-1,keepdims=True);normal=normal*.5+.5
    rough=.67+np.abs(noise)*.12+mineral*.10
    paths={}
    for role,array in [("albedo",color),("normal",normal),("roughness",np.repeat(rough[...,None],3,axis=2))]:
        if role in ("normal","roughness"):
            array=(array[0::2,0::2]+array[1::2,0::2]+array[0::2,1::2]+array[1::2,1::2])*.25
        size=array.shape[0]
        rgba=np.concatenate([np.clip(array,0,1),np.ones((size,size,1),np.float32)],axis=-1)
        img=bpy.data.images.new("Authored limestone "+role,width=size,height=size,alpha=False)
        img.colorspace_settings.name="sRGB" if role=="albedo" else "Non-Color"
        img.pixels.foreach_set(rgba.astype(np.float32).ravel())
        path=target/("limestone-"+role+".png")
        img.filepath_raw=str(path);img.file_format="PNG";img.save()
        bpy.data.images.remove(img);paths[role]=path
    return paths


def build_column():
    begin("cinematic_column")
    for z,w,h in [(.11,1.1,.22),(.28,1.0,.12),(.42,.9,.18)]:box((0,0,z),(w,w,h))
    cylinder((0,0,.61),.52,.16)
    cylinder((0,0,3.62),.44,5.80,radius2=.395,segments=80,flutes=20)
    for z,r in [(.73,.475),(1.35,.46),(6.49,.435),(6.70,.51),(7.02,.54)]:cylinder((0,0,z),r,.105,"Stone",segments=48)
    for z in [1.29,6.53,6.96]:circle((0,0,z),.461 if z<2 else .52,"Gold",.014,"floor",steps=64)
    # Acanthus crowns and scroll volutes are geometry, with side grooves.
    for j in range(12):
        a=j*math.tau/12
        base=(math.cos(a)*.425,math.sin(a)*.425,6.65)
        leaf(base,(math.cos(a)*.55,math.sin(a)*.55,1),.49,.085,"Stone",True)
    for sx in [-1,1]:
        for sy in [-1,1]:
            pts=[]
            for j in range(38):
                t=j/37;a=t*math.tau*1.35;r=.17*(1-t*.82)
                pts.append((sx*(.30+r*math.cos(a)),sy*.38,7.13+r*math.sin(a)))
            tube(pts,.032,"Stone",6)
    box((0,0,7.32),(1.08,1.08,.17));box((0,0,7.45),(1.1,1.1,.10))
    return G.finish()


def build_gate():
    begin("cinematic_gate")
    for sx in [-1,1]:
        box((sx*2.26,0,2.65),(1.05,.72,5.3))
        for z,w,h in [(.16,1.16,.32),(.44,1.02,.18),(4.18,1.13,.22)]:box((sx*2.26,-.055,z),(w,.84,h))
        box((sx*2.26,-.38,2.27),(.55,.055,3.20),"DarkStone")
        for xx in [-.23,.23]:tube([(sx*2.26+xx,-.429,.65),(sx*2.26+xx,-.429,3.9)],.014)
        circle((sx*2.26,-.43,2.85),.20,tube_radius=.018)
        star((sx*2.26,-.44,1.74),.17)
    arch((0,0,0),1.68,2.76,4.3,.72,blocks=38)
    for rr in [1.73,1.85,2.63]:circle((0,-.39,4.3),rr,tube_radius=.018,start=0,end=math.pi,steps=64)
    for i in range(15):
        a=(i+.5)*math.pi/15
        star((2.33*math.cos(a),-.39,4.3+2.33*math.sin(a)),.072)
    circle((0,-.45,6.90),.38,"Gold",.023)
    star((0,-.47,6.90),.28)
    box((0,0,7.25),(.95,.86,.26))
    G.finish()
    for sx,name in [(-1,"cinematic_door_left"),(1,"cinematic_door_right")]:
        begin(name)
        # Vertical quads top follows the interior arc, so the pair closes it.
        xs=[.025+i*(1.605/32) for i in range(33)]
        verts=[]
        for yy in [-.23,.03]:
            for x in xs:
                top=4.3+math.sqrt(max(0,1.65**2-x*x))
                verts.extend([(sx*x,yy,.025),(sx*x,yy,top)])
        faces=[]
        for i in range(32):
            a=i*2; b=(i+1)*2
            faces.extend([(a,b,b+1,a+1),(66+a,66+a+1,66+b+1,66+b),(a+1,b+1,66+b+1,66+a+1),(a,66+a,66+b,b)])
        faces.extend([(0,1,67,66),(64,130,131,65)])
        G.add(verts,faces,"Stone")
        front=-.263
        for rr in [.42,.77,1.15,1.48]:
            start,end=(-math.pi/2,math.pi/2) if sx==1 else (math.pi/2,math.pi*1.5)
            circle((0,front,2.56),rr,"Gold",.018,start=start+.012,end=end-.012,steps=48)
        for zz in [.60,1.07,4.13,4.79]:
            circle((sx*.14,front,zz),.105,tube_radius=.015)
        tube([(sx*.03,front,.18),(sx*.03,front,5.70)],.018)
        tube([(sx*1.54,front,.17),(sx*1.54,front,4.75)],.015)
        half_door_star(front,sx)
        for i in range(16):
            a=-math.pi/2+i*math.pi/15 if sx>0 else math.pi/2+i*math.pi/15
            tube([(1.33*math.cos(a),front,2.56+1.33*math.sin(a)),(1.44*math.cos(a),front,2.56+1.44*math.sin(a))],.009)
        for zz in [1.9,3.3]:circle((sx*1.09,front,zz),.16,tube_radius=.013)
        # Actual fine stone fractures and weathered construction marks visible
        # when standing close to the door; these are separate from metal inlay.
        for j in range(5):
            xx=sx*(.36+j*.22);zz=.41+j*.77
            tube([(xx,front+.025,zz),(xx+sx*.11,front+.025,zz+.19),
                  (xx-sx*.045,front+.025,zz+.36),(xx+sx*.18,front+.025,zz+.51)],.0038,"DarkStone",3)
        # Rivets and centre clasp separate from carved panels.
        box((sx*.11,front-.035,2.45),(.14,.07,.28),"Bronze",.01)
        G.finish()


def build_wall(window=False, water=False):
    begin("cinematic_water_window" if water else "cinematic_window" if window else "cinematic_wall")
    # Four metre bay with coursed ashlar, worn edges, moulded framing.
    if not window:
        for row in range(11):
            z=.32+row*.63
            for col in range(4):
                x=-1.5+col
                box((x, .03+RNG.uniform(-.01,.01),z),(.992,.37,.615),"Stone",.035)
        box((0,-.23,3.31),(2.91,.16,3.55),"DarkStone",.025)
        for x in [-1.55,1.55]:box((x,-.23,3.32),(.17,.20,3.85))
        for z in [1.42,5.22]:box((0,-.24,z),(3.26,.22,.17))
        # An actual sun/moon astronomical mural with flowing horizon engraving.
        circle((-.62,-.329,3.97),.44,tube_radius=.022)
        for i in range(24):
            a=i*math.tau/24
            tube([(-.62+math.cos(a)*.49,-.332,3.97+math.sin(a)*.49),(-.62+math.cos(a)*(.72 if i%2==0 else .62),-.332,3.97+math.sin(a)*(.72 if i%2==0 else .62))],.012)
        circle((.68,-.332,3.60),.38,tube_radius=.028,start=-.9,end=2.3,steps=48)
        for j in range(5):
            tube([(-1.37+2.74*i/48,-.332,1.78+j*.16+.11*math.sin(i/48*math.tau*2+j*.7)) for i in range(49)],.013)
        for i in range(11):
            x=RNG.uniform(-1.15,1.15);z=RNG.uniform(2.68,4.75)
            star((x,-.338,z),RNG.uniform(.035,.078),points=4)
        for rr in [1.10,1.25]:circle((-.05,-.333,3.64),rr,tube_radius=.009,start=math.pi+.10,end=math.tau-.10,steps=48)
    else:
        if water:
            # Independent low-sill variant. Keep all original upper arch and
            # side voussoir courses unchanged, extending their feet only below.
            for col in range(4):box((-1.5+col,.04,.345),(.992,.4,.69))
        else:
            for row in range(3):
                for col in range(4):box((-1.5+col,.04,.32+row*.63),(.992,.4,.615))
        for sx in [-1,1]:
            for row in range(8):box((sx*1.65,.04,2.1+row*.63),(.68,.42,.615))
            if water:box((sx*1.65,.04,1.24125),(.68,.42,1.1025))
        arch((0,.03,0),1.30,1.72,5.45,.46,blocks=26)
        for x in [-1.32,1.32]:
            box((x,-.12,3.75),(.16,.6,3.4))
            if water:box((x,-.12,1.45),(.16,.6,1.20))
        box((0,0,.77 if water else 1.91),(3.0,.72,.16));box((0,0,7.11),(4,.44,.40))
        circle((0,-.223,5.45),1.35,tube_radius=.012,start=0,end=math.pi,steps=48)
    for z,w,d,h in [(.10,4,.60,.20),(.31,4,.48,.14),(6.92,4,.57,.22),(7.27,4,.69,.17),(7.53,4,.50,.14)]:box((0,0,z),(w,d,h))
    for i in range(20):box((-1.90+i*.20,-.295,7.06),(.075,.18,.12),"Stone",.005)
    for sx in [-1,1]:
        for z in [1.1,2.2,3.3,4.4,5.5,6.6]:box((sx*1.94,-.075,z),(.10,.49,1.08))
    G.finish()


def build_arch():
    begin("cinematic_arch")
    # Overhead-only: the runtime supplies separate physical columns, so this
    # transverse curve never adds unexpected pillars to a navigation route.
    arch((0,0,0),3.95,4.40,6.0,.61,blocks=48)
    for rr in [4.00,4.31]:circle((0,-.333,6.0),rr,tube_radius=.017,start=0,end=math.pi,steps=96)
    for i in range(22):
        a=(i+.5)*math.pi/22
        star((4.15*math.cos(a),-.337,6.0+4.15*math.sin(a)),.065,points=4)
    G.finish()


def build_floor():
    begin("cinematic_floor")
    box((0,0,-.035),(1.988,1.988,.07),"Floor",.018)
    # Real hairline breaks at the margins, not raised obstacles.
    for j in range(2):
        x=RNG.uniform(-.7,.7)
        tube([(x,-.989,.001),(x+.09,-.68,.001),(x-.08,-.43,.001)],.0035,"DarkStone",3)
    G.finish()
    begin("cinematic_medallion")
    for r in [.48,.72,1.55,1.72,2.32,2.40]:circle((0,0,.007),r,tube_radius=.007,plane="floor",steps=128)
    star((0,0,.01),1.36,"Gold","floor",8)
    for i in range(48):
        a=i*math.tau/48
        tube([(math.cos(a)*2.22,math.sin(a)*2.22,.009),(math.cos(a)*2.32,math.sin(a)*2.32,.009)],.004,"Gold",3)
    for i in range(8):
        a=i*math.tau/8
        circle((math.cos(a)*1.95,math.sin(a)*1.95,.011),.11,tube_radius=.005,plane="floor",steps=32)
    G.finish()


def build_banner():
    begin("cinematic_banner")
    w=1.10;top=6.8;h=4.8
    verts=[];faces=[]
    for iz in range(49):
        t=iz/48
        for ix in range(13):
            u=ix/12
            bottom=.42*abs(u-.5)*2
            verts.append(((u-.5)*w, -.07+.08*math.sin(u*math.tau*3)*math.sin(t*math.pi),top-t*(h-bottom)))
    for iz in range(48):
        for ix in range(12):
            a=iz*13+ix;faces.append((a,a+1,a+14,a+13))
    G.add(verts,faces,"Cloth")
    for sx in [-1,1]:tube([(sx*w*.46,-.105,top),(sx*w*.46,-.105,top-h+.41),(0,-.105,top-h)],.018)
    tube([(-.66,0,top+.08),(.66,0,top+.08)],.031,"Bronze",8)
    tube([(0,-.145,top-.32),(0,-.145,top-h+.33)],.009)
    for z,r in [(top-.76,.25),(top-1.80,.18),(top-3.04,.24)]:circle((0,-.15,z),r,tube_radius=.016)
    star((0,-.17,top-2.40),.29)
    for z in [top-.3,top-1.30,top-3.58]:star((0,-.16,z),.08,points=4)
    G.finish()


def build_greenery():
    begin("ivy_cluster")
    for j in range(13):
        x0=-1.06+j*.173+RNG.uniform(-.07,.07);length=RNG.uniform(2.0,4.15)
        pts=[]
        for k in range(20):
            t=k/19;pts.append((x0+.11*math.sin(t*9+j),RNG.uniform(-.15,.15)+.08*math.sin(t*14),4.2-t*length))
        tube(pts,.010,"Stem",4)
        for k in range(2,19):
            p=pts[k];sx=1 if k%2 else -1
            leaf(p,(sx*.60,-.35,-.35),RNG.uniform(.15,.23),RNG.uniform(.063,.10),"LeafLight" if RNG.random()<.28 else "Leaf")
    # Dense crown sprouts extend irregularly across the arch/column shoulders,
    # breaking the perfectly straight curtain silhouette of a simple vine.
    for j in range(100):
        x=RNG.uniform(-1.12,1.12);z=RNG.uniform(3.35,4.18);y=RNG.uniform(-.23,.18)
        direction=(RNG.uniform(-1,1),RNG.uniform(-.8,.35),RNG.uniform(-.8,.4))
        leaf((x,y,z),direction,RNG.uniform(.22,.34),RNG.uniform(.09,.15),"LeafLight" if j%4==0 else "Leaf")
    G.finish()
    begin("fern_cluster")
    for j in range(15):
        a=j*math.tau/15+RNG.uniform(-.16,.16);length=RNG.uniform(.65,.95)
        pts=[]
        for k in range(15):
            t=k/14;r=length*.73*t
            pts.append((math.cos(a)*r,math.sin(a)*r,.03+length*.85*math.sin(t*math.pi*.72)))
        tube(pts,.007,"Stem",4)
        for k in range(2,14):
            p=pts[k]; ll=.20*math.sin(k/14*math.pi)+.025
            for sx in [-1,1]:leaf(p,(-math.sin(a)*sx,math.cos(a)*sx,.25),ll,ll*.24,"LeafLight" if j%4==0 else "Leaf",True)
    G.finish()


def build_details():
    begin("balustrade")
    for z,d,h in [(.12,.58,.24),(1.15,.62,.20)]:box((0,0,z),(4,d,h))
    for i in range(13):
        x=-1.88+i*.313
        cylinder((x,0,.62),.083,.75,segments=12,radius2=.06)
        cylinder((x,0,.43),.115,.12,segments=12)
        cylinder((x,0,.91),.104,.13,segments=12)
    for sx in [-1,1]:box((sx*1.88,0,.70),(.25,.54,1.12))
    G.finish()
    begin("cornice")
    for z,d,h in [(.10,.40,.20),(.26,.58,.13),(.43,.70,.16)]:box((0,0,z),(4,d,h))
    for i in range(20):box((-1.90+i*.20,-.25,.14),(.08,.20,.18),bevel=.008)
    tube([(-1.99,-.361,.47),(1.99,-.361,.47)],.010)
    G.finish()
    begin("cinematic_rubble")
    for i in range(17):
        x=RNG.uniform(-.88,.88);y=RNG.uniform(-.48,.48);h=RNG.uniform(.08,.40)
        box((x,y,h*.5),(RNG.uniform(.14,.43),RNG.uniform(.16,.34),h),"Stone",.045)
    for j in range(8):leaf((RNG.uniform(-.8,.8),RNG.uniform(-.4,.4),.17),(RNG.uniform(-1,1),RNG.uniform(-1,1),.1),.21,.10)
    G.finish()
    begin("cinematic_astrolabe")
    cylinder((0,0,.13),1.12,.26,segments=64)
    cylinder((0,0,.34),.91,.18,segments=64)
    box((0,0,.87),(.48,.48,.92),"DarkStone")
    for z in [.52,1.29]:box((0,0,z),(.66,.66,.14))
    circle((0,0,2.35),1.05,tube_radius=.045,plane="front",steps=128)
    circle((0,0,2.35),1.05,tube_radius=.041,plane="side",steps=128)
    circle((0,0,2.35),1.05,tube_radius=.036,plane="floor",steps=128)
    for angle in [math.pi*.25,-math.pi*.25]:
        pts=[]
        for j in range(129):
            a=j*math.tau/128
            pts.append((math.cos(a)*1.05,math.sin(a)*1.05*math.cos(angle),2.35+math.sin(a)*1.05*math.sin(angle)))
        tube(pts,.032,"Gold",6)
    for i in range(24):
        a=i*math.tau/24
        tube([(math.cos(a)*.97,0,2.35+math.sin(a)*.97),(math.cos(a)*1.09,0,2.35+math.sin(a)*1.09)],.014)
    cylinder((0,0,2.35),.20,.33,"Bronze",segments=32)
    star((0,-.17,2.35),.37)
    G.finish()
    begin("cinematic_obelisk")
    box((0,0,.18),(1.32,.94,.36));box((0,0,.44),(1.17,.82,.16))
    box((0,0,1.91),(.95,.55,2.82),"Stone",.13)
    cylinder((0,0,3.40),.42,.36,"Stone",radius2=0,segments=4)
    for sx in [-1,1]:tube([(sx*.38,-.29,.65),(sx*.38,-.29,3.23)],.012)
    for rr in [.28,.45]:circle((0,-.291,2.08),rr,tube_radius=.013)
    star((0,-.32,2.08),.28)
    for z in [1.10,2.93]:circle((0,-.291,z),.13,tube_radius=.012)
    tube([(0,-.29,.70),(0,-.29,3.25)],.009)
    G.finish()


def export(root, output):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in ASSETS.values():
        obj.select_set(True)
        for child in obj.children_recursive:child.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(output),export_format="GLB",use_selection=True,export_yup=True,
                              export_apply=True,export_animations=False,export_cameras=False,export_lights=False)


def make_gallery(path, render=True):
    # A real first-person composition shows the entire kit at player eye height.
    gallery=bpy.data.collections.new("First-person architectural proof");bpy.context.scene.collection.children.link(gallery)
    def place(name,pos,rot=0,scale=1):
        src=ASSETS[name];root=src.copy();gallery.objects.link(root)
        root.location=pos;root.rotation_euler.z=rot
        root.scale=scale if isinstance(scale,tuple) else (scale,scale,scale)
        for ch in src.children:
            copy=ch.copy();copy.data=ch.data;gallery.objects.link(copy);copy.parent=root
        return root
    for asset in ASSETS.values():
        asset.hide_render=True
        asset.hide_set(True)
        for ch in asset.children_recursive:
            ch.hide_render=True
            ch.hide_set(True)
    # Floor is truly planar; nothing requires stairs or floating walkable tiles.
    for x in range(-7,8,2):
        for y in range(-7,10,2):place("cinematic_floor",(x,y,0))
    for name in ["cinematic_gate","cinematic_door_left","cinematic_door_right"]:place(name,(0,7.7,0))
    for sx in [-1,1]:
        for y in [-5,0,5]:
            place("cinematic_column",(sx*6.7,y,0))
            place("ivy_cluster",(sx*6.7,y-.15,3.15))
            place("fern_cluster",(sx*7.1,y,0))
        for y in [-5,0,5]:place("cinematic_window",(sx*8.0,y,0),sx*math.pi*.5)
        place("cinematic_obelisk",(sx*5.3,4.8,0))
        for y in [-2,3]:place("balustrade",(sx*8.05,y,0),sx*math.pi*.5)
        place("cinematic_banner",(sx*3.4,7.1,0))
        place("ivy_cluster",(sx*3.3,7.4,2.7))
        place("cinematic_rubble",(sx*6.0,6.4,0))
    # The spring line sits on the actual 7.5m capitals: 6*.9 + 2.1 = 7.5.
    # X scaling spans the same physical ±6.7m columns as the playable game.
    place("cinematic_arch",(0,-5,2.1),scale=(1.675,1,.9))
    place("cinematic_arch",(0,5,2.1),scale=(1.675,1,.9))
    place("cinematic_medallion",(0,-.5,0))
    scene=bpy.context.scene;scene.render.engine="CYCLES";scene.cycles.samples=32;scene.cycles.use_denoising=True
    scene.render.resolution_x=1440;scene.render.resolution_y=900;scene.render.resolution_percentage=100
    if scene.world is None:scene.world=bpy.data.worlds.new("Open-sky atmosphere")
    scene.world.use_nodes=True;bg=scene.world.node_tree.nodes.get("Background")
    sky=scene.world.node_tree.nodes.new("ShaderNodeTexSky");sky.sky_type="NISHITA"
    sky.sun_elevation=.61;sky.sun_rotation=2.25;sky.sun_intensity=.40
    scene.world.node_tree.links.new(sky.outputs["Color"],bg.inputs["Color"])
    bg.inputs["Strength"].default_value=.23
    sun=bpy.data.lights.new("Late morning key","SUN");sun.energy=3.0;sun.angle=.065
    light=bpy.data.objects.new("Late morning key",sun);gallery.objects.link(light);light.rotation_euler=(.55,-.43,-.65)
    area=bpy.data.lights.new("Blue open-sky fill","AREA");area.energy=1750;area.shape="DISK";area.size=12
    l=bpy.data.objects.new("Blue open-sky fill",area);gallery.objects.link(l);l.location=(-3,0,10)
    camera=bpy.data.cameras.new("Player-eye proof");c=bpy.data.objects.new("Player-eye proof",camera);gallery.objects.link(c);c.location=(.05,-7.8,1.68)
    c.rotation_euler=(Vector((0,7.5,3.42))-c.location).to_track_quat("-Z","Y").to_euler();camera.lens=20
    scene.camera=c;scene.view_settings.view_transform="AgX";scene.render.filepath=str(path)
    # Copies inherit visibility flags: explicitly show all gallery objects.
    for obj in gallery.objects:
        obj.hide_render=False
        obj.hide_set(False)
    if render:bpy.ops.render.render(write_still=True)
    return gallery


def manifest(output, textures):
    raw=output.read_bytes();length,kind=struct.unpack_from("<II",raw,12);doc=json.loads(raw[20:20+length])
    tris=sum(doc["accessors"][p["indices"]]["count"]//3 for mesh in doc["meshes"] for p in mesh["primitives"])
    entries=[]
    for name,root in ASSETS.items():
        pts=[child.matrix_world @ Vector(v) for child in root.children_recursive if child.type=="MESH" for v in child.bound_box]
        mn=[min(v[i] for v in pts) for i in range(3)];mx=[max(v[i] for v in pts) for i in range(3)]
        entries.append({"name":name,"gltf_bounds":{"min":[mn[0],mn[2],-mx[1]],"max":[mx[0],mx[2],-mn[1]]}})
    return {"generator":"tools/blender/build_temple_cinematic.py","seed":471903,"blender_version":bpy.app.version_string,
            "license":"Original NOCTIS geometry and procedural textures; no paid or downloaded mesh",
            "units":"metres; glTF Y-up; +Z front; walk-floor Y=0","glb":{"path":str(output.relative_to(ROOT)).replace("\\","/"),"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest(),"triangles":tris,"meshes":len(doc["meshes"]),"materials":len(doc["materials"]),"embedded_images":len(doc.get("images",[]))},
            "textures":[{"role":role,"path":str(p.relative_to(ROOT)).replace("\\","/"),"colorspace":"sRGB" if role=="albedo" else "Non-Color","sha256":hashlib.sha256(p.read_bytes()).hexdigest()} for role,p in textures.items()],"templates":entries}


def main():
    global FINE_LEAF_VEINS
    p=argparse.ArgumentParser();p.add_argument("--skip-render",action="store_true")
    p.add_argument("--fine-leaf-veins",action="store_true",help="Optional subpixel tubular leaf veins for close-up source art; disabled for game performance")
    args=p.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    FINE_LEAF_VEINS=args.fine_leaf_veins
    bpy.ops.wm.read_factory_settings(use_empty=True)
    out=ROOT/"public/models/temple-cinematic";out.mkdir(parents=True,exist_ok=True)
    source=ROOT/"assets/blender/temple-cinematic";source.mkdir(parents=True,exist_ok=True)
    proof=ROOT/"output/blender/temple-cinematic";proof.mkdir(parents=True,exist_ok=True)
    textures=make_textures(ROOT/"public/textures/temple-cinematic")
    material("Stone",(.71,.71,.69),maps=textures)
    material("Floor",(.59,.62,.65),rough=.40,maps={"albedo":textures["albedo"],"normal":textures["normal"]})
    material("DarkStone",(.21,.24,.28),rough=.78,maps={"normal":textures["normal"]})
    material("Gold",(.61,.43,.18),metal=.82,rough=.29)
    material("Bronze",(.26,.16,.076),metal=.78,rough=.48)
    material("Cloth",(.024,.075,.155),rough=.95)
    material("Leaf",(.075,.16,.038),rough=.80)
    material("LeafLight",(.18,.29,.054),rough=.75)
    material("Stem",(.115,.13,.028),rough=.90)
    build_column();build_gate();build_wall();build_wall(True);build_arch();build_floor();build_banner();build_greenery();build_details()
    build_wall(window=True,water=True)
    bpy.context.view_layer.update()
    path=out/"environment-kit.glb";export(ROOT,path)
    info=manifest(path,textures)
    info["fine_tubular_leaf_veins"]=FINE_LEAF_VEINS
    info["foliage_detail"]="Original shaped blades with a raised geometric central fold; true hanging branches and fern stems retained"
    info["foliage_coverage"]={"ivy_leaf_blades":321,"ivy_hanging_vines":13,"fern_leaf_blades":360,"fern_fronds":15}
    (source/"environment-kit.manifest.json").write_text(json.dumps(info,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    # Pack original authored maps into the editable source, no external reliance.
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version=0
    # Skip-render still prepares the editable proof composition; it merely
    # avoids GPU/CPU Cycles sampling while browser QA uses the graphics device.
    make_gallery(proof/"first-person-courtyard.png",render=not args.skip_render)
    bpy.ops.wm.save_as_mainfile(filepath=str(source/"temple-cinematic.blend"))
    print("CINEMATIC_ASSETS "+json.dumps(info["glb"]))


if __name__=="__main__":main()
