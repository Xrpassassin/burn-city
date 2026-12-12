"""Run with Blender in background; -- arguments: RGS FBX directory, Innerscene GLB directory, output .bin."""
import sys, struct, math
from pathlib import Path
import bpy
from mathutils import Vector, Matrix

source, inner, output = map(Path, sys.argv[sys.argv.index('--')+1:])
inner_styles={0:'sedan',1:'hatch',2:'suv',3:'pickup',5:'sedan'}
detailed_filter=lambda n: any(k in n for k in ['body shell','glaz','specific window','windscreen','windshield','side door glass','quarter glass','tyre','rim lip','alloy_five_spoke_rim','center_cap','roof pressing','roof side flange','roof spoiler','pillar','door transparent glass','closed door panel','flush swept transparent headlamp','flush corner wrapping ruby lamp','mirror painted cap','lower body protective cladding']) and not any(k in n for k in ('seal','rubber seal','wiper','stop lens'))
# Match the existing traffic bodies. The two special trims use a sedan and van footprint.
specs=[('Sedan',1.80,4.30,1.32),('Hatchback',1.72,3.70,1.35),
 ('SUV',1.90,4.60,1.67),('Pickup',1.95,5.20,1.67),('Van',1.95,5.,1.91),
 ('Taxi',1.80,4.30,1.55),('Truck',2.30,6.80,2.78),('Bus',2.45,9.,2.97),
 ('Sports',1.80,4.30,1.17),('Van',1.95,5.,1.91)]
def surface(name):
 if name in ('blue','red','paint'):return (242,242,242),255
 if name.startswith('body ') and name not in ['body black','body white']:
  return (242,242,242),255
 if name in ('windows','glass','glass.001'):return (26,39,52),0
 if name in ('headlights','lamp','clearlens'):return (240,242,224),0
 if name in ('rear lights','tail','redlens'):return (202,38,26),0
 if name in ('tires','rubber','rubber.001'):return (20,20,22),0
 if name in ('wheels','chrome','steel','steel.001'):return (100,109,116),0
 if name=='body white':return (214,214,214),0
 return (33,37,40),0
def srgb(c):
 x=c/255
 return round(255*(x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4))
def box(cx,cy,cz,x,y,z):
 cs=[(cx+a*x/2,cy+b*y/2,cz+c*z/2) for a,b,c in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
 return [(cs[a],n) for ids,n in [((0,3,2,1),(0,0,-1)),((4,5,6,7),(0,0,1)),((0,1,5,4),(0,-1,0)),((3,7,6,2),(0,1,0)),((0,4,7,3),(-1,0,0)),((1,2,6,5),(1,0,0))] for a in [ids[i] for i in (0,1,2,0,2,3)]]
verts, indices, lookup, lights = [], [], {}, []
def push(pos,n,c,style,paint):
 q=tuple(round(p*4096) for p in pos)+tuple(round(v*127) for v in n)+tuple(srgb(k) for k in c)+(style,paint)
 if q not in lookup:lookup[q]=len(verts);verts.append(q)
 indices.append(lookup[q])
for style,(name,width,length,height) in enumerate(specs):
 bpy.ops.wm.read_factory_settings(use_empty=True)
 detailed=inner_styles.get(style)
 rotation=Matrix.Rotation(math.pi/2,4,'Z') if detailed in ('hatch','suv') else Matrix.Identity(4)
 if detailed:bpy.ops.import_scene.gltf(filepath=str((inner/(detailed+'.glb')).resolve()))
 else:bpy.ops.import_scene.fbx(filepath=str((source/(name+'.fbx')).resolve()))
 models=[o for o in bpy.context.scene.objects if o.type=='MESH']
 if detailed in ('hatch','suv'):
  models=[o for o in models if detailed_filter(o.name.lower())]
 elif detailed:
  models=[o for o in models if not any(t in o.name.lower() for t in ('spoke','rim','brake','rib','handle','wiper'))]
 if detailed:
  for o in models:
   bpy.context.view_layer.objects.active=o
   n=len(o.data.polygons)
   if n<48:continue
   key=o.name.lower()
   target=960 if 'body shell' in key or 'coachwork' in key else (
     240 if 'roof pressing' in key else 130 if any(part in key for part in ('tyre','tire','rim lip','alloy_five_spoke_rim','cab and roof')) else 28)
   if n>target:
    modifier=o.modifiers.new('Street LOD','DECIMATE');modifier.ratio=target/n
    bpy.ops.object.modifier_apply(modifier=modifier.name)
 allpts=[rotation@o.matrix_world@Vector(c) for o in models for c in o.bound_box]
 lo=[min(p[i] for p in allpts) for i in range(3)];hi=[max(p[i] for p in allpts) for i in range(3)]
 center=[(a+b)/2 for a,b in zip(lo,hi)]
 sx,sy,sz=(width/(hi[0]-lo[0]),length/(hi[1]-lo[1]),height/(hi[2]-lo[2]))
 lamps=[[],[]]
 for o in models:
  g=o.data
  transform=rotation@o.matrix_world
  norm=transform.to_3x3().inverted().transposed()
  g.calc_loop_triangles()
  for tri in g.loop_triangles:
   mat=g.materials[tri.material_index].name.lower()
   c,paint=surface(mat)
   for loop in tri.loops:  # +Z is forward; conversion preserves handedness.
    co=transform@g.vertices[g.loops[loop].vertex_index].co
    sourceN=norm@g.corner_normals[loop].vector
    x,y,z=(co.x-center[0])*sx,(co.z-lo[2])*sz,-(co.y-center[1])*sy
    n=Vector((sourceN.x/sx,sourceN.z/sz,-sourceN.y/sy)).normalized()
    if mat in ('headlights','rear lights','lamp','tail','clearlens','redlens') and x>.12:lamps[int(mat in ('rear lights','tail','redlens'))].append((x,y,z))
    push((x,y,z), n, c, style,paint)
 def avg(side, axis, default):
  points=lamps[side]
  return sum(p[axis] for p in points)/len(points) if points else default
 fx=avg(0,0,width*.36);rx=avg(1,0,width*.36);fy=avg(0,1,.65);ry=avg(1,1,.65)
 fz=max((p[2] for p in lamps[0]),default=length*.49);rz=min((p[2] for p in lamps[1]),default=-length*.49)
 if style==5:
  for p,n in box(0,height-.055,-.30,.68,.16,.27):push(p,n,(249,204,64),style,0)
 if style in (8,9):
  # Small original EV accents; no collision/ride height changes.
  for cx,cy,cz,wx,hy,dz,color in [
   (0,fy, min(length*.5-.01,fz+.035), 1.27,.038,.020,(220,239,236)),
   (0,ry, max(-length*.5+.01,rz-.035), 1.18,.038,.020,(242,90,51))]+(
   [(0,height-.065,.14,.28,.12,.33,(37,43,48))] if style==9 else []):
   for p,n in box(cx,cy,cz,wx,hy,dz):push(p,n,color,style,0)
 lights.extend((fx,fy,fz,rx,ry,rz))
 assert len(verts)<65536, len(verts)
output.write_bytes(struct.pack('<4sII60f',b'BCF1',len(verts),len(indices),*lights)+
 b''.join(struct.pack('<3h3b5B',*v) for v in verts)+struct.pack('<%dH'%len(indices),*indices))
print('Fleet vertices',len(verts),'triangles',len(indices)//3,'bytes',output.stat().st_size)
