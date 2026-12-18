"""Original side-by-side sporting shotgun. Run blender -b -t 2 -P art/duplet.py."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from arsenal import (
    Part, carve, plate, box, tube, lathe, cyl, ell, stamp, pin, rear,
    blue, steel, dark, black, brass, chrome, rubber, nickel, edge,
    X, Y, Z, assets, export_kit
)

# Millimetres in the same local frame as the wrist and trigger finger.
# The two chambers are hollow so light can catch the rims during a reload.
def receiver(detail):
    wood=('854326',8 if detail else 0)
    metal=('817767',1)
    n=28 if detail else 10
    carve(wood,[(-35,36,28,34),(-20,38,29,37),(0,34,26,33),
        (27,17,25,35),(60,-10,29,46),(83,-20,30,53),(113,-6,33,55),
        (131,3,35,60),(171,-4,37,62),(280,-37,38,77),(296,-44,37,78)],n)
    carve(rubber,[(287,-41,38,79),(302,-44,39,80),(313,-45,37,78)],n)
    carve(metal,[(289,-41,39,80),(292,-42,39,80)],n)
    plate(metal,[(-183,27),(-174,34),(-89,34),(-89,73),(-79,79),(-42,79),
                 (-15,69),(2,42),(-18,7),(-68,4),(-145,5),(-174,15)],0,62,2 if detail else 0)
    plate(blue,[(-22,13),(-35,-22),(-48,-29),(-95,-28),(-111,-15),(-120,8),
        (-115,8),(-106,-11),(-92,-23),(-49,-23),(-41,-18),(-30,15)],0,17,1)
    for z in [-55,-82]:
        plate(brass,[(z+9,7),(z+5,-8),(z-3,-16),(z+9,-12),(z+15,7)],0,9,.65)
    if not detail:return
    for s in [-1,1]:
        panel=[(-164,22),(-78,29),(-78,57),(-52,66),(-27,59),(-16,39),(-35,16),(-100,11)]
        plate(blue,panel,s*31,2,1)
        for z,y in [(-155,24),(-90,21),(-35,39),(-69,57)]:
            pin((s*32,y,z),4.5,X*s)
        for z in [-120,-108,-96,-84,-72]:
            box(brass,(s*32.1,21,z),(.9,1,6),0,(.68,0,0))
        for k in range(12):
            box(('5e2818',8),(s*(26+.17*k),21-k*3.6,21+k*4.1),(1.5,17,1.5),.25,(.68,0,0))
        cyl(steel,(s*15,48,-82),(s*15,48,-90),9,14,.6)
        cyl(blue,(s*15,48,-86),(s*15,48,-91),3,10)
    stamp(4,(-32.3,42,-53),32,6)
    box(dark,(0,71,-31),(21,10,78),2,(.156,0,0))
    pin((0,68,1),3,Y)
    box(steel,(0,79,-60),(41,3,44),1)
    for s in [-1,1]:
        box(brass,(s*18,80.7,-59),(1,1,35))
        for k in range(7):
            box(dark,(s*14,81,-42-k*5),(4,.6,1),0,(0,s*.63,0))
    rear(-76,81,88,steel)

def lever():
    cyl(nickel,(0,76,-51),(0,83,-51),9,24,.8)
    plate(steel,[(-53,78),(-41,84),(-14,81),(1,76),(-3,72),(-19,76)],0,12,1)
    ell(blue,(0,78,-7),(11,4,15),22,9, (.18,0,0))
    for k in range(7):
        box(edge,(0,80.7+k*.45,1-2.8*k),(14,.8,1),.3)
    pin((0,83,-51),4,Y)

def barrels(detail):
    n=40 if detail else 12
    for s in [-1,1]:
        x=16*s
        lathe(blue,58,[(-710,12),(-707,13.2),(-299,14.1),(-224,15.8),
              (-111,16),(-110,16.9),(-93,16.9),(-91,15.7),(-91,11.8),
              (-94,11.6),(-185,11.6),(-191,10),(-710,10)],n,x)
        tube(black,-693,-184,58,11.7,16,0,x)
        if detail:
            lathe(nickel,58,[(-93,16.8),(-91,16),(-90.8,11.9),(-92,11.7)],n,x)
            lathe(steel,58,[(-711,10),(-711,12.3),(-709,13.35),(-698,13.35),
                (-697,12.7),(-698,10)],n,x)
            lathe(steel,58,[(-222,15.9),(-219,16.5),(-217,16.5),(-215,16)],n,x)
    box(blue,(0,60,-404),(18,24,603),1.5)
    box(steel,(0,76,-402),(13,4,614),.7)
    ell(brass,(0,85,-696),(3.4,3.6,3.6),16,10)
    box(blue,(0,81,-696),(10,7,19),1)
    box(steel,(0,37,-150),(44,12,77),2)
    carve(('8b4829',8 if detail else 0),[(-476,38,11,13),(-454,34,26,23),
        (-405,29,35,26),(-282,28,37,29),(-225,28,37,28),(-189,31,30,21)],n)
    if not detail:return
    for i in range(29):box(dark,(0,73,-111-i*20),(10,6,9),.8)
    for i in range(121):box(blue,(0,78,-99-i*5),(10,.8,1.7),.25)
    for s in [-1,1]:
        for i in range(20):
            box(('582415',8),(s*36,27,-255-i*6.1),(1.1,22,1.8),.3,(.39,0,0))
        box(brass,(s*35,34,-233),(2,5,12),.3)
    box(steel,(0,1,-352),(21,8,83),2)
    box(dark,(0,-3,-360),(13,4,55),1)
    stamp(11,(-31.8,57,-163),36,6)

for name,draw in [('Gun10',lambda:receiver(True)),('Breech10',lambda:barrels(True)),
                  ('Latch10',lever),('Field10',lambda:receiver(False)),
                  ('Feed10',lambda:barrels(False)),
                  ('Distant10',lambda:(receiver(False),barrels(False)))]:
    part=Part(name)
    draw()
    part.finish()
export_kit(assets/'duplet.glb')
