// Special traversal edges for the two catwalks. Navigation on the floor
// stays two-dimensional, including the passages underneath each deck.
import {distance} from './navigation.js'
import {BALANCE} from './balance.js'
import {parkourHint} from './parkour.js'

export function planCrossing(g,a){
  if(a.y>.01||a.airborne||a.vault||a.reload||a.nextCrossing>g.elapsed)return null
  let route=null,best=16
  for(const path of g.map.crossings){
    const d=distance(a,path.entry)
    if(d>=best)continue
    // Don't queue behind a climber, and leave the other bridge available.
    if(g.actors.some(b=>b!==a&&b.alive&&b.crossing?.path.bridge===path.bridge))continue
    const approach=g.nav.route(a,path.entry)
    if(!approach.length)continue
    let cost=0,from=a
    for(const to of approach){cost+=distance(from,to);from=to}
    if(cost<best){best=cost;route=path}
  }
  if(!route)return null
  a.crossing={path:route,expires:g.elapsed+14,stage:0}
  a.nextCrossing=g.elapsed+25
  return route.entry
}

function clear(a){
  a.crossing=a.destination=a.goal=null
  a.roamUntil=0
  return null
}

export function followCrossing(g,a,dt){
  const job=a.crossing
  if(!job)return null
  const {path}=job,{entry,step,exit,dx,dz}=path
  if(a.vault)return {vx:0,vz:0,climbing:true}
  if(g.elapsed>job.expires||a.portalCooldown>0)return clear(a)
  if(job.stage===0){
    // Use normal obstacle avoidance up to the approach. A close threat can
    // interrupt the choice before a bot commits to the first mantle.
    if(a.cover||a.target&&distance(a,a.target)<5)return clear(a)
    if(distance(a,entry)>.23)return g.navigate(a,entry,dt)
    job.stage=1
  }
  const along=(exit.x-a.x)*dx+(exit.z-a.z)*dz
  const error=(exit.x-a.x)*dz-(exit.z-a.z)*dx
  const deck=g.map.archways[path.bridge]
  if(job.stage===1&&a.y>=deck.h-.04)job.stage=2
  if(job.stage===1){
    const goal=a.y<.5?entry:step
    const d=(goal.x-a.x)*dx+(goal.z-a.z)*dz
    if(Math.abs(error)>.73||a.airborne)return clear(a)
    const desired=Math.atan2(-dx,-dz),delta=desired-a.yaw
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta))
    a.yaw+=Math.max(-5.2*dt,Math.min(5.2*dt,turn))
    a.pitch*=Math.exp(-dt*5)
    if(d<=.18&&Math.abs(turn)<.025&&!a.reload){
      // Check clearance with the exact same sweep and animation as Space.
      if(!parkourHint(g,a)||!g.jump(a)||!a.vault)return clear(a)
    }
    const speed=d>.18?2.45:0
    return {vx:dx*speed,vz:dz*speed,climbing:true}
  }
  // Retain normal target perception, aim, reload and firing on top, but
  // replace lateral combat strafing with controlled movement along the rail.
  if((a.y<.25&&!a.airborne)||Math.abs(error)>1.24)return clear(a)
  const speed=along<=0?0:a.target&&along>4.1?1.82:BALANCE.speed.bot
  const correct=Math.max(-1.6,Math.min(1.6,error*4))
  return {vx:dx*speed+dz*correct,vz:dz*speed-dx*correct}
}
