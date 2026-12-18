import {shapeCoast,landmarks,clearing,camber} from "./districts.js"
// Остров Ветров. Coordinates and all elevations are metres above the sea.
// Rendering and simulation sample the same triangulated height field.
const side=2304,half=side/2,step=4,n=side/step,N=n+1,clamp=x=>Math.max(0,Math.min(1,x))
const {sin,cos,hypot}=Math
function smooth(x){x=clamp(x);return x*x*(3-2*x)}
const towns=[
  ['Полевая',0,0,115],['Горняк',-767,-762,100],['Вышка',-402,-904,68],
  ['Северный',-56,-744,113],['Курган',422,-813,92],['Завод',774,-654,119],
  ['Причал',-938,-331,81],['Сосновка',-486,-337,104],['Депо',54,-391,92],
  ['Боровое',481,-384,95],['Лагерь',923,-111,76],
  ['Рудник',-817,142,107],['Заречье',-391,101,83],['Маяк',535,63,93],
  ['База',-914,565,92],['Виноград',-508,492,113],['Долина',-81,429,93],
  ['Красный Яр',313,486,121],['Рыбацкий',790,432,108],
  ['Пригорье',-666,856,80],['Песчаный',-191,899,86],['Аэродром',257,844,101],
  ['Восточный',710,753,86]
].map(([name,x,z,r],i)=>({name,x,z,r,id:i}))
const links=[[1,2,3,4,5,10,18,22,21,20,19,14,11,6,1],[6,7,8,9,10],[11,12,0,13,10],[14,15,16,17,18],[1,7,12,15,19],[3,8,0,16,20],[4,9,13,17,21],[9,5],[0,17]]
const roads=links.map(ids=>ids.map(id=>[towns[id].x,towns[id].z]))
function inland(x,z){
  return 36+10*sin(x*.0069+z*.0047)+12*cos(z*.006-x*.0021)+8*sin(z*.014+x*.012)
     +4*cos(x*.021-z*.018)+2.12*sin(x*.037+z*.019)+1.08*cos(x*.058-z*.023)
}
for(const t of towns){t.y=({2:11,6:8,10:10,14:6,19:11,20:12,22:12})[t.id]??inland(t.x,t.z);t.biome=([14,21].includes(t.id)?'military':[0,3,17].includes(t.id)?'city':[1,5,6,8,11].includes(t.id)?'industrial':[2,4,15,16,19,20].includes(t.id)?'farm':'village')}
const data=new Float32Array(N*N)
for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const x=i*step-half,z=j*step-half,a=Math.atan2(z,x)
  const coast=1094+19*sin(a*7)+17*sin(a*11+1.6)+12*cos(a*17)+8*sin(a*29)+5*cos(a*44)
  const dist=Math.min(coast,1139)-Math.pow(x*x*x*x+z*z*z*z,.25)
  let y=inland(x,z)
  for(const t of towns){
    const dx=x-t.x,dz=z-t.z
    if(Math.abs(dx)>t.r+134||Math.abs(dz)>t.r+134)continue
    const f=smooth((hypot(dx,dz)-t.r)/134)
    y=t.y+(y-t.y)*f
  }
  y=dist<0?Math.max(-18,dist*.192):Math.min(y,dist*.16+.00052*dist*dist)
  data[j*N+i]=shapeCoast(x,z,y,towns)
}
function ground(x,z){
  const u=(x+half)/step,v=(z+half)/step
  if(u<0||u>=n||v<0||v>=n)return -18
  const i=u|0,j=v|0,k=j*N+i,a=u-i,b=v-j
  return a+b<1?data[k]*(1-a-b)+data[k+1]*a+data[k+N]*b:
    data[k+N+1]*(a+b-1)+data[k+N]*(1-a)+data[k+1]*(1-b)
}
const blocks=[],lootSpots=[],carSpawns=[]
export const island={
  br:true,title:'Остров Ветров',width:side,depth:side,ground,seaLevel:0,
  blocks,towns,roads,lootSpots,carSpawns,archways:[],spawn:[],defend:[],site:null
}

// Roads leave each town on a straight avenue, then bend to meet the
// next settlement. Intermediate points are shared by pavement and minimap.
function junction(t,next){
  const k=t.r*1.024,a=next.x-t.x,b=next.z-t.z
  return Math.abs(a)>Math.abs(b)?[t.x+Math.sign(a)*k,t.z]:[t.x,t.z+Math.sign(b)*k]
}
let seed=146236
function random(){return (seed=seed*16807%2147483647)/2147483647}
const segments=[]
for(let j=0;j<roads.length;j++){
  const path=roads[j],ids=links[j]
  path.length=0
  for(let i=0;i<ids.length;i++){
    const a=towns[ids[i]],b=towns[ids[i+1]]
    path.push([a.x,a.z])
    if(!b)continue
    const u=junction(a,b),v=junction(b,a)
    path.push(u)
    if(a.id===0&&b.id===16){random();path.push([-76,186],[-76,286])}
    else if(hypot(v[0]-u[0],v[1]-u[1])>139){
      const offset=(random()-.5)*.352
      path.push([(u[0]+v[0])*.5+(v[1]-u[1])*offset,(u[1]+v[1])*.5-(v[0]-u[0])*offset])
    }
    path.push(v)
  }
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1],dx=path[i][0]-x,dz=path[i][1]-z
    segments.push({x,z,dx,dz,d2:dx*dx+dz*dz})
  }
}
function nearRoad(x,z,r){
  for(const s of segments){
    if(Math.abs(x-s.x)>Math.abs(s.dx)+r||Math.abs(z-s.z)>Math.abs(s.dz)+r)continue
    const X=x-s.x,Z=z-s.z,t=clamp((X*s.dx+Z*s.dz)/s.d2)
    if((X-t*s.dx)**2+(Z-t*s.dz)**2<r*r)return true
  }
  return false
}
camber(data,N,step,half,island)
island.nearRoad=nearRoad
island.buildings=[]
island.fields=[]
function block(kind,x,z,w,d,low,h,mat='concrete',extra){
  const b={kind,x,z,w,d,low,h,mat,...extra}
  blocks.push(b)
  return b
}
function lot(t,x,z,w,d,type){
  const y=ground(x,z),front=z<t.z?1:-1
  const hanger=type==='hangar',barn=type==='barn',rural=barn||type==='cottage'
  const color=random(),id=island.buildings.length
  const levels=type==='flats'?(color<.205?5:color<.44?4:color<.83?3:2):type==='barracks'?2:1
  const h=rural?3.1:hanger?5.8:type==='flats'?levels*3.1+.2:type==='barracks'?5.98:3.58
  const port=!hanger&&!barn&&color<.783
  const shop=(type==='works'||type==='flats')&&t.biome==='city'&&Math.abs(z-t.z)<30
  const entry=hanger||barn?4.75:2.08,l=hanger?4.23:barn?2.89:2.46
  const building={x,z,w,d,y,h,type,color,front,id,town:t.id,levels,port,shop}
  island.buildings.push(building)
  const thick=hanger?.17:.338,material=hanger?'metal':barn?'wood':'concrete'
  const a=hanger?'sheet':'wall'
  const wall=(px,pz,W,D,bottom=0,top=h,kind=a)=>block(kind,px,pz,W,D,y+bottom,y+top,material,{building:id})
  const dx=w*.5, dz=d*.5
  for(const side of [-1,1]){
    const X=x+side*(dx-thick*.5)
    if(port){
      // Open sight line in both walls, with a waist-height sill.
      for(const sign of [-1,1])wall(X,z+sign*(d+2.1)*.25,thick,(d-2.1)*.5,-.31)
      wall(X,z,thick,2.1,-.31,.87)
      wall(X,z,thick,2.1,2.49,h,'lintel')
    }else wall(X,z,thick,d,-.31)
    const zFace=z+side*(dz-thick*.5)
    const width=dx-entry*.5-thick
    for(const hand of [-1,1])wall(x+hand*(entry+width)*.5,zFace,width,thick,-.31)
    wall(x,zFace,entry,thick,l,h,'lintel')
  }
  wall(x,z,w,d,hanger?5.37:rural?2.94:3.027,h,'roof')
  const spots=[[dx*.6*front,-dz*.399],[-dx*.57*front,dz*.461],
               [-dx*.63*front,-dz*.574],[dx*.66*front,dz*.572]]
  const amount=({military:4,city:3,industrial:3,farm:2,village:2})[t.biome]
  for(let i=0;i<amount;i++)lootSpots.push({x:x+spots[i][0],z:z+spots[i][1],biome:t.biome,town:t.id})
  if(dx>6.1||hanger)block('crate',x+dx*.61,z,1.52,1.52,y,y+1.22,'wood')
  // Gaps remain on both sides of each outbuilding.
  if(random()<.49&&Math.abs(z-t.z)>17){
    const zz=z+front*(dz+1.79),length=w*.389
    for(const s of [-1,1])block('fence',x+s*(w-length)*.5,zz,length,.184,y-.14,y+1.1,rural?'wood':'concrete')
  }
}
for(const t of towns){
  const {x,z,biome}=t,military=biome==='military',factory=biome==='industrial'
  const big=biome==='city'||military
  for(const s of [-1,1])carSpawns.push({x:x+s*8.46,z:z-s*4.68,yaw:s>0?0:Math.PI})
  for(const sideX of [-1,1])for(const sideZ of [-1,1]){
    const count=big?3:2
    for(let i=0;i<count;i++)for(let j=0;j<2;j++){
      const u=19+i*23.4,v=20+j*28.5
      const px=x+sideX*(u+random()*1.64),pz=z+sideZ*(v+random()*1.69)
      const r=random(),type=military?(i===1?'hangar':'barracks'):
        factory?(j===0?'hangar':'works'):biome==='city'?(r<.6?'flats':'works'):
        biome==='farm'&&i===0&&j===0?'barn':'cottage'
      const w=type==='hangar'?18.6:type==='cottage'?8.41+r*3.32:14.66
      const d=type==='hangar'?17.35:type==='cottage'?7.83:11.92
      if(hypot(Math.abs(px-x)+w*.5,Math.abs(pz-z)+d*.5)>t.r-1.6)continue
      if(!big&&i+j>0&&random()<(biome==='farm'?.47:.254))continue
      const y=ground(px,pz)
      if(Math.abs(y-ground(px-w/2,pz-d/2))>.15||Math.abs(y-ground(px+w/2,pz+d/2))>.15)continue
      // Stagger yards without narrowing the road or occluding a neighbour.
      const bias=sin(t.id*49.2+sideX*33+sideZ*14.37+i*2.361+j*.961)
      const depth=cos(t.id*15.3+sideX*64.14+sideZ*31.25+i+2.327*j)
      const shiftX=military||factory?0:(big?1.7:3.14)*bias
      const shiftZ=j||(!military&&!factory)?(big?2.19:3.64)*depth:0
      lot(t,px+sideX*(i?shiftX:Math.abs(shiftX)),pz+sideZ*(j?shiftZ:Math.abs(shiftZ)),w,d,type)
    }
    const px=x+sideX*(15+random()*12),pz=z+sideZ*8.5,y=ground(px,pz)
    block('crate',px,pz,2.1,1.93,y,y+1.27,military||factory?'metal':'wood')
    lootSpots.push({x:px+sideX*2.39,z:pz,biome,town:t.id})
    if(military||factory){
      block('container',x+sideX*31.49,z+sideZ*36,9.3,2.51,t.y,t.y+2.56,'metal')
      lootSpots.push({x:x+sideX*25,z:z+sideZ*36,biome,town:t.id})
    }
  }
  if(military||factory||biome==='city'){
    const px=x+8.94,pz=z+36.31
    block(military?'radar':factory?'chimney':'tower',px,pz,3.98,3.98,t.y,t.y+(factory?37:17))
  }
}
landmarks(island,block)
function nearTown(x,z,r){
  if(clearing(x,z,r,towns))return true
  return towns.some(t=>(t.x-x)**2+(t.z-z)**2<(t.r+r)**2)
}
for(let j=0;j<151;j++){
  const x=random()*1920-960,z=random()*1920-960
  if(nearTown(x,z,87)||ground(x,z)<13)continue
  if(island.fields.some(t=>Math.abs(t.x-x)<155&&Math.abs(t.z-z)<101))continue
  island.fields.push({x,z,w:74+random()*118,d:55+random()*73,seed:random()})
}
// Jittered forest cells keep individual trunks far enough apart for the
// player. The open fields and roadside clearances also make usable car routes.
function grove(x,z){
  return sin(x*.017+z*.007)+cos(z*.018-x*.003)+.68*sin(x*.041+z*.027)+.31*cos(x*.086-z*.041)
}
island.grove=grove
for(let j=-106;j<106;j++)for(let i=-106;i<106;i++){
  const x=(i+.13+random()*.74)*10.68,z=(j+.13+random()*.74)*10.68
  const y=ground(x,z),d=grove(x,z),r=random()
  if(y<1.46||nearTown(x,z,-.05)||nearRoad(x,z,6.99))continue
  if(island.fields.some(t=>Math.abs(t.x-x)<t.w*.5+2&&Math.abs(t.z-z)<t.d*.5+2))continue
  if(r<.012){
    const width=1.28+random()*3.79
    block('rock',x,z,width,width*.791,y-1.25,y+width*.529)
  }else if(r<.032+smooth((d-.05)/1.87)*.818){
    const pine=d>1.077||random()<.319,scale=.65+random()*.722
    const width=(pine?.592:.712)*scale
    block('tree',x,z,width,width,y-.616,y+(pine?12.96:8.61)*scale,'wood',{pine,scale})
  }
}
// The avenue on the high bluff forks above the reservoir. A windbreak
// identifies the end of the straight and covers the exposed bank.
for(const [x,z,pine,scale] of [[-19,151,1,1.15],[-13,145,0,1.23],[-8,156,1,.89],[-6,140,1,1.04],[-3,150,0,1.02],[1,154,1,1.32],[6,147,1,.87],[8,136,0,1.07],[11,153,1,1.13],[15,143,1,1.29],[21,149,0,1.2]]){
  const y=ground(x,z),w=(pine?.592:.712)*scale
  block('tree',x,z,w,w,y-.616,y+(pine?12.96:8.61)*scale,'wood',{pine:!!pine,scale})
}
