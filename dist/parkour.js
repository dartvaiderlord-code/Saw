// Heights in world metres. The same trajectory drives the body, hands and eye.
const clamp=n=>Math.max(0,Math.min(1,n))
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)}
function overlaps(x,z,b,r=.32){
  const dx=Math.max(b.x0-x,x-b.x1,0),dz=Math.max(b.z0-z,z-b.z1,0)
  return dx*dx+dz*dz<r*r
}
function clear(g,x,y,z){
  for(const b of g.nearby(x,z)){
    if(b.h<=y+.025||(b.low??0)>y+1.81)continue
    if(overlaps(x,z,b))return false
  }
  return true
}
function position(v,t){
  const advance=smooth((t-.13)/.74)
  const x=v.x+(v.endX-v.x)*advance,z=v.z+(v.endZ-v.z)*advance
  const y=t<.43?v.y+(v.peak-v.y)*smooth(t/.43):v.peak+(v.endY-v.peak)*smooth((t-.51)/.49)
  return {x,y,z}
}
function route(g,a){
  const x=a.x,y=a.y||0,z=a.z,s=-Math.sin(a.yaw),c=-Math.cos(a.yaw)
  let obstacle,entry
  for(let i=1;i<=16&&!obstacle;i++){
    const t=i*.08,X=x+t*s,Z=z+t*c
    for(const b of g.nearby(X,Z)){
      if(b.h<y+.34||(b.low??0)>y+1.7||!overlaps(X,Z,b,.12))continue
      if(b.h-y>1.73)return null
      obstacle=b;entry=t;break
    }
  }
  if(!obstacle)return null
  const top=obstacle.h
  // Vault a fence, mantle a wide crate. Validate the exit and head clearance
  // along the curve to keep a neighbouring wall from becoming a shortcut.
  let crest
  for(let i=1;i<28;i++){
    const reach=entry+i*.09
    if(reach>2.98)break
    const X=x+s*reach,Z=z+c*reach
    const inside=overlaps(X,Z,obstacle,.35)
    const endY=g.ground(X,Z,top+.12)
    if(endY<y-1.5||endY>top+.14||!clear(g,X,endY,Z))continue
    if(inside&&endY<top-.03)continue
    if(inside&&(!overlaps(X,Z,obstacle,.02)||i<7))continue
    const plan={x,y,z,endX:X,endZ:Z,endY,progress:0,peak:top+.17,
      duration:.48+.16*(top-y)+.057*reach}
    let ok=true
    for(let k=1;k<=24;k++){
      const p=position(plan,k/24)
      for(const b of g.nearby(p.x,p.z)){
        if(b===obstacle||b.h<=p.y+.03||(b.low??0)>p.y+1.85)continue
        if(overlaps(p.x,p.z,b,.29)){ok=false;break}
      }
      if(!ok)break
    }
    if(!ok)continue
    if(inside){crest ||=plan;continue}
    return plan
  }
  return crest
}

export function parkourHint(g,a){
  if(!a.alive||a.flight||a.vehicle||a.airborne||a.vault||a.progress||a.reload||a.healing||g.phase==='end'||g.phase==='buy')return ''
  const v=route(g,a)
  return v?(v.endY>v.y+.28?'Забраться':'Перелезть'):''
}

export function jumpGround(g,a){
  if(!a?.alive||a.airborne||a.flight||a.vehicle||a.vault||a.progress||g.phase==='end'||g.phase==='buy')return false
  a.inspectAt=a.checkAt=null
  const v=route(g,a)
  if(v){
    a.vault=v;a.reload=0;a.vy=0;a.healing=null
    g.emit('vault',a)
  }else{
    a.vy=5.43;a.airborne=true
    g.emit('jump',a)
  }
  return true
}
export function tickParkour(g,a,vx,vz,dt){
  const v=a.vault
  if(v){
    v.progress=Math.min(1,v.progress+dt/v.duration)
    const p=position(v,v.progress)
    a.speed=Math.hypot(p.x-a.x,p.z-a.z)/dt
    a.x=p.x;a.y=p.y;a.z=p.z
    if(v.progress>=1){
      a.vault=null;a.vy=0
      g.emit('land',a,{x:p.x,y:p.y+.04,z:p.z},{speed:2.9})
    }
    return true
  }
  if(!a.airborne)return false
  const y=a.y||0
  a.vy-=15.6*dt
  let next=y+dt*a.vy
  if(a.vy>0){
    for(const b of g.nearby(a.x,a.z)){
      if(b.low!=null&&b.low>=y+1.72&&b.low<next+1.81&&overlaps(a.x,a.z,b)){
        next=b.low-1.81;a.vy=0
      }
    }
  }
  const ground=g.ground(a.x,a.z,y+.085)
  if(next<=ground&&a.vy<=0){
    g.emit('land',a,{x:a.x,y:ground+.04,z:a.z},{speed:-a.vy})
    a.y=ground;a.airborne=false;a.vy=0
  }else a.y=next
  return false
}
