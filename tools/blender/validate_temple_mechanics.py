"""Read the actual GLB back through Blender and test the mechanical contract.

No browser, GPU or source/model writes. The independent validation report is
saved even after an assertion, so a failed candidate is never called final.
"""
import hashlib
import json
import math
import re
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(Path(__file__).parent))
import build_temple_mechanics as B


def tree(root,channel_choices=None):
    verts=[];faces=[]
    for obj in root.children_recursive:
        if obj.type!='MESH':continue
        if channel_choices:
            ancestor=obj.parent;inactive=False
            while ancestor and ancestor!=root:
                if ancestor.get('state_role')=='channel-shape':
                    inactive=ancestor['variant_value']!=channel_choices[ancestor.parent['state_control']]
                    break
                ancestor=ancestor.parent
            if inactive:continue
        offset=len(verts);verts.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        faces.extend(tuple(offset+i for i in p.vertices) for p in obj.data.polygons)
    return BVHTree.FromPolygons(verts,faces)


def close(a,b,tolerance=.001):
    return len(a)==len(b) and all(abs(float(x)-float(y))<tolerance for x,y in zip(a,b))


def main():
    path=ROOT/'public/models/temple-mechanics/mechanics-kit.glb'
    source=ROOT/'assets/blender/temple-mechanics/mechanics.blend'
    manifest=json.loads((source.parent/'mechanics-kit.manifest.json').read_text(encoding='utf-8'))
    raw=path.read_bytes();size=struct.unpack_from('<I',raw,12)[0];doc=json.loads(raw[20:20+size])
    report={'passed':False,'blender_version':bpy.app.version_string,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'checks':[]}
    target=ROOT/'output/blender/temple-mechanics/validation.json';target.parent.mkdir(parents=True,exist_ok=True)
    def check(name,value,detail=None,soft=False):
        entry={'name':name,'passed':bool(value)}
        if detail is not None:entry['detail']=detail
        report['checks'].append(entry)
        if not value and not soft:raise AssertionError(name)
    try:
        check('Self-contained GLB budget <=10 MiB',len(raw)<=10*1024*1024)
        check('Embedded maps, no external buffers',all(not n.get('uri') for n in doc.get('images',[])+doc.get('buffers',[])))
        check('Static closed rig, no baked animation claims',len(doc.get('animations',[]))==0)
        check('Three embedded original limestone images',len(doc.get('images',[]))==3)
        check('All materials have independent Mechanic names',all(m.get('name','').startswith('Mechanic ') for m in doc['materials']))
        authored_steps=re.findall(r'\bscene\("([^\"]+)"',(ROOT/'src/temple/levels.ts').read_text(encoding='utf-8'))
        check('Read thirty actual gameplay checkpoint IDs',len(authored_steps)==30 and len(set(authored_steps))==30)
        for step in authored_steps:
            active=[n for n in doc['nodes'] if (n.get('extras',{}).get('state_step')==step and n.get('extras',{}).get('motion_kind')) or (n.get('extras',{}).get('install_step')==step and n.get('extras',{}).get('installed_item_id'))]
            check('Physical move or stable-ID installation for checkpoint '+step,bool(active),[n['name'] for n in active])
        check('Manifest actual GLB bytes/hash',manifest['glb']['bytes']==len(raw) and manifest['glb']['sha256']==report['sha256'])
        check('Editable source actual bytes/hash',source.stat().st_size==manifest['source']['bytes'] and hashlib.sha256(source.read_bytes()).hexdigest()==manifest['source']['sha256'])
        if 'rendered_icons' in manifest:
            reuse=manifest.get('icon_reuse')
            if reuse:
                signatures=B.glb_geometry_signatures(path,B.W.ITEMS)
                check('Reused icon renders retain sixteen exact actual GLB relic geometries and materials',reuse['relic_geometry_signatures']==signatures)
                check('Icon reuse records actual current and original render hash boundaries',reuse['verified_model_sha256']==report['sha256'] and reuse['verified_source_sha256']==manifest['source']['sha256'] and reuse['original_render_model_sha256']==manifest['render_model_sha256'] and reuse['original_render_source_sha256']==manifest['render_source_sha256'])
            else:
                check('Icon renders correspond to exact model and source hashes',manifest['render_model_sha256']==report['sha256'] and manifest['render_source_sha256']==manifest['source']['sha256'])
            check('Sixteen completed same-ID icon renders',len(manifest['rendered_icons'])==16 and {n['id'] for n in manifest['rendered_icons']}==set(B.W.ITEMS))
            for icon in manifest['rendered_icons']:
                actual_icon=ROOT/icon['path'];image=bpy.data.images.load(str(actual_icon),check_existing=False)
                check('Actual transparent Blender icon '+icon['id'],list(image.size)==[256,256] and icon['transparent_pixels']>100 and icon['visible_pixels']>100 and actual_icon.stat().st_size==icon['bytes'] and hashlib.sha256(actual_icon.read_bytes()).hexdigest()==icon['sha256'])
                bpy.data.images.remove(image)
        expected=[f'gate_{i:02d}' for i in range(1,11)]+[f'device_{i:02d}' for i in range(1,11)]+[f'base_{i:02d}' for i in range(1,11)]+[f'prop_{i:02d}_{n}' for i,props in B.PROP_IDS.items() for n in props]+list(B.W.ITEMS)
        roots=[n['name'] for n in doc['nodes'] if n.get('extras',{}).get('asset_kind') in ['gate','device','pickup-base','hotspot-prop','relic']]
        check('Exactly 72 stable root templates',len(roots)==72 and set(roots)==set(expected))
        named=[n.get('name','') for n in doc['nodes']]
        check('Unique authored node names',len(named)==len(set(named)))
        tri=sum(doc['accessors'][p['indices']]['count']//3 for mesh in doc['meshes'] for p in mesh['primitives'])
        report['triangles']=tri
        def node_triangles(index):
            node=doc['nodes'][index]
            own=sum(doc['accessors'][p['indices']]['count']//3 for p in doc['meshes'][node['mesh']]['primitives']) if 'mesh' in node else 0
            return own+sum(node_triangles(child) for child in node.get('children',[]))
        report['template_triangles']={name:node_triangles(next(i for i,n in enumerate(doc['nodes']) if n.get('name')==name)) for name in expected}
        check('Shared full ten-room kit <=270000 triangles',0<tri<=270000,tri)
        for room in range(1,11):
            node=next(n for n in doc['nodes'] if n.get('name')==f'gate_{room:02d}')
            motion_nodes=[n for n in doc['nodes'] if n.get('name','').startswith(f'g{room:02d}_') and n.get('extras',{}).get('motion_kind')]
            starts=sorted(set(n['extras']['motion_start'] for n in motion_nodes))
            check(f'Gate {room:02d} has >=3 phased physical pivots',len(motion_nodes)>=3 and len(starts)>=3)
            check(f'Gate {room:02d} clear passage contract',node['extras']['opening_width']==2.8 and node['extras']['opening_height']>=4.0)
            for n in motion_nodes:
                x=n['extras']
                check('Finite bounded motion: '+n['name'],x['motion_kind'] in ['translation','rotation'] and x['motion_axis'] in ['x','y','z'] and math.isfinite(x['motion_amount']) and 0<=x['motion_start']<x['motion_end']<=1)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path));bpy.context.view_layer.update()
        # Blender's importer uses quaternion rotation. Convert losslessly before
        # applying the authored Euler-axis contract used by Three.js runtime.
        for obj in bpy.data.objects:
            if obj.rotation_mode=='QUATERNION':
                value=obj.rotation_quaternion.to_euler('XYZ');obj.rotation_mode='XYZ';obj.rotation_euler=value
        bpy.context.view_layer.update()
        actual={}
        for name in expected:
            obj=bpy.data.objects.get(name)
            check('Actual reimported mesh root: '+name,obj is not None and obj.type=='EMPTY' and any(o.type=='MESH' for o in obj.children_recursive))
            check('Finite real vertex geometry: '+name,all(math.isfinite(x) for o in obj.children_recursive if o.type=='MESH' for v in o.data.vertices for x in v.co))
            actual[name]=B.gltf_bounds(B.points_for(obj))
            pts=B.points_for(obj,True);bb=B.gltf_bounds(pts if pts else B.points_for(obj))
            check('Measured human footprint: '+name,close([bb['max'][0]-bb['min'][0],bb['max'][2]-bb['min'][2]],[obj['footprint_width'],obj['footprint_depth']]))
        report['bounds']=actual
        gates=[];homes={}
        # These rays intersect actual geometry, including all ornamental meshes,
        # rather than trusting advertised opening dimensions or mesh bboxes.
        for room in range(1,11):
            gate=bpy.data.objects[f'gate_{room:02d}'];closed=tree(gate)
            check(f'Gate {room:02d} actually blocks closed eye line',any(closed.ray_cast(Vector((x,-2,1.65)),Vector((0,1,0)),4)[0] is not None for x in [-.44,.06,.44]))
            B.apply_motion(gate,1,homes);opened=tree(gate);hits=[]
            for x in [-1.40,-1.1,-.7,0,.7,1.1,1.40]:
                for z in [.20,.65,1.0,1.65,2.2,3.25]:
                    hit=opened.ray_cast(Vector((x,-2,z)),Vector((0,1,0)),4)[0]
                    if hit is not None:hits.append([x,z,list(hit)])
            check(f'Gate {room:02d} real open body/eye route clear',not hits,hits,soft=True)
            gates.append({'room':room,'open_route_clear':not hits});B.apply_motion(gate,0,homes)
        report['gate_clearance']=gates
        device=bpy.data.objects['device_05']
        check('Water machine body width <=3.2 depth <=1.6',device['footprint_width']<=3.2 and device['footprint_depth']<=1.601,[device['footprint_width'],device['footprint_depth']])
        check('Full remote pipe network excluded from body collider',actual['device_05']['max'][0]-actual['device_05']['min'][0]>9 and device['footprint_width']<3.2)
        paths=json.loads(device['network_paths_json'])
        check('Both supply and delivery/return pipe branches',set(paths)=={'forward_supply','forward_delivery','reverse_supply','reverse_return'})
        for role,pathpoints in paths.items():
            node=bpy.data.objects['d05_'+role]
            check('Actual hollow network meshes and matching path: '+role,close([c for p in node['centerline'] for c in p],[c for p in pathpoints for c in p]) and any(o.type=='MESH' for o in node.children_recursive))
            for a,b in zip(pathpoints,pathpoints[1:]):
                check('Finite connected physical pipe edge '+role,all(math.isfinite(x) for p in [a,b] for x in p) and .05<Vector(a).length+Vector(b).length and (Vector(a)-Vector(b)).length>.05)
        check('Pipe endpoints register exact room wheel and gate',close(paths['forward_supply'][0],[-4.9,.35,6]) and close(paths['forward_delivery'][-1],[1.78,1.05,-4.9]))
        check('Forward inlet and reverse inlet meet corresponding pipe',close(paths['forward_supply'][-1],list(bpy.data.objects['d05_forward_inlet']['centerline'][0])) and close(paths['reverse_supply'][-1],list(bpy.data.objects['d05_reverse_inlet']['centerline'][0])))
        check('Remote outlet pipe nodes preserve hotspot hit identity',any(o.get('interaction_hotspot')=='outlet' for o in device.children_recursive) and any(o.get('interaction_hotspot')=='wheel' for o in device.children_recursive))
        expected_shapes={1:{'right':[[0,.02,-.36],[0,.02,0],[.36,.02,0]],'left':[[0,.02,.36],[0,.02,0],[.36,.02,0]]},2:{'straight':[[-.36,.02,0],[.36,.02,0]]},3:{'right':[[-.36,.02,0],[0,.02,0],[0,.02,-.36]],'left':[[-.36,.02,0],[0,.02,0],[0,.02,.36]]}}
        for bay,shapes in expected_shapes.items():
            for variant,points in shapes.items():
                obj=bpy.data.objects[f'd05_channel_{bay}_shape_{variant}'];cl=list(obj['centerline'])
                check(f'Water bay {bay} actual {variant} topology',close([c for p in cl for c in p],[c for p in points for c in p]) and any(o.type=='MESH' for o in obj.children_recursive))
                geometry=tree(obj);floors=[]
                for a,b in zip(cl,cl[1:]):
                    mid=(Vector(a)+Vector(b))*.5;bay_x=[-.8,0,.8][bay-1]
                    hit=geometry.ray_cast(Vector((bay_x+mid.x,-mid.z,1.12)),Vector((0,0,-1)),.50)[0]
                    floors.append(hit.z if hit is not None else None)
                check(f'Water bay {bay} {variant} actual continuous floor under stream',all(y is not None and .82<=y<=.83 for y in floors),floors)
        # Validate the whole assembled pedestal, not isolated trough geometry.
        # All twelve alternatives, both working layouts, and real .84m stream
        # sightlines from accessible 1.65m eye positions use imported matrices.
        water_rays=[];eye_checks=[]
        def assembled_rays(label,choices,points):
            geometry=tree(device,choices)
            for number,point in enumerate(points):
                origin=Vector((point[0],-point[2],1.65))
                hit=geometry.ray_cast(origin,Vector((0,0,-1)),1.2)[0]
                good=hit is not None and .82<=hit.z<=.83
                water_rays.append({'state':label,'point':point,'floor_y':hit.z if hit is not None else None,'passed':good})
                check(f'Assembled water floor visible <=.83m {label} ray {number+1}',good,water_rays[-1],soft=True)
                target=Vector((point[0],-point[2],.84));visible=[]
                # These positions are outside the measured body collider with
                # >=.31m player clearance; no above-table floating camera.
                for eye in [(0,-1.25,1.65),(0,1.25,1.65),(-1.8,0,1.65),(1.8,0,1.65),(-1.8,-1.2,1.65),(1.8,-1.2,1.65),(-1.8,1.2,1.65),(1.8,1.2,1.65)]:
                    eye=Vector(eye);delta=target-eye
                    if geometry.ray_cast(eye,delta.normalized(),delta.length-.005)[0] is None:visible.append([eye.x,eye.z,-eye.y])
                eye_checks.append({'state':label,'water_point':point,'visible_from_1_65m_eyes':visible})
            return geometry
        for bay in range(1,4):
            for variant in ['straight','vertical','right','left']:
                choices={f'channel-{i}':'vertical' for i in range(1,4)};choices[f'channel-{bay}']=variant
                node=bpy.data.objects[f'd05_channel_{bay}_shape_{variant}'];cl=list(node['centerline']);center=[-.8,0,.8][bay-1]
                points=[[center+(a[0]+b[0])/2,.84,(a[2]+b[2])/2] for a,b in zip(cl,cl[1:])]
                assembled_rays(f'bay{bay}-{variant}',choices,points)
        for label,values in [('forward',['right','straight','left']),('reverse',['left','straight','right'])]:
            choices={f'channel-{i}':value for i,value in enumerate(values,1)};points=[]
            for bay,value in enumerate(values,1):
                cl=list(bpy.data.objects[f'd05_channel_{bay}_shape_{value}']['centerline']);center=[-.8,0,.8][bay-1]
                points.extend([[center+(a[0]+b[0])/2,.84,(a[2]+b[2])/2] for a,b in zip(cl,cl[1:])])
            points.append([-.4,.84,0]);assembled_rays(label,choices,points)
            check(f'Assembled {label} water visible from reachable 1.65m player eyes',any(e['visible_from_1_65m_eyes'] for e in eye_checks if e['state']==label),[e for e in eye_checks if e['state']==label])
        check('Thirty full assembled current/alternative water rays, no cap/deck occlusion',len(water_rays)==30 and all(r['passed'] for r in water_rays),len(water_rays))
        report['assembled_water_floor_rays']=water_rays;report['player_eye_water_visibility']=eye_checks
        longitudinal=[]
        for bay in range(1,4):
            for variant in ['right','left']:
                choices={f'channel-{i}':'vertical' for i in range(1,4)};choices[f'channel-{bay}']=variant
                geometry=tree(device,choices)
                node=bpy.data.objects[f'd05_channel_{bay}_shape_{variant}'];cl=list(node['centerline']);center=[-.8,0,.8][bay-1]
                for segment,(a,b) in enumerate(zip(cl,cl[1:]),1):
                    start=Vector((center+a[0],-a[2],.84));end=Vector((center+b[0],-b[2],.84));delta=end-start
                    hit=geometry.ray_cast(start+delta.normalized()*.005,delta.normalized(),delta.length-.010)[0]
                    result={'variant':variant,'bay':bay,'segment':segment,'first_hit':[hit.x,hit.z,-hit.y] if hit is not None else None,'passed':hit is None}
                    longitudinal.append(result)
                    check(f'Actual {variant} L-channel bay {bay} segment {segment} liquid centreline hits no solid',hit is None,result,soft=True)
        report['longitudinal_water_clearance']=longitudinal
        check('All twelve actual L-channel longitudinal flow rays are unobstructed',len(longitudinal)==12 and all(r['passed'] for r in longitudinal))
        supply_tree=tree(bpy.data.objects['d05_forward_supply'])
        a,b=(Vector(p) for p in paths['forward_supply'][:2]);mid=(a+b)*.5
        bore_hit=supply_tree.ray_cast(Vector((mid.x,-mid.z,mid.y)),Vector((1,0,0)),.15)[0]
        check('Real pipe bore is open and inner wall at 0.061m radius',bore_hit is not None and .058<abs(bore_hit.x-mid.x)<.064)
        for name,targets in [('forward',['right','straight','left']),('reverse',['left','straight','right'])]:
            cl=[]
            for bay,variant in enumerate(targets,1):
                node=bpy.data.objects[f'd05_channel_{bay}_shape_{variant}'];center=[-.8,0,.8][bay-1]
                cl.append([[p[0]+center,p[1]+.82,p[2]] for p in node['centerline']])
            check(name+' true 0.08m bridges join all channel mouths',close(cl[0][-1],[-.44,.84,0]) and close(cl[1][0],[-.36,.84,0]) and close(cl[1][-1],[.36,.84,0]) and close(cl[2][0],[.44,.84,0]))
        check('Transparent observation tube material retained',any(m.name.startswith('Mechanic Glass') and m.diffuse_color[3]<.4 for m in bpy.data.materials))
        for name in ['d04_weight_slot_0','d04_weight_slot_1','d04_weight_slot_2','d04_weight_slot_3']:
            obj=bpy.data.objects[name];check('All four selected weights have separate actual pan slots '+name,obj['state_role']=='weight-slot' and obj.parent.name in ['d04_pan_l','d04_pan_r'] and obj['installed_scale']==.72)
        check('Actual hanging balance pans parent beam',all(bpy.data.objects[n].parent.name=='d04_beam' for n in ['d04_pan_l','d04_pan_r']))
        steps={'calibrate-compass':'d03_compass_pin','zero-scale':'d04_zero_marker','lock-orbit':'d07_orbit_lock','bless-embers':'d08_ember_blessing_l','fix-foundation':'d09_foundation_l'}
        for step,name in steps.items():
            obj=bpy.data.objects[name];check('Real moving checkpoint part '+step,obj['state_step']==step and obj.get('motion_kind') and any(o.type=='MESH' for o in obj.children_recursive))
        signatures={}
        for name in ['weight-one','weight-two','weight-three','weight-five','shard-star','shard-rain','shard-tree','shard-gate']:
            obj=bpy.data.objects[name];points=B.points_for(obj);signature=hashlib.sha256(str(sorted(tuple(round(float(x),5) for x in p) for p in points)).encode()).hexdigest();signatures[name]=signature
        check('Four weights and four fragments genuinely distinct meshes',len(set(signatures.values()))==8)
        report['distinct_item_geometry']=signatures
        check('Original old environment/world source retained',all((ROOT/p).is_file() for p in ['assets/blender/temple-cinematic/temple-cinematic.blend','public/models/temple-cinematic/environment-kit.glb','public/models/temple3d/environment-kit.glb']))
        check('All true open gate routes clear',all(g['open_route_clear'] for g in gates))
        report['passed']=True
        print('MECHANICS_VALIDATED '+json.dumps({'passed':True,'checks':len(report['checks']),'bytes':len(raw),'triangles':tri,'templates':len(expected)}),flush=True)
    except Exception as error:
        report['error']=str(error);raise
    finally:
        target.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')


if __name__=='__main__':main()
