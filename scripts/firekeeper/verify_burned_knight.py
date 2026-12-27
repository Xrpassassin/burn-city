#!/usr/bin/env python3
"""Verify real GLB geometry, exact inherited skeleton/motion, deformation and
hand/foot attachment transforms without a wallet or city runtime.
"""
import json,struct,math,hashlib
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation,Slerp
ROOT=Path(__file__).resolve().parents[2]
SRC=ROOT/'client/assets/players/gas-mask-guy.gltf'
OUT=ROOT/'client/assets/nft-avatars/prototypes'
COMP={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
COUNT={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def glb(path):
 b=path.read_bytes();magic,version,length=struct.unpack_from('<4sII',b)
 assert magic==b'glTF' and version==2 and length==len(b)
 n,kind=struct.unpack_from('<I4s',b,12);assert kind==b'JSON'
 g=json.loads(b[20:20+n]);off=20+n;n,kind=struct.unpack_from('<I4s',b,off);assert kind==b'BIN\0'
 return g,b[off+8:off+8+n]
def access(g,b,i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];d=np.dtype(COMP[a['componentType']]);n=COUNT[a['type']]
 start=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',n*d.itemsize)
 return np.ndarray((a['count'],n),dtype=d,buffer=b,offset=start,strides=(stride,d.itemsize)).copy()
def world(nodes,overrides=None):
 parents={c:i for i,n in enumerate(nodes) for c in n.get('children',[])};cache={};overrides=overrides or {}
 def x(i):
  if i in cache:return cache[i]
  n={**nodes[i],**overrides.get(i,{})};m=np.eye(4)
  if 'matrix' in n:m=np.array(n['matrix']).reshape((4,4)).T
  else:
   m[:3,:3]=Rotation.from_quat(n.get('rotation',[0,0,0,1])).as_matrix()@np.diag(n.get('scale',[1,1,1]));m[:3,3]=n.get('translation',[0,0,0])
  cache[i]=(x(parents[i])@m if i in parents else m);return cache[i]
 return np.array([x(i) for i in range(len(nodes))])
def pose(g,b,clip,t):
 over={}
 for ch in clip['channels']:
  s=clip['samplers'][ch['sampler']];t0=access(g,b,s['input']).ravel();v=access(g,b,s['output'])
  kind=s.get('interpolation','LINEAR');assert kind in ('LINEAR','STEP','CUBICSPLINE')
  path=ch['target']['path'];times=np.clip(t,t0[0],t0[-1])
  i=int(np.clip(np.searchsorted(t0,times,side='right')-1,0,len(t0)-1));j=min(i+1,len(t0)-1)
  if kind=='CUBICSPLINE':
   vv=v.reshape((len(t0),3,v.shape[1]))
   if i==j:value=vv[i,1]
   else:
    gap=t0[j]-t0[i];f=(times-t0[i])/gap;f2=f*f;f3=f2*f
    value=(2*f3-3*f2+1)*vv[i,1]+(f3-2*f2+f)*gap*vv[i,2]+(-2*f3+3*f2)*vv[j,1]+(f3-f2)*gap*vv[j,0]
   if path=='rotation':value=value/max(np.linalg.norm(value),1e-12)
  elif i==j or kind=='STEP':value=v[i]
  elif path=='rotation':value=Slerp([t0[i],t0[j]],Rotation.from_quat(v[[i,j]]))([times]).as_quat()[0]
  else:
   k=(times-t0[i])/(t0[j]-t0[i]);value=v[i]*(1-k)+v[j]*k
  over.setdefault(ch['target']['node'],{})[path]=value
 return world(g['nodes'],over)
def mesh(g,b):
 prim=g['meshes'][0]['primitives'][0];a=prim['attributes']
 return access(g,b,a['POSITION']),access(g,b,a['NORMAL']),access(g,b,a['JOINTS_0']),access(g,b,a['WEIGHTS_0']),access(g,b,prim['indices']).reshape((-1,3))
def deform(p,j,w,worlds,joints,ib):
 m=worlds[joints]@ib
 ph=np.concatenate([p,np.ones((len(p),1))],1)
 v=np.einsum('npij,nj->npi',m[j],ph)
 return np.sum(v*w[:,:,None],axis=1)[:,:3]
src=json.loads(SRC.read_text());srcb=(SRC.parent/src['buffers'][0]['uri']).read_bytes()
src_skin=src['skins'][0]; joints=src_skin['joints'];src_rest=world(src['nodes'])
rows=[]
for level in ('near','far'):
 g,b=glb(OUT/f'burned-knight-local-{level}.glb')
 assert len(g['meshes'])==len(g['meshes'][0]['primitives'])==len(g['materials'])==1
 assert len(g['skins'])==1 and g['skins'][0]['joints']==joints and len(joints)==18
 assert all(g['nodes'][i]==src['nodes'][i] for i in joints)
 assert np.array_equal(access(g,b,g['skins'][0]['inverseBindMatrices']),access(src,srcb,src_skin['inverseBindMatrices']))
 p,n,j,w,tri=mesh(g,b);assert np.isfinite(p).all() and np.isfinite(n).all() and np.isfinite(w).all()
 assert (j<18).all() and np.allclose(w.sum(1),1,atol=1e-6) and np.all(w>=0)
 assert int(tri.max())<len(p) and len(tri)<=(10000 if level=='near' else 4500)
 print(level,'triangles',len(tri),'normal lengths',np.quantile(np.linalg.norm(n,axis=1),[0,.01,.5,1]).tolist())
 ib=access(g,b,g['skins'][0]['inverseBindMatrices']).reshape((-1,4,4)).transpose(0,2,1)
 rest=world(g['nodes']);q=deform(p,j,w,rest,joints,ib)
 expected=p
 err=float(np.max(np.linalg.norm(q-expected,axis=1)))
 assert err<.001,err
 assert abs(q[:,1].min())<.002 and abs(q[:,1].max()-1.8)<.005
 edge=np.vstack([tri[:,[0,1]],tri[:,[0,2]],tri[:,[1,2]]])
 e0=np.linalg.norm(q[edge[:,0]]-q[edge[:,1]],axis=1);valid=e0>.008
 clips=[]
 for ac,bc in zip(g['animations'],src['animations']):
  assert ac['name']==bc['name'] and ac['channels']==bc['channels']
  for a,z in zip(ac['samplers'],bc['samplers']):
   for k in ('input','output'):
    assert np.array_equal(access(g,b,a[k]),access(src,srcb,z[k])),(level,ac['name'],k)
  dur=max(float(access(g,b,s['input']).max()) for s in ac['samplers']);maximum=0;maxp99=0;bounds=[np.full(3,np.inf),np.full(3,-np.inf)];hand_delta=0
  for t in np.linspace(0,dur,41):
   ww=pose(g,b,ac,t);sw=pose(src,srcb,bc,t)
   assert np.allclose(ww[joints],sw[joints],atol=1e-7)
   q1=deform(p,j,w,ww,joints,ib);assert np.isfinite(q1).all()
   bounds[0]=np.minimum(bounds[0],q1.min(0));bounds[1]=np.maximum(bounds[1],q1.max(0))
   ratio=np.linalg.norm(q1[edge[:,0]]-q1[edge[:,1]],axis=1)[valid]/e0[valid]
   maximum=max(maximum,float(ratio.max()));maxp99=max(maxp99,float(np.quantile(ratio,.99)))
   for name in ('hand.L','hand.R','foot.L','foot.R'):
    idx=next(i for i,n0 in enumerate(g['nodes']) if n0['name']==name)
    hand_delta=max(hand_delta,float(np.max(np.abs(ww[idx]-sw[idx]))))
  assert maximum<4.0,(level,ac['name'],maximum)
  assert hand_delta<1e-7
  clips.append({'name':ac['name'],'duration':dur,'samples':41,'maxEdgeStretch':round(maximum,4),'p99EdgeStretch':round(maxp99,4),'bounds':[x.tolist() for x in bounds],'attachmentMatrixMaxError':hand_delta})
  print(level,ac['name'],'max stretch',round(maximum,3),'p99',round(maxp99,3),'bounds',np.round(bounds,3).tolist())
 rows.append({'level':level,'triangles':len(tri),'vertices':len(p),'bindErrorMetres':err,'restBounds':[q.min(0).tolist(),q.max(0).tolist()],'clips':clips})
print(json.dumps({'assets':rows,'status':'actual source animation and bind parity; numeric deformation only, visual QA separate'},indent=2))
