#!/usr/bin/env python3
"""Original locally authored armor geometry for the owner-approved Burned Knight.
The licensed Gas Mask Guy skeleton and in-house animation data are retained
byte-for-byte; no source character geometry/texture is copied, no provider.
Python + NumPy + Pillow; deterministic GLB near/far assets and 1K texture atlas.
"""
import copy, hashlib, io, json, math, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT=Path(__file__).resolve().parents[2]
SRC=ROOT/'client/assets/players/gas-mask-guy.gltf'
OUT=ROOT/'client/assets/nft-avatars/prototypes'
REF=ROOT/'client/assets/pyretheum-gallery/firekeepers-9.webp'
TOKEN='0008C350CBA4A5AF2A8012786865E81067D054E55EB87419AB7EBCCB05B9542F'
SOURCE=json.loads(SRC.read_text())
NODES=SOURCE['nodes']; JOINTS=SOURCE['skins'][0]['joints']
BONES={NODES[n]['name']:i for i,n in enumerate(JOINTS)}
PALETTE={
 'green':(67,85,46),'greenDark':(45,59,33),'red':(139,40,21),'redDark':(82,23,17),
 'iron':(39,45,48),'black':(19,23,27),'edge':(54,60,59),'mail':(53,58,53),
 'brass':(154,117,47),'ember':(237,98,13),'gold':(255,192,43),'leather':(44,36,29),
}
TILE=256; SIZE=1024
TILES={name:(i%4*TILE,i//4*TILE) for i,name in enumerate(PALETTE)}
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def png(image):
    b=io.BytesIO();image.save(b,format='PNG',optimize=True);return b.getvalue()
def atlas():
    rng=np.random.default_rng(511589)
    base=Image.new('RGB',(SIZE,SIZE),(24,24,24)); glow=Image.new('RGB',(SIZE,SIZE),(0,0,0)); pbr=Image.new('RGB',(SIZE//2,SIZE//2),(255,150,80))
    yy,xx=np.mgrid[:TILE,:TILE]
    for name,rgb in PALETTE.items():
        small=rng.normal(128,26,(12,12)).clip(0,255).astype('uint8')
        smooth=np.asarray(Image.fromarray(small).resize((TILE,TILE),Image.Resampling.BICUBIC),dtype=float)-128
        grain=rng.normal(0,3.1,(TILE,TILE))
        mottled=smooth*.30+grain
        if name in ('green','greenDark'): mottled+=8*np.sin(xx/34)*np.cos(yy/29)
        if name in ('red','redDark'): mottled*=.58
        if name in ('iron','black','edge'): mottled*=.42
        if name=='ember':mottled+=35*np.sin(xx/9+yy/11)+20*np.cos(yy/8)
        tile=Image.fromarray(np.uint8(np.clip(np.array(rgb)[None,None,:]+mottled[:,:,None],0,255)))
        pen=ImageDraw.Draw(tile)
        if name=='mail':
            # Actual drawn ring-scale texture; no portrait pixels used.
            for y in range(-6,256,6):
                for x in range(-6,256,7):
                    sx=x+(3 if (y//6)%2 else 0)
                    pen.ellipse((sx,y,sx+7,y+5),outline=(22,26,24),width=1)
                    pen.arc((sx+1,y+1,sx+6,y+4),195,340,fill=(91,101,91),width=1)
        elif name not in ('ember','gold'):
            for _ in range(85):
                x=int(rng.integers(5,251));y=int(rng.integers(5,251));w=int(rng.integers(2,13))
                c=tuple(int(min(255,v+int(rng.integers(7,24)))) for v in rgb)
                pen.line((x,y,x+w,y+int(rng.integers(-2,3))),fill=c,width=1)
        if name in ('ember','gold'):
            em=Image.new('RGB',(TILE,TILE),(0,0,0))
            tint=np.array((255,120,14) if name=='ember' else (255,207,69))
            arr=np.clip(tint[None,None,:]+mottled[:,:,None]*.75,0,255).astype('uint8')
            em=Image.fromarray(arr);glow.paste(em,TILES[name])
        base.paste(tile,TILES[name])
        # Packed per-material metallic (blue) / roughness (green) tiles share
        # the UV atlas, at half resolution. Black visor is satin, plates are
        # weathered metal; leather and glowing embers remain nonmetallic.
        rough,metal={'green':(.62,.56),'greenDark':(.68,.52),'red':(.54,.62),'redDark':(.64,.52),'iron':(.45,.82),'black':(.40,.68),'edge':(.43,.72),'mail':(.69,.72),'brass':(.51,.81),'ember':(.68,.02),'gold':(.52,.13),'leather':(.81,.04)}[name]
        noise=np.asarray(Image.fromarray(np.uint8(np.clip(mottled+128,0,255))).resize((TILE//2,TILE//2)),dtype=float)-128
        packed=np.stack([np.full_like(noise,255),np.clip(rough*255+noise*.57,0,255),np.clip(metal*255+noise*.20,0,255)],axis=-1)
        pbr.paste(Image.fromarray(np.uint8(packed)),tuple(v//2 for v in TILES[name]))
    b=io.BytesIO();base.save(b,format='JPEG',quality=91,optimize=True,subsampling=0);return b.getvalue(),png(glow),png(pbr)
def uv(mat,u,v):
    x,y=TILES[mat]
    return ((x+6+(TILE-12)*u)/SIZE,(y+6+(TILE-12)*v)/SIZE)

def normalize(v):
    v=np.array(v,dtype=float);n=np.linalg.norm(v)
    return v/max(n,1e-12)
class Mesh:
    def __init__(self,lod=False):
        self.p=[];self.uv=[];self.j=[];self.w=[];self.tr=[];self.lod=lod
        self.parts=[]
    def verts(self,p,tex,weights):
        at=len(self.p)
        for xyz,t,w in zip(p,tex,weights):
            # Existing repaired inverse bind has jointWorld * IBM = identity.
            # Geometry must be authored directly in rig world (-Z forward).
            self.p.append([xyz[0],xyz[1],xyz[2]]);self.uv.append(t)
            if isinstance(w,str):w={w:1.}
            items=sorted(w.items(),key=lambda p:-p[1])[:4];total=sum(v for k,v in items)
            self.j.append([BONES[k] for k,v in items]+[0]*(4-len(items)))
            self.w.append([v/total for k,v in items]+[0.]*(4-len(items)))
        return at
    def grid(self,pts,mat,weights,flip=False,caps=False):
        rows=len(pts);cols=len(pts[0]);p=[q for row in pts for q in row]
        tex=[uv(mat,i/(cols-1),j/(rows-1)) for j in range(rows) for i in range(cols)]
        if isinstance(weights,(str,dict)):ws=[weights]*len(p)
        else:ws=[w for w in weights for _ in range(cols)]
        at=self.verts(p,tex,ws)
        for j in range(rows-1):
            for i in range(cols-1):
                a=at+j*cols+i;b=a+1;c=a+cols+1;d=a+cols
                self.tr += [(a,b,c),(a,c,d)] if not flip else [(a,c,b),(a,d,c)]
        if caps:
            for j in (0,rows-1):
                center=np.mean(pts[j][:-1],axis=0);idx=self.verts([center],[uv(mat,.5,.5)],[ws[j*cols]])
                for i in range(cols-1):
                    a=at+j*cols+i;b=a+1
                    self.tr.append((idx,b,a) if (j==0)!=flip else (idx,a,b))
    def rings(self,profile,mat,weights,seg=20,a0=0,a1=math.tau,caps=True):
        seg=max(4 if self.lod else 7,round(seg*(.21 if self.lod else .57)))
        # y, rx, rz, cx, cz; theta zero faces -Z.
        rings=[]
        for y,rx,rz,cx,cz in profile:
            rings.append([[cx+rx*math.sin(a0+(a1-a0)*i/seg),y,cz-rz*math.cos(a0+(a1-a0)*i/seg)] for i in range(seg+1)])
        self.grid(rings,mat,weights,flip=True,caps=caps and abs(a1-a0-math.tau)<.01)
    def tube(self,points,radii,mat,weights,seg=12,caps=True,aspect=1.):
        seg=max(4 if self.lod else 5,round(seg*(.24 if self.lod else .62)))
        points=[np.array(p,dtype=float) for p in points];rings=[]
        for i,p in enumerate(points):
            f=normalize(points[min(i+1,len(points)-1)]-points[max(i-1,0)])
            ref=np.array([0.,0.,1.])
            if abs(np.dot(f,ref))>.92:ref=np.array([1.,0.,0.])
            u=normalize(np.cross(ref,f));v=normalize(np.cross(f,u))
            r=radii[i];rx,ry=(r if isinstance(r,(tuple,list)) else (r,r*aspect))
            rings.append([p+u*rx*math.cos(k*math.tau/seg)+v*ry*math.sin(k*math.tau/seg) for k in range(seg+1)])
        self.grid(rings,mat,weights,flip=False,caps=caps)
    def ellipsoid(self,c,r,mat,bone,seg=16,lat=8):
        lat=max(2 if self.lod else 3,round(lat*(.34 if self.lod else .61)))
        profile=[]
        for j in range(lat+1):
            a=-math.pi/2+j*math.pi/lat
            profile.append((c[1]+r[1]*math.sin(a),max(.0003,r[0]*math.cos(a)),max(.0003,r[2]*math.cos(a)),c[0],c[2]))
        self.rings(profile,mat,bone,seg,caps=False)
    def torus(self,c,rx,rz,tube,mat,bone,seg=36,small=8,a0=0,a1=math.tau):
        seg=max(6 if self.lod else 10,round(seg*(.22 if self.lod else .56)));small=max(3 if self.lod else 5,round(small*(.39 if self.lod else .64)))
        rings=[]
        for i in range(seg+1):
            a=a0+(a1-a0)*i/seg
            rings.append([[c[0]+(rx+tube*math.cos(b))*math.sin(a),c[1]+tube*math.sin(b),c[2]-(rz+tube*math.cos(b))*math.cos(a)] for b in [math.tau*k/small for k in range(small+1)]])
        self.grid(rings,mat,bone,flip=False)
    def panel(self,poly,zfun,mat,bone,depth=.012,bevel=.009):
        # Convex/near-convex sculpted armor panel; central face + bevel and
        # real extrusion thickness. Poly winding arbitrary, normalized here.
        poly=np.array(poly,dtype=float);cent=poly.mean(axis=0)
        area=sum(poly[i,0]*poly[(i+1)%len(poly),1]-poly[(i+1)%len(poly),0]*poly[i,1] for i in range(len(poly)))
        if area<0:poly=poly[::-1]
        inner=cent+(poly-cent)*(1-bevel/max(.03,np.max(np.linalg.norm(poly-cent,axis=1))))
        def ring(p,zadd):return [[x,y,zfun(x,y)+zadd] for x,y in p]
        rings=[ring(poly,depth),ring(poly,0),ring(inner,-bevel)]
        lo=poly.min(axis=0);span=np.maximum(.01,poly.max(axis=0)-lo)
        p=[q for row in rings for q in row];tex=[uv(mat,(x-lo[0])/span[0],1-(y-lo[1])/span[1]) for x,y,z in p]
        at=self.verts(p,tex,[bone]*len(p));n=len(poly)
        for j in range(2):
            for i in range(n):
                a=at+j*n+i;b=at+j*n+(i+1)%n;c=b+n;d=a+n
                self.tr.extend([(a,b,c),(a,c,d)])
        cp=[cent[0],cent[1],zfun(*cent)-bevel*1.5];c=self.verts([cp],[uv(mat,.5,.5)],[bone])
        for i in range(n):self.tr.append((c,at+2*n+(i+1)%n,at+2*n+i))
        c=self.verts([[cent[0],cent[1],zfun(*cent)+depth]],[uv(mat,.5,.5)],[bone])
        for i in range(n):self.tr.append((c,at+i,at+(i+1)%n))
    def strip(self,pts,width,mat,bone,seg=8):
        self.tube(pts,[width]*len(pts),mat,bone,seg,caps=True)
    def arrays(self):
        p=np.array(self.p,dtype=np.float32);tris=np.array(self.tr,dtype=np.uint32)
        normals=np.zeros_like(p)
        face=np.cross(p[tris[:,1]]-p[tris[:,0]],p[tris[:,2]]-p[tris[:,0]])
        for i in range(3):np.add.at(normals,tris[:,i],face)
        norm=np.linalg.norm(normals,axis=1)
        normals/=np.maximum(norm,1e-9)[:,None]
        return p,normals,np.array(self.uv,dtype=np.float32),np.array(self.j,dtype=np.uint16),np.array(self.w,dtype=np.float32),tris

def mix(a,b,k):return {a:1-k,b:k}
def blendp(a,b,t):return tuple(np.array(a)*(1-t)+np.array(b)*t)
def model(lod=False):
    m=Mesh(lod)
    # Chest and abdominal under-armor, actual joint positions from the
    # existing licensed 1.8 m in-place skeleton.
    m.rings([(.875,.148,.092,0,.04),(.965,.185,.115,0,.03),(1.10,.154,.12,0,-.035),(1.24,.215,.143,0,-.006),(1.36,.236,.144,0,.023),(1.44,.184,.105,0,.018),(1.48,.115,.095,0,-.03)],'greenDark',['hips','hips','spine',mix('spine','chest',.7),'chest','chest','chest'],28)
    # Back cuirass, curved, dark trim with red seam; central front armor panels
    m.rings([(1.12,.164,.12,0,-.025),(1.22,.208,.144,0,0),(1.36,.232,.146,0,.022),(1.43,.190,.115,0,.012)],'greenDark','chest',20,math.pi*.52,math.pi*1.48,False)
    chestz=lambda x,y: -.190+(.33*abs(x))+.013*((y-1.28)/.20)**2
    central=[(-.06,1.12),(-.093,1.19),(-.083,1.27),(-.064,1.35),(-.022,1.405),(.022,1.405),(.064,1.35),(.083,1.27),(.093,1.19),(.06,1.12),(0,1.09)]
    m.panel(central,chestz,'iron','chest',.017,.013)
    m.panel([(x*.86,1.26+(y-1.26)*.93) for x,y in central],lambda x,y:chestz(x,y)-.018,'green','chest',.012,.009)
    for side in (-1,1):
        # Red frame runs down under each pauldron; separate raised green plate
        poly=[(.055,1.405),(.174,1.43),(.224,1.36),(.21,1.25),(.164,1.12),(.09,1.10),(.07,1.215),(.085,1.32)]
        p=[(side*x,y) for x,y in poly]
        m.panel(p,lambda x,y:chestz(x,y)+.005,'redDark','chest',.014,.012)
        m.panel([(side*(.14+(x-.14)*.84),1.29+(y-1.29)*.88) for x,y in poly],lambda x,y:chestz(x,y)-.008,'green','chest',.014,.010)
        m.strip([(side*x,y,chestz(side*x,y)-.022) for x,y in [(.14,1.428),(.198,1.37),(.19,1.30),(.15,1.22),(.125,1.16)]],.009,'red','chest',8)
        # Side abdominal lames flex with spine; layered dark-green shaped plates.
        for j in range(2 if lod else 3):
            y=1.04+j*.043
            pts=[(side*.09,y+.029),(side*.16,y+.032),(side*.173,y-.011),(side*.101,y-.022)]
            m.panel(pts,lambda x,y:-.174+.30*abs(x),'greenDark','spine',.010,.006)
    # Lower central cuirass and black leather belt
    m.panel([(-.075,1.09),(.075,1.09),(.09,1.02),(.06,.99),(-.06,.99),(-.09,1.02)],lambda x,y:-.164+.2*abs(x),'green','spine',.013,.008)
    m.rings([(.795,.148,.103,0,.045),(.845,.174,.113,0,.045),(.91,.188,.122,0,.038),(.975,.178,.117,0,.028)],'black','hips',24)
    m.rings([(.916,.185,.128,0,.027),(.973,.190,.132,0,.023)],'leather','hips',28)
    for side in (-1,1):
        p=[(side*.065,.925),(side*.174,.919),(side*.184,.87),(side*.143,.846),(side*.092,.852)]
        m.panel(p,lambda x,y:-.116+.22*abs(x),'greenDark','hips',.012,.008)
        m.strip([(side*.067,.921,-.108),(side*.154,.917,-.095),(side*.173,.866,-.089)],.007,'redDark','hips',6)
    m.panel([(-.048,.919),(.048,.919),(.04,.854),(0,.833),(-.04,.854)],lambda x,y:-.124+.1*abs(x),'iron','hips',.009,.007)
    m.torus((0,.97,.023),.19,.132,.009,'redDark','hips',32,6)
    m.panel([(-.042,.916),(.042,.916),(.051,.946),(.042,.977),(-.042,.977),(-.051,.946)],lambda x,y:-.117,'brass','hips',.010,.008)
    m.panel([(-.022,.929),(.022,.929),(.026,.946),(.022,.963),(-.022,.963),(-.026,.946)],lambda x,y:-.136,'iron','hips',.006,.004)

    # Gorget: dark collar, actual raised red rim and restrained radiant ember
    # interior. The yellow orange neck fire is geometry and emissive atlas,
    # never a flat image. Collar plate follows chest; throat follows neck.
    m.rings([(1.395,.218,.152,0,-.01),(1.44,.207,.151,0,-.025),(1.47,.180,.139,0,-.048),(1.495,.142,.119,0,-.065)],'iron','chest',32)
    m.torus((0,1.47,-.048),.18,.139,.012,'red','chest',36,8)
    if not lod:m.torus((0,1.492,-.065),.144,.12,.011,'brass','chest',36,8)
    m.rings([(1.472,.123,.106,0,-.066),(1.515,.137,.111,0,-.073),(1.545,.101,.086,0,-.079)],'ember',mix('chest','neck',.35),26)
    m.torus((0,1.510,-.073),.137,.111,.008,'gold',mix('chest','neck',.35),36,8)
    m.rings([(1.46,.095,.081,0,-.075),(1.57,.084,.081,0,-.083)],'black','neck',20)
    for i in range(6 if lod else 16):
        a=math.tau*i/(6 if lod else 16)
        h=.045+.045*(.5+.5*math.sin(i*2.3))
        x=.133*math.sin(a);z=-.073-.11*math.cos(a)
        m.tube([(x,1.515,z),(x+(.008*math.sin(a)),1.533,z-.006*math.cos(a)),(x*.83,1.515+h,z+.008)],[(.013,.010),(.008,.006),(.001,.001)],'ember',mix('chest','neck',.4),6)
    for i in range(8 if not lod else 4):
        a=-1.15+i*2.3/(7 if not lod else 3)
        m.ellipsoid((.203*math.sin(a),1.425,-.025-.15*math.cos(a)),(.009,.009,.009),'brass','chest',8,4)

    # Helmet's actual distinctive green round dome, dark visor mask, two
    # curved gold eye slits and central blade-like crest. No portrait texture.
    m.rings([(1.524,.080,.099,0,-.095),(1.554,.125,.124,0,-.09),(1.615,.154,.140,0,-.085),(1.681,.153,.142,0,-.08),(1.727,.130,.127,0,-.075),(1.767,.085,.090,0,-.071),(1.787,.025,.033,0,-.071),(1.795,.003,.004,0,-.071)],'green','head',32)
    # rounded black face shield across front and sides; upper dome remains green
    m.rings([(1.505,.075,.121,0,-.09),(1.544,.119,.145,0,-.083),(1.610,.147,.153,0,-.078),(1.662,.144,.146,0,-.077)],'iron','head',30,-1.63,1.63,False)
    # dark under-brow band (sockets under raised cheek plates)
    m.rings([(1.618,.143,.155,0,-.077),(1.648,.145,.153,0,-.077),(1.675,.124,.146,0,-.076)],'black','head',28,-1.15,1.15,False)
    maskz=lambda x,y:-.237+.67*(abs(x)**1.55)+.016*((y-1.59)/.075)**2
    for side in (-1,1):
        # Real thick angular visor eyelid and golden opening; side-specific
        # curvature and a dark recessed eye slot behind red-hot edge.
        brow=[(.017,1.675),(.071,1.677),(.113,1.658),(.112,1.64),(.091,1.635),(.057,1.642),(.023,1.651)]
        m.panel([(side*x,y) for x,y in brow],lambda x,y:maskz(x,y)-.009,'black','head',.01,.006)
        eye=[(.023,1.64),(.054,1.631),(.084,1.628),(.106,1.635),(.112,1.65),(.106,1.643),(.086,1.638),(.058,1.64),(.023,1.647)]
        # narrow swept eye arc; curve bead rather than a decal
        m.strip([(side*x,y,maskz(side*x,y)-.019) for x,y in [(.041,1.643),(.058,1.635),(.085,1.634),(.102,1.642),(.105,1.649)]],.0037,'gold','head',8)
        # lower cheek face plate with a curved faceted shape
        cheek=[(.014,1.612),(.105,1.622),(.122,1.602),(.102,1.545),(.060,1.508),(.014,1.516)]
        m.panel([(side*x,y) for x,y in cheek],maskz,'iron','head',.011,.006)
        # Recessed grill grooves, each its own real bevel geometry.
        for j in range(3 if lod else 4):
            x=.035+j*.017
            poly=[(x,1.606-j*.001),(x+.009,1.604-j*.001),(x+.005,1.529+j*.006),(x-.002,1.524+j*.006)]
            m.panel([(side*u,v) for u,v in poly],lambda u,v:maskz(u,v)-.013,'black','head',.003,.003)
        m.strip([(side*.114,1.653,maskz(side*.114,1.653)),(side*.129,1.619,maskz(side*.129,1.619)),(side*.110,1.565,maskz(side*.110,1.565))],.008,'edge','head',8)
    # central forged brow/nose ridge and vertical helmet fin, dark metal
    crest=[(-.015,1.512),(.015,1.512),(.019,1.61),(.016,1.70),(.013,1.765),(.008,1.787),(-.008,1.787),(-.013,1.765),(-.016,1.70),(-.019,1.61)]
    m.panel(crest,lambda x,y:-.253+.36*max(0,y-1.69),'black','head',.024,.005)
    m.strip([(0,1.517,-.26),(0,1.62,-.273),(0,1.705,-.256),(0,1.787,-.232)],.0055,'edge','head',8)
    # central crown spine extends toward rear on actual helmet shell
    m.strip([(0,1.78,-.20),(0,1.787,-.105),(0,1.787,-.038),(0,1.763,.003),(0,1.69,.055)],.012,'black','head',10)
    for side in (() if lod else (-1,1)):
        m.ellipsoid((side*.129,1.63,-.165),(.011,.015,.010),'brass','head',8,4)

    # Arms: existing joint pivots and articulation in actual rest position.
    for side,suf in ((1,'L'),(-1,'R')):
        upper='upperarm.'+suf; fore='forearm.'+suf; hand='hand.'+suf
        sh=(.2589,1.39,.0444) if side>0 else (-.2572,1.39,.0269)
        el=(.3012,1.116,.015) if side>0 else (-.299,1.116,.0176)
        wr=(.3502,.864,-.115) if side>0 else (-.368,.864,-.0825)
        # Soft flexible mail sleeve at elbows, both bones blended on joint.
        p=[sh,blendp(sh,el,.26),blendp(sh,el,.65),el,blendp(el,wr,.25),blendp(el,wr,.65),wr]
        m.tube(p,[.084,.081,.068,.064,.069,.061,.047],'mail',[upper,upper,upper,mix(upper,fore,.5),fore,fore,hand],16)
        # Large tapered segmented shoulder plates; red edging is raised geometry.
        sx=side*.267
        m.ellipsoid((sx,1.331,.034),(.115,.091,.105),'iron',upper,12,5)
        m.rings([(1.27,.126,.112,sx,.035),(1.29,.146,.131,sx,.035),(1.35,.143,.126,sx,.033),(1.405,.116,.104,sx,.03),(1.442,.061,.062,sx,.028),(1.46,.003,.004,sx,.025)],'green',upper,26)
        if not lod:m.torus((sx,1.283,.033),.133,.121,.013,'redDark',upper,28,8)
        m.torus((sx,1.30,.033),.143,.128,.010,'red',upper,28,8)
        # raised scalloped trailing shoulder trim facing front
        m.strip([(side*.18,1.41,-.053),(side*.225,1.39,-.083),(side*.285,1.345,-.101),(side*.34,1.304,-.078),(side*.39,1.282,-.048)],.011,'red',upper,9)
        if not lod:m.strip([(side*.19,1.393,-.068),(side*.24,1.363,-.106),(side*.297,1.32,-.107),(side*.352,1.286,-.078)],.007,'black',upper,8)
        # secondary articulated armor lame and elbow ring.
        m.tube([blendp(sh,el,.48),blendp(sh,el,.58),blendp(sh,el,.75)],[(.092,.083),(.095,.084),(.078,.068)],'greenDark',upper,16)
        m.tube([blendp(sh,el,.7),blendp(sh,el,.78)],[(.084,.075),(.079,.071)],'redDark',upper,16)
        m.ellipsoid(el,(.078,.075,.073),'iron',fore,14,6)
        if not lod:m.ellipsoid((el[0]+side*.026,el[1],el[2]-.045),(.055,.06,.043),'greenDark',fore,14,6)
        # Sculpted forearm gauntlet, steel bands and distinct wrist brace.
        fp=[blendp(el,wr,t) for t in (.15,.3,.62,.82,.94)]
        m.tube(fp,[(.081,.071),(.086,.077),(.072,.068),(.061,.053),(.055,.05)],'green',fore,18)
        m.tube([blendp(el,wr,.16),blendp(el,wr,.235)],[(.084,.075),(.088,.078)],'red',fore,18)
        m.tube([blendp(el,wr,.80),blendp(el,wr,.88)],[(.062,.056),(.058,.054)],'redDark',fore,16)
        m.tube([blendp(el,wr,.9),wr],[(.060,.054),(.052,.047)],'iron',fore,16)
        if not lod:m.strip([tuple(np.array(blendp(el,wr,t))+np.array([side*.056,0,-.033])) for t in (.26,.48,.73,.87)],.009,'edge',fore,8)
        # Fitted gauntlet fist with modeled knuckle pads, thumb, 4 fingers.
        h=(wr[0]+side*.008,wr[1]-.061,wr[2]-.021)
        m.ellipsoid(h,(.055,.075,.040),'black',hand,16,8)
        m.ellipsoid((h[0],h[1]+.018,h[2]-.033),(.049,.048,.024),'greenDark',hand,16,6)
        for j in range(0 if lod else 4):
            x=h[0]+(j-1.5)*.023
            m.ellipsoid((x,h[1]-.041,h[2]-.008),(.013,.034,.022),'iron',hand,8,5)
        m.ellipsoid((h[0]-side*.045,h[1]+.005,h[2]-.02),(.023,.044,.021),'black',hand,10,6)

        # Legs / boots follow original lower-body joint locations. Independent
        # tasteful full-body completion is owner-approved, not a claimed
        # depiction of any unseen original art.
        thigh='thigh.'+suf;shin='shin.'+suf;foot='foot.'+suf
        hp=(.1374,.855,.0052) if side>0 else (-.1326,.855,.0075)
        kn=(.164,.513,.0269) if side>0 else (-.1899,.513,.0308)
        ak=(.1829,.1035,.0928) if side>0 else (-.1744,.1035,.0915)
        pts=[hp,blendp(hp,kn,.3),blendp(hp,kn,.7),kn,blendp(kn,ak,.35),blendp(kn,ak,.7),ak]
        m.tube(pts,[(.105,.100),(.101,.095),(.088,.083),(.077,.077),(.081,.076),(.066,.066),(.055,.058)],'leather',[thigh,thigh,thigh,mix(thigh,shin,.5),shin,shin,foot],18)
        # Green thigh outer armor with original motif red seam; taper above
        # knee joint so the pelvis remains clear when sitting.
        m.tube([blendp(hp,kn,t) for t in (.12,.23,.53,.73,.82)],[(.112,.102),(.118,.106),(.105,.099),(.094,.089),(.087,.08)],'green',thigh,20)
        m.tube([blendp(hp,kn,.74),blendp(hp,kn,.80)],[(.097,.09),(.092,.085)],'red',thigh,18)
        m.strip([tuple(np.array(blendp(hp,kn,t))+np.array([side*.073,0,-.056])) for t in (.2,.42,.62,.76)],.010,'redDark',thigh,8)
        if not lod:
            # Raised forged cuisse, angular seam tapering to the true knee;
            # real curved plate replaces the otherwise uniform cylinder.
            cx=(hp[0]+kn[0])/2
            m.panel([(cx-.056,.782),(cx-.021,.808),(cx+.042,.794),(cx+.064,.758),(cx+.044,.616),(cx,.587),(cx-.048,.623)],lambda x,y:-.105+.35*abs(x-cx),'green',thigh,.012,.010)
        # Kneecap: dark back, bright raised green front faceted shell.
        m.ellipsoid((kn[0],kn[1],kn[2]-.025),(.083,.074,.066),'iron',shin,16,8)
        kx,kz=kn[0],kn[2]
        m.panel([(kx-.063,.542),(kx-.046,.572),(kx+.046,.572),(kx+.063,.542),(kx+.038,.485),(kx,.466),(kx-.038,.485)],lambda x,y:kz-.088+.25*abs(x-kx),'green','shin.'+suf,.012,.009)
        # Tall pointed greave front and sides, inset red stripe and cuff.
        m.tube([blendp(kn,ak,t) for t in (.15,.30,.57,.79,.88)],[(.09,.081),(.09,.077),(.077,.069),(.063,.06),(.060,.056)],'greenDark',shin,20)
        p0=blendp(kn,ak,.24);p1=blendp(kn,ak,.84);cx=(p0[0]+p1[0])/2
        m.panel([(cx-.053,p0[1]),(cx-.038,p0[1]+.04),(cx+.037,p0[1]+.04),(cx+.053,p0[1]),(cx+.044,p1[1]),(cx,p1[1]-.028),(cx-.044,p1[1])],lambda x,y: .004+(1-y)*.03- .055 +.4*abs(x-cx),'green',shin,.012,.009)
        m.strip([tuple(np.array(blendp(kn,ak,t))+np.array([side*.06,0,-.04])) for t in (.24,.42,.65,.84)],.010,'red',shin,8)
        m.tube([blendp(kn,ak,.82),blendp(kn,ak,.91)],[(.065,.06),(.063,.059)],'redDark',shin,18)
        # Foot-shaped actual raised sole, heel and forward toe. Feet at y=0.
        x=ak[0];z=ak[2]-.056
        m.rings([(.001,.081,.151,x,z),(.03,.084,.157,x,z),(.05,.080,.153,x,z),(.095,.072,.135,x,z+.012),(.15,.061,.092,x,z+.045),(.187,.059,.066,x,z+.052)],'black',foot,22)
        m.rings([(0,.083,.154,x,z),(.027,.086,.159,x,z)],'iron',foot,22)
        m.rings([(.058,.073,.144,x,z),(.09,.074,.143,x,z),(.128,.066,.111,x,z+.029)],'greenDark',foot,20,-1.36,1.36,False)
        if not lod:m.torus((x,.145,z+.046),.065,.079,.008,'redDark',foot,20,6)
    return m

def make_glb(mesh,basepng,glowpng,pbrpng,name):
    sourcebin=(SRC.parent/SOURCE['buffers'][0]['uri']).read_bytes()
    data=bytearray();views=[];acc=[];viewmap={};accmap={}
    def blob(raw,target=None):
        while len(data)%4:data.append(0)
        i=len(views);v={'buffer':0,'byteOffset':len(data),'byteLength':len(raw)}
        if target:v['target']=target
        views.append(v);data.extend(raw);return i
    def oldaccess(i):
        if i in accmap:return accmap[i]
        a=copy.deepcopy(SOURCE['accessors'][i]);vi=a['bufferView']
        if vi not in viewmap:
            v=SOURCE['bufferViews'][vi];start=v.get('byteOffset',0)
            viewmap[vi]=blob(sourcebin[start:start+v['byteLength']],v.get('target'))
            if 'byteStride' in v:views[viewmap[vi]]['byteStride']=v['byteStride']
        a['bufferView']=viewmap[vi];n=len(acc);acc.append(a);accmap[i]=n;return n
    def newaccess(arr,typ,ctype,target,bounds=False):
        a={'bufferView':blob(arr.tobytes(),target),'componentType':ctype,'count':len(arr),'type':typ}
        if bounds:a['min']=arr.min(axis=0).tolist();a['max']=arr.max(axis=0).tolist()
        i=len(acc);acc.append(a);return i
    p,n,uvs,j,w,tr=mesh.arrays()
    attrs={'POSITION':newaccess(p,'VEC3',5126,34962,True),'NORMAL':newaccess(n,'VEC3',5126,34962),'TEXCOORD_0':newaccess(uvs,'VEC2',5126,34962),'JOINTS_0':newaccess(j,'VEC4',5123,34962),'WEIGHTS_0':newaccess(w,'VEC4',5126,34962)}
    ix=newaccess(tr.reshape(-1).astype(np.uint16),'SCALAR',5123,34963)
    skins=copy.deepcopy(SOURCE['skins'])
    for s in skins:s['inverseBindMatrices']=oldaccess(s['inverseBindMatrices'])
    anim=copy.deepcopy(SOURCE['animations'])
    for a in anim:
        for s in a['samplers']:
            s['input']=oldaccess(s['input']);s['output']=oldaccess(s['output'])
    nodes=copy.deepcopy(SOURCE['nodes'])
    nodes[18]['name']='The Burned Knight armor';nodes[19]['name']='firekeeper-burned-knight-rig'
    g={'asset':{'version':'2.0','generator':'BURN City original Firekeeper procedural armor prototype; CC BY4.0 licensed rig + in-house motion'},'scene':SOURCE['scene'],'scenes':copy.deepcopy(SOURCE['scenes']),'nodes':nodes,'skins':skins,'animations':anim,'meshes':[{'name':name,'primitives':[{'attributes':attrs,'indices':ix,'material':0}]}],
       'materials':[{'name':'Burned Knight forged plate atlas','pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':1,'roughnessFactor':1,'metallicRoughnessTexture':{'index':2}},'emissiveTexture':{'index':1},'emissiveFactor':[1,1,1],'doubleSided':True}],
       'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],'textures':[{'sampler':0,'source':0},{'sampler':0,'source':1},{'sampler':0,'source':2}],
       'images':[{'bufferView':blob(basepng),'mimeType':'image/jpeg'},{'bufferView':blob(glowpng),'mimeType':'image/png'},{'bufferView':blob(pbrpng),'mimeType':'image/png'}],'accessors':acc,'bufferViews':views}
    while len(data)%4:data.append(0)
    g['buffers']=[{'byteLength':len(data)}]
    jb=json.dumps(g,separators=(',',':')).encode();jb+=b' '*((-len(jb))%4)
    payload=struct.pack('<4sII',b'glTF',2,12+8+len(jb)+8+len(data))+struct.pack('<I4s',len(jb),b'JSON')+jb+struct.pack('<I4s',len(data),b'BIN\0')+data
    path=OUT/(name+'.glb');path.write_bytes(payload)
    world=p
    return {'asset':str(path.relative_to(ROOT)),'sha256':sha(path),'bytes':len(payload),'triangles':len(tr),'vertices':len(p),'joints':len(JOINTS),'clips':[a['name'] for a in anim],'bounds':[world.min(axis=0).tolist(),world.max(axis=0).tolist()],'draws':1,'atlas':[SIZE,SIZE],'metallicRoughnessAtlas':[SIZE//2,SIZE//2],'maxInfluences':int(np.max(np.count_nonzero(w,axis=1)))}

if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    base,glow,pbr=atlas()
    near=make_glb(model(False),base,glow,pbr,'burned-knight-local-near')
    far=make_glb(model(True),base,glow,pbr,'burned-knight-local-far')
    report={'status':'developer-only prototype; not runtime approved','token':TOKEN,'reference':str(REF.relative_to(ROOT)),'referenceSHA256':sha(REF),'sourceRig':str(SRC.relative_to(ROOT)),'sourceRigSHA256':sha(SRC),'sourceMotion':'BURN City in-house clips; exact source accessor data copied','near':near,'far':far}
    (OUT/'burned-knight-local-manifest.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))
