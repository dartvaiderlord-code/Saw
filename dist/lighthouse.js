// Маяк — shore laboratory, old signal tower and ship maintenance dock.
// The tower marks the short west stair. The north flight changes direction
// behind a bulkhead and the east route links the two ends of the atrium.
const H=3.6
const objectives=[
  ['Док',-16,10.6,0],['Машинный зал',-13.25,-5,0],
  ['Гидролаборатория',8.55,-10.65,0],['Компрессорная',7.9,6.65,0],
  ['Лазарет',-15,11.4,H],['Каюта',-5.8,-11.2,H],
  ['Метеоцентр',8.8,-9.6,H],['Кают-компания',-2.7,10.5,H],
  ['Оптический цех',-13.62,-5.75,2*H],['Архив',-5.75,-10.7,2*H],
  ['Радиорубка',8.75,-11.6,2*H],['Штурманская',9,6.55,2*H]
]
export const lighthouseSites=objectives.map(([name])=>name)
const strips=[[-23,-10,-9,16],[-10,4,-16,16],[4,13,-16,11],[13,23,-6,11]]
// Include the seam between neighbouring wings, but keep the inset at
// each external corner (used to restrict the preparation phase).
function inside(x,z,r=0){
  return x>=-23+r&&x<=23-r&&z>=-16+r&&z<=16-r&&
    !(x< -10+r&&z< -9+r)&&!(x>13-r&&z< -6+r)&&!(x>4-r&&z>11-r)
}

export function buildLighthouse(m,solid,partition,storey){
  const footprint=strips.map(([l,r,n,s])=>[(l+r)/2,(s+n)/2,r-l,s-n])
  const spawnZones=[
    {name:'Причал',yaw:-.25,spawn:[[-15,32,0],[-17.63,34,0],[-12.68,34,0],[-19.5,31.8,0],[-10.88,32,0]]},
    {name:'Волнолом',yaw:3.14,spawn:[[3,-33,0],[.5,-34,0],[5.5,-34,0],[-2,-33,0],[8,-33,0]]},
    {name:'Стапель',yaw:Math.PI/2,spawn:[[37,1,0],[39,-1.5,0],[39,3.5,0],[37,-4,0],[37,6,0]]}
  ]
  const well={x:-.72,z:1,y:2*H,w:6.1,d:5.9}
  Object.assign(m,{title:'Маяк',width:86,depth:76,minY:0,inside,footprint,footprints:[footprint,footprint,footprint,footprint],
    openings:[well],wings:[],spawnZones,spawn:spawnZones[0].spawn,roofExit:{x:1.75,z:15.5}})
  // Three opposed pairs of switchback stairs. Step centres align with
  // the 36 cm navigation raster. West has a longer gallery at its foot.
  solid('floor',0,0,m.width,m.depth,-.24,0)
  const floors=[
    [[-15.72,10.6,3.8,3.24,'floor'],[-13.25,-5,3.7,3.6,'floor'],[-5.8,-11.2,3.8,3.85,'floor'],
     [8.6,-10,3.9,4.7,'floor'],[7.9,6.65,4.3,3.9,'floor'],[-2.7,10.5,4.2,3.8,'floor'],
     [17,7.8,2,2,'hatch'],[-5.46,2.12,2.1,2.1,'hatch'],[9.9,-2.36,2,2,'hatch']],
    [[-15,12.25,3.85,3.41,'floor'],[-13.3,-5.95,3.49,3.31,'floor'],[-5.8,-11.2,3.85,3.9,'floor'],
     [8.8,-10.75,3.76,3.65,'floor'],[9,6.55,3.87,3.9,'floor'],[-2.7,10.06,3.9,3.62,'floor'],
     [20,7.9,2,2,'hatch'],[7.2,-1.7,2,2,'hatch'],[-20.14,-5.12,2,2,'hatch'],
     [well.x,well.z,well.w,well.d]],
    [[-20.4,10.1,2.04,2.04,'hatch'],[-6.9,-3.69,2.04,2.04,'hatch'],
     [1.32,12.2,2.04,2.04,'hatch'],[7.65,-2.62,2.04,2.04,'hatch'],[19.8,-3.3,2.04,2.04,'hatch']]
  ]
  const runs=[[[-20.16,0,1],[0,-10.08,1],[20.16,2.52,-1]],
    [[-16.56,0,-1],[2.52,-10.08,-1],[16.56,2.52,1]]]
  for(const [i,holes] of floors.entries()){
    const top=H*(i+1)
    for(const [x,z,dir] of runs[i]||[]){
      const w=2.34,y=H*i
      holes.push([x,z,w+.06,7.2])
      m.stairs.push({x,z,dir,w,y,high:top,d:7.2})
      for(let j=1;j<=20;j++)solid('step',x,z+dir*(j-10.5)*.36,w,.36,y,j===20?top:y+.18*j)
    }
    for(const [l,r,n,s] of strips){
      storey(top,holes.filter(([x])=>x>=l&&x<r),l===-23?l-.12:l,r===23?r+.12:r,n-.12,s+.12)
    }
  }
  solid('beacon',-16,0,6,6,m.roof,14,'concrete')
  solid('hvac',9,7,3.12,1.92,m.roof,m.roof+1.71,'metal')
  solid('hvac',7,-11,1.98,4.23,m.roof,m.roof+1.26,'metal')
  solid('aerial',18,6,1.03,1.03,m.roof,m.roof+7.48,'metal')
  // No hatch drops straight onto a plant. Each exit has enough spare
  // deck to its east for a breacher to set a charge and step away.
  const door=(x,w=2.18)=>[x,w,'door'],board=(x,w=3.22)=>[x,w,'wall']
  const span=(x,w=3.15)=>[x,w,'span'],window=x=>[x,2.41,'window']
  for(let i=0;i<3;i++){
    const y=i*H
    const across=(z,l,r,...slots)=>partition('z',l,r,z,y,slots)
    const along=(x,n,s,...slots)=>partition('x',n,s,x,y,slots)
    const room=(name,l,r,n,s)=>m.rooms.push({x:(l+r)/2,z:(n+s)/2,y,w:r-l,d:s-n,name,sector:'main'})
    const put=(kind,x,z,w,d,h,mat='wood')=>solid(kind,x,z,w,d,y,y+h,mat)
    // The oak shutters give attack nine upper entries. The ground
    // service doors are staggered so none points directly at an objective.
    across(-9,-23.12,-10.12,...(i?[window(-19)]:[door(-18,2.54)]))
    along(-10,-15.88,-8.88)
    across(-16,-10.12,13.12,...(i?[window(-3.25),window(10.47)]:[door(1.7)]))
    along(13,-15.88,-5.88)
    across(-6,13.12,23.12,...(i?[window(15.85)]:[door(20)]))
    along(23,-5.88,10.88,...(i?[window(8.7)]:[door(8.3,2.52)]))
    across(11,4.12,23.12,...(i?[window(10.47)]:[door(14.55)]))
    along(4,10.88,15.88)
    across(16,-23.12,4.12,...(i?[window(-18.85),window(-3.7)]:[door(-20.4,2.8),door(.7)]))
    along(-23,-8.88,15.88,...(i?[window(-5.65)]:[door(3.92)]))
    if(i===0){
      // A compressor in a dogleg separates the engine room from the
      // dock. Its soft south wall provides a second lane to the lab.
      along(-10,-8.88,15.88,door(-2.87),board(.8),span(4.62),board(8.7,3.65),door(13.45))
      along(-16,-8.88,1.12,door(-5.5),board(-1.59,3.45))
      across(1.24,-22.88,-21.45)
      across(1.24,-18.88,-10.12,door(-17.31),board(-13.35,4.22))
      across(6.78,-22.88,-10.12,span(-19.1,3.42),board(-15.27),door(-12.2))
      room('Западная лестница',-23,-16,-9,6.78)
      room('Машинный зал',-16,-10,-9,1.24)
      room('Помповая',-16,-10,1.24,6.78)
      room('Док',-23,-10,6.78,16)
      along(-3.21,-15.88,-5.38,door(-13.37),board(-8.66,4.22))
      along(4.27,-15.88,-5.38,board(-13.25,3.41),door(-7.93))
      across(-5.26,-9.88,12.88,door(-7.87),board(-4.84,2.93),span(.34,3.45),board(7.18),door(11.02))
      room('Склад проб',-10,-3.21,-16,-5.26)
      room('Шлюз',-3.21,4.27,-16,-5.26)
      room('Гидролаборатория',4.27,13,-16,-5.26)
      along(13,-5.88,10.88,door(-3.6),span(1.56,3.4),board(5.83),door(8.91))
      across(3.27,3.63,12.88,door(5.4),board(9.71,4.41))
      along(3.51,3.15,10.88,door(8.21))
      room('Компрессорная',3.51,13,3.27,11)
      room('Эллинг',13,23,-6,11)
      across(6.29,-9.88,3.39,door(-7.47),board(-3.86),span(.77,3.04))
      along(-5.1,6.41,15.88,door(8.32),board(12.61,4))
      room('Водолазная',-10,-5.1,6.29,16)
      room('Проходная',-5.1,4,6.29,16)
      // A staggered chicane blocks a sightline between opposite doors.
      along(-3.2,-5.14,-1.12);across(-1,-6,-3.08)
      across(1.58,-2,2.54,board(.23,3.8))
      along(6.13,-2.28,3.15,board(.37))
      room('Грузовой узел',-10,3.51,-5.26,6.29)
      room('Фильтры',3.51,13,-5.26,3.27)
      put('tank',-12,-7.42,2.1,2.1,3.12,'metal')
      put('tank',-14.43,-1.32,1.92,1.92,2.89,'metal')
      put('tank',9.7,.35,2.54,2.54,3.15,'metal')
      put('tank',11.24,4.86,2.17,2.17,2.92,'metal')
      put('supply',-12.31,4.05,2.67,1.05,1.33,'metal')
      put('crate',-18.64,13.2,2.3,1.81,2.05)
      put('supply',-16.66,8.52,2.12,1.1,1.23,'metal')
      put('crate',-12.79,11.45,1.5,1.47,1.66)
      put('rack',-8.8,-12,.89,4.7,2.42)
      put('crate',-5.8,-9.42,1.82,1.44,1.33)
      put('desk',6.55,-12.58,2.42,1.2,1.08,'metal')
      put('server',11.82,-10.11,.88,2.18,2.17,'metal')
      put('supply',8.64,-7.18,2.3,.97,1.12,'metal')
      put('crate',15.78,-1.98,1.9,2.1,1.4)
      put('server',15.49,4.83,1.15,2.78,2.16,'metal')
      put('supply',18.57,8.52,1.25,2.19,1.8,'metal')
      put('cabinet',6.34,9.71,2.44,.78,1.93,'metal')
      put('desk',-1.6,12.83,3.16,1.07,1.09,'metal')
      put('rack',-7.7,12.72,2.78,.76,2.22)
      put('crate',-7.77,1.45,1.75,1.75,1.48)
      put('supply',1.8,-2.3,3,.94,1.14,'metal')
      put('pillar',-4.9,4.48,.94,.94,3.36,'concrete')
    }else if(i===1){
      residence({along,across,door,board,span,room,put})
    }else{
      signalDeck({along,across,door,board,span,room,put,well})
    }
  }
  // These labels sit beside the objective pins and the two-storey void.
  m.rooms.find(r=>r.name==='Оптический цех').labelZ=-5.4
  m.rooms.find(r=>r.name==='Балкон').labelZ=5.55
  harbour(m,solid)
  // Blind spots remain in the objective rooms. Cameras cover crossings,
  // flanking routes and the void, with their bases attached to solid slabs.
  m.cameras=[
    ['Помповая',-16.04,2.94,1.96,-11,1.1,5.12],
    ['Грузовой узел',-8.72,2.94,5.57,-1,1.1,1.78],
    ['Проходная',2.62,2.94,14.61,.12,1.1,7.88],
    ['Шлюз',-2.37,2.94,-14.91,-.7,1.1,-13.47],
    ['Эллинг',22.16,2.94,9.91,14.7,1,7.63],
    ['Западная лестница',-21.87,6.54,4.62,-20.16,4.62,-2.14],
    ['Северная лестница',-1.6,6.54,-5.17,0,3.71,-8.13],
    ['Восточная лестница',21.81,6.54,-2.84,20.16,3.22,2.74],
    ['Атриум',-8.55,6.54,-3.38,-.4,4.6,-2.57],
    ['Балкон',.2,10.14,-3.93,-.62,4.65,2.67],
    ['Башня',-21.71,10.14,-2.74,-15.58,8.2,-1.34],
    ['Зал карт',-22,10.14,14.6,-11.71,8.2,10.99],
    ['Сигнальная',14.92,10.14,9.66,20,8.42,6.82],
    ['Книжная галерея',3.3,10.14,5.87,-3,8.8,4.8],
    ['Причал',-21.84,4.01,16.58,-17,.8,23,'south'],
    ['Волнолом',-1.71,4.01,-16.58,1,.8,-21.65,'north']
  ]
  m.reconStops=[{x:-1,z:4.15,y:0},{x:-4.89,z:3.64,y:H},{x:3.73,z:2.5,y:2*H}]

  m.sites=objectives.map(([name,x,z,y])=>{
    const defend=[]
    const offsets=[[0,0],[-1.53,1.62],[1.68,-1.7],[1.56,1.42],[-1.6,-1.45],[0,2.34],[0,-2.42],[2.42,0],[-2.42,0],[1.46,0],[-1.43,0],[0,-1.63],[0,1.45]]
    for(const [u,v] of offsets){
      if(m.blocks.some(b=>b.h>y+.01&&b.low<y+1.82&&Math.abs(b.x-x-u)<b.w/2+.4&&Math.abs(b.z-z-v)<b.d/2+.4))continue
      defend.push([x+u,z+v,y])
      if(defend.length===5)break
    }
    return {name,x,z,y,r:2.1,defend}
  })
  m.site=m.sites[0]
  m.defend=m.site.defend
  return m
}

function residence({along,across,door,board,span,room,put}){
  // The split ward allows passage behind the beds. The west side of
  // the landing is screened from the open two-storey exhibition space.
  across(6.6,-22.88,-9.6,door(-20.87),board(-17.03),door(-12.72))
  along(-9.48,-9.13,15.88,door(-6.47),board(-2.31,4.2),span(3.84,3.8),door(8.8),board(12.54))
  along(-17.86,6.72,13.3,board(9.8,4.8))
  across(-.42,-15.27,-9.6,door(-13.2),board(-10.68,2))
  room('Западная лестница',-23,-15.4,-9,6.6)
  room('Аптека',-15.4,-9.48,-9,-.42)
  room('Дежурная',-15.4,-9.48,-.42,6.6)
  room('Карантин',-23,-17.86,6.6,16)
  room('Лазарет',-17.86,-9.48,6.6,16)
  along(-2.7,-15.88,-4.43,board(-12.69,4.57),door(-6.92))
  along(5.47,-15.88,-4.43,door(-13.82),board(-9.8,4.53),door(-6.06))
  across(-4.31,-9.36,12.88,door(-7.31),board(-4.23,2.7),span(1.48,4.2),board(7.78,4.1),door(11.25))
  room('Каюта',-9.48,-2.7,-16,-4.31)
  room('Северная лестница',-2.7,5.47,-16,-4.31)
  room('Метеоцентр',5.47,13,-16,-4.31)
  // Two bypasses around the mess, one narrow, one fully open.
  across(6.6,-9.36,3.1,door(-6.48),span(-.42,4.35))
  along(3.22,6.48,11,board(8.55))
  across(12.01,-9.36,-5.51,door(-7.73))
  along(-5.39,12.13,15.88)
  room('Гальюн',-9.48,-5.39,12,16)
  room('Кают-компания',-5.39,4,6.6,16)
  room('Раздача',-9.48,-5.39,6.6,12)
  along(5.58,-4.19,3.42,door(-2.06),board(1.66,3.2))
  across(3.54,5.46,12.33,board(7.25),door(10.32))
  along(12.45,-4.19,10.88,door(-1.35),board(2.62),span(7.42,3.4))
  room('Атриум',-9.48,5.58,-4.31,6.6)
  room('Фотолаборатория',5.58,12.45,-4.31,3.54)
  room('Брифинг',5.58,12.45,3.54,11)
  room('Восточная лестница',12.45,23,-6,11)
  put('cabinet',-12.72,-2.61,2.87,.9,1.87,'metal')
  put('desk',-11.05,1.9,1.17,2.44,1.12)
  put('bed',-15.67,7.88,2.33,1.77,.77)
  put('bed',-16.24,13.86,1.77,2.33,.77)
  put('cabinet',-11.15,12.26,1.16,2.33,1.66,'metal')
  put('bed',-21.42,12.56,1.83,2.24,.78)
  put('bed',-8.61,-13.93,1.65,2.26,.79)
  put('desk',-4.31,-8.68,2.07,.88,1.04)
  put('server',8.39,-13.29,1.59,1.18,2.35,'metal')
  put('desk',9.87,-6.95,3.45,1.12,1.07,'metal')
  put('rack',11.92,-11.24,.8,2.6,2.21)
  put('table',-1.42,13.27,3.4,1.47,.9)
  put('sofa',.73,9.12,1.01,3.2,1.02)
  put('kitchen',-5.86,10.51,.71,2.61,2.04,'metal')
  put('rack',9.27,.64,3.49,.89,2.16)
  put('table',7.83,9.82,3.41,1.69,.99)
  put('cabinet',14.13,2.38,.87,3.57,1.81,'metal')
  // Instruments beneath the gallery prevent a single clean shot all
  // the way from the north entrance to the south end of the mess.
  put('tank',-1.92,.17,2.41,2.41,3.1,'metal')
  put('sofa',1.67,3.52,3.27,.93,1.16)
  put('desk',-7.57,.79,1.1,3.1,1.09)
  put('supply',3.76,-.07,1.1,2.7,1.42,'metal')
}

function signalDeck({along,across,door,board,span,room,put,well}){
  for(const s of [-1,1]){
    put('balustrade',well.x+s*(well.w/2+.09),well.z,.18,well.d,1.01,'metal')
    put('balustrade',well.x,well.z+s*(well.d/2+.09),well.w+.36,.18,1.01,'metal')
  }
  along(-9.25,-8.88,15.88,door(-6.1),board(-2.17),span(3.47,3.6),door(8.57),board(12.67,4.09))
  across(-3.99,-22.88,-9.37,door(-20.49),span(-16.5,2.86),board(-12.33,3.72))
  along(-14.63,-3.87,5.29,board(-.15,4.38),door(3.67))
  across(5.41,-22.88,-14.51,door(-20.1),board(-16.7))
  across(10.11,-17.7,-9.37,board(-15.27,3.69),door(-11.34))
  room('Оптический цех',-23,-9.25,-9,-3.99)
  room('Башня',-23,-14.63,-3.99,5.41)
  room('Коридор',-14.63,-9.25,-3.99,5.41)
  room('Зал карт',-23,-9.25,5.41,16)
  along(-1.7,-15.88,-5.38,door(-13.81),board(-9.77,3.98),door(-6.67,1.74))
  along(5.46,-15.88,-5.38,door(-14.69,2),board(-10.56,4.72))
  across(-5.26,-9.13,12.88,door(-7.46),board(-4.25),span(.77,3.6),door(7.05),board(10.62))
  room('Архив',-9.25,-1.7,-16,-5.26)
  room('Радиорубка',5.46,13,-16,-5.26)
  room('Шахта связи',-1.7,5.46,-16,-5.26)
  across(7.08,-9.13,4.83,span(-6.22,3.23),board(-1.98,3.63),door(1.9))
  along(-.49,7.2,12.84,board(10,4.14))
  room('Библиотека',-9.25,-.49,7.08,16)
  room('Читальная',-.49,4,7.08,16)
  along(4.95,-5.14,10.88,span(-2.67),board(1.64,4.12),door(5.53))
  across(2.64,5.07,13.83,board(7.51,3.96),door(11.56))
  along(13.95,-5.88,10.88,door(-3.97),board(.44,4.22),door(5.08),board(8.55))
  room('Пост наблюдения',4.95,13.95,-5.26,2.64)
  room('Штурманская',4.95,13.95,2.64,11)
  room('Сигнальная',13.95,23,-6,11)
  room('Балкон',-9.25,4.95,-5.26,7.08)
  put('desk',-16.1,-8.24,3.2,.9,1.03)
  put('server',-10.83,-7.4,1.28,1.57,2.1,'metal')
  put('tank',-20.2,.53,2.42,2.42,3.24,'metal')
  put('table',-16.5,8.4,3.81,1.56,1)
  put('rack',-13.53,14.97,4.62,.92,2.08)
  put('server',-11.94,.7,1.12,2.72,2.18,'metal')
  put('rack',-8.32,-10.65,.82,4.12,2.24)
  put('rack',-3.31,-10.65,.83,4.12,2.23)
  put('desk',-5.17,-7.29,2.47,1.16,.94)
  put('desk',7.82,-13.31,2.4,1.21,.98)
  put('server',10.39,-8.29,3.13,.91,2.09,'metal')
  put('server',11.96,-12.1,.89,3.32,2.18,'metal')
  put('supply',-.04,-10,1.6,2.27,1.92,'metal')
  put('sofa',-6.49,-1.42,1,2.77,1.15)
  put('desk',-.37,5.97,2.94,.86,.98)
  put('rack',-6.59,10.54,3.56,.84,2.22)
  put('table',1.18,10.13,2,1.41,.84)
  put('desk',10.6,-1.56,3.29,1.28,1)
  put('desk',7.59,9.19,3.42,1.22,1.11)
  put('server',11.97,6.72,1.07,2.46,2.21,'metal')
  put('cabinet',6.44,3.71,1.69,.82,1.79)
  put('supply',20,-1.2,2.92,1.48,1.3,'metal')
  put('server',19.74,4.73,1.12,3.54,2.11,'metal')
}

function harbour(m,solid){
  for(const s of [-1,1]){
    solid('rail',s*42.8,0,.4,76,0,1.12)
    solid('rail',0,s*37.8,85.2,.4,0,1.12)
  }
  const put=(kind,x,z,w,d,h,mat='concrete')=>solid(kind,x,z,w,d,0,h,mat)
  const cargo=(x,z,rot=false)=>put('container',x,z,rot?2.45:6.1,rot?6.1:2.45,2.62,'metal')
  cargo(-18.85,26.5);cargo(-10.04,25.9);cargo(-23.56,22.17,true)
  cargo(-.92,-27.5);cargo(7.43,-26.91);cargo(11.92,-30,true)
  cargo(31.5,-2.87,true);cargo(31,5.38,true);cargo(27,12)
  cargo(-29.8,-13.33);cargo(-36,-9.16,true);cargo(-29,7.35,true)
  cargo(8.3,26.95);cargo(13.91,22.74,true);cargo(23.27,29.3)
  cargo(24.23,-21.96,true);cargo(-15,-29,true);cargo(-22.42,-24.86)
  // Pair the high sides of the approaches with low cover across their
  // open centre. No player spawns in the sights of a ground-level door.
  for(const [x,z,rot] of [[-18.85,26.5],[-10.04,25.9],[-.92,-27.5],[7.43,-26.91],[31,5.38,true]])
    solid('container',x,z,rot?2.45:6.1,rot?6.1:2.45,2.62,5.24,'metal')
  for(const [x,z,w,d] of [[-15,32.75,13,6],[3,-33.5,13,6],[37.5,1,6,13]]){
    solid('awning',x,z,w,d,4.1,4.3,'metal')
    for(const sx of [-1,1])for(const sz of [-1,1])
      put('pier',x+sx*(w/2-.31),z+sz*(d/2-.31),.35,.35,4.1,'metal')
  }
  put('supply',-4.7,27.41,3,1.72,2.18,'metal')
  put('supply',3.53,-24.46,3.5,1.37,2.13,'metal')
  put('supply',-15.15,22.64,3.18,1.56,2.21,'metal')
  for(const [x,z] of [[-33.12,15.34],[-36.65,15.34],[-13.86,-15.64],[16.42,-17.57],[20.1,-17.57],[34.3,24.4]])
    put('tank',x,z,3.15,3.15,3.2,'metal')
  for(const [x,z,w,d,h] of [[-14,21,4.66,.8,1.22],[-4.82,30.81,.76,4.52,1.08],[1,21,6,.86,1.1],
    [11,16.3,5,.9,1.23],[-32,-1.74,.94,6,1.03],[-7,-23.48,1,6,1.15],[4,-22.5,5,.86,1.12],
    [28,-12,.92,6,1.08],[26.8,1.3,.82,5,1.25],[20,19,4.3,.87,1.1],[-29,-21,5,.86,1.13]])
    put('barrier',x,z,w,d,h)
  for(const [x,z,w,d,h] of [[-20.86,21.58,2,2,1.73],[-5.85,24.5,1.92,1.94,1.39],[7.2,22,2.8,1.5,1.65],
    [11.78,-22.77,2.8,2.1,1.27],[-7.3,-29.3,2.1,1.91,1.83],[-21.45,-14,2.62,1.94,1.54],
    [-28.17,1.77,2.94,1.4,1.38],[28.44,-5.9,1.86,2.25,1.74],[18.8,-10.96,2.41,1.6,1.49],
    [30,17,3.1,2,1.55],[17.71,27.61,2.31,1.42,1.82],[-33,24,1.87,2.06,1.81]])
    put('crate',x,z,w,d,h,'wood')
}
