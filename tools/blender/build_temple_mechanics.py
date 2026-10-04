"""Original NOCTIS mechanical temple kit. Blender 4.5 LTS, CPU reproducible.

Static closed GLB rigs carry explicit Three.js Y-up motion metadata. The
runtime interpolates real authored pivots; this export contains no baked clip.
All modeling, material assignment, icons and proof images are made in Blender.
Existing world/cinematic sources and public assets are read-only dependencies.
"""
import argparse
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).parent))
import build_temple_world as W

ASSETS = {}
WATER_PATHS = {}
PROP_IDS = {
    1: ['guardian', 'diary', 'lock'], 2: ['mural', 'socket', 'inscription'],
    3: ['floor', 'poem', 'frame'], 4: ['scale'], 5: ['map', 'outlet', 'channels'],
    6: ['rule', 'target', 'reset'], 7: ['north', 'axis', 'scribe'],
    8: ['poem', 'basins', 'margin'], 9: ['story'], 10: ['echo', 'ring', 'return'],
}


def parent(obj):
    W.CUR_ROOT = obj
    return obj


def new_root(name, kind):
    obj = W.group(name, kind)
    obj['asset_kind'] = kind
    ASSETS[name] = obj
    return obj


def pivot(name, owner, pos=(0, 0, 0), kind=None, axis=None, amount=0, start=0, end=1, **extra):
    obj = W.group(name, 'mechanical-pivot')
    obj.parent = owner
    obj.location = pos
    if kind:
        obj['motion_kind'] = kind
        obj['motion_axis'] = axis
        obj['motion_amount'] = amount
        obj['motion_start'] = start
        obj['motion_end'] = end
    for k, value in extra.items():
        obj[k] = value
    return obj


def box(pos, size, mat='Stone', bevel=.015):
    return W.block('authored chamfered part', pos, size, mat, bevel)


def rod(a, b, radius=.018, mat='Gold', verts=8):
    return W.rod('actual mechanical rod', a, b, radius, mat, verts=verts)


def ring(pos, radius, thickness=.022, mat='Gold', vertical=True, segments=24):
    return W.ring('machined collar', pos, radius, thickness, mat,
                  (math.pi / 2, 0, 0) if vertical else None, segments)


def disk(pos, radius, depth=.08, mat='Bronze', vertical=True, verts=24):
    o = W.cylinder('inset metal disc', pos, radius, depth, mat, verts)
    if vertical:
        o.rotation_euler.x = math.pi / 2
    return o


def glyph(style, center, radius=.2, mat='Gold', vertical=True):
    """Distinct physical pictograms, never a generic three-star tablet."""
    x, y, z = center
    def p(a, b):
        return (x + a, y, z + b) if vertical else (x + a, y + b, z)
    def line(points, width=.014):
        return W.tube('engraved ' + style, [p(a * radius, b * radius) for a, b in points], mat, width)
    if style in ('star', 'gate', 'rain', 'tree'):
        W.rune('single narrative ' + style, center, radius, mat, style, vertical)
    elif style in ('sun', 'dawn'):
        line([(math.sin(i*math.tau/24)*.55, math.cos(i*math.tau/24)*.55) for i in range(25)], .010)
        for i in range(8):
            a = i*math.tau/8
            line([(math.sin(a)*.72, math.cos(a)*.72), (math.sin(a), math.cos(a))], .012)
    elif style == 'feather':
        line([(-.62,-1),(-.1,-.35),(.42,.55),(.48,1)])
        for i in range(5):
            a=-.64+i*.31
            line([(-.3+a*.37,a-.06),(.4+a*.2,a+.48)])
    elif style == 'moon':
        line([(math.sin(.5+i*5.1/30), math.cos(.5+i*5.1/30)) for i in range(31)], .018)
        line([(.48,.88),(.12,.57),(-.02,0),(.18,-.55),(.68,-.73)], .018)
    elif style == 'seed':
        line([(0,-1),(0,.7),(.3,1)])
        line([(0,-.1),(-.8,.4),(-.52,.65),(0,.36)])
        line([(0,.15),(.7,.65),(.83,.3),(0,-.1)])
    elif style == 'mountain':
        line([(-1,-.6),(-.33,.85),(.05,.15),(.42,1),(1,-.6)])
    elif style == 'river':
        for offset in (-.4,.1,.6):
            line([(-1,offset),(-.5,offset+.18),(0,offset-.1),(.5,offset+.15),(1,offset)])
    elif style == 'compass':
        line([(-.8,0),(.8,0)]); line([(0,-1),(0,1)])
        line([(-.24,.64),(0,1),(.24,.64)])
    elif style == 'eye':
        line([(-1,0),(-.4,.5),(.4,.5),(1,0),(.4,-.5),(-.4,-.5),(-1,0)])
        line([(math.sin(i*math.tau/20)*.22,math.cos(i*math.tau/20)*.22) for i in range(21)])


def gear(center, radius=.34, teeth=12, mat='Bronze'):
    disk(center, radius*.83, .085, mat, verts=24)
    ring((center[0],center[1]-.052,center[2]),radius*.6,.015,'Gold')
    for i in range(teeth):
        a=i*math.tau/teeth
        o=box((center[0]+radius*math.sin(a),center[1],center[2]+radius*math.cos(a)),
              (radius*.20,.11,radius*.19),mat,.009)
        o.rotation_euler.y=a
    disk((center[0],center[1]-.055,center[2]), radius*.18,.13,'Gold',verts=12)


def slot(name, owner, pos, item, step):
    return pivot(name, owner, pos, installed_item_id=item, install_step=step,
                 installed_scale=1.0, state_role='installation-slot')


def finish_materials(owner):
    """Join direct parts only, preserving each authored moving Empty."""
    for child in list(owner.children):
        if child.type == 'EMPTY':
            finish_materials(child)
    buckets={}
    for obj in list(owner.children):
        if obj.type != 'MESH':
            continue
        key=tuple(m.name for m in obj.data.materials)
        buckets.setdefault(key,[]).append(obj)
    for key,parts in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in parts:
            obj.select_set(True); bpy.context.view_layer.objects.active=obj
            for modifier in list(obj.modifiers):
                bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.context.view_layer.objects.active=parts[0]
        if len(parts)>1:
            bpy.ops.object.join()
        bpy.context.object.name=owner.name+'_'+key[0].replace(' ','_')+'_mesh'


def make_materials():
    specs=[('Stone',(.63,.62,.57),0,.8,0),('DarkStone',(.16,.19,.22),0,.72,0),
           ('Gold',(.63,.40,.13),.82,.28,0),('Bronze',(.26,.16,.10),.75,.42,0),
           ('Cyan',(.045,.41,.48),.3,.22,.7),('Amber',(.8,.22,.04),.2,.35,1.2),
           ('Violet',(.32,.12,.46),.25,.28,.6),('Water',(.025,.27,.35),.4,.1,.1),
           ('Crystal',(.16,.42,.52),.4,.16,.25),('Ivory',(.68,.59,.40),0,.85,0),
           ('Wood',(.16,.08,.04),0,.75,0),('Moss',(.10,.19,.075),0,.92,0),
           ('Silver',(.59,.65,.70),.88,.30,0)]
    for name,col,metal,rough,emission in specs:
        mat=W.material(name,col,metal,rough,emission)
        mat.name='Mechanic '+name
    # Read existing original Blender stone maps; never copy/rewrite old files.
    for name in ['Stone','DarkStone']:
        mat=W.MAT[name]; nodes=mat.node_tree.nodes; links=mat.node_tree.links
        bsdf=nodes.get('Principled BSDF')
        for role in ['albedo','normal','roughness']:
            if name=='DarkStone' and role=='albedo':
                continue
            image=bpy.data.images.load(str(ROOT/'public/textures/temple-cinematic'/('limestone-'+role+'.png')),check_existing=True)
            image.colorspace_settings.name='sRGB' if role=='albedo' else 'Non-Color'
            image.pack(); tex=nodes.new('ShaderNodeTexImage');tex.image=image
            if role=='normal':
                n=nodes.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value=.42
                links.new(tex.outputs['Color'],n.inputs['Color']);links.new(n.outputs['Normal'],bsdf.inputs['Normal'])
            else:
                links.new(tex.outputs['Color'],bsdf.inputs['Base Color' if role=='albedo' else 'Roughness'])
    glass=W.material('Glass',(.32,.57,.61),0,.08)
    glass.name='Mechanic Glass';bsdf=glass.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Alpha'].default_value=.22;glass.diffuse_color=(.32,.57,.61,.22)
    bsdf.inputs['Transmission Weight'].default_value=.55
    glass.surface_render_method='DITHERED'


def lintel(root, prefix):
    parent(root)
    # Narrow inner machinery only; outer architecture remains cinematic_gate.
    box((0,.035,4.34),(3.2,.36,.30),'DarkStone',.028)
    box((0,-.17,4.48),(3.2,.065,.04),'Gold',.006)
    for sx in (-1,1):
        box((sx*1.55,.04,2.14),(.12,.28,4.28),'Bronze',.009)
        for z in (.5,1.7,3.0,4.05):
            disk((sx*1.55,-.12,z),.045,.028,'Gold',verts=10)
    root['opening_width']=2.8;root['opening_height']=4.10
    root['mechanical_stages']=3


def leaf(owner, name, side, style, motion='translation', start=.5, end=1):
    if motion=='rotation':
        p=pivot(name,owner,(side*1.65,-.30,0),'rotation','y',-side*math.pi/2,start,end)
        cx=-side*.87
    else:
        p=pivot(name,owner,(side*.775,-.12,0),'translation','x',side*1.68,start,end)
        cx=0
    box((cx,0,2.04),(1.53,.18,4.08),'Stone',.024)
    box((cx,-.107,2.04),(1.31,.045,3.79),'DarkStone',.018)
    for x in [cx-.61,cx+.61]:
        box((x,-.142,2.04),(.035,.034,3.68),'Gold',.004)
    for z in [.2,1.04,3.12,3.88]:
        box((cx,-.139,z),(1.24,.038,.035),'Gold',.004)
    glyph(style,(cx,-.18,2.05),.39,'Gold')
    for z in [1.02,3.13]:
        ring((cx,-.169,z),.24,.014)
    # Real rivets, seams and corner brackets remain visible at player distance.
    for x in [cx-.58,cx+.58]:
        for z in [.32,3.75]:
            disk((x,-.164,z),.03,.022,'Bronze',verts=8)
    return p


def polygon_panel(points, material='Stone', depth=.18):
    n=len(points)
    vertices=[(x,y,z) for y in [-depth/2,depth/2] for x,z in points]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    W.mesh('hand-authored mechanical panel',vertices,faces,material,False)
    W.tube('panel perimeter metal inlay',[(x,-depth/2-.018,z) for x,z in points+[points[0]]],'Gold',.015)


def wedge(index,count,width=1.44,height=2.05):
    # Clip a rectangle against the two radial half-planes. The wedges partition
    # the entire opening, including rectangle corners, rather than leaving gaps.
    poly=[(-width,-height),(width,-height),(width,height),(-width,height)]
    a=index*math.tau/count; b=(index+1)*math.tau/count
    for angle,side in [(a,1),(b,-1)]:
        dx,dz=math.sin(angle),math.cos(angle)
        def score(p):return side*(dz*p[0]-dx*p[1])
        result=[]
        for p,q in zip(poly,poly[1:]+poly[:1]):
            sp,sq=score(p),score(q)
            if sp>=-1e-8:result.append(p)
            if (sp>=0)!=(sq>=0):
                t=sp/(sp-sq);result.append((p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t))
        poly=result
    return poly


def circular_panel(radius=2.05,style='river'):
    points=[(radius*math.sin(i*math.tau/48),radius*math.cos(i*math.tau/48)) for i in range(48)]
    polygon_panel(points,'DarkStone')
    for r in [radius*.42,radius*.82]:ring((0,-.12,0),r,.030,'Bronze',segments=36)
    glyph(style,(0,-.16,0),radius*.30)


def make_gates():
    for n in range(1,11):
        root=new_root(f'gate_{n:02d}','gate');pref=f'g{n:02d}_';lintel(root,pref)
        if n==1:
            p=pivot(pref+'latch',root,(0,-.29,2.10),'translation','x',3.2,0,.25)
            box((0,0,0),(2.92,.13,.13),'Bronze');box((0,-.09,0),(.30,.10,.28),'Gold')
            p=pivot(pref+'cam',p,(0,-.1,0),'rotation','z',math.pi/2,.12,.40);gear((0,0,0),.40)
            for s in [-1,1]:leaf(root,pref+('leaf_l' if s<0 else 'leaf_r'),s,'gate','rotation',.42,1)
        elif n==2:
            for i,z in enumerate([1.22,2.05,2.88]):
                ax=['y','x','x'][i];amt=[4.3,-3.1,3.1][i]
                slide=pivot(pref+f'disc_{i}',root,(0,-.12-i*.07,z),'translation',ax,amt,.35+i*.14,.76+i*.12)
                p=pivot(pref+f'ring_{i}',slide,kind='rotation',axis='z',amount=(1 if i%2==0 else -1)*.68,start=i*.045,end=.34)
                circular_panel(1.22,['dawn','feather','star'][i])
                for j in range(8):
                    a=j*math.tau/8;gear((.96*math.sin(a),-.14,.96*math.cos(a)),.07,6)
        elif n==3:
            for i in range(6):
                a=(i+.5)*math.tau/6
                p=pivot(pref+f'iris_x_{i}',root,(0,-.17,2.05),'translation','x',math.sin(a)*4.3,.30+i*.025,1)
                p=pivot(pref+f'iris_y_{i}',p,kind='translation',axis='y',amount=math.cos(a)*4.3,start=.30+i*.025,end=1)
                p=pivot(pref+f'lock_iris_{i}',p,kind='rotation',axis='z',amount=.32,start=0,end=.34)
                polygon_panel(wedge(i,6),'Crystal',.17)
                gear((math.sin(a)*1.14,-.13,math.cos(a)*1.14),.14,8)
        elif n==4:
            p=pivot(pref+'latch',root,(0,-.29,3.92),'translation','x',.45,0,.23);box((0,0,0),(.74,.17,.15),'Bronze')
            p=pivot(pref+'counterweight',root,(1.87,.02,3.62),'translation','y',-2.8,.20,.80)
            box((0,0,0),(.44,.34,.59),'DarkStone');ring((0,-.19,0),.17,.027)
            p=pivot(pref+'chainwheel',root,(0,-.25,4.10),'rotation','z',math.tau*.8,.20,.88);gear((0,0,0),.28)
            p=pivot(pref+'portcullis',root,(0,-.10,0),'translation','y',4.4,.39,1)
            for x in [-1.31,-.88,-.44,0,.44,.88,1.31]:box((x,0,2.04),(.15,.16,4.08),'Bronze',.013)
            for z in [.28,1.42,2.6,3.78]:box((0,-.01,z),(2.84,.20,.14),'Gold',.014)
            parent(root);rod((1.87,.05,.4),(1.87,.05,4.1),.026,'Bronze')
        elif n==5:
            p=pivot(pref+'valve',root,(-1.74,-.28,2.9),'rotation','z',math.pi*1.5,0,.30);gear((0,0,0),.25)
            p=pivot(pref+'float',root,(1.78,-.06,1.18),'translation','y',1.9,.23,.62)
            disk((0,0,0),.19,.20,'Gold',False);rod((0,0,0),(0,0,.38),.04,'Bronze')
            p=pivot(pref+'piston',root,(1.58,-.23,2.9),'translation','x',.40,.40,.68);box((0,0,0),(.58,.18,.16),'Bronze')
            p=pivot(pref+'slab',root,(-2.10,-.20,2.11),'rotation','y',math.pi/2,.61,1)
            # Single water hatch on a side axis, not another sliding stone pair.
            shift=pivot(pref+'water_hatch_geometry',p,(2.10,0,0))
            circular_panel(2.08,'river')
            parent(root)
            for s in [-1,1]:rod((s*1.78,.08,.28),(s*1.78,.08,4.10),.053,'Bronze')
        elif n==6:
            for i in range(4):
                p=pivot(pref+f'relay_{i}',root,(-1.05+i*.7,-.22,4.13),'translation','y',.15,0+i*.04,.22+i*.04)
                box((0,0,0),(.40,.16,.16),'Crystal')
            for i in range(4):
                side=-1 if i<2 else 1
                slide=pivot(pref+f'shutter_slide_{i}',root,(side*(.38 if i%2 else 1.10),-.18,0),'translation','x',side*1.65,.62,1)
                p=pivot(pref+f'shutter_{i}',slide,kind='rotation',axis='y',amount=side*.48,start=.29,end=.65)
                box((0,0,2.04),(.70,.14,4.08),'DarkStone')
                for z in [.6,1.5,2.4,3.3]:glyph(['sun','river','moon','mountain'][i],(0,-.10,z),.20,'Cyan')
                for x in [-.29,.29]:box((x,-.10,2.04),(.045,.045,3.98),'Gold',.004)
        elif n==7:
            for i,r in enumerate([.5,.76,1.03]):
                lift=pivot(pref+f'orbit_lift_{i}',root,(0,-.24-i*.04,2.05),'translation','y',3.12,.32,.60)
                p=pivot(pref+f'orbit_{i}',lift,kind='rotation',axis='z',amount=math.pi*(i+1)*.6,start=i*.06,end=.36)
                ring((0,0,0),r,.030,'Bronze');gear((0,0,r),.10,8)
            track=pivot(pref+'disc_slide',root,(0,-.10,2.10),'translation','x',3.70,.48,1)
            p=pivot(pref+'disc_roll',track,kind='rotation',axis='z',amount=-3.70/2.08,start=.48,end=1)
            circular_panel(2.08,'compass')
            parent(root);box((2.1,.09,-.015),(7.4,.14,.030),'Bronze',.005)
        elif n==8:
            for i in range(4):
                p=pivot(pref+f'petals_{i}',root,(-1.10+i*.73,-.23,4.04),'rotation','x',-.9,0,.44)
                W.lathe('bronze votive petal',[(0,.08),(.19,.23),(.41,.17),(.59,0)],'Bronze',segments=10)
                glyph(['moon','seed','sun','star'][i],(0,-.18,.25),.12,'Gold')
            p=pivot(pref+'seal',root,(0,-.3,2.0),'translation','y',3.2,.27,.56);glyph('seed',(0,0,0),.56,'Amber')
            for i in range(4):
                p=pivot(pref+f'wing_{i}',root,(-1.08+i*.72,-.15,4.10),'rotation','x',math.pi/2,.49+i*.055,1)
                box((0,0,-2.04),(.70,.16,4.08),'Bronze')
                for z in [-.50,-1.35,-2.22,-3.1,-3.75]:
                    glyph(['moon','seed','sun','star'][i],(0,-.105,z),.20,'Gold')
        elif n==9:
            for i in range(4):
                p=pivot(pref+f'lock_{i}',root,(-1.08+i*.72,-.3,4.13),'translation','y',.2,i*.04,.25+i*.04)
                box((0,0,0),(.40,.12,.19),'Bronze');glyph(['star','rain','tree','gate'][i],(0,-.08,0),.10)
            for i in range(4):
                s=-1 if i%2==0 else 1;top=i//2
                p=pivot(pref+f'panel_{i}',root,(s*.72,-.16,1.02+top*2.04),'translation','y',4.25 if top else -4.25,.40+i*.075,1)
                box((0,0,0),(1.42,.18,2.01),'Stone')
                glyph(['star','rain','tree','gate'][i],(0,-.13,0),.40,'Bronze')
                for z in [-.69,.69]:W.tube('oracle fitted seam',[(-.59,-.12,z),(-.22,-.13,z+.13),(.16,-.12,z-.09),(.55,-.12,z+.04)],'Gold',.012)
        else:
            for i,r in enumerate([.43,.61,.78,.96,1.13]):
                lift=pivot(pref+f'ring_lift_{i}',root,(0,-.28-i*.022,2.08),'translation','y',3.3,.36+i*.035,.70+i*.028)
                p=pivot(pref+f'ring_{i}',lift,kind='rotation',axis='z',amount=(-1 if i%2 else 1)*math.pi*.75,start=i*.035,end=.41)
                ring((0,0,0),r,.025,'Gold');glyph(['dawn','feather','star','moon','gate'][i],(0,-.04,r),.08,'Cyan')
            for i in range(8):
                a=(i+.5)*math.tau/8
                p=pivot(pref+f'spiral_x_{i}',root,(0,-.15,2.05),'translation','x',math.sin(a)*4.4,.51+i*.025,1)
                p=pivot(pref+f'spiral_y_{i}',p,kind='translation',axis='y',amount=math.cos(a)*4.4,start=.51+i*.025,end=1)
                p=pivot(pref+f'segment_{i}',p,kind='rotation',axis='z',amount=.58,start=.37,end=.95)
                polygon_panel(wedge(i,8),'DarkStone')
                glyph(['dawn','feather','star','moon','gate','eye','seed','compass'][i],(math.sin(a)*1.10,-.14,math.cos(a)*1.10),.19,'Gold')
        finish_materials(root)


def pedestal(root,n,width=1.25,depth=.90,top=.78):
    parent(root)
    if n in [2,6,7,10]:
        W.lathe('carved circular instrument base',[(0,width*.39),(.10,width*.46),(.20,width*.34),(top-.12,width*.30),(top,width*.45)],'Stone',segments=20)
        ring((0,0,top-.06),width*.44,.020,'Bronze',False)
    else:
        box((0,0,.085),(width,depth,.17),'Stone',.033)
        box((0,.03,top*.47),(width*.75,depth*.75,top*.75),'DarkStone',.025)
        # The water-channel floor is at .826m. Only machine 05's cap is lower,
        # so the assembled pedestal cannot hide its real bronze troughs.
        box((0,0,top-.05 if n==5 else top),(width*.98,depth*.95,.15),'Stone',.018)
    for sx in [-1,1]:
        box((sx*width*.36,-depth*.37,top*.48),(.048,.048,top*.61),'Bronze',.008)


def control_button(name,root,pos,control,style,role='sequence-control'):
    p=pivot(name,root,pos,state_role=role,state_control=control)
    disk((0,0,0),.16,.065,'Bronze',False,16)
    glyph(style,(0,0,.045),.103,'Cyan',False)
    return p


def channel_mesh(path,owner,shape_name):
    parent(owner)
    owner['centerline']=[[x,.02,-y] for x,y,z in path]
    owner['water_width']=.16
    # Flat continuous floor and two real walls, with a shallow basin fillet.
    for index,(a,b) in enumerate(zip(path,path[1:])):
        a,b=Vector(a),Vector(b);direction=(b-a).normalized()
        lateral=Vector((-direction.y,direction.x,0))
        middle=(a+b)*.5;length=(b-a).length
        floor=box((middle.x,middle.y,-.018),(length+.016,.24,.048),'Bronze',.006)
        floor.rotation_euler.z=math.atan2(direction.y,direction.x)
        for s in [-1,1]:
            # An L's inner wall ends at the offset-line corner (.112m),
            # rather than crossing the adjoining .16m-wide liquid channel.
            # Free port ends retain the original .013m overlap margin.
            start_trim=end_trim=0
            if index>0:
                previous=(a-Vector(path[index-1])).normalized()
                if previous.cross(direction).z*s>.5:start_trim=.125
            if index<len(path)-2:
                following=(Vector(path[index+2])-b).normalized()
                if direction.cross(following).z*s>.5:end_trim=.125
            p=middle+lateral*(s*.112)+direction*((start_trim-end_trim)/2)
            wall=box((p.x,p.y,.058),(length+.026-start_trim-end_trim,.044,.17),'Stone',.006)
            wall.rotation_euler.z=math.atan2(direction.y,direction.x)
    for p in path[1:-1]:
        disk((p[0],p[1],-.018),.13,.05,'Bronze',False,16)
    owner['variant_value']=shape_name


def fixed_channel(name,root,gltf_path,role):
    p=pivot(name,root,water_role=role,state_role='fixed-water-path')
    # Build path at the same .82m elevation as variants; extras stay device-local.
    bp=[(x,-z,.82) for x,y,z in gltf_path]
    parent(p)
    for a,b in zip(bp,bp[1:]):
        av,bv=Vector(a),Vector(b);d=(bv-av).normalized();lat=Vector((-d.y,d.x,0));mid=(av+bv)/2
        o=box((mid.x,mid.y,.802),((bv-av).length+.01,.24,.048),'Bronze',.005);o.rotation_euler.z=math.atan2(d.y,d.x)
        for s in [-1,1]:
            q=mid+lat*s*.112;o=box((q.x,q.y,.878),((bv-av).length+.01,.044,.17),'Stone',.005);o.rotation_euler.z=math.atan2(d.y,d.x)
    p['centerline']=gltf_path;p['water_width']=.16
    return p


def hollow_pipe(a,b,glass=False):
    """Real open bore, annular ends and inner wall; not a solid rod."""
    av,bv=Vector(a),Vector(b);t=(bv-av).normalized()
    up=Vector((0,0,1)) if abs(t.z)<.85 else Vector((1,0,0))
    u=t.cross(up).normalized();v=t.cross(u).normalized();vertices=[];count=12
    for pt in [av,bv]:
        for radius in [.083,.061]:
            for i in range(count):
                q=pt+u*(math.cos(i*math.tau/count)*radius)+v*(math.sin(i*math.tau/count)*radius)
                vertices.append(tuple(q))
    faces=[]
    for i in range(count):
        j=(i+1)%count
        faces.extend([(i,j,2*count+j,2*count+i),
                      (count+i,3*count+i,3*count+j,count+j),
                      (i,count+i,count+j,j),
                      (2*count+i,2*count+j,3*count+j,3*count+i)])
    W.mesh('hollow inspection pipe' if glass else 'hollow bronze pressure pipe',vertices,faces,'Glass' if glass else 'Bronze')


def water_network(root):
    pref='d05_'
    supply=[[-4.9,.35,6],[-4.9,3.2,6],[-4.9,3.2,-.72],[-.8,3.2,-.72],[-.8,.84,-.72]]
    deliver=[[.8,.80,.72],[.8,3.20,.72],[4.68,3.20,.72],[4.68,3.20,-1],[4.68,.9,-1],[4.9,.9,-1],[5.12,.9,-1],[5.12,3.05,-1],[1.78,3.05,-4.9],[1.78,1.05,-4.9]]
    reverse_supply=[[-4.9,.35,6],[-4.9,3.2,6],[-4.9,3.2,-.72],[4.68,3.2,-.72],[4.68,3.2,-1],[4.68,.9,-1],[4.9,.9,-1],[5.12,.9,-1],[5.12,3.05,-1],[.8,3.05,-.72],[.8,.84,-.72]]
    reverse_return=[[-.8,.80,.72],[-.8,3.05,.72],[-4.68,3.05,.72],[-4.68,3.05,6],[-4.68,.35,6],[-4.9,.35,6]]
    paths={'forward_supply':supply,'forward_delivery':deliver,'reverse_supply':reverse_supply,'reverse_return':reverse_return}
    network=pivot(pref+'pipeline',root,navigation_role='overhead-route',state_role='overhead-pipeline')
    seen=set()
    for role,points in paths.items():
        pathnode=pivot(pref+role,network,water_role=role,state_role='network-water-path',navigation_role='overhead-route')
        pathnode['centerline']=points;pathnode['water_width']=.105
        parent(pathnode)
        for segment_index,(a,b) in enumerate(zip(points,points[1:])):
            key=tuple(sorted([tuple(a),tuple(b)]))
            if key in seen:continue
            seen.add(key)
            hotspot=None
            if abs(a[0]+4.9)<.03 and abs(b[0]+4.9)<.03 and max(a[2],b[2])>5.9:
                hotspot='wheel'
            elif min(a[0],b[0])>4.5 and min(a[2],b[2])>=-1.01 and max(a[2],b[2])<=-.71 and min(a[1],b[1])<1.1:
                hotspot='outlet'
            segment=pivot(pref+role+f'_section_{segment_index}',pathnode,navigation_role='overhead-route')
            if hotspot:segment['interaction_hotspot']=hotspot
            parent(segment)
            a,b=Vector((a[0],-a[2],a[1])),Vector((b[0],-b[2],b[1]))
            middle=(a+b)*.5
            # Inspection glass makes the physical flow visible at key sections.
            length=(b-a).length
            if length>1.5:
                direction=(b-a).normalized();c=middle-direction*.32;d=middle+direction*.32
                hollow_pipe(a,c);hollow_pipe(c,d,True);hollow_pipe(d,b)
                for pt in [c,d]:
                    rod(pt-direction*.025,pt+direction*.025,.11,'Gold',12)
            else:hollow_pipe(a,b)
            for pt in [a,b]:
                # Annular sleeves retain an open bore at every meeting port.
                # A solid decorative sphere here would plug the authored path.
                collar=W.ring('open-bore pressure junction sleeve',pt,.090,.016,'Bronze',segments=12)
                collar.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
        # Wall-free overhead braces, attached to actual existing endpoint stands.
    root['network_paths_json']=json.dumps(paths,separators=(',',':'))
    root['water_y']=.84
    root['network_world_anchor']='device position [0,0,-2.8]; existing room5 hotspot/gate coordinates'
    WATER_PATHS.update(paths)
    p=pivot('d05_outlet_sand',network,(4.9,1,.79),'translation','z',.3,state_step='flush-outlet',navigation_role='overhead-route',interaction_hotspot='outlet')
    box((0,0,0),(.30,.14,.08),'Ivory',.01)


def make_devices():
    for n in range(1,11):
        root=new_root(f'device_{n:02d}','device');pref=f'd{n:02d}_'
        pedestal(root,n,2.70 if n==5 else 2.48 if n in [3,4,9] else 1.40,1.56 if n==5 else 1.10 if n in [3,4,9] else 1.05)
        if n==1:
            parent(root);box((0,-.09,1.08),(.74,.35,.67),'Stone');glyph('gate',(0,-.28,1.12),.19,'Bronze')
            p=pivot(pref+'cam',root,(0,-.30,1.11),'rotation','z',math.pi/2,state_step='insert-key');gear((0,0,0),.23,10)
            p=pivot(pref+'bolt',root,(.34,-.24,1.08),'translation','x',.18,state_step='insert-key');box((0,0,0),(.29,.14,.095),'Bronze')
            slot(pref+'key_slot',root,(0,-.34,.91),'gate-key','insert-key')
        elif n==2:
            for i,r in enumerate([.23,.39,.57]):
                p=pivot(pref+f'ring_{i}',root,(0,-.04,1.29),'rotation','z',(-1 if i%2 else 1)*math.pi*(i+1)/3,state_step='attune-rings')
                ring((0,0,0),r,.024,'Gold');glyph(['dawn','feather','star'][i],(0,-.035,r),.07,'Bronze')
            slot(pref+'socket',root,(0,-.1,1.09),'resonance-stone','mount-resonance')
            for i,c in enumerate(['dawn','feather','star','moon']):control_button(pref+'control_'+c,root,(-.47+i*.31,-.35,.91),c,c)
        elif n==3:
            p=pivot(pref+'compass_pin',root,(-1.02,-.40,1.00),'rotation','z',math.pi/2,state_step='calibrate-compass')
            rod((0,0,-.15),(0,0,.15),.016,'Gold');box((0,0,.13),(.08,.06,.045),'Bronze')
            for i,x in enumerate([-.80,0,.80],1):
                p=pivot(pref+f'mirror_{i}',root,(x,0,.84),'rotation','y',math.tau,state_role='dial',state_control=f'mirror-{i}')
                p['beam_anchor_local']=[0,.73,.03]
                rod((0,0,0),(0,0,.86),.035,'Bronze');disk((0,0,.73),.29,.028,'Crystal',True,24);ring((0,-.025,.73),.32,.022,'Gold')
                glyph('compass',(0,.028,.73),.13,'Bronze')
            p=pivot(pref+'shutter',root,(-1.02,-.12,1.34),'translation','y',.42,state_step='trace-beam');box((0,0,0),(.17,.12,.34),'DarkStone')
            p['beam_anchor_local']=[0,0,.07]
            p=slot(pref+'crystal_slot',root,(-1.05,.03,.99),'focus-crystal','seat-crystal')
            p['beam_anchor_local']=[0,.15,0]
        elif n==4:
            p=pivot(pref+'zero_marker',root,(0,-.31,1.35),'translation','y',.11,state_step='zero-scale')
            box((0,0,0),(.13,.08,.18),'Gold');glyph('compass',(0,-.05,0),.05,'Bronze')
            parent(root);rod((0,0,.85),(0,0,1.68),.07,'Bronze');gear((0,-.10,1.53),.18,10)
            beam=pivot(pref+'beam',root,(0,0,1.52),'rotation','z',.25,state_role='balance-beam');box((0,0,0),(2.13,.14,.14),'Bronze')
            for i,s in enumerate([-1,1]):
                pan=pivot(pref+('pan_l' if s<0 else 'pan_r'),beam,(s*.88,0,-.56),state_role='balance-pan')
                for yy in [-.16,.16]:rod((0,yy,.50),(0,yy,0),.012,'Gold')
                W.lathe('actual suspended balance bowl',[(0,.13),(.05,.29),(.10,.32)],'Gold',segments=20)
                for j,xx in enumerate([-.12,.12]):
                    pivot(pref+f'weight_slot_{i*2+j}',pan,(xx,0,.105),state_role='weight-slot',installed_scale=.72)
            p=pivot(pref+'transport',root,(.18,-.10,1.57),'translation','x',.25,state_step='release-scale');box((0,0,0),(.45,.11,.08),'Bronze')
            p=pivot(pref+'latch',root,(0,-.30,.85),'translation','y',-.18,state_step='latch-scale');box((0,0,0),(.22,.19,.16),'Gold')
        elif n==5:
            # Only mechanism body is included in navigation footprint. Remote
            # vertical pipes sit inside the existing hotspot/gate footprints.
            parent(root);box((0,0,.76),(2.72,1.52,.11),'DarkStone',.02)
            for i,x in enumerate([-.8,0,.8],1):
                channel=pivot(pref+f'channel_{i}',root,(x,0,.82),state_role='channel',state_control=f'channel-{i}')
                shapes={
                    'straight':[(-.36,0,0),(.36,0,0)],'vertical':[(0,.36,0),(0,-.36,0)],
                    'right':[(0,.36,0),(0,0,0),(.36,0,0)] if i!=3 else [(-.36,0,0),(0,0,0),(0,.36,0)],
                    'left':[(0,-.36,0),(0,0,0),(.36,0,0)] if i==1 else [(-.36,0,0),(0,0,0),(0,-.36,0)],
                }
                for shape,path in shapes.items():
                    p=pivot(pref+f'channel_{i}_shape_'+shape,channel,variant_value=shape,state_role='channel-shape')
                    channel_mesh(path,p,shape)
                    p['default_visible']=shape=='vertical'
            fixed_channel(pref+'bridge_1',root,[[-.44,.84,0],[-.36,.84,0]],'bridge')
            fixed_channel(pref+'bridge_2',root,[[.36,.84,0],[.44,.84,0]],'bridge')
            for x,role in [(-.8,'forward'),(.8,'reverse')]:fixed_channel(pref+role+'_inlet',root,[[x,.84,-.72],[x,.84,-.36]],role+'_inlet')
            for x,role in [(.8,'forward'),(-.8,'reverse')]:fixed_channel(pref+role+'_outlet',root,[[x,.84,.36],[x,.84,.72]],role+'_outlet')
            for x,role in [(.8,'forward'),(-.8,'reverse')]:
                p=pivot(pref+'water_'+role,root,state_role='water-storage')
                p['water_bounds']=[x,.55,.72,.44,.25,.14]
                parent(p);box((x,-.72,.55),(.49,.14,.05),'Bronze')
                for xx in [x-.245,x+.245]:box((xx,-.72,.67),(.035,.14,.27),'Stone',.006)
            p=pivot(pref+'float',root,(.8,-.72,.63),'translation','y',.22,state_step='release-water')
            disk((0,0,0),.075,.045,'Gold',False,16);rod((0,0,0),(0,0,.35),.014,'Bronze')
            p=pivot(pref+'flush_sand',root,(-.8,-.72,.69),'translation','z',.30,state_step='flush-outlet');box((0,0,0),(.33,.10,.09),'Ivory')
            p=pivot(pref+'valve',root,(0,-.56,1.01),'rotation','z',math.pi/2,state_step='release-water')
            gear((0,0,0),.14,8);p['installed_item_id']='water-wheel';p['install_step']='fit-wheel';p['installed_scale']=1.0
            water_network(root)
        elif n==6:
            for i,c in enumerate(['sun','river','moon','mountain']):
                x,y=[(-.43,-.25),(.43,-.25),(.43,.25),(-.43,.25)][i]
                p=pivot(pref+'lamp_'+c,root,(x,y,.84),state_role='lamp',state_control=c)
                disk((0,0,0),.13,.10,'Bronze',False,12);W.sphere('actual caged glowing lens',(0,0,.20),(.085,.085,.17),'Cyan',12,8)
                for s in [-1,1]:rod((s*.10,0,.03),(s*.10,0,.34),.01,'Gold')
                glyph(c,(0,-.13,.18),.08,'Gold')
            slot(pref+'core_slot',root,(0,0,1.08),'light-core','socket-core')
            for x,role,step in [(-.28,'pulse','record-pulse'),(.28,'seal','seal-light')]:
                p=pivot(pref+'memory_'+role,root,(x,-.42,.92),'translation','z',-.06,state_role='memory',state_step=step)
                box((0,0,0),(.20,.06,.17),'Crystal');glyph('sun' if role=='pulse' else 'moon',(0,-.045,0),.062)
        elif n==7:
            for r,c,z in [(.26,'inner',.96),(.45,'middle',.91),(.64,'outer',.86)]:
                p=pivot(pref+'ring_'+c,root,(0,0,z),'rotation','y',math.tau,state_role='dial',state_control=c)
                ring((0,0,0),r,.033,'Bronze',False,32)
                for i in range(8):
                    a=i*math.tau/8;rod((r*math.cos(a),r*math.sin(a),0),((r-.065)*math.cos(a),(r-.065)*math.sin(a),0),.012,'Gold')
                glyph('compass',(0,-r+.11,.05),.075,'Gold',False)
            slot(pref+'chart_slot',root,(0,.10,1.05),'star-chart','mount-chart')
            p=pivot(pref+'axis_lock',root,(.51,-.21,1.05),'translation','x',.20,state_step='release-axis');box((0,0,0),(.29,.10,.13),'Bronze')
            p=pivot(pref+'orbit_lock',root,(-.51,-.21,1.05),'translation','x',.18,state_step='lock-orbit');box((0,0,0),(.29,.10,.13),'Gold')
        elif n==8:
            for s in [-1,1]:
                p=pivot(pref+('ember_blessing_l' if s<0 else 'ember_blessing_r'),root,(s*.25,-.43,.98),'rotation','z',s*math.pi/2,state_role='memory',state_step='bless-embers')
                ring((0,0,0),.13,.022,'Silver');glyph('seed',(0,-.035,0),.065,'Silver')
                rod((0,0,-.16),(0,0,.16),.012,'Silver')
            for i,c in enumerate(['moon','seed','sun','star']):
                a=i*math.tau/4+math.pi/4;x,y=.48*math.cos(a),.48*math.sin(a)
                p=pivot(pref+'basin_'+c,root,(x,y,.83),state_role='sequence-control',state_control=c)
                W.lathe('unique votive bowl',[(0,.09),(.08,.18),(.18,.21),(.23,.21)],'Bronze',segments=16)
                glyph(c,(0,-.22,.14),.075,'Gold')
                W.sphere('votive memory ember',(0,0,.225),(.085,.085,.025),'Amber',10,6)
                p=pivot(pref+f'petal_{i}',p,(0,0,.22),'rotation','x',-.6,state_step='bind-fire')
                for j in range(4):
                    a=j*math.tau/4;rod((.08*math.cos(a),.08*math.sin(a),0),(.16*math.cos(a),.16*math.sin(a),.13),.012,'Gold')
            slot(pref+'flint_slot',root,(0,0,.91),'ritual-flint','place-flint')
        elif n==9:
            for s in [-1,1]:
                p=pivot(pref+('foundation_l' if s<0 else 'foundation_r'),root,(s*1.12,-.15,.71),'translation','x',-s*.16,state_step='fix-foundation')
                box((0,0,0),(.16,.24,.30),'Bronze');rod((0,-.15,-.08),(0,-.15,.08),.016,'Gold')
            parent(root);box((0,.16,1.24),(2.25,.12,.97),'Stone')
            for i in range(1,5):
                p=pivot(pref+f'slot_{i}',root,(-.78+(i-1)*.52,-.12,1.1),state_role='arrangement-slot',state_control=f'slot-{i}',installed_scale=1.0)
                box((0,0,0),(.45,.19,.38),'Bronze');box((0,-.12,0),(.39,.045,.32),'DarkStone')
            for s in [-1,1]:
                p=pivot(pref+('brace_l' if s<0 else 'brace_r'),root,(s*1.03,-.22,1.19),'translation','x',s*.20,state_step='brace-mural')
                box((0,0,0),(.12,.16,.97),'Gold')
            p=pivot(pref+'press',root,(0,-.26,1.69),'translation','z',-.10,state_step='press-memory');box((0,0,0),(2.06,.19,.14),'Bronze')
        else:
            for i,c in enumerate(['dawn','feather','star','moon','gate']):
                a=i*math.tau/5;x,y=.48*math.cos(a),.48*math.sin(a)
                p=pivot(pref+'resonator_'+c,root,(x,y,.91),state_role='sequence-control',state_control=c)
                disk((0,0,0),.14,.09,'Gold',False,20);W.lathe('echo resonator horn',[(.04,.045),(.26,.05),(.45,.11),(.49,.15)],'Bronze',segments=12)
                glyph(c,(0,-.13,.20),.066,'Cyan')
                p=pivot(pref+f'memory_ring_{i}',p,(0,-.01,.31),'rotation','z',.4,state_step='store-journey' if i<3 else 'wake-heart')
                ring((0,0,0),.095,.012,'Gold')
            slot(pref+'echo_slot',root,(0,0,1.15),'echo-seal','mount-seal')
        finish_materials(root)


def lectern(root,style,kind='slab'):
    parent(root)
    if kind=='floor':
        box((0,0,-.003),(.82,.82,.012),'DarkStone',.004)
        glyph(style,(0,0,.007),.29,'Bronze',False)
        root['nonblocking']=True
        return
    box((0,0,.07),(.62,.56,.14),'Stone',.025)
    rod((0,.08,.12),(0,.08,.85),.053,'Bronze')
    if kind=='book':
        for s in [-1,1]:
            o=box((s*.17,-.015,1.01),(.34,.38,.045),'Ivory',.005);o.rotation_euler.y=s*.20
            o=box((s*.17,.0,.976),(.38,.42,.035),'Wood',.010);o.rotation_euler.y=s*.20
            for i in range(5):rod((s*.055,-.15+i*.068,1.045),(s*.28,-.15+i*.068,1.095),.003,'Bronze',6)
        glyph(style,(0,-.23,1.0),.08,'Gold')
    elif kind=='scroll':
        box((0,0,1.0),(.63,.31,.05),'Ivory',.005)
        for x in [-.32,.32]:rod((x,-.20,1.035),(x,.20,1.035),.035,'Wood',12)
        glyph(style,(0,0,1.032),.13,'Bronze',False)
    else:
        box((0,.03,1.08),(.64,.17,.62),'Stone',.025)
        box((0,-.067,1.08),(.52,.04,.50),'DarkStone',.012)
        glyph(style,(0,-.103,1.08),.20,'Gold')


def make_props():
    for n,ids in PROP_IDS.items():
        for ident in ids:
            root=new_root(f'prop_{n:02d}_{ident.replace("-","_")}','hotspot-prop')
            root['hotspot_id']=ident;root['level_id']=n
            if n==1 and ident=='guardian':
                parent(root);disk((0,0,.08),.32,.16,'Stone',False,16)
                W.lathe('guardian carved robe',[(.12,.24),(.6,.18),(1.04,.14),(1.31,.20)],'Stone',segments=12)
                W.sphere('guardian hood',(0,0,1.50),(.18,.15,.23),'DarkStone',14,8)
                glyph('gate',(0,-.16,.80),.13,'Bronze')
                rod((-.15,0,1.15),(-.22,-.19,.92),.048,'Stone')
                p=pivot('p01_hand',root,(.17,-.06,1.08),'rotation','x',-.7,state_step='turn-guardian')
                rod((0,0,0),(.04,-.13,-.20),.05,'Stone')
                W.sphere('actual hinged guardian palm',(.04,-.17,-.20),(.07,.09,.045),'Stone',12,6)
            elif n==2 and ident=='mural':
                lectern(root,'feather')
                parent(root);box((0,.055,1.13),(1.10,.20,.78),'Stone',.030)
                for i,c in enumerate(['dawn','feather','star','feather']):glyph(c,(-.39+i*.26,-.06,1.12),.09,'Gold')
                p=pivot('p02_moss',root,(0,-.115,1.12),'translation','y',-.45,state_step='trace-mural')
                for i in range(7):
                    W.sphere('individual covering moss clump',(-.45+i*.15,0,.11*math.sin(i)),(.13,.035,.10),'Moss',8,6)
            elif ident in ['socket','frame','axis','channels','basins','ring']:
                lectern(root,{'socket':'sun','frame':'compass','axis':'compass','channels':'river','basins':'seed','ring':'gate'}[ident])
                parent(root);ring((0,-.13,1.09),.25,.026,'Bronze')
                root['related_device']=f'device_{n:02d}'
            elif n==5 and ident=='outlet':
                parent(root);box((0,0,.075),(.61,.55,.15),'Stone')
                for x in [-.22,.22]:rod((x,0,.14),(x,0,.91),.045,'Bronze')
                disk((0,0,.90),.22,.25,'Bronze');ring((0,-.15,.90),.18,.025,'Gold')
                glyph('river',(0,-.17,.90),.12,'Cyan')
                root['related_device']='device_05';root['pipeline_connection']=[4.9,.9,-1]
            elif ident in ['diary','scribe','poem','margin','return']:
                lectern(root,'feather' if ident in ['diary','scribe'] else 'seed' if n==8 else 'gate','book' if ident in ['diary','return'] else 'scroll')
            elif n==3 and ident=='floor':lectern(root,'compass','floor')
            elif ident=='scale':
                lectern(root,'compass','book');parent(root)
                for i in range(7):rod((-.21+i*.07,-.18,.45),(-.21+i*.07,-.18,.57),.008,'Gold')
            elif ident in ['rule','target','reset']:
                lectern(root,'sun' if ident=='rule' else 'moon' if ident=='target' else 'eye')
                parent(root)
                for i in range(4):
                    x=-.21+i*.14;disk((x,-.123,.93),.045,.022,'Cyan' if i in [0,2] else 'Bronze',True,12)
                if ident=='rule':W.tube('actual paired lamp wiring',[(-.21,-.14,.93),(-.14,-.15,.78),(-.07,-.14,.93)],'Gold',.012)
            elif ident=='north':
                lectern(root,'compass');parent(root);glyph('compass',(0,-.13,.54),.15,'Cyan')
            elif ident=='story':
                lectern(root,'tree');parent(root)
                for i,c in enumerate(['star','rain','tree','gate']):glyph(c,(-.23+i*.155,-.14,1.18),.055,'Bronze')
            else:lectern(root,{'lock':'gate','inscription':'sun','map':'river','echo':'moon'}.get(ident,'eye'))
            finish_materials(root)


def make_bases():
    for n in range(1,11):
        root=new_root(f'base_{n:02d}','pickup-base');parent(root)
        disk((0,0,.065),.32,.13,'Stone',False,16)
        if n==1:
            box((0,0,.35),(.46,.42,.48),'DarkStone');box((0,0,.64),(.63,.57,.10),'Stone')
            p=pivot('b01_sand',root,(0,0,.73),'translation','z',.45,state_step='sweep-sand')
            for i in range(11):W.sphere('actual loose sealed sand',(.17*math.sin(i*2.4),.16*math.cos(i*1.5),.015*(i%3)),(.10,.09,.035),'Ivory',8,6)
        elif n==2:
            for i in range(5):
                a=i*math.tau/5;W.tube('silver root cradle',[(0,0,.10),(.18*math.cos(a),.18*math.sin(a),.31),(.25*math.cos(a+.2),.25*math.sin(a+.2),.66)],'Moss',.025)
            ring((0,0,.67),.20,.026,'Bronze',False)
        elif n==3:
            for s in [-1,1]:rod((s*.22,0,.13),(s*.12,0,.68),.045,'Bronze')
            disk((0,0,.66),.16,.06,'Crystal',False,12)
        elif n==4:
            box((0,0,.30),(.37,.37,.48),'Stone');box((0,0,.64),(.55,.55,.11),'Bronze')
            glyph('compass',(0,-.21,.32),.10,'Gold')
        elif n==5:
            W.lathe('shallow pool pickup pedestal',[(.12,.28),(.25,.30),(.29,.20),(.64,.13)],'Stone',segments=20)
            disk((0,0,.69),.24,.035,'Water',False,24);ring((0,0,.68),.27,.025,'Bronze',False)
        elif n==6:
            for s in [-1,1]:rod((s*.21,0,.12),(s*.21,0,.68),.02,'Gold')
            for z in [.22,.46,.67]:ring((0,0,z),.20,.022,'Bronze',False)
            disk((0,0,.66),.13,.045,'Crystal',False,16)
        elif n==7:
            rod((0,0,.13),(0,0,.61),.075,'Bronze');box((0,0,.67),(.58,.41,.09),'Ivory')
            for x in [-.27,.27]:rod((x,-.21,.72),(x,.21,.72),.025,'Bronze')
        elif n==8:
            W.lathe('votive flint cup',[(.13,.18),(.33,.11),(.57,.25),(.68,.28)],'Bronze',segments=16)
            for i in range(4):a=i*math.tau/4;rod((.22*math.cos(a),.22*math.sin(a),.45),(.29*math.cos(a),.29*math.sin(a),.72),.018,'Gold')
        elif n==9:
            box((0,0,.32),(.45,.43,.50),'Stone');box((0,0,.66),(.60,.55,.10),'DarkStone')
            for x in [-.24,.24]:box((x,0,.73),(.055,.44,.08),'Bronze')
        else:
            for i in range(3):
                a=i*math.tau/3;rod((.24*math.cos(a),.24*math.sin(a),.13),(.15*math.cos(a),.15*math.sin(a),.67),.029,'Gold')
            ring((0,0,.65),.21,.035,'Bronze',False);disk((0,0,.68),.15,.025,'Cyan',False,24)
        root['pickup_height']=.72
        finish_materials(root)


def make_relics():
    # Same stable IDs, stronger profiles. Original 16 models/icons stay intact.
    W.make_relics()
    for ident,obj in W.RELICS.items():
        ASSETS[ident]=obj;obj['asset_kind']='relic';parent(obj)
        if ident.startswith('weight-'):
            for child in list(obj.children):
                if child.type=='MESH':bpy.data.objects.remove(child,do_unlink=True)
            value={'weight-one':1,'weight-two':2,'weight-three':3,'weight-five':5}[ident]
            if value==1:
                disk((0,0,.07),.11,.14,'Stone',False,20)
                rod((0,0,.14),(0,0,.27),.025,'Bronze');disk((0,0,.27),.060,.025,'Gold',False,12)
            elif value==2:
                box((0,0,.08),(.24,.17,.16),'Stone',.018)
                for x in [-.14,.14]:box((x,0,.11),(.065,.16,.12),'Bronze',.005)
            elif value==3:
                W.lathe('triangular calibrated pyramid',[(0,.17),(.04,.18),(.22,.075)],'Stone',segments=3)
                for i in range(3):a=i*math.tau/3;box((.16*math.cos(a),.16*math.sin(a),.095),(.09,.09,.14),'Bronze',.008)
            else:
                W.lathe('fivefold tall calibrated weight',[(0,.16),(.035,.17),(.19,.15),(.24,.11)],'Stone',segments=5)
                for i in range(5):a=i*math.tau/5;rod((.14*math.cos(a),.14*math.sin(a),.08),(.18*math.cos(a),.18*math.sin(a),.24),.020,'Gold')
            for i in range(value):
                xx=(i-(value-1)/2)*.027;rod((xx,-.045,.25),(xx,.045,.25),.004,'Cyan',6)
        elif ident=='gate-key':
            glyph('tree',(0,-.060,.40),.08,'Bronze')
        elif ident=='resonance-stone':
            for s in [-1,1]:rod((s*.13,0,.06),(s*.19,0,.17),.018,'Bronze')
        elif ident=='focus-crystal':
            for s in [-1,1]:rod((s*.06,0,.06),(s*.14,0,.16),.017,'Gold')
        elif ident=='water-wheel':
            for s in [-1,1]:box((s*.19,0,.20),(.055,.05,.15),'Bronze',.008)
        elif ident=='star-chart':
            W.tube('drawn constellation lines',[(-.11,.09,.052),(0,0,.052),(.12,.08,.052),(.10,-.10,.052)],'Bronze',.003)
        elif ident.startswith('shard-'):
            for child in list(obj.children):
                if child.type=='MESH':bpy.data.objects.remove(child,do_unlink=True)
            i=['shard-star','shard-rain','shard-tree','shard-gate'].index(ident)
            profiles=[
                [(-.17,-.13),(.02,-.15),(.17,-.02),(.10,.13),(-.04,.08),(-.16,.15)],
                [(-.11,-.18),(.12,-.15),(.17,.06),(.05,.17),(-.13,.06)],
                [(-.17,-.09),(-.04,-.15),(.16,-.12),(.12,.16),(-.01,.10),(-.16,.17)],
                [(-.16,-.14),(.15,-.10),(.18,.12),(.07,.18),(-.03,.16),(-.14,.04)],
            ]
            pts=profiles[i];cnt=len(pts);verts=[(x,y,z) for z in [0,.058] for x,y in pts]
            faces=[tuple(reversed(range(cnt))),tuple(range(cnt,2*cnt))]+[(j,(j+1)%cnt,(j+1)%cnt+cnt,j+cnt) for j in range(cnt)]
            W.mesh('individual fitted oracle fragment',verts,faces,'Stone',False)
            glyph(['star','rain','tree','gate'][i],(0,0,.072),.085,'Bronze',False)
            W.tube('fragment surviving border',[(pts[0][0]*.82,pts[0][1]*.82,.066),(pts[1][0]*.82,pts[1][1]*.82,.066),(pts[2][0]*.82,pts[2][1]*.82,.066)],'Gold',.006)
        elif ident=='echo-seal':
            for i in range(8):a=i*math.tau/8;rod((.17*math.cos(a),.17*math.sin(a),.02),(.21*math.cos(a),.21*math.sin(a),.02),.011,'Gold')
        finish_materials(obj)


def excluded_from_body(obj,root):
    while obj is not None and obj!=root:
        if obj.get('navigation_role')=='overhead-route':return True
        obj=obj.parent
    return False


def points_for(root,human=False):
    result=[]
    for obj in root.children_recursive:
        if obj.type!='MESH' or (human and excluded_from_body(obj,root)):continue
        vertices=[obj.matrix_world @ v.co for v in obj.data.vertices]
        if not human:result.extend(vertices);continue
        result.extend(v for v in vertices if -.02<=v.z<=1.8)
        for edge in obj.data.edges:
            a,b=(vertices[i] for i in edge.vertices)
            if abs(a.z-b.z)<1e-9:continue
            for z in [0,1.8]:
                t=(z-a.z)/(b.z-a.z)
                if 0<=t<=1:result.append(a.lerp(b,t))
    return result


def gltf_bounds(pts):
    lo=[min(p[i] for p in pts) for i in range(3)];hi=[max(p[i] for p in pts) for i in range(3)]
    return {'min':[lo[0],lo[2],-hi[1]],'max':[hi[0],hi[2],-lo[1]]}


def metadata():
    bpy.context.view_layer.update()
    for name,root in ASSETS.items():
        pts=points_for(root,True)
        if not pts:pts=points_for(root)
        bb=gltf_bounds(pts)
        root['footprint_width']=bb['max'][0]-bb['min'][0]
        root['footprint_depth']=bb['max'][2]-bb['min'][2]
        root['footprint_center_x']=(bb['max'][0]+bb['min'][0])/2
        root['footprint_center_z']=(bb['max'][2]+bb['min'][2])/2
        root['footprint_scope']='Actual geometry intersecting human-height 0..1.8m; overhead pipeline excluded, endpoint risers use existing hotspot/gate colliders'


def apply_motion(root,progress,home):
    for obj in root.children_recursive:
        if 'motion_kind' not in obj:continue
        if obj.name not in home:home[obj.name]=(obj.location.copy(),obj.rotation_euler.copy())
        loc,rot=home[obj.name];obj.location=loc;obj.rotation_euler=rot
        a=float(obj.get('motion_start',0));b=float(obj.get('motion_end',1))
        t=max(0,min(1,(progress-a)/max(.0001,b-a)))
        t=t*t*(3-2*t);amount=float(obj['motion_amount'])*t
        axis={'x':0,'y':2,'z':1}[obj['motion_axis']];sign=-1 if obj['motion_axis']=='z' else 1
        if obj['motion_kind']=='translation':obj.location[axis]+=sign*amount
        else:obj.rotation_euler[axis]+=sign*amount
    bpy.context.view_layer.update()


def proof_studio():
    camera=W.studio();s=bpy.context.scene;s.cycles.device='CPU';s.cycles.samples=12
    s.render.film_transparent=False;s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.65
    return camera


def render_proofs(proof,icons=False):
    camera=proof_studio();s=bpy.context.scene;home={}
    for obj in bpy.data.objects:
        if obj.type=='MESH':obj.hide_render=True
    def show(root):
        for obj in root.children_recursive:
            if obj.type=='MESH':obj.hide_render=False
    # Ten full size closed mechanisms and distinct gates in two plates.
    for page in range(2):
        selected=[]
        for col,n in enumerate(range(page*5+1,page*5+6)):
            gate=ASSETS[f'gate_{n:02d}'];device=ASSETS[f'device_{n:02d}']
            gate.location=(col*5.2-10.4,0,0);device.location=(col*5.2-10.4,-2.1,0)
            show(gate);show(device);selected.extend([gate,device])
            if n==5:
                for obj in device.children_recursive:
                    if excluded_from_body(obj,device) and obj.type=='MESH':obj.hide_render=True
            for obj in device.children_recursive:
                if obj.get('state_role')=='channel-shape' and obj.get('variant_value')!='vertical':
                    for child in obj.children_recursive:
                        if child.type=='MESH':child.hide_render=True
        camera.location=(1,-22,9);camera.data.ortho_scale=28;W.aim(camera,(0,-.1,2.1))
        s.render.resolution_x=1800;s.render.resolution_y=640;s.render.filepath=str(proof/f'gate-device-{page+1}.png')
        bpy.ops.render.render(write_still=True)
        for obj in selected:
            for child in obj.children_recursive:
                if child.type=='MESH':child.hide_render=True
            obj.location=(0,0,0)
    # True coordinate network, inspected from a room-scale first-person height.
    device=ASSETS['device_05'];gate=ASSETS['gate_05'];device.location=(0,2.8,0);gate.location=(0,7.7,0)
    show(device);show(gate)
    for obj in device.children_recursive:
        if obj.get('state_role')=='channel-shape':
            chosen={'channel-1':'right','channel-2':'straight','channel-3':'left'}[obj.parent['state_control']]
            for child in obj.children_recursive:
                if child.type=='MESH':child.hide_render=obj['variant_value']!=chosen
    camera.data.type='PERSP';camera.data.lens=24;camera.location=(-2.8,-4.5,1.65);W.aim(camera,(0,2.2,1.8))
    s.render.resolution_x=1440;s.render.resolution_y=960;s.render.filepath=str(proof/'water-network-player-eye.png')
    bpy.ops.render.render(write_still=True)
    for root in [device,gate]:
        for obj in root.children_recursive:
            if obj.type=='MESH':obj.hide_render=True
        root.location=(0,0,0)
    # Open rigs demonstrate net clearance independently of runtime animation.
    camera.data.type='ORTHO'
    for page in range(2):
        selected=[]
        for col,n in enumerate(range(page*5+1,page*5+6)):
            gate=ASSETS[f'gate_{n:02d}'];gate.location=(col*7.5-15,0,0);show(gate);apply_motion(gate,1,home);selected.append(gate)
        camera.location=(0,-25,9);camera.data.ortho_scale=40;W.aim(camera,(0,0,2.6))
        s.render.resolution_x=1800;s.render.resolution_y=640;s.render.filepath=str(proof/f'gates-open-{page+1}.png')
        bpy.ops.render.render(write_still=True)
        for gate in selected:
            apply_motion(gate,0,home);gate.location=(0,0,0)
            for obj in gate.children_recursive:
                if obj.type=='MESH':obj.hide_render=True
    if icons:
        s.render.film_transparent=True;camera.data.type='ORTHO'
        target=ROOT/'public/images/temple-mechanics/items';target.mkdir(parents=True,exist_ok=True)
        for ident in W.ITEMS:
            W.render_asset(ASSETS[ident],target/(ident+'.png'),camera,256)
    for obj in bpy.data.objects:
        if obj.type=='MESH':obj.hide_render=False


def save_source(path):
    bpy.context.preferences.filepaths.save_version=0
    for kind,caption in [('gate','01 Ten mechanical gate rigs'),('device','02 Ten puzzle machines'),('hotspot-prop','03 Named clue props'),('pickup-base','04 Unique pickup supports'),('relic','05 Original upgraded stable-ID relics')]:
        col=bpy.data.collections.new(caption);bpy.context.scene.collection.children.link(col)
        for root in ASSETS.values():
            if root['asset_kind']!=kind:continue
            childcol=bpy.data.collections.new(root.name+' editable rig');col.children.link(childcol)
            for obj in [root]+list(root.children_recursive):
                childcol.objects.link(obj)
                for old in list(obj.users_collection):
                    if old!=childcol:old.objects.unlink(obj)
            childcol.hide_viewport=root.name!='device_05'
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)


def record_render_outputs(source_dir,proof):
    path=source_dir/'mechanics-kit.manifest.json';info=json.loads(path.read_text(encoding='utf-8'))
    icons=[]
    for ident in W.ITEMS:
        icon=ROOT/'public/images/temple-mechanics/items'/(ident+'.png')
        img=bpy.data.images.load(str(icon),check_existing=False)
        pixels=list(img.pixels);alpha=pixels[3::4]
        icons.append({'id':ident,'path':str(icon.relative_to(ROOT)).replace('\\','/'),'bytes':icon.stat().st_size,
                      'sha256':hashlib.sha256(icon.read_bytes()).hexdigest(),'size':list(img.size),
                      'transparent_pixels':sum(a<.01 for a in alpha),'visible_pixels':sum(a>.01 for a in alpha)})
        bpy.data.images.remove(img)
    info['rendered_icons']=icons
    info['render_model_sha256']=info['glb']['sha256'];info['render_source_sha256']=info['source']['sha256']
    info['proofs']=[{'path':str(p.relative_to(ROOT)).replace('\\','/'),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(proof.glob('*.png'))]
    path.write_text(json.dumps(info,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')


def glb_geometry_signatures(path,names):
    """Hash actual template transforms/materials/decoded accessor bytes.

    Buffer offsets and accessor indices can change on re-export; their actual
    vertex/index values cannot. This proves existing relic renders can be
    reused after a change limited to a different architectural template.
    """
    raw=path.read_bytes();size=struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:20+size]);binary=raw[28+size:]
    widths={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
    bytes_per={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}
    def accessor(index):
        a=doc['accessors'][index];v=doc['bufferViews'][a['bufferView']]
        length=widths[a['type']]*bytes_per[a['componentType']]
        offset=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',length)
        return b''.join(binary[offset+i*stride:offset+i*stride+length] for i in range(a['count']))
    def nodes(index):
        n=doc['nodes'][index]
        yield n
        for child in n.get('children',[]):yield from nodes(child)
    result={}
    for name in names:
        h=hashlib.sha256();index=next(i for i,n in enumerate(doc['nodes']) if n.get('name')==name)
        for n in nodes(index):
            h.update(json.dumps({k:n[k] for k in ['name','translation','rotation','scale','matrix'] if k in n},sort_keys=True).encode())
            if 'mesh' not in n:continue
            for prim in doc['meshes'][n['mesh']]['primitives']:
                h.update(json.dumps(doc['materials'][prim['material']],sort_keys=True).encode())
                for semantic,ai in sorted(prim['attributes'].items()):
                    h.update(semantic.encode());h.update(accessor(ai))
                h.update(accessor(prim['indices']))
        result[name]=h.hexdigest()
    return result


def lower_water_deck(root):
    """Move only two connected mesh islands in the already joined source."""
    changes=[]
    wanted=[('channel deck',2.72,1.52,.915,.815),('pedestal cap',2.646,1.482,.855,.805)]
    for obj in root.children:
        if obj.type!='MESH':continue
        adjacency={v.index:[] for v in obj.data.vertices}
        for edge in obj.data.edges:
            a,b=edge.vertices;adjacency[a].append(b);adjacency[b].append(a)
        pending=set(adjacency)
        while pending:
            stack=[pending.pop()];component=[]
            while stack:
                index=stack.pop();component.append(index)
                for other in adjacency[index]:
                    if other in pending:pending.remove(other);stack.append(other)
            pts=[obj.matrix_world @ obj.data.vertices[i].co for i in component]
            lo=Vector(tuple(min(p[a] for p in pts) for a in range(3)))
            hi=Vector(tuple(max(p[a] for p in pts) for a in range(3)))
            for label,width,depth,oldtop,newtop in wanted:
                if abs(hi.x-lo.x-width)>.002 or abs(hi.y-lo.y-depth)>.002:continue
                if min(abs(hi.z-oldtop),abs(hi.z-newtop))>.002:continue
                shift=newtop-hi.z
                if abs(shift)<.000001:shift=0
                local=obj.matrix_world.inverted().to_3x3() @ Vector((0,0,shift))
                for index in component:obj.data.vertices[index].co+=local
                changes.append({'part':label,'vertices':len(component),'old_top':hi.z,'new_top':newtop,'shift':shift})
    assert len(changes)==2 and {c['part'] for c in changes}=={n[0] for n in wanted},changes
    bpy.context.view_layer.update()
    return changes


def clear_channel_inner_corners(root):
    """Shorten only joined inner-wall end vertices, preserving their bevel."""
    changes=[]
    for owner in root.children_recursive:
        if owner.get('state_role')!='channel-shape' or owner.get('variant_value') not in ['right','left']:continue
        path=[Vector((p[0],-p[2],0)) for p in owner['centerline']]
        specifications=[]
        for index,(a,b) in enumerate(zip(path,path[1:])):
            direction=(b-a).normalized();lateral=Vector((-direction.y,direction.x,0));length=(b-a).length
            for side in [-1,1]:
                start_trim=end_trim=0
                if index>0 and (a-path[index-1]).normalized().cross(direction).z*side>.5:start_trim=.125
                if index<len(path)-2 and direction.cross((path[index+2]-b).normalized()).z*side>.5:end_trim=.125
                if start_trim or end_trim:
                    old=(a+b)/2+lateral*(side*.112);old.z=.058
                    specifications.append((index,direction,old,length+.026,start_trim,end_trim))
        found=[]
        for obj in owner.children:
            if obj.type!='MESH':continue
            relative=owner.matrix_world.inverted() @ obj.matrix_world
            back=relative.inverted().to_3x3();adjacency={v.index:[] for v in obj.data.vertices}
            for edge in obj.data.edges:
                a,b=edge.vertices;adjacency[a].append(b);adjacency[b].append(a)
            pending=set(adjacency)
            while pending:
                stack=[pending.pop()];component=[]
                while stack:
                    index=stack.pop();component.append(index)
                    for other in adjacency[index]:
                        if other in pending:pending.remove(other);stack.append(other)
                points=[relative @ obj.data.vertices[i].co for i in component]
                center=sum(points,Vector())/len(points)
                for segment,direction,old,length,start_trim,end_trim in specifications:
                    new=old+direction*((start_trim-end_trim)/2)
                    extent=max(p.dot(direction) for p in points)-min(p.dot(direction) for p in points)
                    if (center-old).length<.0002 and abs(extent-length)<.0002:
                        for index,point in zip(component,points):
                            positive=(point-old).dot(direction)>0
                            amount=-end_trim if positive else start_trim
                            obj.data.vertices[index].co+=back @ (direction*amount)
                        found.append(segment)
                        changes.append({'node':owner.name,'segment':segment,'vertices':len(component),'start_trim':start_trim,'end_trim':end_trim})
                    elif (center-new).length<.0002 and abs(extent-(length-start_trim-end_trim))<.0002:
                        found.append(segment)
                        changes.append({'node':owner.name,'segment':segment,'vertices':len(component),'start_trim':start_trim,'end_trim':end_trim,'already_correct':True})
        assert len(found)==2 and len(set(found))==2,(owner.name,found)
    assert len(changes) in [0,12],changes
    bpy.context.view_layer.update()
    return changes


def manifest(path,source):
    raw=path.read_bytes();size=struct.unpack_from('<I',raw,12)[0];doc=json.loads(raw[20:20+size])
    triangles=sum(doc['accessors'][p['indices']]['count']//3 for mesh in doc['meshes'] for p in mesh['primitives'])
    entries=[]
    for name,root in ASSETS.items():
        entries.append({'name':name,'kind':root['asset_kind'],'gltf_bounds':gltf_bounds(points_for(root)),
                        'footprint_width':root['footprint_width'],'footprint_depth':root['footprint_depth'],
                        'footprint_center_x':root['footprint_center_x'],'footprint_center_z':root['footprint_center_z'],
                        'motions':[{'name':o.name,**{k:o[k] for k in ['motion_kind','motion_axis','motion_amount','motion_start','motion_end']}} for o in root.children_recursive if 'motion_kind' in o]})
    return {'generator':'tools/blender/build_temple_mechanics.py','blender_version':bpy.app.version_string,
            'license':'Original NOCTIS Blender geometry. Existing original cinematic limestone maps reused read-only; no downloaded or paid meshes.',
            'units':'metres; glTF Y-up, +Z front; static closed rig, runtime metadata, no baked animation clip',
            'source':{'path':str(source.relative_to(ROOT)).replace('\\','/'),'bytes':source.stat().st_size,'sha256':hashlib.sha256(source.read_bytes()).hexdigest()},
            'glb':{'path':str(path.relative_to(ROOT)).replace('\\','/'),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'triangles':triangles,'materials':len(doc['materials']),'embedded_images':len(doc.get('images',[])),'animations':len(doc.get('animations',[]))},
            'roots':entries,'water_network_paths':WATER_PATHS,'relic_ids':W.ITEMS,'icons':'public/images/temple-mechanics/items/<stable-item-id>.png'}


def main():
    p=argparse.ArgumentParser();p.add_argument('--skip-render',action='store_true');p.add_argument('--render-only',action='store_true');p.add_argument('--refresh-contract',action='store_true');args=p.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    source_dir=ROOT/'assets/blender/temple-mechanics';out=ROOT/'public/models/temple-mechanics';proof=ROOT/'output/blender/temple-mechanics'
    for directory in [source_dir,out,proof]:directory.mkdir(parents=True,exist_ok=True)
    source=source_dir/'mechanics.blend';path=out/'mechanics-kit.glb'
    if args.render_only or args.refresh_contract:
        previous=json.loads((source_dir/'mechanics-kit.manifest.json').read_text(encoding='utf-8'))
        baseline=path
        if hashlib.sha256(path.read_bytes()).hexdigest()!=previous['glb']['sha256']:
            # A failed candidate may already have been exported. The existing
            # last built dist provides the exact prior reference, not a new
            # backup. Never silently compare against that failed candidate.
            baseline=ROOT/'dist/models/temple-mechanics/mechanics-kit.glb'
            assert hashlib.sha256(baseline.read_bytes()).hexdigest()==previous['glb']['sha256'],'Existing dist must match the recorded previous GLB'
        before=glb_geometry_signatures(baseline,[r['name'] for r in previous['roots']])
        bpy.ops.wm.open_mainfile(filepath=str(source))
        for obj in bpy.data.objects:
            if obj.get('asset_id') and obj.parent is None:ASSETS[obj.name]=obj
        for collection in bpy.data.collections:collection.hide_viewport=False;collection.hide_render=False
        if args.render_only:
            render_proofs(proof,True);record_render_outputs(source_dir,proof);print('MECHANICS_RENDERED');return
        # Small pivot/metadata correction against our owned closed source. The
        # ordinary full build authors the same closed leaf centres and panels.
        for name in ['d06_memory_pulse','d06_memory_seal']:
            node=bpy.data.objects[name]
            node['motion_kind']='translation';node['motion_axis']='z';node['motion_amount']=-.06;node['motion_start']=0;node['motion_end']=1
        for name,side in [('g01_leaf_l',-1),('g01_leaf_r',1)]:
            node=bpy.data.objects[name];difference=side*1.65-node.location.x
            if abs(difference)>.000001:
                node.location.x=side*1.65
                for child in node.children:child.location.x-=difference
        if baseline!=path:
            old_raw=baseline.read_bytes();old_size=struct.unpack_from('<I',old_raw,12)[0];old_doc=json.loads(old_raw[20:20+old_size])
            name='g01_leaf_l_Mechanic_Bronze_mesh'
            old_node=next(n for n in old_doc['nodes'] if n.get('name')==name)
            bpy.data.objects[name].location.x=old_node['translation'][0]
        deck_changes=lower_water_deck(ASSETS['device_05'])
        corner_changes=clear_channel_inner_corners(ASSETS['device_05'])
        WATER_PATHS.update(json.loads(ASSETS['device_05']['network_paths_json']))
        metadata();W.select_asset(list(ASSETS.values()))
        bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_apply=True,export_animations=False,export_extras=True,export_cameras=False,export_lights=False)
        for collection in bpy.data.collections:
            if collection.name.endswith(' editable rig'):collection.hide_viewport=collection.name!='device_05 editable rig'
        bpy.context.preferences.filepaths.save_version=0;bpy.ops.file.pack_all();bpy.ops.wm.save_as_mainfile(filepath=str(source),compress=True)
        info=manifest(path,source);after=glb_geometry_signatures(path,list(before))
        changed=[name for name in before if before[name]!=after[name]]
        assert set(changed)<= {'device_05'},changed
        for key in ['rendered_icons','render_model_sha256','render_source_sha256','proofs']:
            if key in previous:info[key]=previous[key]
        if 'rendered_icons' in previous:
            # Deliberately keep original render hashes. No icon was rerendered.
            info['icon_reuse']={'reason':'Only device_05 tabletop/cap and L-channel inner corners changed; all 16 relic templates retain exact actual GLB geometry, transforms and material bytes.',
                'original_render_model_sha256':previous['render_model_sha256'],'original_render_source_sha256':previous['render_source_sha256'],
                'verified_model_sha256':info['glb']['sha256'],'verified_source_sha256':info['source']['sha256'],
                'relic_geometry_signatures':{name:before[name] for name in W.ITEMS}}
        info['water_surface_fix']={'changed_templates':changed,'parts':deck_changes,'unchanged_template_count':len(before)-len(changed),
            'previous_glb_sha256':previous['glb']['sha256'],'previous_source_sha256':previous['source']['sha256']}
        info['water_corner_fix']={'changed_templates':changed,'parts':corner_changes,'unchanged_template_count':len(before)-len(changed),
            'previous_glb_sha256':previous['glb']['sha256'],'previous_source_sha256':previous['source']['sha256']}
        if 'water_surface_fix' in previous and all(abs(p['shift'])<.000001 for p in deck_changes):info['water_surface_fix']=previous['water_surface_fix']
        (proof/'water-surface-fix.json').write_text(json.dumps(info['water_surface_fix'],indent=2)+'\n',encoding='utf-8')
        (proof/'water-corner-fix.json').write_text(json.dumps(info['water_corner_fix'],indent=2)+'\n',encoding='utf-8')
        (source_dir/'mechanics-kit.manifest.json').write_text(json.dumps(info,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
        print('MECHANICS_REFRESHED '+json.dumps(info['glb']),flush=True);return
    bpy.ops.wm.read_factory_settings(use_empty=True);make_materials()
    make_gates();print('MECHANICS_BUILD gates complete',flush=True)
    make_devices();print('MECHANICS_BUILD devices and actual water network complete',flush=True)
    make_props();make_bases();make_relics();print('MECHANICS_BUILD 26 props/10 bases/16 relics complete',flush=True)
    metadata();W.select_asset(list(ASSETS.values()))
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_apply=True,export_animations=False,export_extras=True,export_cameras=False,export_lights=False)
    save_source(source)
    info=manifest(path,source);(source_dir/'mechanics-kit.manifest.json').write_text(json.dumps(info,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    if not args.skip_render:
        for collection in bpy.data.collections:collection.hide_viewport=False;collection.hide_render=False
        render_proofs(proof,True)
        record_render_outputs(source_dir,proof)
    print('MECHANICS_ASSETS '+json.dumps(info['glb']),flush=True)


if __name__=='__main__':main()
