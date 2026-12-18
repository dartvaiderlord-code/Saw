import {setupRecon} from './recon.js'
import {createBastion,reindex} from './bastion.js'
import {setupDevices,bindDevices} from './devices.js'
import {bindStances} from './hitboxes.js'
import {SiegeAI} from './siege-ai.js'

export const loadouts=[
  [
    {name:'Взломщик',gun:1,tool:'Терморез',info:'Вскрывает стальные усиления. Глушитель блокирует резак, пока рядом не сработает ЭМИ.',badge:'thermal'},
    {name:'Связист',gun:5,tool:'ЭМИ',info:'Отключает электронику защиты в радиусе 10 м на 10 секунд, в том числе через стены.',badge:'emp'},
    {name:'Разведчик',gun:2,tool:'Сканер',info:'Отмечает на 3 с. В поле зрения — до 13 м, движение и выстрелы за перегородками — до 10 м. Сталь блокирует сигнал.',badge:'scan'}
  ],[
    {name:'Оператор',gun:7,tool:'Глушитель',info:'Защищает позиции от сканера и блокирует терморез в радиусе 4,4 м.',badge:'jammer'},
    {name:'Ловчий',gun:4,tool:'Ловушка',info:'Срабатывает при приближении противника. Наносит 45 урона и выдаёт его позицию.',badge:'trap'},
    {name:'Дозорный',gun:1,tool:'Датчик',info:'Отмечает движение в радиусе 6,5 м. Ползущего противника датчик пропускает.',badge:'sensor'}
  ]
]
export const heights={stand:1.6,crouch:1.06,prone:.43}
const ceiling={stand:1.78,crouch:1.29,prone:.64}
const speed={stand:3.85,crouch:2.15,prone:1.02}
const limit=(x,m,M)=>Math.min(M,Math.max(m,x))

// Draw every room once before reusing it. Favour the floors with the most
// rooms left so the last few draws cannot all be on the same level.
export function nextObjective(sites,seen,previous,forced){
  if(Number.isInteger(forced)&&sites[forced])return forced
  const pools=new Map()
  for(const [i,s] of sites.entries()){
    if(seen.has(i))continue
    if(!pools.has(s.y))pools.set(s.y,[])
    pools.get(s.y).push(i)
  }
  if(pools.size>1)pools.delete(sites[previous]?.y)
  const size=Math.max(...Array.from(pools.values(),p=>p.length))
  const choices=Array.from(pools.values()).filter(p=>p.length===size).flat()
  return choices[Math.floor(Math.random()*choices.length)]
}
export const primaries=[1,5,7,4,10,3,2,8],sidearms=[0,6]
export function setArsenal(g,id,equip){
  if(g.mode!=='siege'||!g.choosing||g.multiplayer||g.phase!=='prep')return false
  const a=g.player
  if(sidearms.includes(id)){
    g.sidearm=a.sidearm=id
    return true
  }
  if(!primaries.includes(id)&&id!==-1)return false
  g.preferredGun=id
  a.primary=a.loadout=id===-1?loadouts[g.attack][a.kit].gun:id
  equip(a,a.primary)
  return true
}
export function startAssault(g,spawn,replan=false){
  g.map=createBastion(g.variant)
  g.attack=(g.round+(g.openSide||0))%2
  const seen=g.visitedSites??=new Set()
  if(!replan&&g.currentSite!=null)seen.add(g.currentSite)
  if(seen.size===g.map.sites.length)seen.clear()
  g.currentSite=nextObjective(g.map.sites,seen,g.currentSite,g.nextSite)
  g.nextSite=null
  g.map.site=g.map.sites[g.currentSite]
  const entry=g.map.spawnZones?.[g.spawnZone||0]
  if(entry)g.map.spawn=entry.spawn
  g.map.defend=g.map.site.defend
  reindex(g)
  g.round++
  g.phase='prep'
  g.choosing=!!g.interactive&&!g.multiplayer
  g.time=40
  g.elapsed=g.beep=0
  g.winner=g.bomb=null
  g.reason=''
  g.reports=[null,null]
  g.cleanFx=true
  g.plans=false
  g.callout=null
  g.events.length=0
  const next=[]
  for(const team of [0,1]){
    const side=+(team!==g.attack)
    for(const [i,pos] of (side?g.map.defend:g.map.spawn).entries()){
      const seat=g.roster?.[next.length]
      const kit=seat?.kit??[0,1,2,0,1][i]
      const chosen=seat?.human?seat:!next.length?g:null
      const standard=loadouts[side][kit].gun
      const weapon=primaries.includes(chosen?.preferredGun)?chosen.preferredGun:
        !chosen&&standard===4&&(g.round+i)%2===0?10:standard
      const a=spawn(g,next.length,team,pos,0,weapon)
      Object.assign(a,{kit,sidearm:chosen?.sidearm===6?6:0,role:i,y:pos[2]||0,stance:'stand',eyeHeight:1.6,rope:null})
      Object.assign(a,{human:a.id===0||!!seat?.human,boards:side?4:0,boardUntil:0,lean:0,leanInput:0})
      if(seat?.name)a.name=seat.name
      if(seat?.disabled){a.disabled=true;a.alive=false}
      if(side)a.yaw=Math.atan2(a.x,a.z-13)
      else if(entry)a.yaw=entry.yaw??pos[3]??0
      next.push(a)
    }
  }
  g.actors=next
  bindStances(g)
  g.view=g.player=next[0]
  setupDevices(g)
  g.siegeAI=new SiegeAI(g)
  setupRecon(g)
  if(g.multiplayer)g.beginRecon()
  g.emit('round',g.player)
}
export function kit(g,i,equip){
  if(g.mode!=='siege'||g.phase!=='prep'||g.player.usedDevice||g.player.install||!Number.isInteger(i)||i<0||i>2)return false
  const a=g.player
  a.kit=i
  a.primary=a.loadout=primaries.includes(g.preferredGun)?g.preferredGun:loadouts[g.attack][i].gun
  equip(a,a.primary)
  bindDevices(g,a)
  return true
}

function fits(g,x,y,z,height,r=.313){
  for(const b of g.nearby(x,z)){
    if(b.h<=y+.021||b.low>=y+height)continue
    const u=x-limit(x,b.x0,b.x1),v=z-limit(z,b.z0,b.z1)
    if(u*u+v*v<r*r)return false
  }
  return true
}
export function setPose(g,a,stance){
  if(!a.alive||a.rope||a.airborne||a.progress||!heights[stance]||g.phase==='end')return false
  if(a.stance===stance)return true
  if(heights[stance]>a.eyeHeight&&!fits(g,a.x,a.y,a.z,ceiling[stance])){
    if(a===g.player)g.notice('Недостаточно места')
    return false
  }
  a.stance=stance;a.eyeHeight=heights[stance]
  a.inspectAt=a.checkAt=null
  g.emit('stance',a,undefined,{stance})
  return true
}
export function ropeNear(g,a){
  if(a.team!==g.attack||a.airborne||a.progress||!a.alive||g.phase==='end'||g.phase==='prep')return
  if(a.rope)return a.rope
  for(const r of g.map.ropes){
    const high=a.y>=r.top-.1
    const dx=a.x-r.x,dz=a.z-r.z
    if(Math.hypot(dx,dz)>(high?2.76:2.3))continue
    if(!high&&(a.y>.38||dx*r.nx+dz*r.nz<-.51||g.wall({...a,y:.68},{...r,y:.68})))continue
    return r
  }
}
export function rappel(g,a,drop=false){
  const r=ropeNear(g,a)
  if(!r){if(a===g.player)g.notice(a.team===g.attack?'Подойдите к тросу на фасаде':'Тросы доступны группе атаки');return false}
  const {nx,nz}=r
  const start={x:a.x,y:a.y,z:a.z,at:g.elapsed}
  if(!a.rope){
    if(drop)return false
    a.transfer=start
    a.stance='stand';a.eyeHeight=1.6
    a.rope=r;a.ropeStep=0
    a.x=r.x;a.z=r.z;a.y=a.y>=r.top-.1?r.top:0
    a.yaw=Math.atan2(nx,nz);a.pitch=a.y>6?-.52:.12
    a.speed=a.vy=0
    a.checkAt=a.inspectAt=null
    g.emit('rappel',a,undefined,{action:'on'})
    return true
  }
  const high=a.y>=r.top-.13,deck=3.6*Math.round(a.y/3.6)
  if(!drop&&(high||deck>=3.6&&deck<r.top&&Math.abs(a.y-deck)<=.63)){
    const y=high?r.top:deck
    const x=r.x-nx*1.67,z=r.z-nz*1.67
    const clear=high||[.36,.72,1.1,1.56].every(off=>fits(g,r.x-nx*off,y,r.z-nz*off,1.79))
    if(!clear||!fits(g,x,y,z,1.79)){
      if(a===g.player)g.notice(high?'Выход на крышу занят':'Разбейте ставни выстрелами или зарядом B')
      return false
    }
    Object.assign(a,{x,y,z,pitch:0,transfer:start})
  }
  a.rope=null;a.speed=0;a.vy=0
  a.airborne=a.y-g.ground(a.x,a.z,a.y+.025)>.2
  g.emit('rappel',a,undefined,{action:'off'})
  return true
}
export function climb(g,a,dy,side,dt){
  if(!a.rope||!a.alive)return
  const r=a.rope,oldY=a.y
  a.y=limit(a.y+dy*dt*2.94,0,r.top)
  const offset=limit((a.x-r.x)*r.nz-(a.z-r.z)*r.nx+side*dt*2.33,-1.85,1.85)
  const x=r.x+offset*r.nz,z=r.z-offset*r.nx
  const dist=Math.hypot(x-a.x,z-a.z,a.y-oldY)
  a.speed=dist/dt;a.x=x;a.z=z
  if((a.ropeStep+=dist)>.78){a.ropeStep=0;g.emit('rappel',a,undefined,{action:'move'})}
}

// A broken deck can disappear under stationary feet, or under a live charge.
export function gravity(g,a,dt){
  if(a.rope)return
  let floor=g.ground(a.x,a.z,a.y+.207)
  // A single missing tile can pass a shot, but not a whole body.
  if(a.y-floor>.28){
    for(const [x,z] of [[.235,0],[-.235,0],[0,.235],[0,-.235]]){
      const edge=g.ground(a.x+x,a.z+z,a.y+.021)
      if(edge>=a.y-.21)floor=Math.max(floor,edge)
    }
  }
  if(a.y>floor+.28||a.airborne){
    a.airborne=true
    a.vy-=dt*17
    a.y+=dt*a.vy
    if(a.y<=floor){
      if(a.vy<-3)g.emit('land',a,{x:a.x,y:floor,z:a.z},{speed:-a.vy})
      a.airborne=false;a.vy=0;a.y=floor
    }
  }else a.y=floor
}
export function walk(g,a,vx,vz,dt,quiet){
  if(a.rope)return
  const x=a.x,z=a.z
  const cap=speed[a.stance]*(quiet?.64:1)
  const f=dt*Math.min(1,cap/(Math.hypot(vx,vz)||1))*(a.airborne?.57:1)
  a.x+=vx*f;a.z+=vz*f
  for(const b of g.actors){
    if(a===b||!b.alive||b.rope||Math.abs(a.y-b.y)>1.25)continue
    const d=Math.hypot(a.x-b.x,a.z-b.z)
    if(d<.61&&d>.0001){
      const push=Math.min(.61-d,dt*1.52)/d
      a.x+=(a.x-b.x)*push;a.z+=(a.z-b.z)*push
    }
  }
  if(g.phase==='prep'&&a.team!==g.attack&&g.map.inside&&!g.map.inside(a.x,a.z,.4,a.y)){
    if(!g.map.inside(a.x,z,.4,a.y))a.x=x
    if(!g.map.inside(a.x,a.z,.4,a.y))a.z=z
  }
  for(let pass=0;pass<3;pass++){
    let hit=false
    for(const b of g.nearby(a.x,a.z)){
      if(b.h<=a.y+.207||b.low>=a.y+ceiling[a.stance])continue
      const dx=a.x-limit(a.x,b.x0,b.x1),dz=a.z-limit(a.z,b.z0,b.z1)
      const d2=dx*dx+dz*dz
      if(d2>=.32*.32||!d2)continue
      const push=.32/Math.sqrt(d2)-1
      a.x+=dx*push;a.z+=dz*push
      hit=true
    }
    if(!hit)break
  }
  const dist=Math.hypot(a.x-x,a.z-z)
  a.speed=dist/dt;a.stride+=dist
  if(a.stride>(a.stance==='stand'?1.4:.94)&&!a.airborne){
    a.stride=0
    if(!quiet&&a.stance!=='prone')g.emit('step',a,{x:a.x,y:a.y+.05,z:a.z})
  }
}
