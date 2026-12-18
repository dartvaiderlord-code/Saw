"""Generate Breakwater operative, modular weapons and gloves.
blender -t 3 -b -P art/unit.py
All input coordinates use metres, Y up. Weapons point along local -Z.
"""
import bpy,bmesh,json,math,random,struct,os
from mathutils.bvhtree import BVHTree
from mathutils import Vector,Matrix,Euler
from math import sin,cos,pi
random.seed(47)
bpy.ops.wm.read_factory_settings(use_empty=True)
here=os.path.dirname(os.path.abspath(__file__))
V=Vector
# Surface family, albedo (sRGB). Secondary attribute identifies dyed fabric,
# woven cloth, leather, parkerized metal and coated optics in the Three shader.
cloth=('534a3d',0); fabric=('6a6450',0); black=('1e2021',1); rubber=('242521',0)
armor=('403e35',0); hard=('6d6559',1); band=('9b8c6e',0)
gun=('303337',1); steel=('535352',1); edge=('767673',1); alloy=('a49474',1)
pale=('d6cdb9',0); mark=('bc9160',1); signal=('ad2820',3)
team=('ffffff',2); stripe=('cdcdcd',2); light=('c8dda4',3)
glass=('17312f',1)
out={'asset':{'version':'2.0','generator':'Blender | Breakwater kit'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'accessors':[],'bufferViews':[]}
out['extensionsUsed']=out['extensionsRequired']=['KHR_mesh_quantization']
buf=bytearray()
distant=False
zones={'Body':1,'Head':2,'Raider':2,'Thigh':3,'Shin':5,'Boot':7,'Sleeve':9,'Forearm':11,'Hand':13}
# Short-range hemispherical visibility at each vertex makes stitching and
# overlapping gear read in shade. Only the resulting byte is shipped in GLB.
def bake_visibility(pos,nrm,paint,idx):
    tree=BVHTree.FromPolygons(pos,zip(*[iter(idx)]*3),all_triangles=True,epsilon=0.)
    directions=[]
    for i in range(32):
        y=(i+.5)/16-1
        radius=math.sqrt(max(0,1-y*y))
        directions.append(V((radius*sin(i*2.39996323),y,radius*cos(i*2.39996323))))
    result=[]
    for xyz,n,meta in zip(pos,nrm,paint):
        normal=V(n[:3]).normalized()
        pt=V(xyz)+normal*.0018
        occ=0
        weight=0
        for direction in directions:
            k=normal.dot(direction)
            if k<=.04:continue
            hit=tree.ray_cast(pt,direction,.063)
            weight+=k
            if hit[3] is not None:occ+=k*(1-hit[3]/.063)
        result.append((*meta[:3],int(max(0,min(255,255*(1-.82*occ/max(.01,weight)))))))
    return result
def accessor(data,kind,ty,fmt,norm=False,idx=False):
    while len(buf)%4:buf.append(0)
    off=len(buf)
    pack=struct.Struct('<'+fmt).pack
    for v in data:buf.extend(pack(*v))
    view={'buffer':0,'byteOffset':off,'byteLength':len(buf)-off,'target':34963 if idx else 34962}
    acc={'bufferView':len(out['bufferViews']),'componentType':ty,'count':len(data),'type':kind}
    if norm:acc['normalized']=True
    if ty==5126:
        acc['min']=list(map(min,zip(*data)))
        acc['max']=list(map(max,zip(*data)))
    out['bufferViews'].append(view)
    out['accessors'].append(acc)
    return len(out['accessors'])-1
class Part:
    def __init__(self,name,origin=(0,0,0)):
        global part
        part=self
        self.name=("Far" if distant else "")+name
        self.origin=V(origin)
        self.rows={}
        # Paint byte 1 bit 0 is bevel wear. Higher bits identify separable
        # fittings, preserving one submission for the intact piece.
        self.clump=0
        self.kit=0
        self.idx=[]
    def add(self,bm,c,matrix,b,smooth=False):
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bevels=set()
        if b:
            res=bmesh.ops.bevel(bm,geom=list(bm.edges),offset=b,segments=1,clamp_overlap=True,affect='EDGES')
            bevels=set(res['faces'])
        bm.transform(matrix)
        bm.normal_update()
        base=bytes.fromhex(c[0])
        for f in bm.faces:
            wear=random.uniform(1.13,1.43) if f in bevels and c[1]==1 else (1.055 if f in bevels else 1)
            color=tuple(min(255,round(k*wear)) for k in base)+(255,)
            n=tuple(round(127*min(1,max(-1,k))) for k in f.normal)+(0,)
            keys=[]
            for v in f.verts:
                if smooth:
                    n=tuple(round(127*min(1,max(-1,k))) for k in v.normal)+(0,)
                p=tuple(round(k,5) for k in (v.co-self.origin))
                row=(p,n,color,(c[1],int(f in bevels)+2*self.clump+self.kit*16,zones.get(self.name.removeprefix('Far'),0),255))
                keys.append(self.rows.setdefault(row,len(self.rows)))
            for i in range(1,len(keys)-1):self.idx.extend((keys[0],keys[i],keys[i+1]))
        bm.free()
    def finish(self):
        pos,nrm,col,paint=map(list,zip(*self.rows))
        if paint[0][2]:paint=bake_visibility(pos,nrm,paint,self.idx)
        attr={'POSITION':accessor(pos,'VEC3',5126,'fff'),'NORMAL':accessor(nrm,'VEC4',5120,'bbbb',True),
              'COLOR_0':accessor(col,'VEC4',5121,'BBBB',True),'_PAINT':accessor(paint,'VEC4',5121,'BBBB')}
        # Four byte stride on normals and paint metadata
        out['accessors'][attr['NORMAL']]['type']='VEC3'
        out['bufferViews'][attr['NORMAL']]['byteStride']=4
        ix=accessor([(v,) for v in self.idx],'SCALAR',5123,'H',False,True)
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
    if distant:
        if sorted(d)[1]<.014 and c[1]!=2:return
        b=0
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    bm.transform(Matrix.Diagonal((*d,1)))
    part.add(bm,c,transform(p,r),b)
def cyl(c,p,q,rad,s=10,b=0,rt=None):
    if distant:
        if rad<.009:return
        s=min(s,7)
        b=0
    v=V(q)-V(p)
    bm=bmesh.new()
    bmesh.ops.create_cone(bm,cap_ends=True,segments=s,radius1=rad,radius2=rad if rt is None else rt,depth=v.length)
    part.add(bm,c,transform((V(p)+V(q))/2,V((0,0,1)).rotation_difference(v).to_matrix()),b)
def ell(c,p,d,s=10,n=6,r=None):
    if distant:
        if max(d)<.027 and not part.name.endswith('Hand'):return
        s,n=7,4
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
# Soft cloth, woven straps and hard fittings use distinct surface families.
jacket=('ffffff',4); folded=('d1cbc2',4); canvas=('ffffff',5); canvasdark=('b9b7b0',5)
web=('ddd8c9',5); pants=('d4d1cb',6); accent=('ece9dd',2); balaclava=('39362f',0)
denim=('5e5e56',0); boot=('392f27',0); buckle=('2f302b',1)
skin=('a66b48',0); shadow=('583329',0); beard=('2c2624',0); brow=('32251f',0)
def drape(c,levels,n=16,wrinkle=.002,phase=0):
    if distant:
        n=10
        if len(levels)>4:levels=levels[:-1:2]+levels[-1:]
    rings=[]
    for j,(x,y,z,rx,rz) in enumerate(levels):
        ring=[]
        for i in range(n):
            t=i*pi*2/n
            w=wrinkle*(.65*sin(4*t+2.7*j+phase)+.44*sin(5*t+j+.3))
            ring.append((x+(rx+w)*sin(t),y+wrinkle*1.35*sin(2*t+1.39*j+phase),z+(rz+w)*cos(t)))
        rings.append(ring)
    loft(c,rings,0,True)

def garment(c,levels,folds,n=28,phase=.42):
    # Oblique tapered tension creases across the anatomical loft.
    # Rings are irregularly spaced to concentrate detail at joints.
    levels=sorted(levels,key=lambda row:row[1])
    if distant:
        drape(c,levels,10,.002,phase)
        return
    low,high=levels[0][1],levels[-1][1]
    heights=set(l[1] for l in levels)
    for y,angle,tilt,depth,width in folds:
        for i in (-1.6,-.65,0,.65,1.52):
            h=y+width*i
            if low<h<high:heights.add(h)
    ordered=sorted(heights)
    rings=[]
    for j,h in enumerate(ordered):
        if j>0 and h-ordered[j-1]<.0022 and h<high:continue
        hi=next(k for k,l in enumerate(levels) if l[1]>=h)
        if hi==0:x,y,z,rx,rz=levels[0]
        else:
            a,b=levels[hi-1],levels[hi]
            k=(h-a[1])/(b[1]-a[1])
            x,y,z,rx,rz=[u+(v-u)*k for u,v in zip(a,b)]
        ring=[]
        for i in range(n):
            t=2*pi*i/n
            w=.0021*sin(6*t+h*24+phase)+.0016*sin(11*t+sin(7*h)*3)
            for y,angle,tilt,depth,width in folds:
                k=cos(t-angle)
                xx=(h-y-tilt*sin(t-angle))/width
                w+=depth*(.51*math.exp(-((xx-1.14)*1.61)**2)-math.exp(-xx*xx))*max(0,k)**1.5
            ring.append((x+(rx+w)*sin(t),h+.0019*sin(2*t+h*32),z+(rz+w)*cos(t)))
        rings.append(ring)
    loft(c,rings,0,True)

def stitch(c,a,b,width=.0016,pitch=.009):
    if distant:return
    steps=max(1,int((V(a)-V(b)).length/pitch))
    for j in range(steps):
        cyl(c,V(a).lerp(V(b),j/steps),V(a).lerp(V(b),(j+.51)/steps),width*.5,3)

def badge(x,y,z,facing=1,scale=1):
    w=.075*scale; h=.044*scale; d=.007
    box(rubber,(x,y,z),(w+.009,h+.009,d))
    box(team,(x,y,z+.004*facing),(w,h,d))
    if distant:return
    for sign in (-1,1):
        for j in range(2):
            box(('b3ac94',0),(x+sign*.011*scale,y+(.006-j*.011)*scale,z+.008*facing),(.025*scale,.003*scale,.002),0,(0,0,-.51*sign))
        stitch(band,(x-w*.44,y+sign*h*.406,z+.008*facing),(x+w*.44,y+sign*h*.406,z+.008*facing))

def fieldkit():
    # Separate assault pack with compression straps, hydration hose,
    # optional accessory pockets, rescue scissors and bent radio antenna.
    part.kit=4
    part.clump=4
    box(canvasdark,(-.016,1.153,.158),(.29,.284,.107),.03)
    box(canvas,(-.021,1.186,.202),(.253,.225,.087),.026)
    box(web,(-.021,1.222,.238),(.236,.085,.029),.014)
    for s in (-1,1):
        x=.078*s-.016
        box(web,(x,1.17,.251),(.033,.23,.012),.003)
        box(buckle,(x,1.184,.26),(.039,.042,.016),.004)
        box(black,(x,1.18,.27),(.016,.017,.007))
        stitch(band,(x-.011,1.067,.258),(x-.011,1.155,.258))
        stitch(band,(x+.011,1.067,.258),(x+.011,1.155,.258))
        box(canvasdark,(x,1.099,.238),(.05,.024,.044),.006)
    part.clump=0
    part.kit=3
    hose=[(.114,1.191,.174),(.153,1.279,.145),(.188,1.397,.081),(.168,1.461,.024),(.146,1.475,-.045),(.117,1.425,-.128),(.154,1.305,-.144)]
    for a,b in zip(hose,hose[1:]):cyl(denim,a,b,.0067,7)
    cyl(black,(.154,1.305,-.144),(.164,1.27,-.146),.011,8)
    box(canvas,(.131,.944,.131),(.14,.125,.089),.014,(0,.11,.08))
    box(web,(.131,.966,.176),(.139,.052,.023),.006,(0,.11,.08))
    box(rubber,(.141,.932,.191),(.025,.069,.009),.003)
    # Rolled pressure bandage retained by straps beside the vest.
    cyl(black,(.176,1.015,-.144),(.176,1.208,-.139),.027,12)
    for y in (1.048,1.153):
        cyl(folded,(.176,y,-.143),(.176,y+.028,-.142),.031,12)
    box(mark,(.176,1.211,-.139),(.038,.011,.036),.003)
    cyl(black,(.145,1.193,-.148),(.203,1.193,-.148),.006,8)
    part.kit=0
    # Right hand holster and belt carabiner
    box(rubber,(.196,.843,.012),(.073,.139,.11),.012,(-.27,0,0))
    box(boot,(.222,.833,.009),(.049,.136,.092),.011,(-.31,0,0))
    box(black,(.22,.907,.052),(.037,.053,.088),.006,(-.37,0,0))
    part.kit=2
    for x in (-.122,-.031,.06):
        part.clump=2+round(x/.091)
        stitch(band,(x,1.056,-.226),(x,1.162,-.226))
    part.clump=0
    part.kit=0
    for i in range(5):
        a=(-.178+.017*sin(i*.36*pi),.863+.037*cos(i*.36*pi),-.093)
        b=(-.178+.017*sin((i+1)*.36*pi),.863+.037*cos((i+1)*.36*pi),-.093)
        cyl(steel,a,b,.0036,6)
    part.kit=1
    for side in (-1,1):
        for j in range(3):
            stitch(band,(side*.135,1.365+j*.014,-.142),(side*.154,1.389+j*.014,-.124))
    for j in range(4):
        box(rubber,(-.162,1.302+j*.011,.094),(.012,.008,.076),.002)

def body():
    p=Part('Body',(0,.82,0))
    drape(pants,[(0,.754,0,.114,.076),(0,.815,0,.18,.116),(0,.9,.011,.183,.124),(0,.985,0,.15,.108)],16,.004)
    # Torso, with a tucked jacket and gathers around the waist.
    drape(jacket,[(0,.91,0,.155,.095),(0,.953,-.003,.166,.102),(0,.974,-.003,.189,.119),(0,.998,.006,.178,.121),(0,1.015,.009,.166,.104),(0,1.041,.001,.169,.11),(0,1.062,.003,.16,.109),(0,1.132,0,.17,.12),(0,1.284,-.014,.21,.128),(0,1.36,-.012,.233,.126),(0,1.403,-.003,.247,.111),(0,1.436,.003,.226,.083),(0,1.468,.001,.157,.073),(0,1.494,0,.069,.061)],20,.005)
    part.kit=1
    drape(canvasdark,[(0,1.002,-.006,.168,.126),(0,1.03,-.013,.185,.134),(0,1.18,-.011,.185,.142),(0,1.31,-.004,.206,.151),(0,1.375,.002,.166,.125),(0,1.406,.003,.12,.085)],16,.002)
    # Carrier plates front and rear under woven MOLLE.
    for s in (-1,1):
        z=.126*s-.011
        box(canvas,(0,1.219,z),(.287,.317,.082),.028,(0,0,0))
        for j in range(6):
            row=1.069+j*.044
            box(web,(0,row,z+.043*s),(.269,.024,.009),.003)
            for x in (-.087,-.044,.0,.044,.087):
                box(canvasdark,(x,row,z+.047*s),(.005,.025,.003))
        box(canvasdark,(0,1.332,z+.046*s),(.215,.073,.017),.008)
        badge(-.048,1.332,z+.054*s,s,.86)
        for k in range(3):
            box(denim,(.041,1.346-k*.013,z+.056*s),(.058-k*.012,.006,.004))
        # Shoulder straps, keep the neck independent.
        x=.144*s
        between(canvas,(.13*s,1.462,.061),(.135*s,1.467,-.067),.077,.034,.008)
        between(canvas,(x,1.457,-.062),(.113*s,1.279,-.158),.065,.033,.007)
        between(canvas,(x,1.464,.071),(.112*s,1.337,.132),.073,.04,.008)
        box(buckle,(x,1.4,-.115),(.071,.047,.034),.006,(.53,0,0))
        box(web,(x,1.402,-.122),(.043,.047,.034),.003,(.53,0,0))
        part.kit=3
        # Side utility pouches and emergency tourniquet.
        box(canvasdark,(.171*s,1.12,-.05),(.083,.175,.1),.015)
        box(web,(.173*s,1.162,-.05),(.088,.063,.109),.009)
        box(black,(.198*s,.924,.028),(.071,.105,.112),.012)
        box(canvas,(.198*s,.943,.025),(.075,.054,.118),.008)
        part.kit=1
    part.kit=2
    for k in range(3):
        part.clump=k+1
        x=(k-1)*.091
        box(gun,(x,1.136+.005*k,-.191),(.068,.234,.048),.006,(0,.02*k,.03*(k-1)))
        # Pouched magazines with folded fabric gussets and bungee tabs.
        rings=[]
        for j,(y,w,d) in enumerate([(1.032,.031,.024),(1.041,.039,.037),(1.055,.042,.04),(1.098,.041,.039),(1.139,.042,.04),(1.164,.041,.041),(1.168,.041,.042),(1.173,.04,.039)]):
            ring=[]
            for n in range(16):
                a=pi*n/8
                u,v=sin(a),cos(a)
                ring.append((x+w*math.copysign(abs(u)**.45,u),y+.001*sin(a+j),-.188+d*math.copysign(abs(v)**.45,v)+.002*cos(3*a+j)))
            rings.append(ring)
        loft(canvas,rings,0,True)
        for j in range(2):
            box(web,(x,1.076+j*.064,-.225),(.08,.027,.009),.003)
        box(canvasdark,(x,1.176,-.214),(.08,.029,.03),.005)
        cyl(black,(x-.026,1.177,-.228),(x,1.259,-.21),.003,7)
        cyl(black,(x+.026,1.177,-.228),(x,1.259,-.21),.003,7)
        box(web,(x-.031,1.108,-.229),(.011,.112,.006))
        box(web,(x+.031,1.108,-.229),(.011,.112,.006))
        if k==0:
            box(boot,(x,1.118,-.235),(.061,.087,.021),.006,(0,0,-.074))
            box(folded,(x,1.143,-.249),(.063,.032,.011),.003,(0,0,-.074))
            tube(buckle,-.26,-.252,1.14,.006,8,0,x)
        if k==2:
            for j in range(2):
                at=x-.016+j*.033
                cyl(denim,(at,1.046,-.23),(at,1.126,-.23),.009,8)
                cyl(steel,(at,1.126,-.23),(at,1.143,-.23),.009,8)
                cyl(black,(at,1.139,-.23),(at,1.16,-.23),.005,8)
            box(web,(x,1.081,-.239),(.063,.02,.007))
        between(black,(x,1.184,-.218),(x,1.25,-.2),.012,.013,.003)
        box(buckle,(x,1.246,-.204),(.033,.023,.013),.002)
    part.clump=0
    part.kit=0
    drape(pants,[(0,.802,0,.172,.12),(0,.834,.009,.194,.124),(0,.859,.009,.19,.127),(0,.879,.003,.195,.134),(0,.94,.003,.186,.123)],20,.003)
    drape(canvasdark,[(0,.86,.004,.191,.132),(0,.89,.006,.197,.139),(0,.917,.002,.189,.132)],20,.0006)
    drape(buckle,[(0,.901,.002,.19,.138),(0,.962,.002,.192,.141)],20,0)
    for sign in (-1,1):
        box(web,(sign*.062,.908,-.127),(.022,.086,.036),.003,(0,-.3*sign,0))
    box(steel,(0,.935,-.139),(.088,.057,.024),.007)
    box(black,(0,.935,-.153),(.053,.033,.007))
    for s in (-1,1):
        box(canvasdark,(s*.117,.913,-.113),(.094,.104,.082),.012)
        box(web,(s*.12,.921,-.152),(.011,.093,.017))
    part.kit=3
    # Compact radio with antenna and microphone cabling.
    box(gun,(-.175,1.219,.096),(.095,.173,.075),.012)
    cyl(black,(-.194,1.289,.111),(-.231,1.588,.122),.006,6)
    cyl(black,(-.194,1.292,.111),(-.199,1.331,.113),.012,8)
    box(black,(-.166,1.341,-.129),(.059,.081,.039),.009,(0,-.16,-.18))
    for j in range(4):box(steel,(-.167+j*.0017,1.322+j*.009,-.15),(.041,.003,.004),0,(0,-.16,-.18))
    fieldkit()
    part.kit=0
    # Rolled scarf
    drape(folded,[(0,1.419,-.046,.092,.084),(0,1.435,-.032,.121,.092),(0,1.45,-.032,.113,.083),(0,1.459,-.031,.127,.089),(0,1.481,-.028,.105,.084),(0,1.507,-.029,.087,.07),(0,1.512,-.029,.075,.062)],20,.006)
    drape(canvasdark,[(0,1.467,-.036,.107,.079),(0,1.485,-.034,.114,.1),(0,1.498,-.035,.112,.085),(0,1.51,-.034,.105,.094),(0,1.531,-.029,.099,.085),(0,1.539,-.031,.083,.073)],24,.004)
    part.kit=2
    # Cross-body sling with a keeper by the shoulder and a diagonal seam.
    for a,b in [((.124,1.454,-.1),(.104,1.383,-.174)),((.104,1.383,-.174),(.06,1.296,-.207)),((.06,1.296,-.207),(.01,1.216,-.227))]:
        between(canvasdark,a,b,.032,.009,.002)
    box(buckle,(.077,1.323,-.209),(.042,.032,.015),.002,(.03,.04,-.456))
    box(web,(.077,1.323,-.216),(.024,.022,.005),.001,(.03,.04,-.456))
    p.finish()
def ballistic(foe):
    """Fitted wrap-around pair. Dark gasket, raised polymer frame, side clamps
    and a curved, hard-coated lens with its own surface code."""
    lens=('472415',7)
    frame=('181817',0)
    mount=('30312d',1)
    # From the nose outward: lateral position, lower rim and upper rim.
    arc=[(.003,1.672,1.679),(.006,1.664,1.681),(.01,1.657,1.682),(.014,1.646,1.6828),
         (.018,1.642,1.6837),(.025,1.639,1.6845),(.035,1.638,1.6856),
         (.044,1.6386,1.6864),(.054,1.64,1.687),(.064,1.642,1.6876),
         (.073,1.645,1.688),(.08,1.648,1.6882),(.085,1.653,1.687),
         (.088,1.661,1.685),(.09,1.673,1.682)]
    if distant:arc=arc[::2]
    def surf(s,x,y,dz):
        return (s*x,y,-.1695+4.85*(x-.007)**2+5.1*(y-1.664)**2+dz)
    for s in (-1,1):
        # A closed ribbon with a gently bowed front. The glossy surface normal
        # is evaluated analytically in the field shader.
        rings=[]
        sections=4 if distant else 9
        for x,lo,hi in arc:
            ring=[]
            for j in range(sections):
                ring.append(surf(s,x,lo+(hi-lo)*j/(sections-1),0))
            for j in range(sections-1,-1,-1):
                ring.append(surf(s,x,lo+(hi-lo)*j/(sections-1),.0032))
            rings.append(ring)
        loft(lens,rings)
        for upper in (True,False):
            rows=[]
            for x,lo,hi in arc:
                y=hi if upper else lo
                t=.0035 if upper else .0012
                if x<.018:t*=1.33
                rows.append([surf(s,x,y+dy*t,dz*t) for dy,dz in [
                  (-.65,-.42),(-1.,.04),(-.94,1.5),(-.6,2.1),(.72,2.1),(1.,1.4),(1.,-.01),(.65,-.42)]])
            loft(frame,rows,0,True)
        # Molded hinge plate and contrast insert on the temple.
        box(frame,(s*.09,1.677,-.134),(.012,.017,.031),.002,(.03,s*.64,.09))
        box(mount,(s*.095,1.68,-.134),(.004,.01,.023),.001,(.03,s*.64,.09))
        between(frame,(s*.086,1.679,-.141),(s*.108,1.674,-.081),.01,.014,.002)
        between(black,(s*.108,1.674,-.081),(s*.106,1.668,-.016),.009,.013,.002)
        cyl(steel,(s*.097,1.678,-.128),(s*.102,1.678,-.128),.0026,8)
        cyl(rubber,(s*.003,1.667,-.166),(s*.014,1.644,-.163),.0042,9)
    box(frame,(0,1.678,-.169),(.018,.008,.008),.002)
    box(frame,(0,1.668,-.167),(.012,.006,.007),.002)
def faceCover(c):
    # A continuous knitted lower face shell rather than intersecting discs.
    # Sample the sagittal profile around the cheeks and across the nasal bridge.
    profiles=[
        (1.513,.071,-.034,.077,.009),(1.528,.075,-.042,.082,.011),
        (1.541,.077,-.046,.085,.014),(1.558,.08,-.046,.086,.013),
        (1.571,.084,-.044,.089,.014),(1.579,.086,-.043,.093,.017),
        (1.585,.087,-.044,.092,.012),(1.596,.09,-.044,.095,.013),
        (1.609,.092,-.041,.097,.012),(1.62,.092,-.041,.099,.013),
        (1.628,.094,-.04,.101,.017),(1.638,.094,-.039,.102,.018)]
    rings=[]
    count=20 if distant else 52
    def surface(i,a):
        y,rx,center,rz,projection=profiles[i]
        x=sin(a)
        front=max(0,-cos(a))
        slide=sin(a*2)
        nose=math.exp(-x*x*15.)*front
        wave=.0014*sin(a*7+i*.95)+.0023*sin(a*4+i*.52)
        e=i/(len(profiles)-1)
        return (x*(rx+wave),y+slide*.008*(1-e)+e**4*(.013*nose-.006*front)+.002*sin(a*2),center+rz*cos(a)-nose*projection+wave)
    for i in range(len(profiles)):
        rings.append([surface(i,2*pi*k/count) for k in range(count)])
    loft(c,rings,0,True)
    yoke=[]
    for j in range(4):
        yoke.append([(x*1.014,y-.0015*j,z*1.014) for x,y,z in rings[-1]])
    loft(('1e1f1b',8),yoke,0,True)
    if not distant:
        for i in range(15,37):
            x,y,z=rings[-1][i]
            x2,y2,z2=rings[-1][(i+1)%count]
            cyl(('49443d',8),(x,y-.002,z*1.017),((x+x2)*.5,(y+y2)*.5-.002,(z+z2)*.5085),.00048,4)
def face(foe):
    p=Part('Raider' if foe else 'Head',(0,1.49,0))
    headcloth=('302d28',8) if foe else ('292e2e',8)
    # Human skull: occiput, tapered jaw, chin. Cloth follows the mouth and nose.
    drape(headcloth,[(0,1.46,-.022,.066,.059),(0,1.497,-.024,.071,.068),(0,1.531,-.04,.066,.069),(0,1.549,-.054,.065,.079),(0,1.574,-.055,.077,.089),(0,1.609,-.048,.086,.093),(0,1.638,-.038,.09,.094),(0,1.663,-.032,.094,.1),(0,1.704,-.033,.096,.107),(0,1.746,-.025,.089,.092),(0,1.774,-.021,.067,.083),(0,1.796,-.021,.045,.059),(0,1.803,-.026,.018,.03)],24,.0011)
    # Exposed temples above the mask and visible nose bridge.
    ell(('825337',0),(0,1.664,-.113),(.081,.036,.042),20,10)
    ell(('8f5d42',0),(0,1.653,-.144),(.011,.026,.018),12,9)
    faceCover(headcloth)
    part.clump=1
    ballistic(foe)
    part.clump=2
    if foe:
        # Wrapped headcloth, dark ochre cloth over a fitted mask.
        # Wrapped woven scarf over an olive cap, tucked ends at the rear.
        cap=('4a4438',9)
        drape(cap,[(0,1.683,-.037,.099,.113),(0,1.712,-.034,.105,.114),(0,1.756,-.031,.096,.105),(0,1.789,-.028,.07,.085),(0,1.807,-.03,.044,.054),(0,1.812,-.031,.016,.026)],32,.001)
        drape(('584032',9),[(0,1.688,-.039,.102,.115),(0,1.704,-.038,.106,.116),(0,1.724,-.034,.103,.119),(0,1.732,-.033,.102,.116)],32,.0038)
        drape(('6c4734',9),[(0,1.712,-.037,.11,.123),(0,1.721,-.036,.11,.124),(0,1.725,-.035,.109,.123)],32,.00075)
        drape(cap,[(0,1.729,-.032,.105,.114),(0,1.739,-.031,.105,.114),(0,1.746,-.031,.099,.111)],32,.0027)
        ell(canvasdark,(-.046,1.702,.069),(.033,.03,.037),10,6)
        between(canvas,(-.061,1.704,.07),(-.116,1.505,.139),.05,.014,.002)
        between(stripe,(-.037,1.71,.077),(-.081,1.563,.123),.026,.012,.002)
        # Ear protection and head strap.
        for sign in (-1,1):
            part.clump=3+(sign>0)
            box(black,(sign*.094,1.651,-.015),(.025,.078,.061),.009)
            ell(cap,(sign*.109,1.646,-.013),(.017,.048,.036),14,9)
            cyl(denim,(sign*.125,1.636,-.01),(sign*.118,1.712,-.015),.006,8)
            box(buckle,(sign*.114,1.707,-.012),(.01,.021,.036),.002)
        part.clump=3
        cyl(black,(-.106,1.627,-.014),(-.065,1.587,-.123),.003,6)
        cyl(black,(-.065,1.587,-.123),(-.041,1.588,-.161),.003,6)
        ell(rubber,(-.039,1.588,-.16),(.013,.009,.009),10,6)
    else:
        helmet=('535849',0)
        drape(helmet,[(0,1.692,-.031,.117,.132),(0,1.709,-.029,.119,.135),(0,1.743,-.023,.116,.135),(0,1.778,-.028,.097,.113),(0,1.801,-.029,.074,.088),(0,1.818,-.027,.035,.038)],24,.001)
        drape(black,[(0,1.689,-.03,.118,.135),(0,1.699,-.031,.12,.137)],24,0)
        for sign in (-1,1):
            between(band,(sign*.053,1.801,-.095),(sign*.057,1.723,-.152),.011,.008,.001)
            for i in range(4):box(black,(sign*.118,1.72,-.083+i*.022),(.008,.015,.013),.002,(0,0,sign*.08))
            esc=sign*.131
            for i in range(3):box(denim,(esc,1.631+i*.015,-.021),(.013,.006,.061),.002)
            cyl(buckle,(sign*.071,1.544,-.119),(sign*.112,1.684,-.067),.006,6)
            cyl(web,(sign*.071,1.544,-.119),(sign*.107,1.684,-.002),.005,6)
            box(black,(sign*.081,1.571,-.116),(.014,.019,.027),.002,(.28,.17,0))
        box(gun,(0,1.731,-.153),(.056,.067,.026),.007,(.21,0,0))
        box(steel,(0,1.734,-.166),(.034,.042,.008),.003,(.21,0,0))
        for s in (-1,1):
            part.clump=3+(s>0)
            box(black,(s*.109,1.659,-.012),(.036,.103,.086),.012)
            ell(helmet,(s*.124,1.657,-.014),(.021,.049,.043),12,7)
            box(steel,(s*.111,1.715,-.037),(.029,.033,.113),.006)
            box(team,(s*.126,1.716,-.061),(.005,.022,.042))
        part.clump=4
        cyl(black,(.117,1.623,-.039),(.047,1.59,-.163),.004,6)
        ell(rubber,(.036,1.59,-.163),(.019,.011,.013),8,5)
    p.finish()
def leg():
    p=Part('Thigh',(.135,.82,0))
    garment(pants,[(.134,.41,-.019,.063,.071),(.136,.456,-.019,.074,.082),(.135,.495,-.017,.084,.093),(.134,.55,-.012,.088,.096),(.125,.65,-.004,.095,.105),(.115,.72,.001,.097,.118),(.108,.803,.006,.094,.116),(.098,.86,.009,.087,.104)],
      [(.469,2.25,.019,.009,.007),(.476,-.87,-.022,.011,.008),(.499,3.47,.024,.009,.007),(.485,.4,.018,.009,.008),
       (.542,1.26,.033,.007,.011),(.57,2.96,-.042,.009,.008),(.593,.09,-.041,.008,.012),(.654,3.52,-.036,.005,.008),
       (.708,-1.95,.049,.008,.011),(.759,3.71,-.046,.009,.012),(.792,-.08,-.034,.007,.009)])
    # Gusseted thigh cargo pocket, angled flap, tabs/snap and seam.
    box(canvasdark,(.206,.612,.003),(.045,.147,.128),.009,(.036,.09,.04))
    box(canvas,(.223,.622,.007),(.031,.158,.136),.011,(.052,.058,.081))
    box(web,(.236,.672,.006),(.023,.055,.134),.008,(.037,.04,.021))
    box(canvasdark,(.237,.593,.011),(.013,.083,.026),.003)
    for v in (-1,1):
        z=.005+v*.039
        cyl(black,(.246,.662,z),(.249,.662,z),.006,9)
        stitch(band,(.239,.552,z),(.241,.634,z))
    for j in range(2):stitch(band,(.24,.553+j*.005,-.05),(.241,.553+j*.005,.056))
    drape(web,[(.116,.712,.001,.106,.129),(.112,.739,.003,.106,.128)],20,.0008)
    box(buckle,(.213,.725,.019),(.018,.034,.044),.003)
    box(steel,(.224,.725,.018),(.004,.012,.017),.001)
    for i in range(3):
        stitch(web,(.183+i*.004,.554,-.079),(.197+i*.004,.693,-.072))
    p.finish()
    p=Part('Shin',(.135,.443,-.02))
    garment(pants,[(.14,.136,.011,.053,.062),(.142,.157,.008,.071,.07),(.142,.192,.005,.079,.077),(.141,.23,.004,.07,.07),(.14,.274,.006,.075,.081),(.138,.313,.001,.079,.09),(.137,.356,-.008,.076,.084),(.136,.406,-.014,.069,.076),(.136,.448,-.017,.078,.084),(.135,.482,-.018,.061,.071)],
      [(.169,2.33,-.033,.013,.008),(.182,-.77,.029,.012,.008),(.204,3.07,.024,.009,.007),(.208,.4,-.014,.007,.008),
       (.23,1.26,.024,.011,.009),(.242,-1.14,-.024,.011,.011),(.265,.1,-.032,.008,.012),(.267,2.84,.025,.009,.011),
       (.305,2.98,-.026,.007,.007),(.32,.43,.031,.011,.008),(.369,.08,.019,.015,.008),(.392,.6,-.023,.014,.009),
       (.421,-.02,.024,.012,.007)])
    drape(canvasdark,[(.138,.322,.002,.081,.09),(.138,.352,-.006,.082,.09)],18,.001)
    drape(boot,[(.136,.398,-.014,.079,.09),(.136,.425,-.016,.079,.09)],16,.001)
    box(web,(.211,.334,-.019),(.016,.038,.057),.004)
    # Anatomically curved segmented knee guard.
    ell(canvasdark,(.136,.422,-.086),(.074,.094,.036),16,10)
    ell(buckle,(.136,.421,-.11),(.066,.082,.027),16,9)
    for j in range(-2,3):
        y=.421+j*.024
        z=-.136+.0029*j*j
        box(rubber,(.136,y,z),(.078-.006*abs(j),.007,.005),.002,(.122*j,0,0))
    for j in range(2):
        for sign in (-1,1):
            tube(buckle,-.115,-.122,.393+j*.063,.005,7,0,.136+.053*sign)
    for i in range(2):
        stitch(web,(.214+i*.002,.283,-.01),(.208+i*.002,.202,.005))
    p.finish()
    p=Part('Boot',(.14,.103,.008))
    # Shoe last. Each transverse ring follows the heel, instep, toe spring and sole.
    profile=[(.091,.042,.087),(.075,.054,.123),(.047,.06,.134),(.009,.058,.142),(-.029,.056,.141),(-.069,.058,.116),(-.109,.064,.091),(-.137,.065,.078),(-.164,.061,.069),(-.185,.045,.062),(-.194,.024,.052)]
    def last(c,width,bottom,top):
        rings=[]
        for z,r,h in profile:
            x=.14-.009*max(0,-z/.18)
            w=r*width
            y0=bottom+max(0,-.16-z)*.26
            y1=(h if top is None else top)+max(0,-.151-z)*.18
            h=y1-y0
            points=[(-.83,0),(-1,.11),(-.99,.53),(-.82,.81),(-.47,.956),(0,1),(.48,.95),(.84,.80),(.992,.5),(1,.09),(.84,0)]
            rings.append([(x+w*a,y0+t*h,z) for a,t in points])
        loft(c,rings,0,True)
    last(black,1.061,.012,.038)
    last(boot,1,.031,None)
    last(rubber,1.069,.029,.041)
    for j in range(9):
        z=.068-j*.028
        width=.044+(.004 if j<2 else .009 if j>4 else .001)
        for side in (-1,1):
            box(black,(.14+width*side*.54,.008+max(0,-.14-z)*.26,z),(width*1.12,.016,.018),.002,(0,-.19*side,0))
    drape(boot,[(.14,.068,.011,.056,.072),(.14,.114,.008,.061,.079),(.14,.15,.008,.061,.079),(.14,.184,.011,.066,.081)],20,.001)
    drape(rubber,[(.14,.138,.009,.065,.082),(.14,.153,.009,.066,.082)],18,.0006)
    # External heel counter, toe bumper, padded tongue and laces.
    box(denim,(.14,.074,.084),(.076,.064,.023),.009)
    ell(('312d25',0),(.133,.054,-.157),(.059,.024,.041),16,8)
    between(boot,(.14,.154,-.062),(.136,.08,-.134),.066,.021,.005)
    for j in range(6):
        y=.092+j*.013; z=-.148+j*.013
        for sign in (-1,1):
            cyl(black,(.138+sign*.03,y,z),(.138-sign*.03,y+.012,z+.013),.0025,6)
            tube(steel,z,z+.014,y,.005,7,0,.138+sign*.032)
    for side in (-1,1):
        a=(.14+.055*side,.052,-.11);b=(.14+.057*side,.119,-.039)
        between(denim,a,b,.012,.011,.002)
        stitch(band,(a[0]+side*.006,a[1],a[2]),(b[0]+side*.006,b[1],b[2]))
    p.finish()
def arm():
    p=Part('Sleeve')
    garment(jacket,[(0,-.332,0,.045,.05),(0,-.297,0,.063,.067),(0,-.257,.003,.067,.071),(0,-.222,.002,.064,.076),(0,-.165,.002,.074,.078),(0,-.102,.003,.077,.081),(0,-.046,.003,.079,.086),(0,-.005,0,.078,.087),(0,.031,.002,.07,.073),(0,.062,.003,.044,.055),(0,.073,.004,.022,.031)],
      [(-.283,3.11,-.028,.012,.007),(-.265,.7,-.024,.009,.008),(-.234,2.87,.031,.011,.008),(-.224,-.66,-.018,.008,.009),
       (-.193,-1.04,-.028,.009,.01),(-.146,.46,.038,.009,.009),(-.095,2.79,-.025,.01,.009),(-.054,-.16,.025,.009,.008),
       (-.021,3.06,-.023,.008,.008),(.012,.43,-.028,.009,.01)])
    drape(team,[(0,-.214,0,.073,.083),(0,-.183,0,.08,.086),(0,-.157,0,.081,.086)],20,.0014)
    drape(stripe,[(0,-.21,0,.075,.084),(0,-.205,0,.076,.085)],20,.001)
    box(folded,(.071,-.081,-.008),(.034,.128,.11),.009,(.12,0,0))
    box(canvasdark,(.079,-.04,-.001),(.031,.043,.108),.006,(.12,0,0))
    box(team,(.09,-.089,-.014),(.009,.056,.073))
    for s in (-1,1):box(pale,(.096,-.09,-.014+s*.011),(.004,.005,.026),0,(s*.5,0,0))
    for k in range(2):stitch(band,(.087,-.134+k*.006,-.047),(.089,-.134+k*.006,.03))
    badge(.001,-.088,-.082,-1,.78)
    p.finish()
    p=Part('Forearm')
    garment(jacket,[(0,-.255,0,.039,.037),(0,-.219,0,.052,.045),(0,-.193,.001,.049,.045),(0,-.154,0,.054,.048),(0,-.115,.001,.057,.055),(0,-.07,0,.068,.061),(0,-.022,.004,.069,.065),(0,.014,.003,.06,.06),(0,.046,.006,.038,.041)],
      [(-.224,2.92,-.022,.012,.005),(-.209,.12,.02,.009,.007),(-.168,1.99,.034,.009,.007),(-.144,-1.1,.035,.01,.009),
       (-.119,.67,-.026,.009,.008),(-.085,2.89,-.026,.012,.009),(-.061,.22,-.027,.012,.008),(-.044,-1.13,.027,.009,.008),
       (-.017,-.09,-.01,.013,.006)],22)
    cyl(black,(0,-.224,0),(0,-.256,0),.049,14)
    cyl(canvas,(0,-.235,0),(0,-.249,0),.05,14)
    box(black,(.046,-.241,-.006),(.019,.032,.038),.004)
    p.finish()
    p=Part('Hand')
    glove=('393630',0)
    seam=('675843',0)
    # Gloved palms with a sloping thenar mound, individually articulated
    # finger rolls, overlapping thumb and knuckle protection.
    drape(glove,[(0,-.091,-.001,.023,.023),(.002,-.081,-.001,.032,.032),(.002,-.06,-.003,.037,.039),(.001,-.034,-.001,.039,.037),(0,-.014,.002,.034,.034),(0,.009,.001,.038,.038)],16,.0016)
    for i in range(4):
        y=-.043-i*.0168
        l=.992-i*i*.021
        dx=.004*i
        c=glove if i%2 else ('48423a',0)
        ell(c,(.015-dx*.5,y,-.033*l),(.023*l,.0105,.014*l),12,7,(.1,.38,0))
        ell(c,(-.009-dx*.5,y+.001,-.039*l),(.019*l,.01,.013*l),12,7,(-.07,-.12,.02))
        ell(c,(-.028,y+.002,-.025*l),(.011*l,.0094,.022*l),12,7,(-.04,-.41,.03))
        ell(('272720',0),(-.034,y+.003,-.002),(.01*l,.0085,.013*l),10,6,(.09,.04,-.11))
        if not distant:
            ell(denim,(.028,y,-.021*l),(.009,.009,.011),10,7,(0,.24,0))
            cyl(seam,(.019,y-.004,-.046*l),(.023,y-.004,-.042*l),.001,5)
    ell(glove,(.025,-.03,-.019),(.018,.022,.021),10,6,(.36,0,0))
    ell(glove,(.018,-.044,-.043),(.016,.029,.015),10,7,(.64,.37,-.31))
    ell(boot,(.001,-.061,-.053),(.014,.019,.012),10,7,(.064,.32,-.79))
    p.finish()

# Paired LODs share pivots and silhouette but omit small fasteners and wrinkles.
for distant in (False,True):
    body()
    face(False)
    face(True)
    leg()
    arm()
distant=False
def screw(x,y,z,r=.004):
    s=1 if x>0 else -1
    cyl(black,(x,y,z),(x+s*.003,y,z),r,8)
    cyl(edge,(x+s*.003,y,z),(x+s*.0035,y,z),r*.48,6)
def grip(full):
    plate(rubber,[(-.032,.034),(.044,.034),(.079,-.112),(.015,-.126)],0,.049,.008)
    for i in range(6):
        box(gun,(0,-.021-i*.015,.014+i*.0039),(.052,.009,.052),.002,(.251,0,0))
    box(black,(0,-.122,.048),(.057,.019,.075),.003,(.16,0,0))
    box(black,(0,-.033,-.048),(.02,.012,.072),.003)
    box(steel,(0,-.005,-.078),(.021,.068,.011),.003)
    box(steel,(0,-.004,-.033),(.011,.043,.012),.002,(.361,0,0))
    if full:
        # Telescoping skeleton stock
        tube(gun,.057,.237,.057,.027,10,.003)
        plate(black,[(.142,.081),(.269,.081),(.284,-.056),(.249,-.056),(.217,.011),(.131,.027)],0,.055,.006)
        box(rubber,(0,.074,.207),(.071,.044,.154),.008)
        for side in (-1,1):
            box(gun,(side*.034,.074,.205),(.007,.027,.143),.002)
            for i in range(7):
                box(black,(side*.038,.073,.15+.014*i),(.002,.021,.006),0,(.25,0,0))
        for i in range(8):
            box(gun,(0,.096,.144+.014*i),(.052,.0015,.004))
        box(black,(0,.097,.22),(.025,.002,.084))
        box(gun,(0,.098,.203),(.017,.002,.041))
        box(mark,(0,.1,.19),(.012,.002,.006))
        box(black,(0,.011,.282),(.071,.16,.036),.009,(.074,0,0))
        for s in (-1,1):
            box(steel,(s*.038,.074,.182),(.002,.007,.026),0)
            screw(.032*s,.045,.243)
def front(y,z,w,h,ad):
    box(gun,(0,y+h/2,z),(w,h,.019),.002)
    box(light,(0,ad-.006,z+.01),(.006,.009,.002))
def optic(heavy=False):
    if heavy:
        # Illuminated rail-mounted telescopic sight
        for z in (.102,.08,.059,-.075,-.122,-.166,-.19):
            ring(black,z,.17,.047,.006,.004,16)
        for z,col,r,t in [(.129,black,.052,.025),(.105,steel,.052,.013),(.08,gun,.05,.034),
                          (.052,black,.048,.025),(.034,mark,.046,.006),(-.012,gun,.042,.086),
                          (-.092,black,.044,.085),(-.156,steel,.052,.052),(-.194,black,.055,.033)]:
            ring(col,z,.17,r,.007,t,16)
        for z in (-.08,.017):
            box(black,(0,.122,z),(.054,.042,.033),.004)
        cyl(steel,(0,.209,-.036),(0,.235,-.036),.018,12,.003)
        cyl(black,(0,.219,-.036),(0,.228,-.036),.019,12)
        for s in (-1,1):
            cyl(gun,(.036*s,.17,-.036),(.056*s,.17,-.036),.018,10,.002)
        for i in range(32):
            a=pi*i/16
            box(steel,(.052*sin(a),.17+.052*cos(a),.126),(.004,.003,.022),0,(0,0,-a))
            if i%2==0:
                box(pale,(.048*sin(a),.17+.048*cos(a),.142),(.001,.0035,.001),0,(0,0,-a))
        for i in range(18):
            a=i*pi/9
            box(gun,(.019*sin(a),.228,-.036+.019*cos(a)),(.003,.012,.002),0,(0,a,0))
    else:
        # Open reflex sight with asymmetric electronics housing
        box(black,(0,.104,.003),(.067,.029,.081),.004)
        box(steel,(0,.116,.005),(.079,.029,.062),.004)
        ring(gun,.012,.151,.044,.008,.047,8)
        ring(edge,.036,.151,.044,.005,.0035,8)
        ring(black,-.013,.151,.044,.009,.004,8)
        cyl(black,(-.039,.137,.008),(-.053,.137,.008),.018,12,.002)
        cyl(steel,(-.053,.137,.008),(-.054,.137,.008),.012,10)
        box(signal,(-.029,.124,.038),(.004,.003,.003))
        for i in range(12):
            a=i*pi/6
            box(steel,(-.048,.137+.018*cos(a),.008+.018*sin(a)),(.009,.0015,.003),0,(a,0,0))
        for s in (-1,1):
            tube(black,.037,.04,.123,.004,10,0,s*.021)
            tube(steel,.04,.041,.123,.0025,8,0,s*.021)
        for j in range(3):box(pale,(-.009+j*.007,.124,.038),(.002,.002,.001))
        box(black,(.038,.124,.007),(.013,.025,.048),.002)
def ring(c,z,y,r,thick,length,n=12):
    bm=bmesh.new()
    rings=[]
    for rad,x in [(r,z-length/2),(r,z+length/2),(r-thick,z+length/2),(r-thick,z-length/2)]:
        rings.append([bm.verts.new((rad*sin((i+.5)*2*pi/n),y+rad*cos((i+.5)*2*pi/n),x)) for i in range(n)])
    for k in range(4):
        a,b=rings[k-1],rings[k]
        for j in range(n): bm.faces.new([a[j-1],a[j],b[j],b[j-1]])
    part.add(bm,c,Matrix.Identity(4),0)
def pistol():
    p=Part('Gun0')
    grip(False)
    plate(gun,[(-.193,.024),(-.192,.065),(.074,.065),(.063,.021),(.002,.003),(-.077,.003),(-.09,.024)],0,.055,.004)
    tube(black,-.182,-.225,.059,.02,10,.002)
    tube(steel,-.222,-.225,.059,.013,10)
    tube(black,-.225,-.227,.059,.009,10)
    p.finish()
    p=Part('Slide')
    box(alloy,(0,.071,-.059),(.063,.057,.276),.009)
    box(black,(0,.07,.08),(.054,.049,.007),.004)
    box(steel,(0,.07,.084),(.033,.039,.006),.002)
    box(black,(0,.069,.087),(.023,.026,.004),.002)
    tube(gun,.087,.09,.07,.008,10)
    tube(mark,.09,.091,.07,.003,8)
    for i in range(3):
        box(steel,(0,.028+i*.005,.067+i*.003),(.031,.002,.006))
    box(gun,(0,.1,.049),(.058,.018,.036),.003)
    for s in (-1,1):
        for i in range(5):box(black,(.031*s,.069,.061-i*.009),(.003,.03,.004),0,(.39,0,0))
        for i in range(3):box(gun,(.031*s,.07,-.129-i*.017),(.003,.023,.009),0,(.37,0,0))
        box(mark,(.032*s,.079,-.054),(.003,.008,.069))
        box(steel,(.032*s,.039,-.013),(.008,.017,.041),.003)
        box(black,(.021*s,.109,.051),(.015,.021,.029),.002)
        box(light,(.021*s,.113,.067),(.008,.008,.002))
        screw(.029*s,.034,.035)
    box(steel,(0,.1,-.068),(.029,.006,.06),.002)
    box(black,(0,.1,-.074),(.022,.007,.043),.002)
    for i in range(6):box(gun,(0,.1,-.006+i*.0057),(.03,.003,.002))
    front(.098,-.174,.012,.023,.121)
    p.finish()
def rifle(n):
    global part
    heavy=n==2
    p=Part('Gun'+str(n))
    grip(True)
    # Main receiver and chamfered handguard
    box(gun,(0,.045,-.061),(.075,.078,.297),.009)
    plate(alloy if not heavy else steel,[(.083,.035),(.064,.071),(.024,.082),(-.149,.082),(-.197,.062),(-.197,-.002),(-.091,.002),(-.073,.024)],0,.081,.005)
    box(black,(0,.083,-.155),(.053,.014,.448),.003)
    box(hard,(0,.027,-.139),(.089,.082,.107),.007)
    # curved magazine
    if n==1:
        mag=Part('Magazine')
        plate(black,[(-.096,.006),(-.186,.006),(-.202,-.113),(-.226,-.169),(-.148,-.197),(-.118,-.127)],0,.054,.004)
        for sign in (-1,1):
            for j in range(3):box(steel,(sign*.027,-.088,-.13-.018*j),(.003,.115,.009),0,(.256,0,0))
        box(mark,(0,-.13,-.166),(.059,.017,.097),.002,(.35,0,0))
        box(rubber,(0,-.184,-.187),(.064,.026,.097),.003,(.35,0,0))
        mag.finish()
        part=p
    end=-.491 if heavy else -.427
    box(alloy if heavy else gun,(0,.039,(end-.191)/2),(.079,.084,-.191-end),.012)
    box(black,(0,.039,-.205),(.086,.091,.022),.009)
    for sign in (-1,1):
        for j in range(heavy*2+5):
            box(black if heavy else steel,(sign*.039,.058,-.242-j*.036),(.004,.016,.024))
        box(steel,(sign*.04,.028,(end-.242)/2),(.003,.009,-.252-end))
        for j in range(5+heavy*2):
            box(black,(sign*.043,.028,-.243-j*.034),(.003,.013,.024))
        for j in range(5):
            box(pale,(sign*.044,.048,-.109-j*.007),(.001,.008,.003))
        box(black,(sign*.041,.052,-.049),(.004,.027,.126))
        box(steel,(sign*.043,.054,-.032),(.002,.019,.084))
        box(mark,(sign*.042,.049,-.132),(.003,.023,.041))
        box(gun,(sign*.047,.029,-.035),(.019,.01,.056),.002)
        box(black,(sign*.04,.039,.037),(.005,.024,.054))
        for z in (.024,.042,.06):box(mark,(sign*.043,.039,z),(.002,.017,.008),0,(.38,0,0))
        for z,y in ((.058,.061),(-.095,.019),(-.172,.026),(-.211,.04),(-.288,.057)):screw(sign*.043,y,z)
    for i in range(23 if heavy else 21):
        z=.06-i*.023
        if -.03<z<.04:continue
        box(gun,(0,.094,z),(.065,.012,.014),.002)
    # Charging handle and sling catch
    box(rubber,(0,.072,.077),(.099,.029,.039),.006)
    box(steel,(0,.069,.098),(.052,.007,.002))
    for j in range(8):box(black,(-.027+j*.007,.069,.099),(.002,.012,.003))
    box(gun,(-.046,.028,.022),(.018,.021,.036),.004,(.5,0,0))
    cyl(black,(-.041,.051,-.071),(-.067,.051,-.071),.009,8)
    box(steel,(-.066,.054,-.066),(.013,.019,.042),.003)
    tube(steel,-.196,end-.093,.041,.018,12)
    tube(gun,end,end-.033,.041,.029,10,.003)
    tail=-.777 if heavy else -.579
    tube(black,end-.077,tail,.041,.038 if heavy else .028,12,.003)
    for j in range(4):
        z=tail+.015+j*.015
        tube(steel if j!=3 else mark,z,z+.006,.041,.039 if heavy else .029,12)
    tube(steel,tail,tail-.004,.041,.023 if heavy else .017,12)
    tube(black,tail-.004,tail-.006,.041,.014 if heavy else .01,12)
    optic(heavy)
    p.finish()
pistol()
rifle(1)
rifle(2)
def distant_weapon(index):
    # Less than 300 faces when carried at distance. Keep the primary silhouette,
    # contrasting finish and stripe so the class can still be identified.
    p=Part('Distant'+str(index))
    if not index:
        box(alloy,(0,.07,-.058),(.065,.067,.277),.009)
        box(gun,(0,.031,-.052),(.056,.026,.228))
        box(rubber,(0,-.049,.016),(.05,.151,.059))
        box(mark,(0,.065,-.093),(.066,.015,.089))
        tube(black,-.19,-.227,.059,.02,6)
    else:
        heavy=index==2
        box(gun,(0,.053,-.162),(.092,.103,.524),.013)
        box(alloy,(0,.038,-.105),(.093,.066,.213))
        box(gun,(0,.036,.172),(.071,.083,.231))
        box(mark,(0,.065,-.294),(.095,.021,.136))
        box(black,(0,-.08,-.143),(.061,.192,.089),0,(.267,0,0))
        box(mark,(0,-.128,-.156),(.064,.021,.094),0,(.267,0,0))
        tube(steel,-.403,-.522,.041,.018,8)
        tube(black,-.504,-.785 if heavy else -.585,.041,.037,8)
        tube(mark,-.52,-.54,.041,.039,8)
        if heavy:
            tube(gun,.139,-.215,.17,.051,8)
            tube(glass,-.217,-.215,.17,.039,8)
            box(black,(0,.125,0),(.057,.048,.125))
        else:
            box(black,(0,.145,.022),(.08,.095,.044),.006)
            box(glass,(0,.151,-.002),(.059,.063,.003))
    p.finish()
for n in range(3):distant_weapon(n)
# Remote replicas. All dimensions below describe the screen silhouette alone.
# The separate feed box, slide, drum and magazines permit independent motion.
walnut=('704129',0);amberwood=('aa552d',0);oil=('43271b',0);lacquer=('bf7752',0)
chrome=('afb0a8',1);brass=('ba8743',1);parkerized=('363833',1);polymer=('252627',0)
olivebox=('64653f',1)
def remote(i):
    p=Part('Gun'+str(i))
    if distant:p.name='Distant'+str(i)
    def feed():
        return Part('Feed'+str(i)) if not distant else None
    def finish(q):
        global part
        if q:q.finish()
        part=p
    def guard():
        between(black,(0,-.021,-.077),(0,-.034,-.017),.016,.009,.002)
        box(parkerized,(0,.004,-.074),(.015,.05,.009),.002)
        box(black,(0,-.001,-.034),(.011,.043,.012),.002,(.34,0,0))
    def stock(c,end):
        plate(c,[(.043,.061),(.114,.055),(.16,.042),(end,.055),(end+.012,-.072),
                 (end-.023,-.082),(.122,-.012),(.065,.007)],0,.051,.007)
        box(black,(0,-.008,end+.01),(.052,.126,.019),.005,(.07,0,0))
        if not distant:
            for j in range(5):
                between(oil if j%2 else walnut,(.025,.035-.007*j,.125),(.026,.031-.021*j,end-.01),.0014,.0016)
    if i==3:
        # Box-fed silhouette and long folded support.
        guard()
        plate(oil,[(-.021,.038),(.04,.044),(.068,-.102),(.021,-.114)],0,.049,.008)
        box(parkerized,(0,.039,-.103),(.077,.095,.379),.008)
        box(black,(0,.082,-.113),(.094,.057,.385),.011)
        box(gun,(0,.094,-.106),(.086,.045,.36),.011)
        box(steel,(0,.12,-.056),(.031,.01,.217),.003)
        box(black,(0,.034,.079),(.081,.096,.035),.006)
        between(walnut,(0,.056,.091),(0,.021,.294),.05,.037,.006)
        between(oil,(0,.002,.095),(0,-.06,.285),.044,.024,.004)
        between(walnut,(0,-.068,.29),(0,.018,.286),.047,.042,.006)
        box(rubber,(0,-.026,.31),(.054,.138,.018),.005)
        between(black,(0,.065,-.313),(0,.154,-.292),.016,.02,.004)
        between(black,(0,.156,-.292),(0,.166,-.174),.026,.025,.004)
        tube(gun,-.277,-.798,.046,.017,10)
        tube(black,-.747,-.83,.046,.024,10,.002)
        tube(hard,-.296,-.543,.059,.027,10,.002)
        tube(black,-.33,-.563,.014,.016,9)
        for side in (-1,1):
            between(steel,(side*.021,.014,-.588),(side*.037,-.046,-.332),.012,.013,.002)
            box(black,(side*.037,-.046,-.331),(.025,.013,.051),.002)
            box(black,(side*.012,.081,-.701),(.008,.066,.029),.002)
            if not distant:
                for j in range(7):
                    box(steel,(side*.047,.083,-.222+.04*j),(.003,.032,.011),.001)
                for j in range(4):screw(side*.039,.035,-.04-.069*j,.0038)
        box(steel,(0,.119,.022),(.039,.039,.037),.005)
        q=feed()
        box(olivebox,(0,-.089,-.162),(.122,.164,.174),.012)
        box(armor,(0,-.033,-.162),(.126,.03,.175),.003)
        box(olivebox,(0,-.166,-.162),(.132,.022,.184),.003)
        for s in (-1,1):
            box(hard,(s*.063,-.09,-.161),(.005,.084,.013),.002)
            box(black,(s*.065,-.047,-.161),(.008,.048,.036),.003)
        for j in range(10):
            t=j/9
            x=.048+.057*sin(t*2.7);y=.064-.153*t
            tube(brass,-.176,-.114,y,.007,8,0,x)
            tube(black,-.155,-.138,y,.0084,7,0,x)
        finish(q)
    if i==4:
        stock(walnut,.29)
        guard()
        plate(walnut,[(-.024,.029),(.05,.037),(.095,-.083),(.053,-.103)],0,.043,.007)
        box(black,(0,.042,-.067),(.064,.091,.249),.009)
        box(steel,(.032,.053,-.096),(.002,.037,.092),.003)
        box(parkerized,(.034,.053,-.124),(.005,.033,.039),.002)
        tube(gun,-.167,-.735,.065,.0167,12)
        tube(steel,-.179,-.673,.025,.018,10)
        tube(black,-.639,-.675,.025,.021,10,.002)
        box(black,(0,.048,-.633),(.044,.075,.026),.006)
        box(mark,(0,.09,-.725),(.009,.021,.014))
        box(black,(0,.082,-.424),(.014,.007,.482))
        q=feed()
        tube(walnut,-.46,-.255,.026,.037,12,.006)
        if not distant:
            for j in range(12):tube(oil,-.445+j*.015,-.439+j*.015,.026,.038,12,.001)
        finish(q)
    if i==5:
        stock(amberwood,.267)
        guard()
        plate(oil,[(-.019,.034),(.045,.037),(.073,-.098),(.019,-.113)],0,.046,.007)
        box(gun,(0,.038,-.078),(.07,.089,.294),.008)
        tube(parkerized,.056,-.216,.072,.032,10)
        tube(black,-.215,-.602,.052,.016,10)
        tube(black,-.55,-.601,.052,.022,10,.001)
        tube(steel,-.22,-.399,.083,.017,9)
        box(amberwood,(0,.03,-.302),(.072,.067,.166),.011)
        tube(amberwood,-.26,-.37,.085,.025,10,.005)
        for z in (-.229,-.377):
            box(black,(0,.043,z),(.076,.077,.017),.003)
        box(steel,(0,.081,-.217),(.053,.074,.044),.006)
        between(black,(0,.058,-.442),(0,.085,-.399),.027,.023,.003)
        box(black,(0,.083,-.509),(.029,.074,.029),.004)
        box(black,(0,.112,-.507),(.041,.032,.018),.003)
        between(black,(.037,.066,.026),(.037,.013,-.092),.007,.019,.002)
        if not distant:
            for s in (-1,1):
                for j in range(4):screw(.035*s,.039,-.194+j*.073)
                box(black,(s*.035,.024,-.103),(.004,.018,.056),.002)
                for j in range(4):box(oil,(s*.034,.055,-.263-j*.026),(.004,.016,.018),.002)
        q=feed()
        rings=[]
        for j in range(8):
            t=j/7; z=-.137-.097*t*t;y=.012-.217*t+.019*t*t
            rings.append([(x,y-(dz*.64*t),z+dz) for x,dz in ((.026,.041),(.026,-.041),(-.026,-.041),(-.026,.041))])
        loft(parkerized,rings,.003 if not distant else 0)
        box(black,(0,-.188,-.234),(.058,.018,.103),.003,(.595,0,0))
        if not distant:
            for side in (-1,1):
                for d in (-.026,-.009,.009,.026):
                    for j in range(7):
                        a,b=rings[j],rings[j+1]
                        between(steel,(side*.026,a[0][1]+.016,a[0][2]-.041+d),
                           (side*.026,b[0][1]+.016,b[0][2]-.041+d),.004,.003)
        finish(q)
    if i==6:
        plate(walnut,[(-.022,.03),(.05,.057),(.084,-.085),(.046,-.114),(.009,-.071)],0,.051,.007)
        guard()
        box(chrome,(0,.053,-.051),(.046,.098,.159),.008)
        tube(chrome,-.127,-.287,.069,.023,12,.002)
        box(chrome,(0,.048,-.203),(.037,.037,.16),.006)
        box(chrome,(0,.103,-.168),(.022,.014,.217),.001)
        for j in range(5):box(black,(0,.095,-.141-j*.027),(.024,.009,.015),.001)
        box(black,(0,.119,-.265),(.017,.022,.027),.002)
        box(black,(0,.115,.001),(.038,.024,.025),.003)
        box(steel,(0,.088,.039),(.026,.038,.019),.003,(.58,0,0))
        q=feed()
        tube(chrome,-.119,-.037,.049,.048,16,.004)
        for j in range(6):
            a=TAU*j/6
            tube(steel,-.111,-.059,.049+.042*cos(a),.009,8,0,.042*sin(a))
            tube(brass,-.038,-.034,.049+.026*cos(a),.008,8,0,.026*sin(a))
        finish(q)
    if i==7:
        # Compact bullpup with a translucent amber top feed and enclosed guard.
        box(polymer,(0,.019,.109),(.079,.166,.216),.024)
        box(black,(0,.016,.218),(.082,.153,.025),.009)
        box(polymer,(0,.043,-.104),(.083,.098,.306),.017)
        plate(black,[(-.019,.019),(.032,.025),(.061,-.078),(.001,-.101),(-.024,-.073)],0,.056,.01)
        between(polymer,(0,-.087,.018),(0,-.074,-.163),.051,.032,.009)
        between(polymer,(0,-.077,-.165),(0,.03,-.196),.048,.053,.011)
        box(black,(0,-.049,-.202),(.054,.108,.038),.009,(.09,0,0))
        tube(black,-.255,-.327,.046,.021,9,.003)
        tube(steel,-.279,-.306,.046,.023,9)
        for s in (-1,1):
            between(black,(s*.034,.077,-.206),(s*.034,.147,-.147),.013,.028,.002)
            between(black,(s*.034,.147,-.147),(s*.034,.067,-.051),.013,.023,.002)
            if not distant:
                for j in range(3):screw(s*.04,.025,.163-.048*j,.004)
        box(black,(0,.144,-.128),(.083,.023,.135),.005)
        tube(black,-.155,-.077,.181,.031,10,.003)
        tube(glass,-.156,-.155,.181,.025,10)
        q=feed()
        box(('865f36',1),(0,.104,.029),(.056,.041,.307),.005)
        box(black,(0,.104,-.125),(.061,.049,.046),.004)
        box(black,(0,.104,.184),(.061,.047,.029),.004)
        if not distant:
            for j in range(21):
                z=-.093+j*.012
                box(('af844d',1),(0,.104,z),(.057,.024,.008),.002)
        finish(q)
    p.finish()
TAU=2*pi
for distant in (False,True):
    for i in range(3,8):remote(i)
distant=False
# Two additional remote silhouettes for island equipment. The animated
# loose pieces intentionally share their pivot with the complete item.
def island_weapon(i):
    global part
    p=Part('Gun'+str(i))
    if distant:p.name='Distant'+str(i)
    if i==8:
        # Continuous walnut lower stock, worn metal fittings and narrow glass.
        plate(walnut,[(-.529,.041),(-.384,.058),(-.211,.064),(.065,.057),(.107,.036),(.175,.04),(.292,.049),(.305,-.083),(.231,-.059),(.128,-.012),(.087,-.015),(.012,-.039),(-.183,-.029),(-.23,-.003),(-.441,.007),(-.525,.014)],0,.053,.006)
        box(rubber,(0,-.015,.3),(.056,.136,.013),.003,(.08,0,0))
        tube(black,-.167,-.802,.068,.015,10,.001)
        tube(gun,.042,-.251,.063,.029,12,.003)
        tube(walnut,-.249,-.492,.054,.024,10,.004)
        box(black,(0,-.029,-.112),(.055,.016,.128),.002)
        for z in (-.473,-.319,-.228):
            box(parkerized,(0,.037,z),(.062,.092,.026),.004)
        box(steel,(0,.091,-.731),(.025,.056,.021),.003)
        box(black,(0,.091,-.232),(.024,.024,.094),.002)
        for z in (-.04,-.174):box(black,(0,.106,z),(.032,.077,.025),.002)
        tube(black,-.218,.014,.148,.019,12,.002)
        tube(black,-.219,-.288,.148,.031,14,.002)
        tube(glass,-.289,-.291,.148,.027,12)
        tube(gun,.014,.069,.148,.027,12,.003)
        tube(glass,.069,.071,.148,.024,10)
        cyl(steel,(0,.146,-.094),(0,.184,-.094),.015,10,.001)
        for s in (-1,1):
            box(black,(s*.014,.075,-.739),(.006,.021,.039))
            if not distant:
                for j in range(6):
                    z=.147+.017*j
                    between(oil if j%2 else amberwood,(s*.027,.021-.005*j,z),(s*.027,.036-.014*j,.294),.0014,.0011)
                for z in (-.235,-.329,-.463,.16):screw(s*.03,.027,z,.003)
        q=Part('Feed8') if not distant else None
        tube(steel,.055,-.047,.063,.019,12)
        cyl(gun,(.015,.072,.031),(.068,.056,.035),.009,9)
        cyl(gun,(.068,.056,.035),(.083,.012,.039),.009,9)
        ell(black,(.083,.01,.039),(.016,.017,.016),12,8)
    else:
        # Flared launcher tube with heat shield, iron loop sight and detachable round.
        tube(parkerized,-.442,.38,.071,.041,12,.002)
        tube(black,-.448,-.415,.071,.045,10,.001)
        tube(oil,.084,.359,.071,.051,12,.003)
        for z in (.113,.295):
            tube(black,z,z+.034,.071,.056,12,.001)
        cyl(black,(0,.071,.356),(0,.071,.466),.039,12,.002,.083)
        tube(steel,.456,.471,.071,.084,12,.001)
        tube(black,.471,.472,.071,.078,12)
        for z in (-.196,.012):
            box(black,(0,.01,z),(.055,.067,.071),.005)
            box(walnut,(0,-.043,z),(.039,.112,.049),.005,(.13,0,0))
        box(black,(-.042,.089,-.197),(.019,.142,.019),.002)
        ring(black,-.194,.164,.035,.005,.021,10)
        box(steel,(0,.123,-.422),(.013,.109,.019),.003)
        if not distant:
            for j in range(6):
                a=j*pi/3
                tube(walnut,.118,.296,.071+.048*cos(a),.007,7,0,.048*sin(a))
            for z in (-.421,-.378,-.126,-.051,.045):tube(gun,z,z+.012,.071,.043,12)
        q=Part('Feed9') if not distant else None
        shell=('747246',1)
        tube(olivebox,-.421,-.508,.071,.024,12)
        cyl(olivebox,(0,.071,-.499),(0,.071,-.644),.028,14,.001,.076)
        cyl(shell,(0,.071,-.644),(0,.071,-.781),.076,14,.001,.049)
        cyl(olivebox,(0,.071,-.781),(0,.071,-.881),.049,14,.001,.016)
        tube(steel,-.877,-.903,.071,.017,10,.001)
        tube(mark,-.638,-.654,.071,.077,12)
        tube(hard,-.778,-.793,.071,.049,12)
        if not distant:
            for i in range(4):box(pale,(-.07,.062+i*.006,-.673),(.003,.002,.024-i*.004))
    if q:q.finish()
    part=p
    p.finish()
for distant in (False,True):
    for i in (8,9):island_weapon(i)
distant=False

# Higher armour tiers and a lightweight deployment harness. Coordinates
# follow the same shoulder and neck pivots as the base outfit.
p=Part('EarGuard')
for s in (-1,1):
    box(armor,(s*.119,.217,-.028),(.023,.076,.156),.007)
    for i in range(4):
        box(steel,(s*.134,.222,.012-i*.026),(.008,.015,.017),.001)
    box(black,(s*.111,.241,-.071),(.024,.021,.077),.002)
    box(denim,(s*.104,.208,-.111),(.025,.026,.036),.003)
box(armor,(0,.221,.095),(.156,.069,.043),.01)
p.finish()
p=Part('GuardVisor')
for s in (-1,1):
    between(black,(s*.104,.199,-.103),(s*.087,.311,-.061),.017,.027,.003)
    box(black,(s*.109,.136,-.098),(.031,.153,.032),.006,(.26,0,0))
    between(armor,(s*.109,.105,-.095),(s*.064,.077,-.161),.033,.056,.006)
    box(black,(s*.077,.25,-.139),(.068,.041,.046),.004)
box(armor,(0,.075,-.163),(.139,.061,.041),.006)
for i in range(5):box(black,(0,.09-.007*i,-.184),(.113-.008*i,.003,.003))
p.finish()
p=Part('DropHarness')
for s in (-1,1):
    x=.137*s
    between(black,(x,.638,-.074),(x,.639,.153),.064,.036,.006)
    between(black,(x,.646,-.057),(x*.68,.245,-.183),.045,.027,.004)
    between(denim,(x,.235,-.165),(x,.225,.132),.054,.031,.004)
    box(steel,(x,.646,-.034),(.068,.039,.037),.005)
    box(mark,(x,.666,-.038),(.044,.014,.023),.002)
    between(black,(x,.632,.144),(x*.86,.209,.154),.043,.038,.004)
    box(buckle,(x*.81,.416,-.153),(.063,.054,.026),.004)
    box(mark,(x*.81,.423,-.17),(.039,.007,.006))
between(denim,(-.105,.409,-.15),(.105,.409,-.15),.041,.018,.003)
p.finish()

def glove(name,s=1,long=False):
    p=Part(name)
    # Anchor at receiver contact point. Wrist and jacket cuff extend toward camera.
    wrist=V((s*.062,-.064,.079))
    elbow=V((s*(.225 if long else .151),-.242,.389 if long else .331))
    box(rubber,(s*.043,-.027,.023),(.061,.108,.122),.021,(.27,0,0))
    box(cloth,(s*.07,-.024,.029),(.028,.089,.092),.012,(.25,0,0))
    for j in range(3):
        box(black,(s*.084,-.006-.021*j,.033),(.011,.013,.047),.004,(.26,0,0))
    if long:
        for i in range(4):
            z=-.051+i*.025
            box(black,(s*.032,-.043,z),(.101,.044,.024),.009)
            box(hard,(s*.063,-.032,z),(.03,.034,.022),.007)
            box(rubber,(-.016,-.025,z),(.037,.049,.023),.008)
        between(cloth,(-.061,-.013,.051),(-.052,.041,-.028),.039,.044,.011)
        box(rubber,(-.053,.042,-.042),(.038,.037,.058),.011,(.21,0,0))
        box(armor,(-.072,.043,-.041),(.009,.021,.027),.003)
    else:
        for i in range(4):
            y=.004-i*.023
            z=-.043+.006*i
            ell(black,(s*.033,y,z),(.022,.013,.039),10,6)
            ell(cloth,(s*.008,y,z-.025),(.034,.013,.018),10,6)
            box(armor,(s*.05,y+.002,z-.01),(.011,.021,.025),.003)
        box(gun,(s*.016,.007,.064),(.071,.037,.043),.011)
    for i in range(4):
        ell(denim,(s*.079,-.002-i*.019,.004),(.012,.012,.018),10,6,(.09,0,0))
        ell(black,(s*.084,-.002-i*.019,.003),(.01,.009,.017),10,6)
    for i in range(8):
        box(band,(s*.081,-.001+i*.001,.007+i*.008),(.004,.001,.005))
    cyl(cloth,wrist,elbow,.053,16,.006,.09)
    for t,u,r,c in [(0,.12,.061,black),(.055,.105,.064,web),(.124,.259,.07,fabric),(.209,.249,.072,gun),(.273,.388,.079,armor),(.39,.68,.085,jacket),(.447,.569,.089,folded)]:
        cyl(c,wrist.lerp(elbow,t),wrist.lerp(elbow,u),r,12,.003)
    # Fabric gathers where the sleeve meets the keeper.
    for i in range(6):
        t=.396+i*.075
        cyl(folded if i%2 else jacket,wrist.lerp(elbow,t),wrist.lerp(elbow,t+.077),.084+.005*(i%3),16,.003,.091-.003*(i%2))
    # Analog watch with a knurled bezel, two hands and minute markers.
    if long:
        loc=wrist.lerp(elbow,.249)
        axis=V((-.08,.87,.41)).normalized()
        center=loc+axis*.076
        cyl(black,center-axis*.018,center,.039,24,.002)
        cyl(steel,center,center+axis*.004,.037,24,.0008)
        cyl(glass,center+axis*.004,center+axis*.005,.032,24)
        orient=V((0,1,0)).rotation_difference(axis).to_matrix()
        for i in range(24):
            a=i*pi/12
            vector=orient@V((.029*sin(a),.006,.029*cos(a)))
            box(pale if i%2==0 else band,center+vector,(.0014,.001,.0037 if i%2==0 else .002),0,orient@Euler((0,a,0)).to_matrix())
        for a,l,c in [(-1.3,.014,pale),(.51,.019,pale),(1.4,.022,signal)]:
            between(c,center+axis*.007,center+orient@V((l*sin(a),.007,l*cos(a))),.0017,.002)
        cyl(steel,center+axis*.006,center+axis*.008,.0028,10)
    p.finish()
glove('Right')
glove('Left',-1,True)
glove('Palm',-1)
casing=Part('Brass')
tube(('dfa947',1),-.019,.015,0,.0063,8)
tube(('a3691b',1),.015,.017,0,.0056,8)
tube(('f9c975',1),.017,.02,0,.0065,8)
tube(('956221',1),.02,.0202,0,.0036,8)
tube(black,-.019,-.0192,0,.005,8)
casing.finish()
while len(buf)%4:buf.append(0)
out['buffers']=[{'byteLength':len(buf)}]
js=json.dumps(out,separators=(',',':')).encode('utf-8')
while len(js)%4:js+=b' '
path=os.path.join(here,'../dist/assets/team.glb')
with open(path,'wb') as f:
    f.write(struct.pack('<4sII','glTF'.encode(),2,28+len(buf)+len(js)))
    f.write(struct.pack('<I4s',len(js),b'JSON'))
    f.write(js)
    f.write(struct.pack('<I4s',len(buf),b'BIN\0'))
    f.write(buf)
print(path,len(buf))
