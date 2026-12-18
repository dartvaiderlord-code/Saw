import {reconHit} from './recon.js'
import {deviceHit} from './devices.js'
import {BALANCE as B} from './balance.js'
import {rayBody,rayBox} from './hitboxes.js'

const point=(o,d,t)=>({x:o.x+d.x*t,y:o.y+d.y*t,z:o.z+d.z*t})
const eye=a=>({x:a.x,y:a.y+1.1,z:a.z})
const axis=(o,d,lo,hi)=>d?((d>0?hi:lo)-o)/d:Infinity

// A narrow body test is only needed for targets within the horizontal
// silhouette. Cars use two boxes in their own rotating coordinate frame.
function vehicleContact(o,d,v){
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
  const x=o.x-v.x,z=o.z-v.z
  const args=[x*c-z*s,o.y-v.y,x*s+z*c,d.x*c-d.z*s,d.y,d.x*s+d.z*c]
  const hood=rayBox(...args,-.98,.98,.14,1.05,-2.2,2.2)
  const cab=rayBox(...args,-.92,.92,1.05,v.type==='jeep'?1.93:1.48,-.89,1.57)
  return Math.min(hood,cab)
}

function contact(g,a,o,d,limit,skip){
  let hit=g.spatial.cast(o,d.x,d.y,d.z,limit,skip)
  if(d.y<0 && !g.map.ground && g.map.minY==null && -o.y/d.y<(hit?.time??limit))
    hit={time:-o.y/d.y,mat:'concrete',nx:0,ny:1,nz:0}
  for(const v of g.vehicles){
    if(a.vehicle===v||Math.abs((o.x-v.x)*d.z-(o.z-v.z)*d.x)>2.6)continue
    const time=vehicleContact(o,d,v)
    if(time<(hit?.time??limit))hit={time,vehicle:v,mat:'metal',nx:-d.x,ny:-d.y,nz:-d.z}
  }
  for(const b of g.actors){
    if(g.phase==='prep'||!b.alive||b===a||b.flight==='plane'||(g.mode!=='dm'&&g.mode!=='br'&&b.team===a.team))continue
    if(Math.abs((o.x-b.x)*d.z-(o.z-b.z)*d.x)>(b.stance==='prone'?1.86:(b.lean||b.rope)?.96:.57))continue
    const entry=rayBody(o,d,b,hit?.time??limit)
    if(entry)hit={...entry,victim:b}
  }
  if(g.recon)hit=reconHit(g,o,d,hit?.time??limit)||hit
  if(g.devices)hit=deviceHit(g,o,d,hit?.time??limit)||hit
  return hit
}

export function distanceFactor(weapon,distance){
  const rule=B.falloff[weapon]
  if(!rule)return 1
  const [start,end,floor]=rule
  const t=Math.max(0,Math.min(1,(distance-start)/(end-start)))
  return 1-t*(1-floor)
}

export function trace(g,a,origin,yaw,pitch){
  const dir={x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)}
  const limit=g.mode==='br'?720:110
  const rules=B.penetration
  const energy=rules.power[a.weapon]
  let remaining=energy,skip=null,hit=null
  const panels=g.devices?[]:null
  // Only fully traversed layers incur a reduced-damage continuation.
  // Entry, exit and subsequent impacts share the same world-space ray.
  for(let layer=0;;layer++){
    hit=contact(g,a,origin,dir,limit,skip)
    const b=hit?.box
    if(b?.panel){
      if(b.panel.reinforced)break
      panels.push([b,point(origin,dir,hit.time)])
    }
    if(!b||layer>=rules.maxLayers||!remaining)break
    const exit=Math.min(axis(origin.x,dir.x,b.x0,b.x1),
      axis(origin.y,dir.y,b.low,b.h),axis(origin.z,dir.z,b.z0,b.z1))
    const thickness=Math.max(0,exit-hit.time)
    const resistance=rules.resistance[b.mat]??Infinity
    const cost=rules.entry+thickness*resistance
    if(exit>=limit||cost>=remaining)break
    remaining-=cost
    const out=point(origin,dir,exit)
    g.emit('penetration',a,point(origin,dir,hit.time),{
      mat:b.mat,weapon:a.weapon,tx:out.x,ty:out.y,tz:out.z,dx:dir.x,dy:dir.y,dz:dir.z,
      nx:hit.nx,ny:hit.ny,nz:hit.nz,thickness,remaining:remaining/energy})
    ;(skip??=[]).push(b)
  }
  // Mutate after tracing so recutting one panel cannot invalidate the
  // identities in the list of already pierced boxes on the same ray.
  if(panels)for(const [box,at] of panels){
    if(g.map.damage(g,box,at,a.weapon))g.emit('crumble',a,at,{mat:box.mat,weapon:a.weapon})
  }
  const range=hit?.time??limit
  const factor=(energy?remaining/energy:1)*distanceFactor(a.weapon,range)
  return {hit,at:point(origin,dir,range),dir,factor}
}

export function damageVehicle(g,car,attacker,damage){
  if(car.hp<=0)return
  car.hp=Math.max(0,car.hp-damage)
  if(car.hp)return
  car.speed=0
  explode(g,attacker,{x:car.x,y:car.y+1.13,z:car.z},null,car)
  if(car.driver)g.royale.exit(car.driver,true)
}

function explode(g,shooter,o,direct,car){
  const radius=car?6:B.rocket.radius
  const cause=car?'vehicle':'explosion'
  g.emit('explode',shooter,o,{weapon:9,radius,vehicle:car?.id})
  for(const b of g.actors){
    if(!b.alive||b.flight==='plane'||(g.mode==='range'&&b===g.player))continue
    const p=eye(b),dx=p.x-o.x,dy=p.y-o.y,dz=p.z-o.z
    const d=Math.max(.001,Math.hypot(dx,dy,dz))
    if(d>radius&&b!==direct?.victim)continue
    const zone=b===direct?.victim?direct.zone:'body'
    const block=g.wall({x:o.x+dx*.02,y:o.y+dy*.02,z:o.z+dz*.02},p,.996)
    const damage=b===direct?.victim?B.weapons[9][zone]??135:
      Math.round(B.rocket.damage*Math.max(0,1-d/radius)*(block?.time!=null?.17:1))
    if(damage>0)g.wound(shooter,b,zone,p,{weapon:9,damage,cause,dx:dx/d,dy:dy/d,dz:dz/d,nx:-dx/d,ny:-dy/d,nz:-dz/d})
  }
  if(!car)for(const v of g.vehicles){
    const d=Math.hypot(o.x-v.x,o.y-v.y-1,o.z-v.z)
    if(d<radius)damageVehicle(g,v,shooter,v===direct?.vehicle?460:290*(1-d/radius))
  }
}

// Bot-only launch test. Check muzzle clearance as well as the chosen target,
// including bystanders crossing the line and cars between the bot and target.
export function safeLaunch(g,a,o,yaw,pitch){
  const d={x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)}
  const safe=B.rocket.radius+1.8
  return !contact(g,a,o,d,safe)
}

export function launch(g,a,o,yaw,pitch){
  const speed=B.rocket.speed
  const d={x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)}
  const rocket={...o,vx:d.x*speed,vy:d.y*speed,vz:d.z*speed,id:++g.rocketId,age:0,owner:a}
  g.rockets.push(rocket)
  const target=point(o,d,100)
  g.emit('shot',a,o,{weapon:9,tx:target.x,ty:target.y,tz:target.z,rocket:rocket.id})
}

export function updateRockets(g,dt){
  for(let i=g.rockets.length-1;i>=0;i--){
    const r=g.rockets[i]
    const dir={x:r.vx*dt,y:(r.vy-.5*B.rocket.gravity*dt)*dt,z:r.vz*dt}
    const distance=Math.hypot(dir.x,dir.y,dir.z)
    dir.x/=distance;dir.y/=distance;dir.z/=distance
    const hit=contact(g,r.owner,r,dir,distance)
    const pos=point(r,dir,hit?.time??distance)
    r.age+=dt
    if(hit||r.age>=B.rocket.life){
      g.rockets.splice(i,1)
      explode(g,r.owner,pos,hit,null)
    }else{
      Object.assign(r,pos)
      r.vy-=B.rocket.gravity*dt
    }
  }
}
