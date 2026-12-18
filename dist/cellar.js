// A continuous below-grade service route. The stair openings have actual
// edges on the slab, so actors, drones, falling props and shots share it.
export function addCellar(m,solid,panel,partition,storey){
  const y=-3.6,step=.36
  m.minY=y
  const runs=[[-21.6,-5.04,1],[21.6,4.68,-1]]
  const holes=[]
  m.blocks=m.blocks.filter(b=>{
    if(b.kind==='floor'&&b.h===0)return false
    if(b.low!==0||!['desk','crate'].includes(b.kind))return true
    return !runs.some(([x,z])=>Math.abs(b.x-x)<1.41+b.w/2&&Math.abs(b.z-z)<4.22+b.d/2)
  })
  for(const [x,z,dir] of runs){
    holes.push([x,z,2.34,7.2])
    m.stairs.push({x,z,y,w:2.28,d:7.2,dir,high:0})
    for(let n=0;n<20;n++){
      solid('step',x,z+dir*step*(n-9.5),2.28,step,y,n===19?0:y+(n+1)*.18)
    }
  }
  holes.push([-6.3,6,3.72,4.08,'floor'],[5.93,-6,3.54,3.84,'floor'],
    [-6,-6,2.91,2.66,'floor'],[6.3,6.4,2.73,2.86,'floor'],
    [-3.16,.18,2.48,2.36,'floor'],[1.24,7.41,2.52,2.51,'floor'],
    [-14.24,8.18,2.04,2.21,'hatch'],[14.61,-7.74,2.06,2.14,'hatch'],
    [.1,-8.14,2.95,2.37,'floor'],[19.96,-7.42,2.53,2.48,'floor'],
    [13.34,7.48,2.62,2.43,'floor'])
  storey(0,holes,-m.width/2,m.width/2,-m.depth/2,m.depth/2)
  solid('floor',0,0,48.24,21.84,y-.24,y)
  const across=(z,l,r,...slots)=>partition('z',l,r,z,y,slots)
  const along=(x,l,r,...slots)=>partition('x',l,r,x,y,slots)
  const door=x=>[x,2.08,'door'],wood=(x,w=3.72)=>[x,w,'wall']
  for(const s of [-1,1]){
    across(10.8*s,-24.12,24.12)
    along(24*s,-10.68,10.68)
  }
  // The west stair enters beside an undercroft. The east one climbs
  // behind the pumps. Backtracking through the main hall is optional.
  along(-16,-10.68,10.68,door(-8.35),wood(-4.36),door(-.34),door(6.61))
  across(2.12,-23.88,-16.12,door(-18.12))
  along(16,-10.68,10.68,door(-6.65),door(1.27),wood(5.04,3.5),door(8.65))
  across(-2.81,16.12,23.88,door(21.93))
  across(-2.47,-15.88,15.88,door(-11.97),wood(-7.89,4.32),door(-1.83),wood(4.7,4.64),door(12.52))
  along(-4.1,-10.68,-2.59,wood(-8.24,3.3),door(-4.37))
  along(2.63,-10.68,-2.59,door(-8.78),wood(-5.12,3.51))
  across(2.15,-15.88,-.76,door(-13.65),wood(-8.72,4.92),door(-3.24))
  along(-.64,2.03,4.18)
  across(4.06,-.52,15.88,door(2.19),wood(7.32,4.8),door(13.69))
  along(10.88,4.18,10.68,door(7.45))
  along(-.64,4.18,10.68,door(6.32),wood(9.08,2.55))
  // Offset baffle breaks the line of sight between opposite landings.
  along(4.23,-2.35,.38)
  across(.5,3.22,5.07)
  const room=(name,x,z,w,d)=>m.rooms.push({name,x,z,y,w,d,sector:'cellar'})
  room('Западный спуск',-20,-4.34,8,12.92)
  room('Погреб',-20,6.46,8,8.68)
  room('Винотека',-10.05,-6.635,11.9,8.33)
  room('Холодильная',-.735,-6.635,6.73,8.33)
  room('Котельный зал',9.315,-6.635,13.37,8.33)
  room('Насосная',20,-6.805,8,7.99)
  room('Восточный спуск',20,3.995,8,13.61)
  room('Тоннель',-8.32,-.16,15.36,4.62)
  room('Развязка',7.68,.795,16.64,6.53)
  room('Ремзона',-8.32,6.475,15.36,8.65)
  room('Резерв',5.12,7.43,11.52,6.74)
  room('Электрощитовая',13.44,7.43,5.12,6.74)
  const put=(k,x,z,w,d,h,mat='wood')=>solid(k,x,z,w,d,y,y+h,mat)
  const shelf=(x,z,w,d)=>put('wineRack',x,z,w,d,2.41)
  const keg=(x,z)=>put('barrel',x,z,.85,.85,1.16)
  const plant=(x,z,r)=>put('boiler',x,z,r,r,2.72,'metal')
  const rack=(x,z,w,d)=>put('rack',x,z,w,d,2.29,'metal')
  shelf(-23.24,6.36,.88,6.37)
  shelf(-19.98,10.11,5.48,.8)
  for(const x of [-21.51,-20.48,-19.45])keg(x,4.22)
  shelf(-10.13,-10.07,8.5,.86)
  shelf(-14.66,-5.1,.86,3.58)
  shelf(-10.41,-6.66,.92,3.34)
  keg(-8.51,-4.69);keg(-7.48,-4.41)
  rack(-1.05,-10.02,4.82,.86)
  put('supply',.22,-6.37,1.75,1.25,1.31,'metal')
  plant(12.71,-9.09,2.38);plant(9.95,-9.13,2.11)
  plant(13.89,-5.54,1.58)
  rack(19.34,-10.01,5.31,.92)
  plant(18.83,-5.03,1.52);plant(22.27,-7.3,1.85)
  put('bench',18.13,5.16,.97,3.34,.93,'metal')
  put('bench',-18.93,-4.27,.87,3.2,.96)
  put('bench',-11.21,7.54,3.91,1.17,1.02)
  rack(-7.8,10.01,10.45,.82)
  put('supply',-12.38,4.49,1.83,1.14,1.13)
  put('supply',-1.53,3.34,1.41,1.3,1.37)
  put('pillar',-7.4,.94,.76,.76,3.36,'concrete')
  put('pillar',10.42,.27,.89,.89,3.36,'concrete')
  rack(3.09,10.06,5.94,.86)
  put('supply',8.94,7.81,2,1.83,1.25)
  rack(13.34,9.98,4.05,.87)
}
