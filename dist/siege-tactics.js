// Tactical queries run against the physical cover and the team's last
// observations. Positions, delays and aim skill vary per operator.
import {eye,peek} from './lean.js'
import {weapons} from './balance.js'

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const near=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y)
const yaw=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z)
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const rand=(a,b)=>a+Math.random()*(b-a)
const point=(x,z,y=0)=>({x,z,y})
const angles=[-1,1]

// Sense period, half field of view, reaction range, aim error multiplier,
// aim speed, cover search radius, and radio memory in seconds.
const grades=[
  [.21,1.04,.73,1.19,1.59,3.42,1.35,1.12],
  [.16,1.21,.54,.91,1.24,4.27,2.1,1.69],
  [.118,1.36,.37,.68,.89,5.47,2.75,2.81],
  [.087,1.49,.25,.48,.68,6.24,3.44,3.38],
  [.066,1.56,.16,.34,.49,7.62,3.96,4.21]
]
export function skill(g,a){
  const level=clamp(g.multiplayer||a.team===1?Math.round(g.difficulty||3):3,1,5)
  const [sense,cone,lo,hi,error,slew,radius,recall]=grades[level-1]
  return {level,sense,cone,lo,hi,error,slew,radius,recall}
}

export function face(a,p,dt,combat=false){
  const origin=eye(a),angle=wrap(yaw(origin,p)-a.yaw)
  const pitch=clamp(Math.atan2(p.y-origin.y,dist(origin,p)),-1.47,1.47)
  const cap=dt*(combat?(a.order?.skill.slew||5.5):3.92)
  a.yaw+=clamp(angle,-cap,cap)
  a.pitch=clamp(a.pitch+clamp(pitch-a.pitch,-cap*.72,cap*.72),-1.47,1.47)
  return Math.abs(angle)<.065&&Math.abs(a.pitch-pitch)<.049
}

export function observe(ai,a){
  const g=ai.g,now=g.elapsed,o=eye(a),s=a.order,k=s.skill
  a.searchAt=now+rand(.8,1.29)*k.sense
  let target=null,cost=Infinity,clue=null,priority=0,hit=null
  for(const b of g.actors){
    if(!b.alive||b.team===a.team)continue
    const d=near(a,b),noise=b.noise
    // The last sensor ping is a stored chest position, not a moving
    // target. Even an expert must acquire a sight line to engage.
    if(b.markedUntil>now&&b.lastSpot){
      const strength=1+2/(1+near(a,b.lastSpot))
      if(strength>priority){
        clue={...b.lastSpot,at:now,source:'ping'};priority=strength
      }
    }else if(noise?.until>now&&near(a,noise)<noise.radius){
      const sound=1-near(a,noise)/noise.radius
      if(sound>priority&&(sound>.46||!g.wall(o,eye(noise)))){
        const uncertainty=(1.5-sound)*k.error
        clue=point(noise.x+rand(-1,1)*uncertainty,noise.z+rand(-1,1)*uncertainty,noise.y+1.16)
        clue.at=noise.at;clue.source='sound';priority=sound
      }
    }
    const focused=a.target===b,pressure=a.attacker===b.id&&now-a.hitAt<1.3
    if(d>2.65&&!focused&&!pressure&&Math.abs(wrap(yaw(a,b)-a.yaw))>k.cone)continue
    const score=d*(focused?.63:pressure?.8:1)*(b.progress>0?.42:1)
    if(score>=cost)continue
    const head=eye(b)
    let aim=point(b.x+(head.x-b.x)*.62,b.z+(head.z-b.z)*.62,head.y-(b.stance==='prone'?.105:.29))
    if(g.wall(o,aim)){
      if(g.wall(o,head))continue
      aim=head
    }
    cost=score;target=b;hit=aim
  }
  if(a.target!==target){
    if(!target&&a.burst&&a.aimAt){
      // Finish a very short burst at a closing angle. No tracking
      // through a wall and no starting fire from radio intel alone.
      const panel=g.wall(o,a.aimAt)?.box?.panel
      if(panel&&!panel.reinforced)s.followThrough=now+.17
    }
    a.target=target;a.burst=0
    a.reaction=rand(k.lo,k.hi)*s.tempo
    if(target){
      if(target.markedUntil>now||target.id===s.lastId&&s.seenAt>now-.81)a.reaction*=.78
      a.reaction+=Math.min(.25,Math.abs(wrap(yaw(a,target)-a.yaw))*.125)
      s.watch=null;s.focusTime=now
      s.nextCover=now+.14;s.corner=null
    }
    a.shift=0
  }
  if(hit){
    const gap=now-s.seenAt
    if(target.id===s.lastId&&gap>0&&gap<.36&&near(s.sighting,hit)<gap*5.7){
      // Correct for observation latency on a continuous, visible strafe.
      const lead=k.sense*(.11+.083*k.level)/gap
      a.aimAt=point(hit.x+(hit.x-s.sighting.x)*lead,hit.z+(hit.z-s.sighting.z)*lead,hit.y)
    }else a.aimAt=hit
    s.lastId=target.id;s.seenAt=now;s.sighting=hit
    ai.calls[a.team]=a.memory={...hit,at:now,source:'visual'}
  }else{
    const call=ai.calls[a.team]
    if(!clue&&call&&now-call.at<k.recall)clue=call
    if(clue&&(!a.memory||a.memory.at<clue.at))a.memory=clue
  }
}

// Compare several nearby refuges at runtime, including doors that have
// just been opened. We need an unobstructed retreat and a shot from one
// edge of cover without exposing the whole operator. Reject unwalkable,
// occupied and unsupported positions before doing any expensive ray tests.
export function cover(ai,a,threat){
  const {g,grid}=ai,s=a.order,k=s.skill
  if(a.airborne||a.rope||a.y>10.7||a.stance==='prone'||a.progress)return null
  const aim=yaw(a,threat),right=Math.cos(aim),back=Math.sin(aim)
  let best=null,score=0
  for(const sign of angles){
    let found=false
    for(let i=1;i<=Math.ceil(k.radius/.32);i++){
      const along=i*.32*sign,retreat=Math.abs(along)*.12
      const x=a.x+along*right+retreat*back,z=a.z-along*back+retreat*right
      const node=grid.nearest(point(x,z,a.y),0)
      if(!node||grid.gates[node]||Math.abs(grid.h[node]-a.y)>.22)break
      const standing=point(x,z,a.y+1.6)
      const hidden=g.wall(threat,standing)
      if(!hidden&&!g.wall(threat,point(x,z,a.y+1.02)))continue
      if(g.actors.some(b=>b!==a&&b.alive&&b.team===a.team&&near(point(x,z,a.y),b)<.86))continue
      if(g.wall(point(a.x,a.z,a.y+.45),point(x,z,a.y+.45)))break
      const slit=hidden&&!g.wall(threat,point(x-.335*sign*right,z+.335*sign*back,a.y+1.54))
      const hard=hidden&&!hidden.box?.panel||hidden?.box?.panel?.reinforced
      const value=(hidden?4:2)+(slit?2:0)+(hard?1.5:0)-i*.14+rand(0,.73)
      if(value>score){
        score=value
        best={p:point(x,z,a.y),axis:slit?-sign:0,low:!hidden,
          threat:{...threat},reach:g.elapsed+1.7,side:sign}
      }
      if(found||slit)break
      found=true
    }
  }
  return best
}

// Breaking contact has a finite duration. Hold the safe side through a
// reload, then re-check the same angle by leaning, standing or stepping
// out. A new threat from the other side cancels the manoeuvre.
export function withdraw(ai,a,dt){
  const s=a.order,c=s.refuge,g=ai.g
  if(!c)return null
  if(a.airborne||a.rope||g.elapsed>c.reach+3||
     a.target&&Math.abs(wrap(yaw(a,c.threat)-yaw(a,a.aimAt)))>1.28){
    s.refuge=null;return null
  }
  const d=dist(a,c.p)
  if(!c.arrived){
    if(d>.17&&g.elapsed<c.reach){
      const speed=Math.min(2.88,d/dt)
      face(a,c.threat,dt,true)
      return {vx:(c.p.x-a.x)*speed/d,vz:(c.p.z-a.z)*speed/d}
    }
    c.arrived=true;c.until=g.elapsed+rand(.34,.84)
  }
  if(g.elapsed<c.until||a.reload>.18){
    if(c.low||a.reload)ai.change(a,'crouch')
    face(a,c.threat,dt)
    return {}
  }
  ai.change(a,'stand')
  if(c.axis)g.lean(a,c.axis)
  if(a.target||g.elapsed>c.until+1.04){
    s.refuge=null
    if(c.axis)s.peek={side:c.axis,until:g.elapsed+1.02}
    return null
  }
  face(a,c.threat,dt,true)
  if(c.axis||c.low)return {aim:true}
  return {vx:-c.side*Math.cos(a.yaw)*.93,vz:c.side*Math.sin(a.yaw)*.93,aim:true}
}

export function duel(ai,a,dt){
  const g=ai.g,t=a.target,s=a.order,k=s.skill
  const d=near(a,t),aim=a.aimAt,now=g.elapsed
  const on=face(a,aim,dt,true)
  a.reaction-=dt;a.shift-=dt
  const underFire=now-a.hitAt<1.16
  if(now>s.nextCover&&(a.reload||underFire||a.reaction>.18&&now-s.focusTime>1.37)){
    s.nextCover=now+rand(2.8,4.53)
    s.refuge=cover(ai,a,aim)
    if(s.refuge)return withdraw(ai,a,dt)||{}
  }
  if(a.shift<=0){
    a.side=-a.side
    a.shift=rand(.63,1.22)
    if(!a.airborne&&!a.rope){
      ai.change(a,a.reload||underFire||a.hp<=43||Math.random()<.3?'crouch':'stand')
      if(d>3&&Math.random()<.37){
        const sight=peek(g,a,a.side)
        if(!g.wall(sight,aim))s.peek={side:a.side,until:now+rand(.49,1.09)}
      }
    }
  }
  const weapon=weapons[a.weapon],cmd={}
  if(s.peek?.until>now)g.lean(a,s.peek.side)
  else if(!a.airborne&&!a.rope&&a.y<10.7&&a.stance!=='prone'&&d>1){
    const strafe=(a.reload?1.53:.72)*a.side
    const retreat=a.reload?1.26:weapon.pellets&&d>8?-1.21:0
    const vx=Math.cos(a.yaw)*strafe+Math.sin(a.yaw)*retreat
    const vz=-Math.sin(a.yaw)*strafe+Math.cos(a.yaw)*retreat
    const at=point(a.x+vx*.43,a.z+vz*.43,a.y)
    if(ai.grid.nearest(at,0)){cmd.vx=vx;cmd.vz=vz}
    else a.side*=-1
  }
  if(on&&a.reaction<=0&&(!a.reload||weapon.tube)&&a.cooldown<=1e-7&&a.ammo&&!g.wall(eye(a),aim)){
    const scope=a.weapon===2
    if(!a.burst){
      a.burst=weapon.pellets?Math.min(2,a.ammo):weapon.rpm<250?1:Math.floor(rand(2,d>12?4:5.9))
      s.bias=rand(-.32,.32)
    }
    const angle=(scope?.37:weapon.pellets?.41:.55)+d*(scope?.015:.03)+t.speed*.032
    const drift=angle*k.error*(a.stance==='crouch'?.9:1)*(underFire?1.13:1)
    cmd.fire=true;cmd.aim=true
    cmd.errorX=Math.atan2((rand(-.92,.92)+s.bias)*drift,d)
    cmd.errorY=Math.atan2(rand(-.63,.52)*drift,d)
    if(!--a.burst)a.reaction=rand(k.lo,k.hi)*1.34
  }
  return cmd
}

// A fresh ping, radio report or close footfall on the next storey
// can justify a brief burst through an unarmoured deck. Lock the aim
// to that old observation. A new position needs a new observation.
export function crossDeck(ai,a,dt){
  const g=ai.g,s=a.order,k=s.skill,now=g.elapsed
  if(!s.suppress){
    const cue=a.memory
    if(!cue||now-cue.at>1.07||s.retryDeck>now||a.ammo<2||
       Math.abs(cue.y-(a.y+1.03))<2.32||dist(a,cue)>7.2)return
    s.retryDeck=now+.46
    if(cue.source==='sound'&&dist(a,cue)>4.25)return
    const hit=g.wall(eye(a),cue)
    const panel=hit?.box?.panel
    if(!panel||panel.axis!=='y'||panel.reinforced||Math.random()>.34+.11*k.level)return
    const error=(cue.source==='sound'?.58:.24)*k.error
    const p=point(cue.x+rand(-error,error),cue.z+rand(-error,error),cue.y)
    s.suppress={p,ready:now+rand(k.lo,k.hi),until:now+1.34,left:k.level<3?2:3}
    s.retryDeck=now+rand(3.4,5.7)
  }
  const c=s.suppress
  if(c.until<now||!c.left||g.actors.some(b=>b!==a&&b.team===a.team&&b.alive&&
    Math.abs(c.p.y-b.y)<1.82&&dist(b,c.p)<.88)){
    s.suppress=null
    return
  }
  const on=face(a,c.p,dt,true)
  const fire=on&&now>=c.ready&&a.cooldown<=0
  if(fire)c.left--
  const spread=.048*k.error
  return {aim:true,fire,errorX:rand(-spread,spread),errorY:rand(-spread,spread)}
}
