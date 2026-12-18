// The outline follows the additions to the original chalet. For each
// section, top is the walkable deck (except the pitched north roof).
export const wings=[
  {name:'Салон проката',x0:-24,x1:-10.63,z0:20,z1:29,top:7.2,edge:'south'},
  {name:'Ангар',x0:14,x1:30,z0:20,z1:26.8,top:3.6,edge:'south'},
  {name:'Снегоходы',x0:-36,x1:-25,z0:-12,z1:-2,top:3.6,edge:'west'},
  {name:'Багажная',x0:-2,x1:11,z0:-29,z1:-20,top:7.2,edge:'north',pitched:true},
  {name:'Крыльцо',x0:-4.36,x1:4.36,z0:20,z1:24.5,top:3.6,edge:'south',porch:true}
]
const main=[[0,3.25,50,33.5],[6.5,-16.75,37,6.5],[29.5,8,9,24]]
const box=w=>[(w.x0+w.x1)/2,(w.z0+w.z1)/2,w.x1-w.x0,w.z1-w.z0]
export const footprints=[0,3.6,7.2,10.8].map(y=>main.concat(wings.filter(w=>w.top>y||w.top===y&&!w.pitched).map(box)))
// Don't inset shared edges between a wing and its parent room. Each wing
// has a single connected side, so actors cross that joint at any radius.
export function inWing(x,z,margin,y){
  return wings.some(w=>w.top>y&&!w.porch&&
    x>=w.x0+margin&&x<=w.x1+(w.edge==='west'?margin:-margin)&&
    z>=w.z0+(w.edge==='south'?-margin:margin)&&z<=w.z1+(w.edge==='north'?margin:-margin))
}
export function ridge(solid,x,z,w,d,y,rise,across=false){
  for(let i=0;i<4;i++)solid(i?'ridgeBlock':'ridge',x,z,across?w:w*(1-i/4),across?d*(1-i/4):d,y+i*rise/4,y+(i+1)*rise/4,'wood')
}
export function terraces(m,solid,partition,storey,props){
  const H=3.6
  const room=(name,id,y,openAir=false)=>{
    const [x,z,w,d]=box(wings[id])
    m.rooms.push({name,x,z,w,d,y,sector:'wing',openAir})
  }
  const across=(z,a,b,y,...slots)=>partition('z',a,b,z,y,slots)
  const along=(x,a,b,y,...slots)=>partition('x',a,b,x,y,slots)
  const door=(x,w=2.42)=>[x,w,'door'],panel=(x,w=3.62)=>[x,w,'wall']
  const climb=(x,z,nx,nz,top=H,window=null)=>{
    m.ropes.push({x:x+nx*.85,z:z+nz*.85,y:0,nx,nz,top,terrace:true,panel:window,panels:window?[window]:[]})
  }
  const low=(x,z,w,d,y,h=.92)=>props(y,'parapet',x,z,w,d,h,'wood')
  // The loading hall and stage share the wing but not the same entrance.
  // Large uninterrupted arches continue the original rooms past the
  // old facade. A staggered screen stops a sightline into the stair hall.
  for(const y of [0,H]){
    room(y?'Сцена':'Салон проката',0,y)
    storey(y+H,y?[]:[[-17.6,25.2,3.26,3.48,'floor']],-24.12,-10.51,20.12,29.12)
    across(29,-24.12,-10.51,y,...(y?[[-14,2.56,'window']]:[door(-20.87,2.7),panel(-14.08,4.61)]))
    along(-24,20.12,28.88,y,...(y?[panel(24.5,4.3)]:[]))
    along(-10.63,20.12,28.88,y,...(y?[]:[panel(23.46,4.3)]))
    if(!y){
      across(23.04,-23.88,-19.6,y,[ -21.74,3.4,'wall'])
      props(y,'rack',-22.89,21.38,.71,1.79,2.12)
      props(y,'desk',-14.56,23.16,3.89,.88,1.08)
      props(y,'sofa',-11.43,26.53,.87,3.42,.9)
    }else{
      const r=m.ropes.pop()
      climb(-14,29,0,1,2*H,r.panel)
      props(y,'piano',-20.68,27.38,2.06,.74,1.36)
      props(y,'cabinet',-23.28,26.66,.78,3.5,1.94)
      props(y,'sofa',-13.66,22.06,3.52,.87,.96)
    }
  }
  room('Смотровая',0,2*H,true)
  low(-23.94,24.46,.22,8.68,2*H)
  low(-10.72,24.46,.22,8.68,2*H)
  low(-17.29,28.91,13.37,.22,2*H)
  props(2*H,'planter',-20.3,23.81,4.12,1.02,1.22,'concrete')
  props(2*H,'supply',-11.84,25.22,1.56,2.12,1.38,'metal')

  // East deck: short rappel to the service entrance by the kitchen.
  room('Ангар',1,0)
  room('Веранда',1,H,true)
  storey(H,[[24.86,23.37,2.23,2.28,'hatch']],13.88,30.12,20.12,26.92)
  across(26.8,13.88,30.12,0,panel(18.33,5.8),door(26.66,3.1))
  along(14,20.12,26.68,0)
  along(30,20.12,26.68,0,panel(23.5))
  along(22.35,20.12,24.04,0,panel(22.08,3.18))
  props(0,'cart',18.62,24.09,2.19,1.22,1.3,'metal')
  props(0,'supply',14.98,21.68,1.25,2.05,1.68,'metal')
  props(0,'crate',28.52,21.51,1.88,1.72,1.57)
  low(14.07,23.36,.22,6.48,H)
  low(29.93,23.36,.22,6.48,H)
  low(22,26.71,16,.22,H)
  props(H,'planter',21.94,24.09,1.39,3.18,1.29,'concrete')
  props(H,'table',16.72,23.52,2.01,1.37,.96)
  props(H,'sofa',16.72,25.69,3.01,.77,.86)
  climb(27.83,26.8,0,1)

  // West observation booth. The long west shot covers the service road
  // only. There is no north-facing slit and a blind approach from behind.
  room('Снегоходы',2,0)
  room('Дозор',2,H,true)
  storey(H,[[-28.93,-9.55,2.17,2.04,'hatch']],-36.12,-25.12,-12.12,-1.88)
  along(-36,-12.12,-1.88,0,door(-9.11,2.91))
  across(-12,-35.88,-25.12,0)
  across(-2,-35.88,-25.12,0,panel(-31.29,4.97))
  props(0,'snowmobile',-31.6,-5.89,2.81,1.13,1.18,'metal')
  props(0,'snowmobile',-28.86,-3.92,2.81,1.13,1.18,'metal')
  props(0,'bench',-32.63,-11.25,3.47,.91,.98)
  low(-30.57,-11.91,10.90,.22,H)
  low(-35.94,-9.775,.22,4.05,H)
  low(-30.4,-2.09,10.56,.22,H,.89)
  const booth=(x,z,w,d,lo=0,hi=2.61)=>solid('lookout',x,z,w,d,H+lo,H+hi,'concrete')
  booth(-33.83,-7.6,4.34,.3)
  for(const [bottom,top] of [[0,.89],[1.93,2.61]]){
    booth(-35.84,-4.725,.32,5.45,bottom,top)
    if(bottom)booth(-33.67,-2.16,4.02,.32,bottom,top)
  }
  for(const z of [-6.505,-2.945])booth(-35.84,z,.32,1.89,.89,1.93)
  for(const x of [-35.13,-32.21])booth(x,-2.16,1.1,.32,.89,1.93)
  booth(-31.76,-6.61,.32,1.68)
  solid('roofBlock',-33.95,-4.84,4.47,5.96,H+2.61,H+2.87,'wood')
  climb(-36,-10.22,-1,0)

  // Northern service court has no frontal access on either floor.
  // Movement into the conference wing comes from this side lane.
  for(const y of [0,H]){
    room(y?'Обсерватория':'Багажная',3,y)
    storey(y+H,y?[]:[[6.66,-23.73,3.97,3.21,'floor']],-2.12,11.12,-29.12,-20.12)
    across(-29,-2.12,11.12,y)
    along(-2,-28.88,-20.12,y,...(y?[]:[door(-25.78)]))
    along(11,-28.88,-20.12,y,panel(-24.08,5.37))
    if(!y){
      props(y,'cart',.71,-23.79,2.19,1.22,1.3,'metal')
      props(y,'rack',6.01,-28.24,6.78,.75,2.12,'metal')
      props(y,'rack',4.04,-24.55,.91,3.41,2.12,'metal')
      props(y,'desk',9.15,-21.16,2.02,.78,1.16)
    }else{
      props(y,'telescope',1.46,-25.32,2.04,1.82,1.81,'metal')
      props(y,'desk',6.3,-27.63,4.98,.84,1.16)
      props(y,'rack',-.98,-26.23,.87,3.95,2.16)
    }
  }
  ridge(solid,4.5,-24.52,12.8,8.8,2*H,3.6)
  // The open portico screens the drone approach without changing the
  // exterior door beneath it. Its deck gives a second path to the buffet.
  room('Крыльцо',4,0,true)
  room('Лоджия',4,H,true)
  storey(H,[],-4.48,4.48,20.12,24.62)
  across(24.5,-4.48,4.48,0,[0,5.8,'open'])
  for(const x of [-4.36,4.36])along(x,20.12,24.38,0)
  low(0,24.41,8.72,.22,H)
  for(const x of [-4.29,4.29])low(x,22.21,.22,4.18,H)
  climb(-2.73,24.5,0,1)
}
