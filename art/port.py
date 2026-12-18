"""Generate Breakwater's reusable Kasbah scenery. Run with blender -b -t 3 -P art/port.py."""
from pathlib import Path
import math
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
mats = {}
def model(name):
    global vertices, polys, coatings, current
    current = name
    vertices, polys, coatings = [], [], []

def face(points, coating):
    i = len(vertices)
    vertices.extend([(x,-z,y) for x,y,z in points])
    polys.append(tuple(range(i,i+len(points))))
    coatings.append(coating)

def save():
    mesh = bpy.data.meshes.new(current)
    mesh.from_pydata(vertices,[],polys)
    mesh.update()
    names = list(dict.fromkeys(coatings))
    for name in names:
        if name not in mats:
            mats[name] = bpy.data.materials.new(name)
            mats[name].diffuse_color = (.25,.32,.4,1)
        mesh.materials.append(mats[name])
    for p,c in zip(mesh.polygons,coatings):
        p.material_index = names.index(c)
    obj = bpy.data.objects.new(current,mesh)
    bpy.context.collection.objects.link(obj)
    print(current, len(mesh.polygons))

def orientedbox(center,a,b,c,mat):
    v=[center+x*a+y*b+z*c for z in [-1,1] for y in [-1,1] for x in [-1,1]]
    for indices in [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]:
        face([v[i] for i in indices],mat)
def box(x,y,z,w,h,d,m):
    orientedbox(Vector((x,y,z)), Vector((w/2,0,0)),Vector((0,h/2,0)),Vector((0,0,d/2)),m)
def beam(p,q,w,m,d=0):
    p,q=Vector(p),Vector(q)
    axis=(q-p).normalized()
    a=axis.orthogonal().normalized() if abs(axis.y)>.999 else Vector((0,1,0)).cross(axis).normalized()
    b=axis.cross(a).normalized()
    orientedbox((p+q)/2,a*w*.5,b*(d or w)*.5,(q-p)/2,m)

import random as R
from math import sin,cos,pi,sqrt,tau
R.seed(61)
def rotube(cx,y,cz,profile,m,n=10):
    for (r,dy),(r2,dy2) in zip(profile,profile[1:]):
        for i in range(n):
            a=i*tau/n;b=(i+1)*tau/n
            face([(cx+r*cos(a),y+dy,cz+r*sin(a)),(cx+r2*cos(a),y+dy2,cz+r2*sin(a)),
                  (cx+r2*cos(b),y+dy2,cz+r2*sin(b)),(cx+r*cos(b),y+dy,cz+r*sin(b))],m)
def band(x,y,r,z,t,d,m,n=21):
    for i in range(n):
        a,b=i*pi/n,(i+1)*pi/n
        def p(a,r,z):return (x+r*cos(a),y+r*sin(a),z)
        mat='carving' if (m=='sand' and i%2) else m
        face([p(a,r,z),p(a,r+t,z),p(b,r+t,z),p(b,r,z)],mat)
        face([p(a,r,z-d),p(a,r,z),p(b,r,z),p(b,r,z-d)],'edge')
        face([p(b,r+t,z-d),p(b,r+t,z),p(a,r+t,z),p(a,r+t,z-d)],'sand')
def disk(x,y,r,z,m,n=12):
    face([(x+r*cos(i*tau/n),y+r*sin(i*tau/n),z) for i in range(n)],m)
def plate(x,y,z,w,h,m):
    face([(x-w/2,y-h/2,z),(x+w/2,y-h/2,z),(x+w/2,y+h/2,z),(x-w/2,y+h/2,z)],m)

# Double arch cedar door; a hand-cut limestone surround, blue paint,
# bronze knockers, hinges and two rows of handmade nails.
model('Door')
r=.715;y=1.76
for side in [-1,1]:
    box(side*(r+.10),y*.5,.051,.20,y,.15,'sand')
    box(side*(r+.10),.19,.093,.233,.38,.182,'edge')
    box(side*(r+.10),y-.068,.08,.28,.14,.196,'carving')
    for j in range(6):
        x0=j*r/6+.003;x1=(j+1)*r/6-.003
        face([(side*x0,0,.041),(side*x1,0,.041),(side*x1,y+sqrt(r*r-x1*x1),.041),(side*x0,y+sqrt(r*r-x0*x0),.041)][::side], 'paint' if j%2 else 'tint')
        for h in (.18,1.53):
            disk((x0+.055)*side,h,.019,.066,'gold',6)
    for h in (.34,1.72):
        plate(side*.53,h,.055,.35,.081,'iron')
        disk(side*.344,h,.067,.057,'iron',8)
    disk(side*.16,.97,.103,.071,'iron')
    disk(side*.16,.97,.081,.072,'gold')
    disk(side*.16,.97,.052,.073,'iron')
    disk(side*.16,1.035,.034,.079,'gold',8)
    plate(side*.71,.88,.054,.023,1.76,'iron')
plate(0,.88,.056,.021,1.76,'iron')
band(0,y,r,.127,.20,.127,'sand')
band(0,y,r+.146,.164,.039,.037,'carving')
box(0,.04,.11,1.99,.08,.22,'edge')
box(0,y+r+.132,.139,.17,.244,.134,'sand')
save()
# Shutters in a deep reveal and glazed opening.
model('Shutter')
plate(0,.72,.012,1.034,1.42,'shadow')
plate(0,.725,.018,.904,1.323,'glass')
for x in [-.47,0,.47]:box(x,.72,.061,.061,1.35,.067,'paint')
for y in [.061,.54,.961,1.382]:box(0,y,.061,1,.063,.067,'paint')
for side in [-1,1]:
    box(side*.696,.718,.044,.34,1.37,.073,'tint')
    for j in range(11):plate(side*.696,.143+.116*j,.083,.239,.088,'paint')
    for x in [.54,.852]: box(x*side,.716,.083,.038,1.383,.038,'paint')
box(0,.032,.138,1.20,.102,.265,'carving')
box(0,1.434,.104,1.24,.104,.18,'sand')
box(0,1.514,.079,1.03,.057,.127,'edge')
save()
model('Balcony')
box(0,-.076,.36,2.13,.144,.756,'carving')
box(0,.823,.72,2.075,.058,.062,'iron')
for x in [-.98,.98]:
    box(x,.823,.36,.049,.058,.72,'iron')
    for i in range(3): box(x,.418,.092+i*.207,.028,.84,.028,'iron')
    beam((x*.802,-.68,.04),(x*.802,-.134,.659),.12,'edge')
for i in range(11):
    x=(i-5)*.198
    box(x,.413,.72,.031,.821,.033,'iron')
    if i<10:
        for j in [-1,1]:
            face([(x,.41,.743),(x+.10,.41+j*.21,.743),(x+.20,.41,.743),(x+.10,.41+j*.155,.743)][::-j],'iron')
save()
model('Crate')
box(0,.50,0,.923,.912,.923,'shadow')
for i in range(4):
    def p(x,y,z):return (x*cos(i*pi*.5)+z*sin(i*pi*.5),y,z*cos(i*pi*.5)-x*sin(i*pi*.5))
    for j in range(6):
        a=.15*j+.055;b=a+.141
        face([p(-.458,a,.466),p(.458,a,.466),p(.458,b,.466),p(-.458,b,.466)],'wood' if (i+j)%3 else 'timber')
    for x in [-.425,.425]:
        beam(p(x,.06,.476),p(x,.93,.476),.048,'wood',.108)
    for h in [.036,.964]:
        beam(p(-.491,h,.454),p(.491,h,.454),.091,'timber',.071)
    beam(p(-.38,.074,.478),p(.38,.93,.478),.039,'timber',.087)
    for j in [-1,1]:
        for y in [.05,.947]:
            face([p(j*.412+x,y+dy,.505) for x,dy in [(-.042,-.034),(.042,-.034),(.042,.034),(-.042,.034)]],'iron')
box(0,.967,0,.909,.063,.909,'wood')
save()
model('Urn')
rotube(0,0,0,[(.13,0),(.218,.195),(.205,.298),(.114,.40),(.145,.439),(.145,.479),(.10,.48),(.103,.395)],'paint')
rotube(0,0,0,[(.22,.215),(.218,.244)],'carving')
rotube(0,0,0,[(.118,.397),(.0001,.397)],'shadow')
save()
# Bent palms with split leaflets. Leaves carry distinct sun and shadow faces.
model('Palm')
for j in range(14):
    y=j*.51;x=.59*(j/14)**2
    rotube(x,y,0,[(.218-.003*j,0),(.247-.003*j,.437),(.18,.557)],'bark',7)
for j in range(16):
    a=j*2.4001
    k=R.uniform(2.07,3.64) if j>=4 else R.uniform(1.34,2.35)
    peak=R.uniform(.84,1.6);end=R.uniform(-1.83,-.4) if j>=4 else 1.73
    def p(t,offset=0,dy=0):
        s=t*k
        return (.59+s*cos(a)-offset*sin(a),7.01+sin(t*pi)*peak+end*t+dy,s*sin(a)+offset*cos(a))
    for i in range(13):
        t=i/13
        w=sin((t+.03)*pi)*.387
        for sign in (-1,1):
            m=R.choice(['leaf','palm','leaf','young'] if j<9 else ['leaf','palm','palm'])
            pts=[p(t-.02),p(t+.084),p(t+.15,w*sign*.76,-w*.75),p(t+.094,w*sign,-w*.69)]
            face(pts,m)
            face(pts[::-1],'palm' if m=='leaf' else 'leaf')
for i in range(10):
    a=R.random()*tau
    rotube(.59+.22*cos(a),6.53+R.random()*.42,.23*sin(a),[(.04,0),(.13,.25),(.08,.38)],'bark',5)
save()
model('Finial')
for i in range(3):
    r=.18-i*.042
    rotube(0,.318*i,0,[(r*.11,0),(r,.115),(r,.202),(r*.11,.325)],'gold',10)
rotube(0,0,0,[(.028,0),(.03,.966),(.001,1.28)],'gold',8)
save()
out=Path(__file__).resolve().parents[1]/'dist'/'assets'/'kasbah.glb'
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_yup=True,export_animations=False,export_texcoords=False,export_normals=True)
