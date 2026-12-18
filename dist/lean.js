// Shoulder, eye, and ray tests rotate around a single pivot. Leaning never
// moves the feet, changes yaw/pitch, or translates the actor's ground circle.
export const leanAngle=.405
export const hip=a=>a.stance==='crouch'?.372:.804
const clamp=x=>Math.max(-1,Math.min(1,x||0))
const allowed=(g,a)=>a.alive!==false&&g.mode==='siege'&&g.phase!=='end'&&
  a.stance!=='prone'&&!a.progress&&!a.airborne&&!a.rope&&a.reconId==null&&!(a.boardUntil>g.elapsed)
export function lean(g,a,axis){
  const ok=allowed(g,a)
  a.leanInput=ok?clamp(axis):0
  if(!ok)a.lean=0
  return ok
}
function origin(a,t){
  const p={x:a.x,y:(a.y||0)+(a.eyeHeight??1.6),z:a.z}
  if(!t)return p
  const h=(a.eyeHeight??1.6)-hip(a),theta=leanAngle*t
  const x=h*Math.sin(theta)+.033*t
  p.x+=x*Math.cos(a.yaw)
  p.z-=x*Math.sin(a.yaw)
  p.y+=h*(Math.cos(theta)-1)
  return p
}
export function eye(a){return origin(a,a.lean)}
function safe(g,a,axis){
  if(!axis)return 0
  const target=origin(a,axis)
  const dx=target.x-a.x,dz=target.z-a.z
  const y=(a.y||0)+(a.eyeHeight??1.6)
  let t=1
  // Sweep a helmet along the lean arc, including the near-plane corners.
  // All points on the arc lie between these vertical limits.
  const pad=.165
  if(g.nearby){
    for(const b of g.nearby(a.x,a.z)){
      if(b.h<target.y-.143||b.low>y+.195)continue
      const x=a.x,z=a.z
      const x0=b.x0-pad,x1=b.x1+pad,z0=b.z0-pad,z1=b.z1+pad
      if(x<x0&&target.x<x0||x>x1&&target.x>x1||z<z0&&target.z<z0||z>z1&&target.z>z1)continue
      const tx0=(x0-x)/(dx||1e-12),tx1=(x1-x)/(dx||1e-12)
      const tz0=(z0-z)/(dz||1e-12),tz1=(z1-z)/(dz||1e-12)
      const entry=Math.max(0,Math.min(tx0,tx1),Math.min(tz0,tz1))
      if(entry<t&&entry<=Math.min(Math.max(tx0,tx1),Math.max(tz0,tz1)))t=entry
    }
  }else if(g.wall){
    const hit=g.wall(origin(a,0),target)
    if(hit)t=Math.max(0,hit.time-pad/Math.hypot(dx,dz))
  }
  // sin(t) is concave throughout this range. Convert a clipped displacement
  // to an angle conservatively so a thin destructible panel cannot be crossed.
  return t>=1?axis:t*axis*Math.sin(leanAngle)/leanAngle
}
export function peek(g,a,axis){
  return origin(a,allowed(g,a)?safe(g,a,clamp(axis)):0)
}
export function tickLean(g,a,dt){
  if(!allowed(g,a)){a.lean=a.leanInput=0;return}
  const current=clamp(a.lean),target=clamp(a.leanInput)
  const t=target+(current-target)*Math.exp(-(target?17:22)*dt)
  a.lean=safe(g,a,Math.abs(t-target)<.001?target:t)
}
