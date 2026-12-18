import {rayBox} from './hitboxes.js'

// The host keeps decision paths outside the replicated state. Recon units
// themselves contain only numbers, strings and flags, including ownership.
const brains=new WeakMap()
const half=.064,body=.059,radius=.10
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi))
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const direction=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z)
const human=(g,a)=>a===g.player||a.human
const tell=(g,a,msg)=>{if(a===g.player)g.notice?.(msg,1.3)}
const current=(g,a)=>a?.reconId!=null?g.recon?.[a.reconId]:null
const controls=(d,a)=>d.kind==='camera'?d.pilot===a.id:d.owner===a.id
const feeds=(g,a)=>g.recon.filter(d=>d.alive&&d.team===a.team)
function signal(g,a,d,action,extra={}){
  g.emit('recon',a||g.player,d,{action,kind:d.kind,reconId:d.id,...extra})
}
function station(g,owner,x,y,z,yaw,pitch,name,mount='ceiling'){
  const drone=owner!=null,id=g.recon.length
  g.recon.push({id,owner:owner?.id??-1,team:drone?g.attack:1-g.attack,name,kind:drone?'drone':'camera',
    x,y,z,yaw,pitch,initialYaw:yaw,initialPitch:pitch,mount,pilot:-1,alive:true,active:false,
    jumpReady:0,ready:0,until:0,jammed:false,light:0,zoom:false,spin:0,speed:0,
    vx:0,vy:0,vz:0,grounded:true})
}

export function setupRecon(g){
  g.recon=[]
  const state={ai:[],autoPing:[0,0]}
  brains.set(g,state)
  for(const a of g.actors){
    a.reconId=null
    if(!a.alive||a.disabled||a.team!==g.attack)continue
    const x=a.x-.74*Math.sin(a.yaw),z=a.z-.74*Math.cos(a.yaw)
    const near={x:a.x,y:a.y+half,z:a.z}
    const clear=!g.wall(near,{x,y:near.y,z})&&Math.abs(g.ground(x,z,a.y+.31)-a.y)<.01
    station(g,a,clear?x:a.x,a.y+half,clear?z:a.z,a.yaw,.1,'Ровер '+(a.role+1).toString().padStart(2,'0'))
  }
  // All fixed feeds are mounted on solid ceilings or the exterior walls,
  // away from removable hatches. Stairs have independent cross-floor views.
  function cam(name,x,y,z,tx,ty,tz,mount){
    const yaw=Math.atan2(x-tx,z-tz),pitch=Math.atan2(ty-y,Math.hypot(tx-x,tz-z))
    station(g,null,x,y,z,yaw,pitch,name,mount)
  }
  if(g.map.cameras){
    for(const args of g.map.cameras)cam(...args)
  }else{
    cam('Вестибюль',-2.23,2.94,8.9,0,1,2.7)
    cam('Приёмная',8.91,2.94,-1.46,0,1,0)
    cam('Атриум',-8.91,6.54,1.46,0,4.6,0)
    cam('Западная лестница',-11.32,6.54,-4.48,-11.32,2.37,1.4)
    cam('Восточная лестница',11.32,6.54,4.48,11.32,2.37,-1.4)
    if(g.map.width>60){
      cam('У раздачи',14.33,6.54,8.86,15,4.76,0)
      cam('Западное крыло',-14.33,2.94,-8.86,-15,1,0)
      cam('Погрузка',22.8,2.94,2.39,21,1,-1.76)
    }
    cam('Северная галерея',-10.55,2.94,-12.86,0,1,-11.75)
    cam('Южная галерея',10.55,2.94,12.86,0,1,11.75)
    cam('Переход у фойе',-5.64,6.54,10.68,0,4.6,11.75)
    cam('Переход у буфета',5.64,6.54,-10.68,0,4.6,-11.75)
    cam('Западный балкон',-8.91,10.14,1.46,0,8.2,0)
    cam('Верхняя лестница',15.25,10.14,4.48,15.25,5.97,-1.4)
    cam('Переход у салона',-5.64,10.14,-10.68,0,8.2,-11.75)
    cam('Галерея над холлом',.65,10.14,-.25,0,4.6,1.88)
    cam('Подвал · Тоннель',-8.9,-.66,-.98,-2,-2.5,-.22)
    cam('Подвал · Развязка',12.53,-.66,3.23,6,-2.5,2.7)
    cam('Кухня',14.12,6.54,18.95,19.1,4.45,15.18)
    cam('Южный вход',2.74,4.01,20.58,0,.6,26,'south')
    cam('Северный вход',-2.74,4.01,-20.58,0,.6,-26,'north')
  }
  for(const d of g.recon)state.ai.push({path:[],next:0,index:0,watch:0,check:.12*d.id,stuck:0})
}

function release(g,a,unit){
  if(unit?.pilot===a.id){
    unit.pilot=-1;unit.zoom=false
    if(unit.kind==='camera'){
      const next=g.actors.find(t=>t!==a&&t.alive&&t.reconId===unit.id)
      if(next)unit.pilot=next.id
    }
  }
  a.reconId=null
}
function select(g,a,d){
  if(!d)return false
  release(g,a,current(g,a))
  a.reconId=d.id
  a.checkAt=a.inspectAt=null
  if(d.owner===a.id||d.kind==='camera'&&d.pilot<0)d.pilot=a.id
  signal(g,a,d,'on')
  return true
}

export function toggleRecon(g,a){
  const d=current(g,a)
  if(d){
    release(g,a,d);signal(g,a,d,'off')
    a.cooldown=Math.max(a.cooldown||0,.29)
    return true
  }
  if(!a?.alive||g.phase==='end'||!g.recon||a.rope||a.vault||a.airborne||a.progress>0||a.boardUntil>g.clock)return false
  const list=feeds(g,a)
  if(!list.length){tell(g,a,'Нет доступных каналов');return false}
  return select(g,a,list.find(u=>u.owner===a.id)||list.find(u=>!u.jammed&&u.pilot<0)||list[0])
}

export function cycleRecon(g,a,step){
  const d=current(g,a)
  if(!d||!step)return false
  const list=feeds(g,a)
  if(list.length<2)return false
  return select(g,a,list[(list.indexOf(d)+Math.sign(step)+list.length)%list.length])
}

export function reconView(g,a){
  const d=current(g,a)
  if(!d?.alive||!a.alive||a.team!==d.team||g.phase==='end')return null
  return {...d,fov:d.zoom?43:d.kind==='drone'?72:70,readonly:!controls(d,a)}
}
export function lookRecon(g,a,deltaYaw,deltaPitch){
  const d=current(g,a)
  if(!d?.alive||!controls(d,a)||!Number.isFinite(deltaYaw+deltaPitch))return
  const k=d.zoom?.54:1
  const turn=d.yaw+deltaYaw*k
  d.yaw=d.kind==='drone'?wrap(turn):d.initialYaw+clamp(turn-d.initialYaw,-1.82,1.82)
  d.pitch=clamp(d.pitch+deltaPitch*k,-1.34,d.kind==='drone'?1.19:.34)
}

export function jumpRecon(g,a){
  const d=current(g,a)
  if(!d?.alive||!controls(d,a)||d.kind!=='drone'||!d.grounded||d.jumpReady>g.clock||d.jammed)return false
  d.jumpReady=g.clock+1.74
  d.vy=6.28;d.grounded=false
  signal(g,a,d,'jump')
  return true
}

function drive(d,f,r,walk){
  const cap=(walk?1.73:5.62)*(d.jammed?.36:1)
  const k=cap/Math.max(1,Math.hypot(f,r)),s=Math.sin(d.yaw),c=Math.cos(d.yaw)
  d.vx=(r*c-f*s)*k;d.vz=(-r*s-f*c)*k
}
export function controlRecon(g,a,input,dt){
  const d=current(g,a)
  if(!d?.alive)return
  const pilot=controls(d,a)
  if(pilot){
    d.zoom=!!input.aim
    if(d.kind==='drone')drive(d,clamp(input.forward||0,-1,1),clamp(input.right||0,-1,1),input.walk)
  }
  if(pilot&&input.fire&&d.ready<=g.clock&&!d.jammed)scan(g,d,a,false)
}

// Sweep the vertical span before the horizontal run. Only staircase risers
// are auto-climbed; a breached wall still needs a hole wide enough for both wheels.
function physics(g,d,dt){
  const oldX=d.x,oldZ=d.z
  let y=d.y-half
  const base=g.ground(d.x,d.z,y+.018)
  if(d.vy>0||y>base+.02){
    d.grounded=false
    d.vy-=13.1*dt
    const top=y+half+body
    y+=d.vy*dt
    if(d.vy>0)for(const b of g.nearby(d.x,d.z)){
      if(b.low<top-.003||b.low>=y+half+body||d.x<b.x0-body||d.x>b.x1+body||d.z<b.z0-body||d.z>b.z1+body)continue
      y=b.low-half-body;d.vy=0
    }
    if(y<=base){y=base;d.grounded=true;d.vy=0}
  }else {y=base;d.vy=0;d.grounded=true}
  const wx=g.map.width*.5-radius,wz=g.map.depth*.5-radius
  d.x=clamp(d.x+d.vx*dt,-wx,wx);d.z=clamp(d.z+d.vz*dt,-wz,wz)
  for(let pass=0;pass<2;pass++){
    let hit=false
    for(const b of g.nearby(d.x,d.z)){
      if(b.h<=y+(b.kind==='step'||b.kind==='floor'?.193:.023)||b.low>=y+half+body)continue
      const dx=d.x-clamp(d.x,b.x0,b.x1),dz=d.z-clamp(d.z,b.z0,b.z1)
      const q=dx*dx+dz*dz
      if(q>=radius*radius)continue
      if(q<1e-10){d.x=oldX;d.z=oldZ;continue}
      const k=radius/Math.sqrt(q)-1
      d.x+=dx*k;d.z+=dz*k
      hit=true
    }
    if(!hit)break
  }
  const floor=g.ground(d.x,d.z,y+.193)
  if(y<floor+.003){y=floor;d.vy=0;d.grounded=true}
  d.y=y+half
  d.speed=Math.hypot(d.x-oldX,d.z-oldZ)/dt
  d.spin+=((oldX-d.x)*Math.sin(d.yaw)+(oldZ-d.z)*Math.cos(d.yaw))/.056
  d.vx=d.vz=0
}

function scan(g,d,a,auto){
  const cp=Math.cos(d.pitch),sx=-Math.sin(d.yaw)*cp,sy=Math.sin(d.pitch),sz=-Math.cos(d.yaw)*cp
  let best=null,at=null,score=auto?.83:.945
  for(const t of g.actors){
    if(t.team===d.team||!t.alive||auto&&t.markedUntil>g.clock)continue
    const h=t.eyeHeight??1.6
    for(const f of [.67,1,.23]){
      const point={x:t.x,y:t.y+h*f,z:t.z}
      const r=gap(point,d)
      if(r>(auto?20:34)||r<.01)continue
      const dot=((t.x-d.x)*sx+(point.y-d.y)*sy+(t.z-d.z)*sz)/r
      if(dot<score||g.wall(d,point,.999))continue
      score=dot;best=t;at=point
    }
  }
  if(!best&&auto)return false
  d.ready=g.clock+(auto?4.45:best?1.76:.48)
  d.light=g.clock+.46
  if(best){
    best.markedUntil=Math.max(best.markedUntil||0,g.clock+(auto?1.53:2.22))
    best.lastSpot={x:at.x,y:best.y+(best.eyeHeight??1.6)*.65,z:at.z}
  }
  signal(g,a,d,'scan',{target:best?.id??null})
  if(!auto)tell(g,a,best?'Цель отмечена':'Наведите камеру на противника')
  return !!best
}

// Routes use the defender layout, never hidden player coordinates. Drones
// split between approaches, the communications hall and the active room.
function pilot(g,d,ai,dt){
  const role=g.actors[d.owner].role,site=g.map.site
  // Keep one rover at a perimeter approach to warn about a later flank.
  if(role===4&&!ai.post){
    const entry=g.map.doors.filter(b=>b.y===0&&b.panel?.exterior)
      .sort((a,b)=>gap(a,d)-gap(b,d))[0]
    if(entry)ai.post={x:entry.x+Math.sign(entry.x)*(entry.axis==='x'?2.15:0),y:0,
      z:entry.z+Math.sign(entry.z)*(entry.axis==='z'?2.15:0),entry}
  }
  if(ai.post&&Math.hypot(d.x-ai.post.x,d.z-ai.post.z)<.47){
    d.yaw=direction(d,ai.post.entry)+.41*Math.sin(g.clock*.7)
    return
  }
  const stopsByLevel=g.map.reconStops
  const hall=stopsByLevel?.[Math.round(site.y/3.6)]||{x:0,y:site.y,z:0}
  const ground=stopsByLevel?.[0]||{...hall,y:0}
  const routes=[ [site,hall], [ground,site], [hall,site], [site,ground], [stopsByLevel?.[1]||{x:11.25,z:5,y:3.6},site] ]
  const stops=routes[role%5]
  const target=ai.post||stops[ai.index%stops.length]
  if(d.jammed){
    d.yaw=wrap(d.yaw+dt*.52)
    drive(d,-1,.7,false);ai.path=[];ai.next=g.clock+1
    return
  }
  if(ai.watch>g.clock){
    d.yaw=wrap(d.yaw+dt*1.93);d.pitch=.18
    return
  }
  if((!ai.path.length||ai.stuck>.5)&&g.clock>=ai.next){
    ai.path=g.siegeAI?.grid?.route(d,target,true)||[]
    ai.next=g.clock+.64
    ai.stuck=0
    if(!ai.path.length){ai.index++;return}
  }
  let next=ai.path[0]
  if(!next)return
  if(Math.hypot(next.x-d.x,next.z-d.z)<.112){
    ai.path.shift()
    if(!ai.path.length){ai.index++;ai.watch=g.clock+2.85;return}
    next=ai.path[0]
  }
  const desired=direction(d,next),turn=wrap(desired-d.yaw)
  d.yaw=wrap(d.yaw+clamp(turn,-dt*9.5,dt*9.5))
  d.pitch=.116
  if(Math.abs(turn)<1.37){
    const k=Math.min(4.5,Math.hypot(next.x-d.x,next.z-d.z)/dt)
    d.vx=-Math.sin(desired)*k;d.vz=-Math.cos(desired)*k
    if(d.speed<.22)ai.stuck+=dt
    else ai.stuck=0
  }
}

export function tickRecon(g,dt){
  const state=brains.get(g)
  if(!state||!g.recon||dt<=0||g.phase==='end')return
  for(const a of g.actors)if(a.reconId!=null&&!a.alive)release(g,a,current(g,a))
  const operators=g.actors.filter(a=>!a.disabled&&!human(g,a)&&a.team!==g.attack&&!a.alive)
  const count=g.recon.length-g.recon.findIndex(d=>d.kind==='camera')
  let feed=Math.floor(g.clock/3.1)
  for(const d of g.recon){
    if(!d.alive)continue
    const drone=d.kind==='drone',ai=state.ai[d.id],owner=g.actors[d.owner]
    const jammed=drone?g.devices.some(b=>b.kind==='jammer'&&b.until<=g.clock&&gap(b,d)<4.4):d.until>g.clock
    if(jammed&&!d.jammed&&d.pilot>=0)signal(g,g.actors[d.pilot],d,'jam')
    d.jammed=jammed
    const operator=drone?null:operators[(feed++)%count]
    const auto=drone?!human(g,owner)&&(g.phase==='prep'||!owner.alive):!!operator&&g.phase!=='prep'&&d.pilot<0
    d.active=d.pilot>=0||auto
    if(drone){
      if(auto&&g.phase==='prep')pilot(g,d,ai,dt)
      const pushing=d.vx*d.vx+d.vz*d.vz>1
      physics(g,d,dt)
      if(pushing&&d.speed<.25&&d.grounded&&!d.jammed&&d.pilot===g.player.id&&d.jumpReady<=g.clock){
        const next=g.wall(d,{x:d.x-Math.sin(d.yaw)*.5,y:d.y,z:d.z-Math.cos(d.yaw)*.5})
        if(next?.box?.h<d.y+1.27&&(ai.hint??0)<g.clock){
          tell(g,owner,'Пробел · Перепрыгнуть препятствие')
          ai.hint=g.clock+3
        }
      }
    }
    if(auto&&!jammed){
      if(!drone){
        const k=(g.clock*.72+d.id*.97)
        d.yaw=d.initialYaw+.65*Math.sin(k)
        d.pitch=d.initialPitch+.17*Math.cos(k)
      }
      if(g.clock>=ai.check&&g.clock>=d.ready&&state.autoPing[d.team]<=g.clock){
        ai.check=g.clock+.29
        if(scan(g,d,owner||operator,true))state.autoPing[d.team]=g.clock+.9
      }
    }
  }
}

export function reconHit(g,o,dir,limit){
  let result=null
  for(const d of g.recon||[]){
    if(!d.alive)continue
    const drone=d.kind==='drone',r=drone?.107:.173,h=drone?.064:.172
    const time=rayBox(o.x,o.y,o.z,dir.x,dir.y,dir.z,d.x-r,d.x+r,d.y-h,d.y+h,d.z-r,d.z+r)
    if(time>=limit)continue
    let error=Infinity,k='y'
    for(const axis of ['x','y','z']){
      const v=Math.abs(Math.abs(o[axis]+dir[axis]*time-d[axis])-(axis==='y'?h:r))
      if(v<error){error=v;k=axis}
    }
    limit=time
    result={time,recon:d,mat:'metal',nx:0,ny:0,nz:0}
    result['n'+k]=-Math.sign(dir[k])
  }
  return result
}

export function destroyRecon(g,a,d,at=d){
  if(!d?.alive||!g.recon?.includes(d))return false
  d.alive=d.active=false
  d.speed=d.vx=d.vy=d.vz=0
  signal(g,a,{...d,x:at.x,y:at.y,z:at.z},'break')
  for(const t of g.actors)if(t.reconId===d.id){
    release(g,t,d)
    t.cooldown=Math.max(t.cooldown||0,.36)
    tell(g,t,d.kind==='drone'?'Ровер уничтожен':'Камера уничтожена')
  }
  if(a.team!==d.team)tell(g,a,d.kind==='drone'?'Ровер выведен из строя':'Камера выведена из строя')
  return true
}
