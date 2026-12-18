"""Breakwater first-person kit. Original hard-surface models, independent rig parts.
Run python art/arsenal.py for surface atlases, blender -b -t 2 -P art/arsenal.py for meshes.
Local dimensions in mm, bore along -Z. Export in metres.
"""
import math, json, os, struct, random
from math import sin, cos, pi, sqrt
from pathlib import Path
art=Path(__file__).resolve().parent
assets=art.parent/'dist/assets'
legends=['ИСКРА   /   9×19','ВЕКТОР    •    ВК-04','ГРАНИТ  /  7.62','ТК-4     +     −','№ 089133-48','9×19','ОП-6    6×42','30  —  15  —  5','A • 1 • 0','БВ  0208','УС-2','ОТК     731','СЕВЕР','14','↑   UP   ↑','4  •  6  •  8']
def liquid_maps():
    # Curved normals for beads of water in RG. The spare channel carries
    # a separate deposition pattern with large impacts and satellite mist.
    from PIL import Image,ImageDraw
    from scipy.ndimage import gaussian_filter
    import numpy as np
    rng=np.random.default_rng(413)
    rand=random.Random(599)
    n=1024
    water=np.zeros((n,n))
    for j in range(2070):
        x,y=rand.randrange(n),rand.randrange(n)
        radius=rand.uniform(1.3,3.8) if j>390 else 3+rand.random()**3*6
        sx=radius*rand.uniform(.84,1.21)
        sy=radius*rand.uniform(.81,1.08)
        if j<17:sy*=rand.uniform(1.45,3.8)
        m=int(1+max(sx,sy)*1.25)
        b,a=np.mgrid[-m:m+1,-m:m+1]
        a=a/sx+rand.uniform(-.17,.17)*b/sy
        d=a**2+(b/sy)**2
        cap=np.sqrt(np.clip(1.-d,0.,1.))*radius
        idx=np.ix_(np.arange(y-m,y+m+1)%n,np.arange(x-m,x+m+1)%n)
        water[idx]=np.maximum(water[idx],cap)
    water=gaussian_filter(water,.57,mode='wrap')
    dy,dx=np.gradient(water)
    mag=np.sqrt(dx**2+dy**2+1)
    red=128.-127.*dx/mag
    green=128.-127.*dy/mag
    mask=Image.new('L',(n,n))
    pen=ImageDraw.Draw(mask)
    def splat(x,y,r,opacity,stretch):
        phi=rand.uniform(.27,.58)
        rx=r*stretch
        ry=r*rand.uniform(.79,1.25)
        x%=n
        y%=n
        for a in range(1+int(x>n-2*rx)+int(x<2*rx)):
            for b in range(1+int(y>n-2*ry)+int(y<2*ry)):
                ox=x+(n if x<n/2 else -n)*a
                oy=y+(n if y<n/2 else -n)*b
                vertices=[]
                for j in range(19):
                    t=j*2*pi/19
                    px=rx*cos(t)*rand.uniform(.91,1.12)
                    py=ry*sin(t)*rand.uniform(.87,1.13)
                    vertices.append((ox+px*cos(phi)-py*sin(phi),oy+px*sin(phi)+py*cos(phi)))
                pen.polygon(vertices,fill=int(opacity))
    for i in range(118):
        x,y=rand.randrange(n),rand.randrange(n)
        radius=rand.uniform(2.7,10.6) if i<99 else rand.uniform(11,21)
        if i in (27,76):radius=25
        bright=rand.uniform(144,255)
        splat(x,y,radius,bright,rand.uniform(1.,1.72))
        for j in range(18):
            d=rand.uniform(1.3,7.1) if j>3 else rand.uniform(1.,1.28)
            a=rand.uniform(0,2*pi)
            z=radius*rand.uniform(.09,.42)*d**-.64
            splat(x+radius*d*(1.64*cos(a)+.21),y+radius*d*(sin(a)+.44*cos(a)),z,bright*rand.uniform(.52,1.),rand.uniform(1.,2.8))
    # Local variation in thickness preserves dark centred rings after mipmapping.
    stain=np.asarray(mask,dtype=float)
    stain=gaussian_filter(stain,1.22,mode='wrap')*.28+gaussian_filter(stain,.51,mode='wrap')*.72
    stain+=np.minimum(stain*.1,8)*rng.normal(size=(n,n))
    rgb=np.clip(np.stack([red,green,stain],2),0,255).astype('uint8')
    Image.fromarray(rgb).save(assets/'arsenal-liquid.png',optimize=True)

def maps():
    liquid_maps()
    from PIL import Image,ImageDraw,ImageFont
    import numpy as np
    from scipy.ndimage import gaussian_filter
    random.seed(413)
    rand=np.random.default_rng(413)
    image=Image.new('L',(1024,1024))
    font=ImageFont.truetype(str(assets/'base.ttf'),60)
    for i,legend in enumerate(legends):
        strip=Image.new('L',(1000,128))
        pen=ImageDraw.Draw(strip)
        pen.text((10,20),legend,font=font,fill=255,stroke_width=1)
        strip=strip.crop(strip.getbbox())
        image.paste(strip.resize((1008,48)),(8,i*64+8))
    image.save(assets/'arsenal-stamps.png')
    # Linear packed surface data. R is pitting / bluing variation, G is
    # oil deposits, B is scratches and eroded paint. Wrap at all scales.
    n=1024
    def noise(s):
        x=gaussian_filter(rand.normal(size=(n,n)),s,mode='wrap')
        return x/x.std()
    oxide=noise(0)*35+noise(1.2)*22+noise(4)*11+noise((1,27))*9
    oils=noise(23)*29+noise(4)*18+noise(1)*17+noise(70)*21
    wear=Image.new('L',(n,n))
    pen=ImageDraw.Draw(wear)
    for i in range(1950):
        x=random.randrange(n)
        y=random.randrange(n)
        a=random.uniform(-pi,pi) if i%2 else random.gauss(0,.19)
        l=random.expovariate(.075)+1
        color=random.randint(55,254)
        for j in range(random.randint(1,4)):
            f=random.uniform(.25,1)
            u=x+random.gauss(0,1.3)
            v=y+random.gauss(0,1.3)
            pen.line((u,v,u+l*f*cos(a),v+l*f*sin(a)),fill=int(color*f),width=1 if i%7 else 2)
    b=(noise(.5)+noise(3)*.65+noise(15)*.45)
    scuff=np.array(wear).astype(float)*(.8+b*.2)+np.maximum(0,(b-2.6))*100
    rgb=np.clip(np.stack([oxide+128,oils+128,scuff],2),0,255).astype('uint8')
    Image.fromarray(rgb).save(assets/'arsenal-wear.webp',quality=91,method=6)
if __name__=='__main__' and 'bpy' not in __import__('sys').modules:
    maps()
    raise SystemExit
import bpy,bmesh
from mathutils import Vector as V,Matrix,Euler
from mathutils.bvhtree import BVHTree
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(47)
# Coated polymer = 0, metal = 1, machined steel = 2, phosphor = 3,
# suede = 4, woven fabric = 5, glass = 6, stencil = 7.
black=('17191a',0); rubber=('222327',0); armor=('34373a',0)
gun=('30343a',1); blue=('2a3036',1); steel=('4f5458',1); edge=('797b7c',2)
brass=('ba8743',2); hard=('5c564d',1); tan=('796750',1); dark=('1c2026',1)
pale=('ccc8b7',0); mark=('bf915e',1); signal=('d53b1f',3); light=('c0d896',3)
glass=('182725',6); cloth=('4b463d',4); leather=('343231',4); web=('655f4d',5)
thread=('94866a',5); jacket=('4c4e43',5); folded=('393b35',5)
def bake(pos,nrm,paint,idx):
    # Cosine-weighted visibility, attenuated over a 5 cm radius.
    if os.getenv('PREVIEW'):return paint
    tree=BVHTree.FromPolygons(pos,zip(*[iter(idx)]*3),all_triangles=True)
    rays=[]
    for i in range(24):
        y=(i+.5)/12-1
        r=sqrt(1-y*y)
        rays.append(V((r*sin(i*2.39996323),y,r*cos(i*2.39996323))))
    result=[]
    for xyz,n,meta in zip(pos,nrm,paint):
        if meta[0]==7:
            result.append(meta)
            continue
        normal=V(n[:3]).normalized()
        pt=V(xyz)+normal*.00045
        occ=0
        for direction in rays:
            k=normal.dot(direction)
            if k<=.025:continue
            d=tree.ray_cast(pt,direction,.05)[3]
            if d!=None:occ+=k*(1-d/.05)
        result.append((*meta[:3],int(max(36,255*(1-.89*occ/6.1)))))
    return result
out={'asset':{'version':'2.0','generator':'Blender | Breakwater kit'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'accessors':[],'bufferViews':[]}
out['extensionsUsed']=out['extensionsRequired']=['KHR_mesh_quantization']
buf=bytearray()
def accessor(data,kind,ty,fmt,norm=False,idx=False):
    while len(buf)%4:buf.append(0)
    off=len(buf)
    pack=struct.Struct('<'+fmt).pack
    for v in data:buf.extend(pack(*v))
    view={'buffer':0,'byteOffset':off,'byteLength':len(buf)-off,'target':34963 if idx else 34962}
    acc={'bufferView':len(out['bufferViews']),'componentType':ty,'count':len(data),'type':kind}
    if norm:acc['normalized']=True
    if ty in (5126,5122):
        acc['min']=list(map(min,zip(*data)))
        acc['max']=list(map(max,zip(*data)))
    out['bufferViews'].append(view)
    out['accessors'].append(acc)
    return len(out['accessors'])-1
class Part:
    def __init__(self,name,origin=(0,0,0)):
        global part
        part=self
        self.name=name
        self.origin=V(origin)
        self.rows={}
        self.idx=[]
    def add(self,bm,c,matrix,b,smooth=False):
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bevels=set()
        if b:
            res=bmesh.ops.bevel(bm,geom=[e for e in bm.edges if e.calc_face_angle(0)>.44],offset=b,segments=2 if b>=2 else 1,clamp_overlap=True,affect='EDGES')
            bevels=set(res['faces'])
        faces=[f for f in bm.faces if len(f.verts)>4 and any(not l.is_convex for l in f.loops)]
        if faces:bmesh.ops.triangulate(bm,faces=faces)
        bm.transform(matrix)
        bm.normal_update()
        base=bytes.fromhex(c[0])
        for f in bm.faces:
            color=tuple(base)+(255,)
            n=tuple(round(127*min(1,max(-1,k))) for k in f.normal)+(0,)
            keys=[]
            for v in f.verts:
                if smooth:
                    n=tuple(round(127*min(1,max(-1,k))) for k in v.normal)+(0,)
                p=tuple(round(k*.001,6) for k in (v.co-self.origin))
                row=(p,n,color,(c[1],int(f in bevels),0,255))
                keys.append(self.rows.setdefault(row,len(self.rows)))
            for i in range(1,len(keys)-1):self.idx.extend((keys[0],keys[i],keys[i+1]))
        bm.free()
    def finish(self):
        pos,nrm,col,paint=map(list,zip(*self.rows))
        # Keep the deposited films bound to the correct hand through changes
        # of weapon. Labels use their final two bytes for the glyph atlas.
        zone=1 if self.name in ['Left','Palm','SupportFingers','Brace','BraceFingers'] else 2 if self.name in ['Right','TriggerFinger'] else 3 if self.name.startswith('TopRound') or self.name=='Brass' else 0
        paint=[(r,g,zone,a) if r!=7 else (r,g,b,a) for r,g,b,a in paint]
        paint=bake(pos,nrm,paint,self.idx)
        # Signed normalized ranges cover the whole assembly at 30 μm spacing.
        packed=[tuple(round(k*32767) for k in v)+(0,) for v in pos]
        attr={'POSITION':accessor(packed,'VEC4',5122,'hhhh',True),'NORMAL':accessor(nrm,'VEC4',5120,'bbbb',True),
              'COLOR_0':accessor(col,'VEC4',5121,'BBBB',True),'_PAINT':accessor(paint,'VEC4',5121,'BBBB')}
        out['accessors'][attr['POSITION']]['type']='VEC3'
        for key in ['min','max']:out['accessors'][attr['POSITION']][key].pop()
        out['bufferViews'][attr['POSITION']]['byteStride']=8
        # Four byte stride on normals and paint metadata
        out['accessors'][attr['NORMAL']]['type']='VEC3'
        out['bufferViews'][attr['NORMAL']]['byteStride']=4
        ix=accessor([(v,) for v in self.idx],'SCALAR',*( (5123,'H') if len(pos)<65536 else (5125,'I') ),False,True)
        mesh={'name':self.name,'primitives':[{'attributes':attr,'indices':ix}]}
        n=len(out['meshes'])
        out['meshes'].append(mesh)
        out['nodes'].append({'name':self.name,'mesh':n})
        out['scenes'][0]['nodes'].append(n)
        print(self.name, len(pos), 'verts',len(self.idx)//3, 'tris')
def transform(p,r=None):
    if r is None:return Matrix.Translation(p)
    if type(r)==tuple:r=Euler(r).to_matrix()
    return Matrix.Translation(p)@r.to_4x4()
def box(c,p,d,b=0,r=None):
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    bm.transform(Matrix.Diagonal((*d,1)))
    part.add(bm,c,transform(p,r),b)
def cyl(c,p,q,rad,s=10,b=0,rt=None):
    v=V(q)-V(p)
    bm=bmesh.new()
    bmesh.ops.create_cone(bm,cap_ends=True,segments=s,radius1=rad,radius2=rad if rt is None else rt,depth=v.length)
    part.add(bm,c,transform((V(p)+V(q))/2,V((0,0,1)).rotation_difference(v).to_matrix()),b)
def ell(c,p,d,s=10,n=6,r=None):
    bm=bmesh.new()
    bmesh.ops.create_uvsphere(bm,u_segments=s,v_segments=n,radius=1)
    bm.transform(Matrix.Diagonal((*d,1)))
    part.add(bm,c,transform(p,r),0,True)
def loft(c,rings,b=0,smooth=False):
    bm=bmesh.new()
    vs=[[bm.verts.new(v) for v in ring] for ring in rings]
    bm.faces.new(vs[0]);bm.faces.new(vs[-1])
    for a,z in zip(vs,vs[1:]):
        for i in range(len(a)):bm.faces.new((a[i-1],a[i],z[i],z[i-1]))
    part.add(bm,c,Matrix.Identity(4),b,smooth)
def plate(c,profile,x,w,b=0):
    loft(c,[[(a,y,z) for z,y in profile] for a in (x-w/2,x+w/2)],b)
def wrap(c,levels,n=10,b=0):
    loft(c,[[(x+dx*sin((i+.5)*2*pi/n),y,z+dz*cos((i+.5)*2*pi/n)) for i in range(n)] for x,y,z,dx,dz in levels],b)
def tube(c,z1,z2,y,r,n=10,b=0,x=0):
    cyl(c,(x,y,z1),(x,y,z2),r,n,b)
def between(c,a,b,w,d,bev=0):
    v=V(b)-V(a)
    box(c,(V(a)+V(b))/2,(w,v.length,d),bev,V((0,1,0)).rotation_difference(v).to_matrix())
X=V((1,0,0)); Y=V((0,1,0)); Z=V((0,0,1))
def stamp(i,center,w,h,u=Z,v=Y,c=pale):
    n=tuple(round(127*k) for k in u.cross(v))+(0,)
    keys=[]
    for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]:
        pos=tuple((V(center)+u*(w*.5*a)+v*(h*.5*b))*.001)
        row=(pos,n,tuple(bytes.fromhex(c[0]))+(255,),(7,0,128+127*a,i*16+8-7*b) if i!=None else (c[1],0,0,255))
        keys.append(part.rows.setdefault(row,len(part.rows)))
    a,b,c,d=keys
    part.idx.extend((a,b,c,a,c,d))
def pin(p,r=4,d=-X):
    p=V(p)
    mat=Z.rotation_difference(d).to_matrix()
    def vertex(c,u,t,h,normal):
        v=p+mat@V((u*r*sin(t),u*r*cos(t),h))
        pos=tuple(round(k*.001,6) for k in v)
        n=tuple(round(k*127) for k in (mat@V(normal)))+(0,)
        row=(pos,n,tuple(bytes.fromhex(c[0]))+(255,),(c[1],0,0,255))
        return part.rows.setdefault(row,len(part.rows))
    profile=[(1.23,-.6),(1.23,.25),(.99,.33),(.94,.92),(.84,1.08)]
    for i,c in enumerate([black,dark,steel,edge]):
        first,second=profile[i:i+2]
        indices=[]
        for j in range(12):
            t=2*pi*j/12
            n=(sin(t),cos(t),0) if i%2==0 else (0,0,1)
            for u,h in [first,second]:indices.append(vertex(c,u,t,h,n))
        for j in range(0,len(indices),2):
            a,b,l,z=indices[j-2],indices[j-1],indices[j],indices[j+1]
            part.idx.extend((a,b,z,a,z,l))
    for k,c,u,h in [(12,gun,.84,1.08),(6,black,.47,1.22)]:
        keys=[vertex(c,u,2*pi*j/k,h,(0,0,1)) for j in range(k)]
        for j in range(2,k):part.idx.extend((keys[0],keys[j],keys[j-1]))
def lathe(c,y,profile,n=48,x=0):
    # Revolved section with smooth radial interpolation and hard shoulder seams.
    rings=[]
    for z,r in profile:
        rings.append([V((x+r*sin(i*2*pi/n),y+r*cos(i*2*pi/n),z)) for i in range(n)])
    for k in range(len(rings)):
        z,r=profile[k]
        z0,r0=profile[k-1]
        m=1/sqrt((z-z0)**2+(r-r0)**2)
        keys=[]
        for i in range(n):
            normal=(sin(i*2*pi/n)*(z-z0)*m,cos(i*2*pi/n)*(z-z0)*m,(r0-r)*m)
            normal=tuple(round(127*j) for j in normal)+(0,)
            for a in [k-1,k]:
                p=tuple(round(t*.001,6) for t in rings[a][i])
                row=(p,normal,tuple(bytes.fromhex(c[0]))+(255,),(c[1],int(z!=z0 and r!=r0),0,255))
                keys.append(part.rows.setdefault(row,len(part.rows)))
        for j in range(0,len(keys),2):
            a,b,l,d=keys[j-2],keys[j-1],keys[j],keys[j+1]
            part.idx.extend((a,b,d,a,d,l))
def ring(c,z,y,r,t,w,n=48):
    if z<80:n=min(n,40 if r>35 else 24)
    b=min(w*.21,t*.32,1)
    f=z-w*.5; g=z+w*.5
    lathe(c,y,[(f,r-b),(f+b,r),(g-b,r),(g,r-b),(g,r-t),(f,r-t)],n)
def grooves(c,z,y,r,w,count,thick,depth=1.6):
    for i in range(count):
        a=i*pi*2/count
        box(c,(r*sin(a),y+r*cos(a),z),(thick,depth,w),0,(0,0,-a))
def knob(p,d,r,w,count):
    rot=Z.rotation_difference(d).to_matrix()
    p=V(p)
    cyl(black,p-d*4,p+d*3,r+1.6,24,1)
    cyl(gun,p+d*2,p+d*w,r,24,1)
    for i in range(count):
        a=2*pi*i/count
        box(steel,p+rot@V((r*sin(a),r*cos(a),w*.56)),(r*pi/count,.95,w-.9),0,rot@Euler((0,0,-a)).to_matrix())
    cyl(steel,p+d*(w-.2),p+d*(w+.45),r*.84,24,.25)
    cyl(dark,p+d*(w+.4),p+d*(w+.7),r*.76,24)
    box(steel,p+d*(w+.67),(1.7,r*1.14,.6),.2,rot@Euler((0,0,.4)).to_matrix())
def rib(c,a,b,profile,bev=0):
    loft(c,[[(x,y,z) for x,y in profile] for z in [a,b]],bev)
def grip(full):
    wrap(rubber,[(0,-118,43,26,34),(0,-93,38,26,34),(0,-54,28,25,32),(0,-17,13,22,32),(0,18,8,26,42)],20,2)
    for s in (-1,1):
        plate(armor,[(6,-24),(30,-20),(58,-97),(23,-106)],s*21,6,2)
        for i in range(9):box(black,(s*24,-33-7*i,20+i*2),(2,2,18),.5,(.35,0,0))
    plate(dark,[(-14,-39),(-61,-39),(-81,-25),(-87,10),(-78,10),(-71,-20),(-58,-30),(-12,-30)],0,19,1.7)
    plate(steel,[(-27,13),(-34,10),(-36,-9),(-44,-19),(-39,-21),(-29,-11)],0,10,1)
    if not full:return
    # Buffer, adjustment rail, slotted cheek piece and butt absorber.
    tube(blue,52,237,53,24,32,1)
    for z in range(79,98,4):ring(dark,z,53,26,4,3.3,32)
    box(gun,(0,28,150),(18,12,126),2)
    plate(armor,[(121,39),(122,69),(148,83),(244,83),(263,67),(269,-47),(248,-47),(229,9),(157,22)],0,49,4)
    for s in [-1,1]:
        plate(black,[(235,19),(258,44),(257,-32),(247,-27)],s*24,3,1)
        plate(blue,[(128,55),(154,76),(244,76),(246,58),(170,34),(128,35)],s*25,8,2)
        for z,y in [(143,45),(248,45),(253,-15)]:pin((s*29,y,z),4,X*s)
    # Rounded asymmetric cheek rest and tactile release.
    rib(rubber,136,260,[(-32,55),(-32,72),(-27,82),(-15,89),(15,89),(27,82),(32,72),(32,55),(28,50),(-28,50)],3)
    for i in range(11):
        z=154+8*i
        rib(black,z,z+3,[(-27,81),(-15,89.8),(15,89.8),(27,81),(18,79),(-18,79)])
    box(armor,(0,90,221),(25,4,51),1.7)
    for s in (-1,1):
        for z in [157,235]:pin((s*32,65,z),4,X*s)
        box(black,(s*32,65,194),(1.3,18,53),.5)
        for k in range(8):box(armor,(s*33,65,175+k*5),(2,12,2),.6,(.35,0,0))
    box(armor,(0,90,171),(26,2,10),.5)
    stamp(11,(0,91.12,171),23,6,X,-Z)
    box(dark,(0,92,221),(18,2,45),.8)
    for j in range(6):box(gun,(0,93,207+j*5.5),(13,1.3,2))
    box(black,(0,17,273),(60,139,22),6,(-.03,0,0))
    for j in range(13):box(rubber,(0,-40+9*j,284),(48,4,3),1)
def pistol():
    p=Part('Gun0')
    grip(False)
    plate(armor,[(-194,42),(-194,29),(-177,20),(-89,20),(-76,6),(-28,5),(-15,-8),(23,-4),(43,12),(69,19),(76,27),(76,42)],0,53,3.8)
    # Sculpted grip tang rolls back into the palm.
    wrap(black,[(0,-40,28,23,23),(0,-5,31,24,23),(0,7,48,25,18),(0,17,50,27,24),(0,26,46,26,31)],18,1)
    for i in range(4):box(rubber,(0,30-i*4,74-i*1.4),(36,2,6),.85)
    for z in range(-173,-98,13):box(dark,(0,22,z),(45,6,8),1)
    for s in [-1,1]:
        pin((s*26.7,25,39),3.7,s*X)
        pin((s*26.7,27,-62),3,s*X)
        plate(gun,[(-55,35),(-15,34),(-1,38),(11,34),(4,25),(-13,26),(-34,31),(-55,30)],s*28,5,1.4)
        for j in range(4):box(steel,(s*31,27+j*2.2,-4),(2,1.1,17),.3)
    tube(gun,-168,-222,60,17,32,.9)
    ring(steel,-223,60,16,6,10,32)
    tube(black,-224,-225,60,10.6,32)
    for i in range(5):ring(dark,-196-i*4,60,18,2,2,32)
    tube(dark,-183,-204,38,7.5,24,.5)
    p.finish()
    p=Part('PistolMag')
    box(steel,(0,-65,30),(33,110,43),3,(.245,0,0))
    box(rubber,(0,-121,44),(55,16,74),4,(.12,0,0))
    box(armor,(0,-127,45),(47,7,68),2,(.12,0,0))
    for side in (-1,1):
        for j in range(7):
            pin((side*16.5,-25-j*12,32+j*3),1.9,side*X)
        box(gun,(side*16.5,-64,21),(2.3,96,7),.8,(.245,0,0))
    stamp(13,(-16.79,-102,44),11,9,V((0,-.243,.97)),V((0,.97,.243)))
    feed(0)
    p.finish()
    p=Part('Slide')
    # Long machined chamfers, inset rails, interrupted serrations.
    rib(blue,-197,76,[(-28,43),(-30,47),(-30,79),(-26,88),(-17,96),(17,96),(26,88),(30,79),(30,47),(28,43)],1.9)
    for s in [-1,1]:
        box(dark,(s*28,44,-58),(3,3,257),.7)
        for z in [59-j*7.7 for j in range(7)]+[-131-j*9 for j in range(6)]:
            box(dark,(s*30,64,z),(2,31,4),.45,(.34,0,0))
            box(gun,(s*30.7,64,z+2),(1,30,1),0,(.34,0,0))
            box(gun,(s*28.3,84,z+5.9),(1,9,3.8),0,(.34,0,s*.43))
        box(gun,(s*30,52,-51),(1,1,109))
        pin((s*30,68,-11),2.7,s*X)
    stamp(0,(-30.15,66,-68),66,8,c=('ada798',0))
    stamp(4,(30.15,65,-68),58,7,-Z)
    # Breech hood, barrel stamp and optic mounting screws.
    box(dark,(0,95,-72),(33,4,71),1.5)
    box(steel,(2,96.5,-73),(27,4,57),1.5)
    stamp(5,(1,98.61,-74),22,5,X,-Z)
    for j in range(7):box(gun,(0,96,-10+4*j),(29,1.5,2),.5)
    for x in (-10,10):pin((x,96,23),2.5,Y)
    # Captive striker plate with shaped border and countersink.
    rib(dark,75,79,[(-26,46),(-26,78),(-18,91),(18,91),(26,78),(26,46)],1.3)
    rib(gun,78,81,[(-18,48),(-18,78),(-12,87),(12,87),(18,78),(18,48)],1.2)
    for i in range(6):box(blue,(0,50+2*i,81.1),(32,1.3,1))
    tube(dark,80,82,73,10.4,32,.6)
    ring(steel,82.5,73,8.8,2,1.7,32)
    tube(black,82,83,73,6.8,32)
    tube(hard,82.9,84,73,4,28,.5)
    tube(hard,83.8,84.1,73,2,24)
    tube(signal,83.9,84.3,73,1.5,20)
    stamp(9,(0,59,81.79),24,3.5,X,Y)
    box(blue,(0,96,50),(56,7,35),1.7)
    for s in [-1,1]:
        rib(dark,36,68,[(s*x,y) for x,y in [(9,97),(9,117),(14,120),(23,120),(28,113),(28,97)]],1.4)
        tube(gun,67,68.6,111,6.3,20,.4,s*18)
        tube(light,68.5,69,111,3.25,20,0,s*18)
        for j in range(5):box(blue,(s*18,99+1.5*j,68),(15,.75,.7))
    rib(dark,-186,-166,[(-7,95),(-5,119),(-3,121),(3,121),(5,119),(7,95)],1)
    tube(signal,-168,-165,114,3.6,18)
    p.finish()
def reflex():
    # Separate reinforcing hood, barrel cell and user-facing control panel.
    rib(blue,-37,43,[(-32,94),(-35,111),(-39,139),(-35,139),(-24,117),(24,117),(35,139),(39,139),(35,111),(32,94)],2.3)
    rib(dark,-38,37,[(-27,91),(-32,98),(-28,103),(28,103),(32,98),(27,91)],1)
    ring(dark,3,151,41,5.6,48,64)
    ring(gun,4,151,43,3.8,43,64)
    ring(black,28,151,41,5.6,4,64)
    ring(steel,30,151,38.2,1.3,1.4,64)
    ring(hard,-16,151,44,.95,3,64)
    ring(blue,-21,151,43,6,6,64)
    # Continuous arch with tapered feet. The centre remains clear for the lens shader.
    for s in (-1,1):
        rib(gun,-13,28,[(s*x,y) for x,y in [(31,114),(44,114),(46,121),(46,168),(42,181),(31,190),(26,187),(37,177),(41,164),(41,146)]],1.3)
        pin((s*40,122,28.3),3.7,Z)
        for i in range(2):pin((s*46,121+i*39,-6),3.4,s*X)
        for j in range(3):box(dark,(s*46,150-j*5,13),(2,2,22),.5,(-.23,0,0))
    ring(gun,1,151,47,3,31,64)
    knob((-41,136,9),-X,14,16,24)
    knob((41,146,7),X,11,11,21)
    box(blue,(0,109,42),(65,25,11),3)
    box(dark,(0,109,47),(59,20,5),1.5)
    stamp(10,(0,113.5,49.7),21,5.6,X,Y)
    for s in (-1,1):
        pin((s*24,114,49.8),2.25,Z)
        box(rubber,(s*9,104.5,50),(14,7,3),1.4)
        box(pale,(s*9,104.5,51.57),(5,1.05,.4))
        if s>0:box(pale,(s*9,104.5,51.6),(1,4.2,.4))
    tube(black,49,50,105,3,14,0,-23)
    tube(signal,50,50.4,105,1.55,14,0,-23)
    box(gun,(-30,99,3),(13,14,65),1.9)
    for z in [24,-18]:pin((-36.6,99,z),4.4)
def scope():
    # Precision tube. Conical transitions from the ocular to the saddle and to the objective.
    lathe(blue,170,[(-213,50),(-211,53),(-166,53),(-155,52),(-118,39),(-111,37),(31,37),(47,40),(63,46),(95,46),(102,47),(111,46),(111,34),(-213,34)],56)
    for z in [-202,-191,-184,-173]:ring(dark,z,170,54,4,4,64)
    ring(armor,-210,170,56,4.3,10,64)
    ring(steel,-187,170,53.6,2,2,64)
    ring(hard,-173,170,54,2,4,64)
    ring(tan,49,170,42.4,4,3.1,64)
    ring(gun,76,170,48,3,19,64)
    ring(black,105,170,51,6,37,64)
    ring(blue,124,170,53,6,29,72)
    grooves(armor,111,170,52.4,29,48,3.7,3)
    for z,r,c in [(93,51,steel),(100,54,dark),(126,54,gun),(129,54,black),(132,54,black),(136,54,dark)]:
        ring(c,z,170,r,6,2.4,40)
    ring(gun,138.5,170,53,8.3,4,72)
    ring(black,139.7,170,49,4.4,3,72)
    ring(steel,140.9,170,46.6,1,1.3,72)
    ring(dark,137,170,46,1.6,3,72)
    for j in range(60):
        a=j*pi/30
        x=sin(a)*50.6
        y=170+cos(a)*50.6
        u=V((cos(a),-sin(a),0))
        v=V((sin(a),cos(a),0))
        stamp(None,(x,y,140.76),1.2 if j%5==0 else .7,1.3 if j%5 else 3.8,u,v,pale if j%5==0 else ('baac94',0))
    for z in (-93,16):
        # Split rings with ears. Through-bolts sit in flanged recesses.
        ring(gun,z,170,42,6,26,48)
        for s in (-1,1):
            box(blue,(s*43,170,z),(14,18,26),2)
            box(black,(s*46,170,z),(11,1.9,26))
            for dz in [-6,6]:pin((s*45,179,z+dz),3.4,Y)
        rib(dark,z-17,z+17,[(-23,93),(-23,122),(-27,137),(27,137),(23,122),(23,93)],2)
        for s in (-1,1):
            box(gun,(s*23,101,z),(14,14,35),2)
            pin((s*30,101,z),5,s*X)
    ring(blue,-39,170,40,4,59,64)
    knob((0,209,-39),Y,21,25,32)
    knob((-39,170,-39),-X,20,19,32)
    knob((39,170,-39),X,20,19,32)
    for z in [211,218]:cyl(black,(0,z,-39),(0,z+2,-39),21.8,48)
    cyl(blue,(0,212,-39),(0,217,-39),21.6,48)
    for i in range(36):
        a=pi*i/18
        box(pale,(21.65*sin(a),215,-39+21.65*cos(a)),(1,3.6 if i%3==0 else 1.65,.5),0,(0,a,0))
    stamp(14,(0,235,-39),24,6,X,-Z)
    # Zoom lock and engraved witness mark above the throw lever.
    box(blue,(-34,204,82),(16,14,20),2,(0,0,.79))
    cyl(black,(-35,205,82),(-45,215,82),5,16,1)
    for j in range(4):box(dark,(-35,204,75+j*4),(18,15,1.2),0,(0,0,.79))
    box(gun,(-40.5,157,16),(5,11,26),1)
    stamp(6,(-43.13,157,16),22,4)
def feed(i):
    # Tapered channel, rolled lips, dark follower. The moving parent carries
    # a separate decorative round, hidden when the magazine is empty.
    y=[-9,12,14][i]; z=[17,-140,-142][i]
    w=[15.5,26,26][i]; depth=[21,44,43][i]
    box(black,(0,y+1,z),(w*2,9,depth*2),1.8)
    box(gun,(0,y+5,z),(w*2-2,3,depth*2-2),1.35)
    box(black,(0,y+6,z),(w*2-7,3,depth*2-6),1.3)
    for s in [-1,1]:
        rib(blue,z-depth*.32,z+depth-.2,[(s*x,y+a) for x,a in [(w-7,4),(w-5,10),(w-8,14),(w-5,16),(w-.6,12),(w,4)]],.75)
        box(steel,(s*(w-6),y+15,z+.315*depth),(2,2,depth*1.14),.7)
    box(armor,(0,y+7.5,z),(w-3,2,depth*1.63),.65)
    box(dark,(0,y+7.5,z),(w-7,2.4,depth*1.49),.5)
def rounds(i):
    p=Part('TopRound'+str(i))
    y=[3,25,27][i]; z=[17,-140,-142][i]; radius=[5.7,7.8,8.5][i]
    front=z-[6,16,19][i]; back=z+[16,35,36][i]
    copper=('bc723e',2); polished=('e6bb6e',2)
    for x,h in ([(0,y)] if i==0 else [(-7,y),(7,y-3)]):
        lathe(brass,h,[(front,radius*.92),(back-5,radius),(back-4,radius*.81),(back-2,radius*.81),(back-1.6,radius),(back,radius),(back,.6),(front,.6)],24,x)
        tube(polished,back-1.8,back-.3,h,radius*1.01,24,.25,x)
        tube(hard,back-.1,back+.4,h,radius*.42,16,.22,x)
        step=1 if not i else 5
        cyl(brass,(x,h,front+.6),(x,h,front-step),radius*.91,24,.18,radius*.71)
        tube(polished,front-step-1.4,front-step,h,radius*.74,24,.18,x)
        tip=front-step-[9,15,16][i]
        lathe(copper,h,[(tip,.65),(tip+1.3,radius*.39),(tip+4,radius*.59),(front-step,radius*.67),(front-step,.5)],24,x)
    p.finish()
def mag(heavy=False):
    p=Part('MagazineHeavy' if heavy else 'Magazine')
    # Constant thickness curved spine with pressed ribs and an over-moulded floor plate.
    if heavy:
        box(blue,(0,-53,-150),(53,132,90),5,(.126,0,0))
        for s in [-1,1]:
            for j in range(3):box(gun,(s*26,-58,-124-j*25),(4,84,12),1.9,(.126,0,0))
        box(black,(0,-113,-158),(59,14,95),3,(.126,0,0))
        box(gun,(-28.5,-62,-151),(2,19,78),.7,(.126,0,0))
        stamp(2,(-29.7,-62,-151),63,7,V((0,-.126,.992)),V((0,.992,.126)))
    else:
        profile=[(-96,12),(-185,12),(-194,-82),(-207,-129),(-229,-170),(-147,-198),(-119,-146),(-103,-82)]
        plate(rubber,profile,0,53,3.8)
        for s in [-1,1]:
            for j in range(4):
                t=-105-j*20
                plate(armor,[(t,-21),(t-9,-21),(t-16,-80),(t-26,-113),(t-18,-116),(t-8,-81)],s*26,4,1)
                plate(armor,[(t-26,-137),(t-33,-133),(t-54,-170+.29*j*20),(t-46,-173+.29*j*20)],s*26,4,1)
            for i in range(5):cyl(black,(s*25,-39-i*14,-130-i*1.7),(s*29,-39-i*14,-130-i*1.7),2.4,12)
        for y,z,a,c in [(-115,-161,.23,hard),(-125,-164,.27,tan),(-133,-166,.25,hard)]:
            box(c,(0,y,z),(59,13,96),1.5,(a,0,0))
        box(black,(0,-184,-187),(62,23,98),3,(.33,0,0))
        box(armor,(0,-189,-189),(64,9,98),2,(.33,0,0))
    feed(2 if heavy else 1)
    if heavy:
        box(armor,(0,-119,-158),(62,8,98),1.9,(.126,0,0))
        for s in [-1,1]:
            for j in range(4):pin((s*26.6,-25-j*20,-116-j*2.52),2.6,X*s)
    else:
        for i in range(3):box(black,(0,-189+i*4,-139),(47,1.8,4),.6,(.33,0,0))
        stamp(7,(-29.9,-124,-163),67,8,V((0,-.25,.968)),V((0,.968,.25)))
    p.finish()
def handguard(heavy):
    end=-491 if heavy else -427
    finish=hard if heavy else blue
    # Open slots through both side walls reveal the tube. A perforated top
    # bridge and an undercut palm rest connect the ribs between vents.
    tube(dark,-187,end-91,41,18 if not heavy else 21,32,1)
    tube(gun,-189,end,66,8,18)
    rib(finish,-196,end,[(-38,63),(-31,79),(-21,85),(21,85),(31,79),(38,63)],1.8)
    rib(finish,-196,end,[(-38,14),(-25,1),(25,1),(38,14)],1.3)
    rib(gun,-197,end,[(-38,30),(-38,42),(38,42),(38,30)],1.6)
    count=8 if heavy else 6
    step=(end+207)/count
    for s in [-1,1]:
        for j in range(count+1):
            z=-212+step*j
            if j==count:z+=8
            for y in [22,52]:
                box(finish,(s*33,y,z),(9,29,11),1.8,(-.17 if y==52 else .05,0,0))
            if j==count:continue
            box(steel,(s*37.7,31,z+step*.5),(.7,1.2,23))
        for j in [0,count-1]:pin((s*38,36,-221+step*j),3)
    for z in [-200,end+5]:
        rib(dark,z-7,z+7,[(-41,15),(-41,63),(-28,84),(28,84),(41,63),(41,15),(25,-1),(-25,-1)],2)
        for s in (-1,1):pin((s*41,43,z),4,s*X)
    tube(gun,end,end-33,41,27,24,2)
    for i in range(4):ring(dark,end-13-i*5,41,27.7,6,3,32)
    tail=-777 if heavy else -579
    rad=34 if heavy else 27
    tube(blue,end-77,tail,41,rad,32,1.8)
    for j in range(5):
        z=tail+5+j*7
        ring(dark,z,41,rad+1.5,4,5,40)
    ring(hard,end-83,41,rad+1,3,5,40)
    if heavy:
        for i in range(12):
            a=pi*i/6
            box(gun,(34*sin(a),41+34*cos(a),-663),(8,1.8,101),.8,(0,0,-a))
        for i in range(3):ring(dark,-600+i*5,41,35,3,3,40)
    ring(steel,tail-2,41,21,10,7,40)
    tube(black,tail-1,tail-5,41,11,24)
def rifle(n):
    heavy=n==2
    p=Part('Gun'+str(n))
    grip(True)
    # Lower receiver, heel and magazine well with a flared lip.
    plate(hard if heavy else gun,[(86,38),(77,63),(16,68),(-132,67),(-195,52),(-195,1),(-93,3),(-78,14),(-8,14),(28,7),(54,14)],0,70,3)
    well=tan if heavy else ('514e45',1)
    plate(well,[(-84,41),(-191,42),(-196,-11),(-90,-13)],0,78,3)
    box(dark,(0,-11,-142),(83,11,111),1.8)
    box(armor,(0,-15,-142),(85,6,112),1.8)
    # Extruded upper with narrow top, opposing witness lines and bosses.
    rib(gun if heavy else blue,-196,77,[(-39,38),(-39,62),(-28,78),(-18,83),(18,83),(28,78),(39,62),(39,38)],2)
    for s in (-1,1):
        box(dark,(s*38,40,-61),(3,2,261),.6)
        for z,y in [(60,52),(-167,57)]:pin((s*39,y,z),4,s*X)
        for z,y in [(26,23),(-60,29)]:pin((s*35,y,z),3.3,s*X)
        for z,y in [(-103,23),(-177,17)]:pin((s*39,y,z),4,s*X)
        plate(blue,[(-146,42),(-146,54),(-135,65),(32,65),(39,56),(34,42)],s*38,5,1.6)
        box(black,(s*40,54,-52),(3,16,159),1.2)
        box(steel,(s*41.4,52,-52),(.7,2,151))
        box(blue,(s*41.7,56,-82),(1,11,85),.35)
        box(gun,(s*36,28,-19),(6,11,46),1.6,(-.22,0,0))
        pin((s*39,25,-35),3.2,s*X)
        box(dark,(s*36,19,-68),(6,10,14),1.3)
        for j in range(4):box(steel,(s*39,16+j*2,-68),(1,1,10))
        for z in [-186,-94]:box(well,(s*39.4,14,z),(3,39,7),1)
    stamp(2 if heavy else 1,(-39.25,28,-143),59,7)
    stamp(4,(-39.25,15,-143),44,5,c=('aaaa9d',0))
    stamp(11,(39.25,29,-145),47,7,-Z)
    # Safety selector.
    cyl(blue,(-34,23,5),(-40,23,5),7.2,20,.7)
    box(gun,(-43,21,15),(8,9,30),2,(.26,0,0))
    pin((-47,23,5),3)
    stamp(8,(-35.25,34,11),32,4)
    for j in range(4):box(steel,(-47,18,18+j*3),(1.3,6,1))
    cyl(signal,(-35,34,-10),(-35.8,34,-10),2,14)
    # Rear latch and locking teeth.
    rib(gun,67,86,[(-42,52),(-45,61),(-37,73),(-24,80),(24,80),(37,73),(45,61),(42,52)],2)
    for s in (-1,1):
        box(dark,(s*36,66,84),(20,18,16),3)
        for j in range(5):box(armor,(s*36,60+j*3,92),(16,1.3,1.5))
        pin((s*23,67,86.2),3.25,Z)
    stamp(9,(0,72,86.3),28,5,X)
    handguard(heavy)
    end=-484 if heavy else -418
    box(blue,(0,84,(end+67)*.5),(40,10,67-end),1.7)
    for z in range(63,end,-16):
        # The near rail gets rolled edges. Further teeth use a milled profile.
        rib(gun,z-6,z+5,[(-22,87),(-26,91),(-22,96),(22,96),(26,91),(22,87)],.8 if z>-115 else 0)
    if heavy:scope()
    else:reflex()
    p.finish()
def bolt():
    p=Part('Bolt')
    box(steel,(-41.5,56,-55),(4,11,77),1.5)
    cyl(gun,(-42,56,-55),(-66,56,-55),7,18,.75)
    cyl(steel,(-51,56,-55),(-54,56,-55),8,18,.6)
    box(blue,(-66,56,-52),(14,19,44),3)
    for j in range(7):
        box(dark,(-73,56,-67+5*j),(2,13,2),.5,(.3,0,0))
    pin((-74,56,-52),3.7)
    p.finish()
def sweep(c,points,across,n=14):
    # Circular cross sections following a flexed digit, flat along the palm.
    rings=[]
    for i,(*p,r) in enumerate(points):
        tangent=(V(points[min(i+1,len(points)-1)][:3])-V(points[max(0,i-1)][:3])).normalized()
        normal=tangent.cross(across).normalized()
        u=normal.cross(tangent)
        rings.append([V(p)+r*(u*(.87*sin(2*pi*j/n))+normal*cos(2*pi*j/n)) for j in range(n)])
    loft(c,rings,0,True)
def wristwatch(wrist,axis):
    # Keep case tilted towards the wearer. Crown, lugs and bezel sit on a rubber strap.
    normal=(Y-axis*axis.y).normalized()
    side=normal.cross(axis)
    normal=normal*.98+side*.199
    side=normal.cross(axis)
    center=wrist+axis*91+normal*63
    rot=Matrix([side,normal,axis]).transposed()
    def point(x,y,z):
        return center+rot@V((x,y,z))
    for s in (-1,1):
        for t in [-1,1]:box(gun,point(29*s,-3,t*17),(23,11,6),2,rot)
        cyl(steel,point(30*s,-2,-18),point(30*s,-2,18),2.2,12)
        box(rubber,point(29*s,-5,0),(23,8,31),1.6,rot)
        for j in range(3):box(black,point((27+j*4)*s,-1,0),(2,2,27),.4,rot)
    cyl(steel,point(0,-2,-31),point(0,-2,-39),4,16,.5)
    for i in range(3):cyl(black,point(0,-2,-36-i),point(0,-2,-36.6-i),4.3,16)
    for h,t,r,c in [(-15,3,33,black),(1,5,32,steel),(4,7,30,blue),(6,7.3,25,edge),(7,8,24,glass)]:
        cyl(c,point(0,h,0),point(0,t,0),r,40,.3)
    for i in range(60):
        a=i*pi/30
        frame=rot@Euler((0,a,0)).to_matrix()
        def markAt(c,r,h,w,d):
            box(c,point(r*sin(a),h,r*cos(a)),(w,.55,d),0,frame)
        if i%2==0:markAt(gun,31,5,3,3)
        if i%5==0:markAt(pale if i!=0 else signal,27,7.5,1.3,2.1)
        markAt(light if i%5==0 else edge,21 if i%5==0 else 22,8.35,1.6 if i%5==0 else .7,4 if i%5==0 else 1.4)
    for a,l,c,w,h in [(-1.3,12,pale,2,9),(.51,16,light,1.3,9.7),(1.85,20,signal,.7,10.5)]:
        box(c,point(.45*l*sin(a),h,.45*l*cos(a)),(w,.8,l*1.14),0,rot@Euler((0,a,0)).to_matrix())
    cyl(hard,point(0,8.5,0),point(0,11,0),2.1,14,.45)
    stamp(12,point(-10,8.3,0),13,2.9,-axis,side)
def sleeve(s,long):
    wrist=V((s*62,-64,79))
    elbow=V((s*(225 if long else 151),-242,389 if long else 331))
    axis=(elbow-wrist).normalized()
    normal=(Y-axis*axis.y).normalized()
    side=normal.cross(axis)
    def drape(c,profile,amplitude=0,phase=0):
        rings=[]
        n=32
        for i,(l,r) in enumerate(profile):
            ring=[]
            for j in range(n):
                t=2*pi*j/n
                a=amplitude*min(1,r/67)
                u=l+a*(sin(2*t+phase+1.3*i)+.6*cos(3*t-.5*i))
                radius=r+a*(.57*sin(5*t-i*.7+phase)+.36*cos(t*7+i*.53))
                ring.append(wrist+normal*(radius*cos(t)*.93)+side*(radius*sin(t))+axis*u)
            rings.append(ring)
        loft(c,rings,0,True)
    # Inner glove, elastic wrist closure and separate layers of gathered canvas.
    drape(leather,[(-59,18),(-39,38),(-27,43),(-15,46),(1,48),(42,49),(67,42)],1)
    drape(rubber,[(-9,44),(-2,52),(7,53),(10,51),(33,52),(36,52),(39,50)],.7)
    drape(web,[(6,51),(9,53),(29,54),(31,51)],.38)
    for t in [10,27]:drape(thread,[(t,53),(t+1,54),(t+2,53)])
    drape(folded,[(32,42),(36,52),(45,56),(54,53),(65,58),(112,56),(160,63)],2)
    if long:
        drape(black,[(71,56),(74,62),(107,62),(110,55)])
        for k in [74,100]:drape(armor,[(k,61),(k+1,62.8),(k+4,62.8),(k+5,61)])
        wristwatch(wrist,axis)
    drape(jacket,[(106,53),(115,61),(126,65),(132,64),(137,69),(148,71),(156,66),(168,75),(180,72),(194,79),(202,72),(226,83),(234,85),(246,75),(255,82),(266,79),(278,86),(285,78),(300,90),(335,91),(421,85)],5.4)
    drape(folded,[(111,51),(113,65),(121,72),(146,78),(151,77),(158,56)],1.35)
    drape(web,[(119,70),(122,74),(144,79),(146,78)],.7)
    for i,r in [(123,75),(142,79.7)]:drape(thread,[(i,r-1),(i+.4,r),(i+1.5,r),(i+2,r-1)])
def glove(name,s=1,long=False):
    p=Part(name)
    sleeve(s,long)
    # Contoured body of the glove with individual metacarpal pads.
    wrap(leather,[(s*53,-78,55,26,34),(s*49,-66,40,33,56),(s*46,-47,24,32,63),(s*45,-15,21,30,60),(s*46,7,18,26,52),(s*45,21,23,19,37),(s*46,24,25,10,26)],24)
    ell(cloth,(s*63,-23,27),(19,49,61),22,14,(.36,0,0))
    if long:
        # Thumb follows the fore-end, with an embossed flexible joint.
        sweep(cloth,[(-60,-29,46,26),(-62,-3,31,25),(-59,22,10,23),(-57,36,-9,21),(-54,41,-29,18),(-51,44,-49,17),(-50,45,-59,13),(-50,46,-64,6)],X,20)
        sweep(rubber,[(-56,42,-25,18),(-54,42,-32,19),(-51,43,-51,18),(-50,45,-60,14),(-50,46,-65,8),(-50,46,-66,3)],X,18)
        for j in range(4):box(leather,(-73,35+j*1.7,-8-j*5),(8,25,3),1.4,(.29,0,0))
        for j in range(8):
            box(thread,(-76,9+4*j,26-5*j),(2,3.8,1.3),.4,(-.9,0,0))
    else:
        for i in range(3):
            y=-4-i*22
            z=-44+6*i
            sweep(cloth,[(s*47,y+1,5,17),(s*45,y,z+22,15),(s*38,y,z,14),(s*24,y,z-12,13),(s*2,y+2,z-12,12),(-s*12,y+4,z-6,9),(-s*15,y+4,z-3,4)],Y)
            ell(rubber,(s*43,y,z),(14,11,20),14,8,(0,-.52*s,0))
        if s<0:
            sweep(cloth,[(-51,-24,36,26),(-43,-3,44,24),(-35,6,42,20),(-25,13,39,17),(-17,15,37,8)],Y,18)
        else:
            sweep(leather,[(55,-18,42,26),(32,7,59,27),(11,18,60,24),(-11,23,48,21),(-30,25,25,17),(-31,27,9,15),(-31,27,0,7)],Y,20)
            ell(leather,(23,-5,57),(40,37,25),18,12,(0,0,-.38))
            sweep(cloth,[(-36,29,13,14),(-37,28,21,15),(-34,28,31,16),(-25,26,42,14),(-15,26,50,12)],Y)
            for j in range(6):box(thread,(-35+j*3,40,29+j*4),(1.4,1.2,3),.4,(0,.6,0))
            ell(cloth,(-s*31,31,17),(17,14,24),14,10)
            for j in range(4):box(rubber,(-s*46,30,10+j*5),(4,17,3),1)
    for i in range(4):
        y=5-i*19
        z=-1+i*3.1
        ell(leather,(s*70,y,z),(14,12,23),14,9)
        ell(rubber,(s*77,y,z),(12,10,19),16,10)
        for k in range(3):ell(armor,(s*87,y,z-7+6*k),(2.6,6,2),8,5)
        box(leather,(s*79,y-4,z+37),(9,12,32),3.7,(.24,0,0))
        for k in range(5):box(thread,(s*83,y+1,z+22+6*k),(1.6,1,3.5))
    p.finish()
def fingers():
    p=Part('TriggerFinger')
    sweep(cloth,[(47,22,1,16),(45,22,-18,15),(42,23,-35,14),(34,24,-51,13),(21,26,-57,12.5),(1,28,-55,12),(-8,28,-52,8),(-11,28,-51,3)],Y,18)
    ell(rubber,(42,24,-42),(13,11,21),16,8,(0,.38,0))
    p.finish()
    p=Part('SupportFingers')
    for j in range(4):
        z=-58+24*j
        sweep(leather,[(-58,-20,z+9,16),(-57,-29,z+4,15),(-44,-36,z,14),(-21,-37,z,14),(4,-36,z,13),(32,-30,z,13),(51,-18,z+1,12),(55,-4,z+4,11),(54,1,z+5,7),(54,3,z+5,3)],Z)
        ell(cloth,(-56,-31,z),(24,15,12),16,8,(0,0,-.36))
        ell(rubber,(-56,-38,z),(19,11,10),14,8,(0,0,-.36))
        for k in range(3):box(armor,(-62+k*6,-48,z),(3,3,14),.7,(0,0,-.36))
    p.finish()
# The second set of viewmodels uses polished stainless steel and laminated
# hardwood. Model the pieces in place so their hinge axes remain independent.
walnut=('77412b',8); birch=('ab5725',8); rose=('733224',8)
chrome=('afb6bd',9); nickel=('757f89',9); olive=('55563a',1)
def carve(c,levels,n=18):
    loft(c,[[(w*sin(2*i*pi/n),y+h*cos(2*i*pi/n),z) for i in range(n)] for z,y,w,h in levels],smooth=True)
def bullet(x,y,z,offset=0):
    tube(brass,z-29,z+12,y,7,12,.5,x)
    tube(hard,z+12,z+14,y,6,12,0,x)
    tube(mark,z+14,z+17,y,7.3,12,.2,x)
    tube(steel,z+17,z+17.6,y,3.8,12,0,x)
    cyl(brass,(x,y,z-29),(x,y,z-37),7,12,0,4)
    cyl(('a56841',2),(x,y,z-37),(x,y,z-56),4.3,12,0,.7)
def blade(z,y,h,c=blue):
    box(c,(0,y+3,z),(18,9,15),1.2)
    box(steel,(0,(y+h)/2,z),(3,h-y-3,6),.5)
    box(pale,(0,h-2,z+3.1),(2.3,3,.6),.12)
    for s in [-1,1]:
        plate(c,[(z+7,y),(z+6,h-3),(z,h+3),(z-6,h-3),(z-8,y)],s*10,3,.65)
def rear(z,y,h,c=blue):
    box(c,(0,y,z),(37,7,22),1)
    for s in [-1,1]:
        rib(c,z-5,z+4,[(s*4,y),(s*4,h+1),(s*14,h+1),(s*17,h-2),(s*17,y)],.4)
        box(pale,(s*8,h-1,z+4.1),(4,1.3,.5),.1)
def pk():
    p=Part('Gun3')
    grip(False)
    # Hollow laminate stock with two steel joints.
    plate(rose,[(32,63),(110,55),(241,62),(296,65),(302,38),(161,32),(143,17),(131,-35),(115,-51),(102,-40),(111,6),(40,12)],0,53,6)
    plate(rose,[(122,-21),(257,-25),(270,-10),(270,47),(295,60),(308,-71),(281,-71),(259,-51),(121,-49)],0,52,5)
    plate(blue,[(290,66),(302,65),(316,-69),(306,-72)],0,53,2)
    carve(rose,[(42,38,25,26),(55,38,30,31),(117,34,29,25),(138,39,25,20)])
    for z in [46,53]:ring(gun,z,38,32,8,6)
    for s in [-1,1]:
        for y,z in [(43,72),(-35,124),(-45,285)]:pin((s*26,y,z),5,X*s)
    plate(gun,[(-292,5),(-272,68),(39,68),(56,35),(45,5),(-84,4),(-98,-13),(-247,-13)],0,73,3)
    box(dark,(0,65,-135),(78,11,312),1)
    for s in [-1,1]:
        plate(blue,[(-266,55),(-203,55),(-203,30),(-247,30),(-258,20),(-280,20)],s*37,9,1.5)
        box(black,(s*37,33,-99),(3,24,164),2)
        box(steel,(s*39,19,-68),(6,5,152),1)
        for z,y in [(-252,46),(-193,11),(-34,48),(10,22),(25,49)]:pin((s*37,y,z),4,X*s)
    stamp(4,(-37,33,2),33,6)
    tube(steel,-170,-29,41,9,18,1,-35)
    tube(blue,-763,-267,46,16,24,1)
    for z,r,w in [(-290,28,40),(-321,21,17),(-493,21,20),(-557,20,10),(-698,21,24),(-737,18,8)]:
        ring(gun,z,46,r,r-12,w)
    for i in range(10):ring(dark,-337-i*11,46,17,3,7,18)
    tube(blue,-506,-260,5,15,20,1)
    for i in range(9):ring(gun,-317-i*15,5,16,4,10,16)
    box(blue,(0,27,-499),(38,70,26),3)
    plate(gun,[(-691,48),(-692,104),(-706,106),(-712,48)],0,16,1.5)
    blade(-700,102,126)
    lathe(steel,46,[(-830,18),(-826,20),(-761,19),(-755,15),(-755,11),(-830,12)],24)
    grooves(black,-790,46,19,51,8,5,2)
    # Folded bipod and carrying handle.
    for s in [-1,1]:
        cyl(blue,(s*22,22,-548),(s*53,-13,-313),9,14,1)
        cyl(steel,(s*18,21,-538),(s*40,0,-389),10,14,1)
        box(dark,(s*51,-14,-303),(20,18,48),2)
        pin((s*33,22,-548),8,X*s)
    box(gun,(0,26,-545),(51,33,34),4)
    between(steel,(-25,58,-295),(-52,99,-273),12,16,1.6)
    tube(rose,-297,-168,100,14,18,2,-52)
    for i in range(12):tube(dark,-282+i*9,-279+i*9,100,14.4,18,0,-52)
    p.finish()
    p=Part('Cover')
    rib(blue,-271,35,[(-38,66),(-37,82),(-26,95),(25,95),(38,82),(38,66)],2)
    tube(gun,-235,27,83,19,24,2)
    box(steel,(0,74,34),(32,13,10),1)
    for x in [-23,23]:
        box(gun,(x,97,-92),(9,9,202),1.4)
        for z in [-150,-82,-36,3]:pin((x,101,z),3,Y)
    for z in [-111,3]:
        box(gun,(0,111,z),(61,28,26),2)
        ring(blue,z,163,45,10,22)
        box(steel,(0,109,z),(78,13,23),1)
        for s in [-1,1]:
            box(gun,(s*41,161,z),(13,15,24),1)
            pin((s*48,161,z),5,s*X)
            pin((s*39,109,z),5,s*X)
    lathe(blue,163,[(-206,44),(-190,46),(-155,46),(-133,38),(28,38),(49,43),(90,43),(91,34),(-207,34)])
    for z,r,w,c in [(-200,47,9,gun),(-188,47,5,dark),(-77,40,6,steel),(-43,41,24,gun),(32,41,7,gun),(50,45,14,steel),(60,45,5,blue),(73,46,19,rubber),(93,47,18,black),(103,46,6,armor)]:
        ring(c,z,163,r,r-34,w)
    grooves(gun,49,163,45,13,42,3)
    grooves(armor,74,163,46,17,50,3)
    knob((0,199,-43),Y,21,20,25)
    knob((-35,163,-43),-X,19,18,22)
    knob((36,163,-43),X,15,12,16)
    for i in range(21):
        a=(i-10)*pi/21
        box(pale,(45.5*sin(a),163+45.5*cos(a),59),(1.2,.7,5 if i%5==0 else 2),0,(0,0,-a))
    stamp(11,(-39,163,-88),39,6)
    p.finish()
    p=Part('AmmoBox')
    box(olive,(0,-95,-164),(125,178,151),8)
    for y in [-16,-171]:box(('444732',1),(0,y,-164),(133,18,157),3)
    for s in [-1,1]:
        for z in [-218,-185,-143,-108]:
            box(olive,(s*62,-95,z),(8,116,17),3)
        box(steel,(s*67,-29,-166),(6,29,37),1.8)
        pin((s*70,-31,-166),5,s*X)
    box(olive,(0,-76,-88),(69,87,9),3)
    stamp(4,(0,-65,-82),49,8,X,Y)
    stamp(11,(0,-82,-82),34,7,X,Y)
    p.finish()
    p=Part('Belt')
    for j,(x,y) in enumerate([(18,63),(34,64),(50,62),(65,57),(77,47),(85,33),(87,17),(87,1),(82,-14),(71,-26)]):
        bullet(x,y,-148)
        tube(dark,-170,-155,y,8.5,12,.7,x)
        tube(steel,-145,-141,y,8,12,.4,x)
    p.finish()
    p=Part('PKBolt')
    box(blue,(-48,37,-131),(40,14,11),2)
    tube(steel,-143,-111,37,8,15,1,-65)
    p.finish()
def pump():
    p=Part('Gun4')
    # A continuous rounded wrist widens into the cheek and heel.
    carve(walnut,[(-33,38,27,35),(-27,37,29,39),(0,26,27,36),(29,10,26,34),(58,-14,31,42),(74,-27,34,52),(100,-21,34,52),(126,-13,35,52),(154,-13,36,60),(236,-28,39,79),(281,-37,38,87),(288,-37,37,85)],24)
    carve(black,[(280,-37,39,88),(286,-37,39,89),(298,-37,38,87),(302,-37,36,85)],24)
    carve(steel,[(280,-37,39.6,88.6),(282,-37,39.6,88.6)],24)
    for s in [-1,1]:
        plate(rose,[(11,10),(33,-23),(75,-48),(114,-26),(103,-10),(73,4),(48,-3),(36,17)],s*26,6,2)
        for k in range(13):
            box(walnut,(s*29,1-k*3,32+k*3.4),(1.6,13,1.3),.4,(.64,0,0))
    rib(blue,-211,-21,[(-28,12),(-28,63),(-24,73),(-16,79),(-8,81),(8,81),(16,79),(24,73),(28,63),(28,12),(21,4),(-21,4)],2)
    plate(gun,[(-57,4),(-49,4),(-46,74),(-18,77),(-8,67),(-7,12),(-22,0)],0,53,2)
    plate(blue,[(-11,6),(-25,-15),(-42,-32),(-74,-30),(-91,-11),(-124,1),(-63,4),(-84,-10),(-69,-24),(-45,-25),(-34,-14),(-27,6)],0,16,1.6)
    plate(steel,[(-54,5),(-47,-11),(-53,-20),(-39,-15),(-37,5)],0,10,1)
    for s in [-1,1]:
        for z,y in [(-52,19),(-109,19),(-182,26)]:pin((s*28,y,z),3.7,X*s)
    stamp(4,(-28.5,53,-103),58,8)
    stamp(11,(-28.5,41,-103),33,6)
    box(black,(28,58,-163),(2.3,33,83),1.1)
    for z in range(-202,-27,4):
        box(gun,(0,81,z),(12,1.2,1.5))
    tube(blue,-729,-209,65,16,28,1)
    ring(steel,-729,65,16,4,12)
    tube(gun,-586,-207,22,17,26,1)
    tube(steel,-526,-210,22,17.4,22,1)
    for z,r,w in [(-550,21,24),(-577,20,20),(-216,19,10)]:ring(blue,z,22,r,r-15,w)
    box(blue,(0,41,-546),(25,33,19),2)
    grooves(armor,-578,22,20,12,23,2)
    box(steel,(0,81,-474),(8,2,501),.55)
    for z in range(-709,-239,43):box(gun,(0,82,z),(8,1,16),.2)
    box(blue,(0,83,-719),(12,4,19),1)
    ell(brass,(0,87,-721),(3.1,3.2,3.2),14,9)
    rear(-50,81,88)
    box(black,(0,3,-151),(32,4,93),2)
    box(steel,(0,1,-152),(23,3,85),1)
    p.finish()
    p=Part('Pump')
    carve(walnut,[(-484,20,23,23),(-478,20,31,30),(-462,20,35,32),(-448,20,34,31),(-301,20,34,31),(-281,20,36,31),(-265,20,30,26)],24)
    for z in range(-459,-298,9):
        ring(rose,z,20,34,6,4,22)
    for s in [-1,1]:box(steel,(s*20,24,-268),(6,12,137),1.4)
    box(nickel,(28,58,-162),(3,28,75),1.4)
    p.finish()
    p=Part('Shell')
    tube(('b13324',0),-31,13,0,10,20,.75)
    for z in [-28,10]:ring(('792820',0),z,0,10.3,2,1.6,18)
    tube(brass,12,28,0,10.4,20,.6)
    tube(mark,27,30,0,11.4,20,.45)
    tube(steel,30,31,0,4.2,14,.2)
    tube(black,-30,-31.2,0,7,18)
    p.finish()
def ak():
    p=Part('Gun5')
    grip(False)
    wrap(rose,[(0,-118,43,27,36),(0,-96,38,28,37),(0,-51,24,26,36),(0,-8,12,27,33),(0,4,8,27,37)],20,2)
    # Dropped comb and contrasting black steel buttplate.
    carve(birch,[(35,35,24,27),(44,35,27,28),(88,24,26,29),(115,19,29,35),(136,20,31,42),(165,16,32,49),(246,-3,34,66),(265,-8,34,70),(269,-8,32,66)],24)
    carve(dark,[(264,-8,35,71),(270,-8,35,71),(275,-8,33,69)],24)
    box(gun,(0,34,-102),(60,65,282),3)
    for s in [-1,1]:
        box(blue,(s*29,47,-92),(5,7,188),1)
        plate(steel,[(-182,33),(-151,33),(-147,25),(-152,18),(-183,18),(-188,25)],s*30,3,1)
        for z,y in [(-226,43),(-213,17),(-196,36),(-118,20),(-74,28),(-42,14),(7,32),(25,53)]:pin((s*30,y,z),3.7,s*X)
    stamp(9,(-30.8,29,-98),26,5)
    stamp(4,(-30.6,40,-153),57,6)
    # Rolled and pressed steel dust cover, retaining button and safety lever.
    rib(blue,-164,36,[(-30,56),(-29,71),(-25,79),(-17,88),(-10,91),(11,91),(17,88),(25,79),(29,71),(30,56)],2)
    for z in [-149,-127,-81,-59,-13,11]:
        rib(gun,z,z+6,[(-30,58),(-31,71),(-27,81),(-18,90),(-10,93),(10,93),(18,90),(27,81),(31,71),(30,58)],.9)
    box(black,(0,68,35),(33,29,6),2)
    box(steel,(0,67,41),(24,16,14),1.8)
    for y in range(62,75,3):box(blue,(0,y,48),(21,1,1))
    box(steel,(0,56,36),(52,5,9),1)
    plate(gun,[(-119,50),(-119,62),(-55,46),(-16,46),(-5,31),(-11,21),(-44,28)],33,6,1)
    pin((36,34,-17),9,X)
    box(dark,(30,62,-141),(5,26,87),1.6)
    # Ladder range setting and notch sight.
    plate(blue,[(-276,55),(-270,90),(-252,103),(-183,102),(-161,91),(-161,46)],0,52,2)
    box(steel,(0,107,-211),(27,8,99),1.6)
    for z in range(-247,-180,6):box(pale,(0,111,z),(14 if z%2 else 9,.7,1))
    box(blue,(0,111,-232),(41,14,16),1.6)
    for s in [-1,1]:pin((s*21,113,-232),4,s*X)
    rear(-167,114,124)
    tube(blue,-588,-228,52,13,20,1)
    tube(gun,-456,-245,88,14,18,1)
    tube(steel,-561,-301,30,4,12,.5)
    for z,r,w in [(-563,18,23),(-431,19,20),(-393,18,12),(-374,21,15)]:ring(gun,z,52,r,r-9,w)
    plate(gun,[(-467,50),(-418,98),(-394,98),(-400,80),(-437,50)],0,30,2)
    ring(blue,-402,88,18,6,37)
    for i in range(4):tube(black,-390-i*7,-393-i*7,88,18.3,16)
    lathe(steel,52,[(-602,13),(-598,15),(-584,15),(-577,17),(-576,8),(-602,8)],20)
    plate(gun,[(-577,58),(-573,104),(-553,106),(-545,54)],0,19,2)
    pin((-10,80,-563),5)
    blade(-565,103,124)
    carve(birch,[(-377,39,25,24),(-369,38,31,28),(-317,38,32,29),(-279,35,33,32),(-256,30,35,35),(-240,33,31,33)],20)
    carve(birch,[(-382,88,20,17),(-369,88,25,19),(-270,88,25,19),(-259,88,21,18)],18)
    for z in [-379,-265]:ring(blue,z,88,23,10,9)
    for s in [-1,1]:
        for z in [-292,-324,-356]:box(black,(s*21,69,z),(6,7,21),2.3)
    p.finish()
    p=Part('AKMag')
    # Curved body uses a shared sweep for pressed channels and floorplate.
    def sweep(c,x,w,z,r,a,b):
        corners=[(x-w,z-r),(x-w,z+r),(x+w,z+r),(x+w,z-r)]
        loft(c,[[(u,18-q*sin(t),-491+q*cos(t)) for u,q in corners] for t in [a+(b-a)*j/10 for j in range(11)]],.6)
    sweep(blue,0,22,335,48,-.01,.67)
    for s in [-1,1]:
        for j in range(5):sweep(steel,s*22,2.4,298+j*18,3,.125,.61)
        sweep(dark,s*22,2.4,380,3,.032,.64)
    for j in [0,.072,.605,.641]:sweep(gun,0,24,335,50,j,j+.021)
    sweep(steel,0,25,335,51,.661,.68)
    p.finish()
    p=Part('TopRound5')
    for s in [-1,1]:bullet(s*8,18+5*s,-136)
    p.finish()
    p=Part('AKBolt')
    box(steel,(30,66,-147),(8,17,77),1.8)
    box(gun,(49,66,-113),(36,11,14),1.6)
    tube(steel,-125,-97,66,8,14,1,64)
    p.finish()
def python357():
    p=Part('Gun6')
    # Polished frame around an open window for the swing-out cylinder.
    plate(chrome,[(-122,85),(-111,94),(11,94),(21,68),(46,42),(57,11),(24,-24),(-9,-16),(-20,-2),(-61,2),(-83,-1),(-107,-2),(-126,26),(-126,38),(-105,42),(-103,15),(-37,15),(-35,80),(-113,80),(-112,60),(-125,55)],0,34,2)
    tube(nickel,-40,-16,48,31,32,1.8)
    wrap(walnut,[(0,-118,37,29,43),(0,-116,37,31,45),(0,-107,36,32,45),(0,-82,35,31,42),(0,-40,32,29,36),(0,-16,22,28,35),(0,1,18,28,39),(0,22,25,26,34),(0,39,36,21,19)],24,2.4)
    for s in [-1,1]:
        pin((s*31,-77,36),4,s*X)
        cyl(brass,(s*25,4,19),(s*29,4,19),10,20,.75)
        cyl(mark,(s*29,4,19),(s*30,4,19),8,16,.5)
        for k in range(7):
            a=k*2*pi/7
            cyl(hard,(s*29.8,4+4*cos(a),19+4*sin(a)),(s*30.4,4+4*cos(a),19+4*sin(a)),1.3,6)
        for k in range(13):
            for d in [-1,1]:
                box(rose,(s*(28.6+.15*k),-44-k*4.5,31),(1.2,1.45,39),.25,(d*.41,0,0))
        for y,z in [(61,-8),(35,-17),(9,-82),(26,16)]:
            pin((s*17,y,z),3.7,s*X)
    plate(nickel,[(-5,9),(-9,-22),(-26,-38),(-56,-39),(-71,-27),(-75,4),(-67,5),(-66,-23),(-53,-33),(-28,-32),(-15,-21),(-12,10)],0,14,1.6)
    plate(chrome,[(-38,6),(-39,-11),(-52,-24),(-42,-23),(-29,-14),(-25,7)],0,9,1)
    # Full underlug, ejector rod recess and ventilated rib.
    tube(chrome,-283,-105,69,16,30,1)
    lathe(nickel,69,[(-287,13),(-285,16),(-279,16),(-279,7),(-287,7)],24)
    tube(black,-285,-280,69,7,18)
    tube(chrome,-284,-108,44,12,24,1)
    box(chrome,(0,53,-196),(22,18,174),2)
    box(blue,(-11,44,-149),(4,11,69),1)
    tube(steel,-182,-109,44,4,16,.5,-12)
    for z in range(-181,-163,3):tube(nickel,z,z+1,44,5,12,0,-12)
    box(nickel,(0,91,-192),(18,5,181),.8)
    for z in [-277,-234,-163,-112]:box(chrome,(0,84,z),(18,11,13),1.2)
    plate(blue,[(-281,93),(-267,101),(-256,101),(-256,93)],0,4,.65)
    box(signal,(0,98,-255),(3,4,1))
    rear(-2,94,101,dark)
    stamp(4,(-16.4,69,-199),65,7)
    box(nickel,(-26,61,-24),(8,15,28),2.5)
    for z in range(-32,-13,3):box(steel,(-30,61,z),(1,12,1))
    p.finish()
    p=Part('Hammer')
    plate(nickel,[(4,33),(3,75),(14,80),(29,85),(49,84),(48,79),(32,78),(19,61),(19,42)],0,13,1.7)
    for z in range(29,48,3):box(steel,(0,84.6,z),(13,1.4,1.4))
    p.finish()
    p=Part('Cylinder')
    # A scalloped cross-section creates uninterrupted glints along each flute.
    def circle(z,flute,r):
        return [(sin(a)*(r-flute*max(0.,-cos(6*a))**1.4),47+cos(a)*(r-flute*max(0.,-cos(6*a))**1.4),z) for a in [i*pi/48 for i in range(96)]]
    loft(chrome,[circle(z,f,r) for z,f,r in [(-104,2,30),(-102,3,32),(-99,3,32),(-70,3,32),(-63,2,32),(-58,0,32),(-45,0,32),(-43,0,30)]],smooth=True)
    ring(nickel,-46,47,32.2,3,3,36)
    tube(steel,-109,-38,47,7,16,.35)
    for i in range(6):
        a=i*pi/3
        x,y=19*sin(a),47+19*cos(a)
        tube(dark,-105,-42,y,9,16,.4,x)
        box(steel,(32*sin(a),47+32*cos(a),-52),(5,1.3,8),.4,(0,0,-a))
    p.finish()
    p=Part('SpeedSix')
    for i in range(6):
        a=i*pi/3
        x,y=19*sin(a),47+19*cos(a)
        tube(brass,-95,-41,y,7.3,14,.45,x)
        tube(mark,-44,-40,y,8,14,.5,x)
        tube(steel,-40,-39.2,y,3.8,14,.3,x)
        tube(black,-39.3,-39,y,1.1,10,0,x)
    p.finish()
def pdw():
    p=Part('Gun7')
    # Separate curved bridges preserve both openings in the moulded stock.
    plate(armor,[(-273,71),(-80,71),(-51,83),(188,83),(202,74),(211,-58),(68,-58),(37,-43),(19,-29),(26,-13),(65,-8),(78,11),(65,24),(-255,21),(-274,31)],0,66,5)
    plate(blue,[(-87,72),(-78,90),(187,89),(210,80),(212,17),(-62,17),(-89,41)],0,69,4)
    plate(armor,[(-91,37),(-62,20),(-77,4),(-84,-29),(-119,-27),(-113,1),(-124,19),(-168,21),(-185,-7),(-178,-30),(-147,-43),(-105,-41),(-96,-91),(-142,-92),(-180,-79),(-206,-50),(-211,-14),(-238,-8),(-244,-48),(-266,-48),(-272,15),(-254,34)],0,60,7)
    plate(armor,[(-66,39),(-31,34),(-29,4),(-25,-15),(25,-39),(57,-38),(77,-6),(65,12),(29,15),(49,29),(100,19),(99,-53),(53,-82),(13,-94),(-18,-92),(-50,-76),(-83,-48),(-111,-42),(-107,-27),(-82,-26)],0,61,6)
    plate(black,[(-86,12),(-63,21),(-56,-5),(-69,-20),(-88,-19),(-81,-9)],0,31,2.6)
    box(gun,(-16,-24,-81),(45,13,22),3)
    for z in range(-90,-71,3):box(steel,(-39,-24,z),(1.2,10,1))
    box(black,(0,10,207),(72,150,15),4)
    for y in range(-47,75,7):box(rubber,(0,y,215),(66,3,2),.9)
    for s in [-1,1]:
        for y,z in [(4,-252),(4,-211),(-66,-150),(-60,-33),(-71,28),(6,-44),(-36,158),(60,186),(61,115),(43,-67)]:
            pin((s*(30 if z<90 and y<15 else 34),y,z),4.3,s*X)
        box(nickel,(s*32,42,-150),(6,12,118),1)
        box(black,(s*31,53,-128),(8,6,123),1)
        stamp(4,(s*35.4,37,12),80,7,Z*-s,Y)
    lathe(steel,46,[(-327,13),(-323,15),(-300,15),(-291,17),(-256,17),(-256,8),(-327,8)],24)
    ring(blue,-292,46,19,7,9)
    grooves(black,-313,46,14,17,6,4)
    # The magazine slides into the channel under this cast optic carrier.
    box(blue,(0,89,-246),(62,79,49),4)
    for s in [-1,1]:
        plate(gun,[(-244,115),(-212,108),(-104,108),(-100,55),(-66,55),(-65,98),(-90,134),(-102,139),(-232,149)],s*31,9,2.4)
        box(blue,(s*36,126,-159),(6,29,113),2)
        for z in [-204,-124,-93]:pin((s*39,128,z),4.6,s*X)
        for z in range(-184,-137,8):box(steel,(s*39,126,z),(2,24,3))
    box(blue,(0,113,-174),(68,11,155),2)
    box(gun,(0,97,-243),(67,32,33),2)
    ring(blue,-143,151,35,7,107)
    for z in [-87,-194]:ring(armor,z,151,36,8,8)
    knob((-34,151,-161),-X,13,10,15)
    for j in range(6):box(steel,(0,185,-173+j*13),(28,5,7),.8)
    p.finish()
    p=Part('PDWMag')
    box(blue,(0,89,-212),(55,32,19),2)
    box(blue,(0,89,44),(58,35,39),3)
    for x in [-23,23]:box(steel,(x,77,-83),(5,6,259),1)
    for z in [-188,-124,-60,4]:
        box(('6f5c46',0),(0,89,z),(53,30,3),1)
    p.finish()
    p=Part('PDWGlass')
    box(('856643',6),(0,90,-84),(54,31,243),3)
    p.finish()
    p=Part('PDWRounds')
    for j in range(25):
        z=21-j*9
        cyl(('956d40',2),(-21,90,z),(10,90,z),5,8)
        cyl(('a76632',1),(10,90,z),(21,90,z),4,8,0,.8)
        cyl(('b38e61',2),(-23,90,z),(-20,90,z),5,8)
    p.finish()
    p=Part('PDWBolt')
    for s in [-1,1]:
        box(black,(s*41,44,-204),(26,21,36),3.5)
        pin((s*54,44,-203),6,s*X)
    p.finish()

# Karabiner: continuous walnut blank with rolled steel fittings. Separate
# breech block and cartridge meshes permit single-round loading in the rig.
flame=('93552e',8)
coating=('282f35',1)
lock=('48505a',2)
burnished=('7d8184',2)
bakelite=('884331',8)
painted=('57603d',1)

def rect_stock(c,levels,n=28,x=0):
    # Superellipse sections accommodate flattened sides and a rounded comb.
    def contour(z,y,w,h,exp):
        def power(x):return math.copysign(abs(x)**exp,x)
        return [(x+w*power(sin(2*i*pi/n)),y+h*power(cos(2*i*pi/n)),z) for i in range(n)]
    loft(c,[contour(*k) for k in levels],smooth=True)

def slotted(point,axis,r):
    p=V(point)
    cyl(dark,p-axis,p+axis*.4,r*1.14,20)
    cyl(burnished,p+axis*.35,p+axis*1.57,r,20,.43)
    cyl(lock,p+axis*1.56,p+axis*1.62,r*.86,20)
    box(black,p+axis*1.69,(1.62*r,1.33,.4),.15,Z.rotation_difference(axis).to_matrix()@Euler((0,0,.32)).to_matrix())

def kar_iron():
    # The tangent leaf remains underneath the long glass.
    ring(blue,-751,68,16,6,36,32)
    tube(gun,-775,-728,85,6,14,.7)
    plate(coating,[(-758,82),(-747,97),(-742,97),(-739,82)],0,5,.9)
    ring(gun,-749,95,14,2.4,19,24)
    plate(steel,[(-350,77),(-332,89),(-262,95),(-244,89),(-239,76)],0,27,1.7)
    plate(coating,[(-348,89),(-341,94),(-237,102),(-236,95)],0,22,.86)
    for k in range(12):
        box(pale,(1,94+k*.61,-338+8*k),(11 if k%2 else 16,1.15,.85))
    for s in [-1,1]:
        box(gun,(s*14,94,-309),(8,15,23),1.6)
        slotted((s*18,94,-308),X*s,4.2)
    box(gun,(0,100,-309),(34,6,13),1.3)
    rear(-237,99,104,coating)

def kar_scope():
    v=148
    # Twin saddle mounts, stepped lens cells, continuous central tube.
    for z in [-225,-16]:
        ring(gun,z,v,32,8,18)
        box(lock,(0,106,z),(51,11,30),1.4)
        box(blue,(0,116,z),(28,19,19),1.5)
        for s in [-1,1]:
            box(coating,(s*28,94,z),(7,32,32),1.5)
            slotted((s*32,93,z),s*X,4.4)
            box(steel,(s*32,147,z),(12,11,19),1.4)
            slotted((s*38,147,z),s*X,4)
        for a in range(-2,3):
            box(steel,(31.6*sin(.36*a),v+31.6*cos(.36*a),z),(2,1.3,17),0,(0,0,-.36*a))
    lathe(coating,v,[(-320,34),(-318,36),(-313,36),(-311,37),(-278,37),(-239,26),
                    (31,26),(44,29),(61,36),(73,37),(127,37),(130,35),(130,33),
                    (72,33),(32,22),(-246,22),(-309,31),(-320,31)])
    for c,z,r,t,w in [(gun,-316,39,7,9),(lock,-304,38,7,3),(dark,-284,38,7,11),
                      (steel,-238,27,4,4),(gun,-185,27,6,4),(blue,-129,29,6,54),
                      (steel,-60,27,5,4),(dark,32,28,5,6),(gun,65,38,5,10),
                      (blue,80,40,6,19),(steel,93,39,6,5),(dark,103,40,7,11),
                      (gun,116,39,6,13),(rubber,126,40,7,9),(blue,131,38,5,4)]:
        ring(c,z,v,r,t,w)
    grooves(steel,80,v,40,15,42,3,1.1)
    grooves(armor,103,v,40,9,47,2,.8)
    for j in range(36):
        a=2*pi*j/36
        box(pale,(39*sin(a),v+39*cos(a),116.6),(1,.65,8 if j%6==0 else 3.5),0,(0,0,-a))
    box(mark,(0,188,107),(2,1.6,6),.3)
    stamp(15,(0,176,-62),17,8,X,-Z)
    # Large knurled elevation drum and smaller lateral windage screw.
    cyl(blue,(0,168,-128),(0,179,-128),29,36,.85)
    knob((0,175,-128),Y,23,17,33)
    cyl(burnished,(0,178,-128),(0,186,-128),24,32,.65)
    for i in range(34):
        a=i*pi/17
        box(black,(24*cos(a),181,-128+24*sin(a)),(1,6 if i%4==0 else 3,1))
    knob((-23,145,-122),-X,14,13,16)
    slotted((0,193,-128),Y,7.5)
    stamp(4,(-26.5,148,-60),40,6)

def kar():
    p=Part('Gun8')
    rect_stock(flame,[(-668,49,21,21,.75),(-663,49,22,22,.69),(-542,45,24,24,.67),
                      (-478,41,26,27,.64),(-333,38,28,31,.65),(-215,35,31,34,.68),
                      (-135,30,31,36,.65),(-57,27,30,35,.64),(-27,26,30,34,.67),
                      (-8,22,29,32,.72),(21,8,27,31,.92),(48,-11,28,34,.9),
                      (65,-23,29,40,.87),(82,-27,30,42,.78),(97,-28,31,40,.87),
                      (110,-25,30,42,.81),(134,-20,31,50,.78),(148,-19,32,56,.78),
                      (186,-28,34,63,.74),(258,-45,35,76,.72),(297,-54,36,83,.77)],36)
    rect_stock(lock,[(292,-53,36,83,.74),(297,-54,37,84,.75),(303,-55,36,83,.75),(305,-55,34,80,.75)])
    for y in [-98,-12]:slotted((0,y,305),Z,7)
    for s in [-1,1]:
        # Stock disc, recoil crossbolt and cut-through sling socket.
        for r,d,c in [(14,36.3,blue),(12.2,37,nickel),(7.7,37.4,steel),(5.8,37.7,dark)]:
            cyl(c,(s*31,-37,202),(s*d,-37,202),r,24,.4)
        box(rose,(s*33,-26,153),(3,47,14),2.3,(.07,0,0))
        box(dark,(s*34,-26,153),(3,40,9),1,(.07,0,0))
        slotted((s*31,31,-212),X*s,9)
        box(('7d4628',8),(s*30,37,-117),(4,22,90),1.95)
        slotted((s*31,28,-48),s*X,4.2)
    # Floor plate and captured oval guard.
    plate(lock,[(-224,2),(-201,-4),(-67,-10),(-61,-2),(-56,4)],0,37,1.6)
    plate(blue,[(-93,-4),(-79,-29),(-65,-37),(-34,-37),(-21,-32),(-11,-9),(-10,1),
                (-19,1),(-26,-23),(-37,-31),(-62,-31),(-72,-24),(-82,-2)],0,15,1.5)
    plate(steel,[(-36,3),(-38,-13),(-48,-24),(-39,-22),(-30,-15),(-29,4)],0,9,.9)
    for z in [-59,-198]:slotted((0,-6,z),-Y,5)
    tube(blue,-795,-200,68,12.4,24,.85)
    tube(lock,-803,-787,68,12.8,24,.6)
    tube(dark,-803.3,-802,68,8.2,16)
    tube(steel,-772,-507,33,3.8,14,.5)
    tube(blue,-774,-736,33,5.1,14,.55)
    carve(flame,[(-520,68,20,16),(-508,68,24,18),(-354,68,25,19),(-348,68,22,17)])
    for z,w,r in [(-671,45,28),(-521,21,32)]:
        rect_stock(blue,[(z-w/2,55,r,r+4,.72),(z-w/2+1,55,r+1,r+5,.71),
                         (z+w/2-1,55,r+1,r+5,.71),(z+w/2,55,r,r+4,.72)])
        for s in [-1,1]:slotted((s*r,47,z),s*X,4)
        box(coating,(0,27,z),(21,16,w+4),1.4)
    for s in [-1,1]:
        box(gun,(s*24,51,-595),(4,8,114),1)
        for z in [-632,-562]:slotted((s*26,51,z),X*s,3)
    box(blue,(-34,42,-521),(11,43,13),2)
    slotted((-39,45,-521),-X,5)
    kar_iron()
    # The chamber has a genuine right-side opening for the moving bolt.
    tube(blue,-247,-179,68,25,28,.8)
    tube(gun,-67,-10,68,24,26,1)
    ring(lock,-172,68,23,7,14)
    ring(steel,-71,68,24,7,12)
    box(dark,(0,49,-123),(47,7,112),1)
    plate(gun,[(-174,53),(-166,79),(-153,84),(-91,84),(-63,80),(-62,53)],-22,9,1.2)
    stamp(4,(-27,69,-120),55,7)
    box(lock,(-26,65,-33),(13,15,56),1.6)
    for i in range(7):box(blue,(-33,65,-41+4*i),(1,12,1.7))
    tube(steel,-73,6,65,6,16,.6,-22)
    kar_scope()
    p.finish()
    p=Part('KarBolt')
    tube(nickel,-172,19,68,16,24,1)
    box(steel,(14,69,-92),(7,10,124),1)
    for z,r,w,c in [(-156,18,14,lock),(4,21,17,blue),(15,18,9,steel),(22,15,9,gun),
                    (27,13,5,dark),(33,11,10,coating)]:ring(c,z,68,r,7,w,22)
    tube(gun,9,38,68,10,24,.5)
    box(blue,(-9,69,34),(25,12,12),2)
    for i in range(4):box(steel,(-17+i*3,69,40),(1,9,1))
    slotted((0,68,38),Z,5)
    # Bent lever, polished pear knob and stem.
    cyl(lock,(14,68,3),(41,64,5),10,18,.6,8)
    cyl(lock,(39,65,5),(55,32,22),8.7,18,.4,6.6)
    ell(lock,(40,64,6),(9,9,9),18,12)
    ell(burnished,(57,26,23),(14,16,15),26,18)
    p.finish()
    p=Part('KarRound')
    bullet(12,65,-110)
    p.finish()
    p=Part('KarLoad')
    bullet(0,0,19)
    p.finish()

def launcher_sights():
    # The front hood is split along its top edge. Rounded side lugs and brass
    # hinge heads catch highlights even when viewed edge-on.
    for z in [-377,-89]:
        ring(blue,z,71,45,9,38)
        box(gun,(0,115,z),(37,14,66),2.2)
        for s in [-1,1]:
            box(blue,(s*14,123,z),(10,22,47),2)
            slotted((s*19,124,z-9),s*X,4)
        cyl(steel,(-24,130,z+7),(24,130,z+7),6.5,20,.75)
        slotted((-24,130,z+7),-X,5)
    plate(coating,[(-386,125),(-389,154),(-381,178),(-375,194),(-364,193),(-365,133)],0,16,1.3)
    tube(gun,-385,-362,180,11,16,.6)
    box(blue,(0,182,-372),(26,16,17),2.3)
    cyl(steel,(0,184,-373),(0,201,-373),3.7,16,.2)
    cyl(gun,(0,198,-373),(0,206,-373),2.4,14,.2,1.5)
    ell(pale,(0,204,-370.7),(1.4,1.65,1.1))
    for s in [-1,1]:
        rib(gun,-380,-367,[(s*7,176),(s*18,184),(s*18,206),(s*13,211),(s*14,186),(s*7,182)],.9)
    # Folding range ladder with open centre. Keep the notch free of geometry.
    box(gun,(0,135,-83),(43,20,19),1.6)
    for s in [-1,1]:
        rib(blue,-91,-78,[(s*9,133),(s*11,188),(s*13,200),(s*20,202),(s*20,137)],.9)
        for j in range(7):
            y=145+j*7.6
            box(pale,(s*15.3,y,-77.7),(7 if j%2==0 else 4.5,1.1,.55),.15)
    rear(-85,195,206,coating)
    box(gun,(0,159,-84),(49,13,22),1)
    box(dark,(0,158,-72),(18,9,4),.6)
    stamp(13,(0,158,-69.8),9,5,X,Y)
    knob((-22,159,-84),-X,8.5,9,14)
    pin((23,159,-84),5,X)
    slotted((0,134,-73),Z,4)
    for y in [145,174]:box(steel,(0,y,-87),(31,2,2),.28)

def launcher():
    p=Part('Gun9')
    y=71
    # Continuous open tube, rolled muzzle, joint collars and flared bell.
    lathe(coating,y,[(-442,36),(-440,40),(-432,41),(-426,39),(-192,39),
                      (-170,43),(30,43),(59,42),(79,38),(344,34),(344,27),(-442,27)],44)
    lathe(steel,y,[(333,33),(342,35),(362,36),(443,53),(451,56),
                   (460,59),(460,53),(386,35),(367,31),(333,29)],40)
    for z,r,w,c in [(-437,42,10,lock),(-407,40,4,steel),(-331,40,4,dark),
                  (-287,41,12,blue),(-163,44,5,steel),(-119,44,7,dark),(-32,44,5,steel),
                  (59,46,16,blue),(74,46,8,lock),(336,41,8,gun),(348,39,7,steel),
                  (458,59,9,blue),(464,61,6,gun)]:
        ring(c,z,y,r,6,w,32)
    # Reddish insulating shell and dark clamping bands.
    lathe(bakelite,y,[(74,45),(79,51),(86,53),(201,52),(228,48),(250,42),
                       (330,40),(335,38),(335,33),(74,37)],44)
    for z,r in [(87,55),(239,49),(323,43)]:
        ring(gun,z,y,r,6,11,30)
        box(blue,(0,y-r,z),(24,12,17),1.8)
        for s in [-1,1]:slotted((s*12,y-r,z),X*s,4)
    for s in [-1,1]:
        for z,r in [(127,53),(185,53),(278,42)]:slotted((s*(r-1),71,z),X*s,4)
    # Left bracket, carry eyes and woven sling secured along the shoulder pad.
    plate(blue,[(-116,58),(-111,76),(-83,88),(27,86),(46,73),(48,57)],-42,14,1.5)
    box(gun,(-50,75,-31),(9,20,118),1.2)
    box(steel,(-55,83,-31),(3,3,118),.5)
    for z in [-86,-52,17]:slotted((-54,68,z),-X,4.7)
    stamp(11,(-55,75,-17),38,6)
    for z in [53,317]:
        box(gun,(-38,41,z),(24,16,19),1)
        slotted((-49,41,z),-X,4)
        for y0 in [23,45]:tube(steel,z-10,z+10,y0,2.1,10,0,-53)
        for dz in [-10,10]:cyl(steel,(-53,23,z+dz),(-53,45,z+dz),2.1,10)
    path=[(60,-55,35),(77,-57,30),(106,-62,21),(154,-60,14),(215,-56,10),
          (259,-54,16),(301,-49,27),(314,-52,34)]
    def sling(c,w,h,t):
        loft(c,[[(x+dx,y+h+dy,z) for dx,dy in [(-t,-w),(t,-w),(t,w),(-t,w)]]
                for z,x,y in path],.33)
    sling(web,12,0,1.8)
    for h in [-9,9]:sling(thread,.72,h,2.25)
    for z in [88,111]:
        box(steel,(-61,24,z),(7,32,5),.8)
    box(hard,(-61,24,100),(9,21,17),1.5)
    slotted((-65,24,100),-X,4.1)
    # Trigger group and stepped grips.
    plate(steel,[(-109,30),(-84,46),(17,47),(37,30),(41,3),(18,-15),(-14,-10),
                 (-22,7),(-78,9),(-81,-21),(-58,-30),(-15,-30),(-14,-38),
                 (-73,-37),(-90,-24),(-90,1),(-101,10)],0,38,1.4)
    plate(blue,[(-39,12),(-44,-6),(-58,-24),(-49,-24),(-35,-12),(-32,7)],0,12,1)
    for s in [-1,1]:
        for z,y0 in [(-76,24),(-19,15),(13,8)]:slotted((s*19,y0,z),X*s,4.5)
        box(gun,(s*20,19,-48),(5,9,19),.8)
    wrap(rose,[(0,-118,29,25,32),(0,-113,30,27,34),(0,-98,30,26,34),
               (0,-44,17,22,32),(0,-22,14,26,36),(0,1,11,24,35)],20,2)
    wrap(blue,[(0,-122,29,23,30),(0,-119,29,27,34),(0,-114,29,27,34)],20,1)
    box(gun,(0,26,-199),(51,25,58),3)
    wrap(rose,[(0,-100,-172,21,30),(0,-93,-172,28,34),(0,-83,-173,26,33),
               (0,-17,-191,23,29),(0,18,-200,28,37),(0,24,-202,27,36)],20,1.7)
    wrap(dark,[(0,-103,-172,25,30),(0,-98,-172,28,34),(0,-92,-172,28,34)],20,1)
    for s in [-1,1]:
        for x,y0,z in [(24,-61,24),(24,-38,-185),(26,22,-198)]:
            slotted((s*x,y0,z),s*X,4.2)
    launcher_sights()
    stamp(4,(-39.5,69,-248),50,8)
    stamp(11,(-40,55,-251),36,7)
    stamp(9,(0,110.8,-222),36,7,X,-Z)
    p.finish()
    p=Part('RPGHammer')
    plate(coating,[(30,2),(34,21),(44,24),(58,13),(65,2),(62,-2),(46,6)],0,15,1.4)
    for z in range(47,60,3):box(steel,(0,18-(z-47)*.79,z),(14,1.7,1),.3)
    p.finish()
    p=Part('Rocket')
    # Ogival olive-painted shell, stepped ferrules and transport spindle.
    lathe(painted,y,[(-873,11),(-845,18),(-784,32),(-728,46),(-699,52),
                      (-667,57),(-644,58),(-608,57),(-579,52),(-541,40),(-531,32),
                      (-515,29),(-494,27),(-493,18),(-514,18),(-873,5)],40)
    tube(brass,-903,-874,y,10,20,.8)
    tube(hard,-890,-867,y,11.4,24,.4)
    for z,r,w,c in [(-874,13,7,steel),(-709,51,4,olive),(-677,56.8,5,olive),(-641,59,5,olive),
                    (-595,56,4,painted),(-536,37,8,olive),(-514,31,9,dark),(-492,29,12,steel)]:
        ring(c,z,y,r,6,w,32)
    stamp(4,(-58.5,71,-637),60,10)
    stamp(11,(-58,57,-637),39,7)
    stamp(9,(0,129.35,-639),42,10,X,-Z)
    # This portion is concealed once seated, exposed during the swing.
    tube(olive,-500,-239,y,22,26,1)
    tube(steel,-241,-231,y,23,22,.75)
    tube(('635e43',5),-231,-49,y,21,22,.95)
    for z in [-454,-393,-342,-327,-250,-88,-57]:ring(steel,z,y,23,5,6,20)
    grooves(blue,-476,y,24,25,12,4,4)
    for s in [-1,1]:stamp(4,(s*22.3,y,-373),57,7,Z*-s,Y)
    p.finish()

def vault_glove():
    # Flat bracing palm with articulated fingers, padded knuckles and a
    # flexible heel. The wrist point matches the regular supporting hand.
    p=Part('Brace')
    sleeve(-1,True)
    rect_stock(leather,[(-25,-45,42,13,.73),(-13,-43,49,20,.71),(10,-41,53,24,.68),
                         (39,-48,52,24,.78),(61,-58,43,23,.83),(79,-61,38,21,.78)],x=-58)
    ell(cloth,(-57,-20,17),(48,12,39),22,14,(.16,0,0))
    sweep(cloth,[(-30,-52,42,24),(-15,-54,28,21),(1,-56,11,18),(14,-61,-6,16),
                 (19,-67,-23,14),(20,-71,-32,10),(20,-71,-37,4)],X,18)
    ell(rubber,(18,-66,-23),(14,13,16),16,10)
    for i in range(4):
        x=-91+i*23
        ell(leather,(x,-25,-11),(14,12,19),16,10)
        ell(rubber,(x,-18,-13),(13,9,15),18,10)
        for k in range(3):box(armor,(x,-9,-18+k*5),(11,3,2),.65)
        box(leather,(x,-10,21),(13,7,34),2.3,(.2,0,0))
        for k in range(5):box(thread,(x,-6.8-k,9+k*6),(1.2,1.3,3.8))
    p.finish()
    p=Part('BraceFingers')
    for j in range(4):
        x=-91+j*23
        drift=(j-1.6)*8
        tip=[-82,-101,-111,-103][j]
        sweep(leather,[(x,-42,-12,14),(x,-41,-23,14),(x+drift*.42,-40,-49,12.7),
                       (x+drift*.62,-43,-60,12),(x+drift*.84,-48,tip+17,11.8),
                       (x+drift,-52,tip+7,10.8),(x+drift,-53,tip,6),
                       (x+drift,-53,tip-1.7,2)],X,18)
        ell(rubber,(x+drift,-50,tip+11),(10.2,11,15),18,10,(-.31,0,0))
        ell(cloth,(x+drift*.42,-34,-47),(10.8,9,14),16,10)
        for k in range(3):box(armor,(x+drift*.42,-25,-50+k*4),(11,2,2),.6)
    p.finish()

def export_kit(path):
    while len(buf)%4:buf.append(0)
    out['buffers']=[{'byteLength':len(buf)}]
    js=json.dumps(out,separators=(',',':')).encode('utf-8')
    while len(js)%4:js+=b' '
    with open(path,'wb') as f:
        f.write(struct.pack('<4sII','glTF'.encode(),2,28+len(buf)+len(js)))
        f.write(struct.pack('<I4s',len(js),b'JSON'))
        f.write(js)
        f.write(struct.pack('<I4s',len(buf),b'BIN\0'))
        f.write(buf)
    print(path,len(buf))

if __name__=='__main__':
    pk();pump();ak();python357();pdw();kar();launcher();vault_glove()
    pistol()
    mag()
    mag(True)
    for i in range(3):rounds(i)
    bolt()
    rifle(1)
    rifle(2)
    glove('Right')
    glove('Left',-1,True)
    glove('Palm',-1)
    fingers()
    casing=Part('Brass')
    tube(brass,-13,15,0,6.3,18,.3)
    cyl(brass,(0,0,-13),(0,0,-17),6.3,18,0,4.6)
    ring(brass,-19,0,4.6,1,5,18)
    tube(hard,15,17,0,5.6,18)
    tube(mark,17,20,0,6.5,18,.25)
    tube(steel,20,20.2,0,3.6,18)
    tube(black,-18,-18.2,0,4,18)
    casing.finish()
    export_kit(assets/'arsenal.glb')
