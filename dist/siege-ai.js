import {face,observe,duel,withdraw,skill,crossDeck} from './siege-tactics.js'
import {eye} from './lean.js'
import {orders,defenseGoal,alternateBreach} from './siege-orders.js'
import {activate} from './devices.js'
import {weapons} from './balance.js'
import {SiegeGrid} from './siege-grid.js'
export {SiegeGrid}

const H=3.6,roof=3*H
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const near=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y)
const yaw=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z)
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const rand=(a,b)=>a+Math.random()*(b-a)
const point=(x,z,y=0)=>({x,z,y})

function walk(a,d,speed){
  const scale=speed/Math.max(.08,dist(a,d))
  return {vx:(d.x-a.x)*scale,vz:(d.z-a.z)*scale}
}
function findClosest(items,p,valid=()=>true){
  let best=null,d=Infinity
  for(const b of items)if(valid(b)&&near(p,b)<d){d=near(p,b);best=b}
  return best
}

export class SiegeAI{
  constructor(g){
    this.g=g
    this.grid=new SiegeGrid(g)
    this.thresholds=g.map.doors.concat(g.map.archways||[])
    this.spans=g.map.spans&&new Set(g.map.spans)
    this.calls=[]
    this.assigned=new Set()
    this.started=null
    this.strategy=Math.random()<.5?-1:1
    this.flank=Math.random()<.5?-1:1
    // Swap duties between members with compatible tools. Neither the
    // roof insertion nor the assault lead belongs to a fixed callsign.
    this.assaultPlan=[0,1,2,3,4]
    if(Math.random()<.5){this.assaultPlan[0]=3;this.assaultPlan[3]=0}
    if(Math.random()<.5){this.assaultPlan[1]=4;this.assaultPlan[4]=1}
  }

  retune(){
    for(const a of this.g.actors)if(a.order)a.order.skill=skill(this.g,a)
  }
  observe(a){observe(this,a)}
  orders(a){orders(this,a)}

  advance(a,goal,speed=2.88){
    const {g,grid}=this
    if(!goal||a.airborne||near(a,goal)<.124)return {}
    if(grid.revision!==g.map.revision&&grid.updateAt<=g.elapsed)grid.plan()
    const s=a.order
    if(goal!==a.goal||g.elapsed>=a.nextPath||s.rev!==grid.revision&&g.elapsed>=s.refresh){
      const path=grid.request(a,goal)
      if(path===null)return {}
      a.goal=goal
      a.path=path
      if(grid.failed&&goal===s.home&&a.team===g.attack){
        const alternative=grid.reachableSite(a)
        if(alternative)s.home=alternative
        else alternateBreach(this,a)
      }
      s.rev=grid.revision;s.refresh=g.elapsed+rand(.38,.8)
      a.nextPath=g.elapsed+rand(1.3,2.5)
    }
    // A broken floor may drop the operator onto furniture instead of
    // a mapped landing. Duck below the ceiling and step off the prop.
    if(!a.path.length&&a.y>-H+.34&&!grid.nearest(a,1)){
      const level=H*Math.floor((a.y+.06)/H)
      if(!s.escapeProp||g.elapsed>s.escapeProp.until){
        let exit=null,cost=Infinity
        const y=a.y+.14
        for(let i=0;i<12;i++){
          const angle=i*Math.PI/6
          const j=grid.nearest(point(a.x+Math.sin(angle)*1.28,a.z+Math.cos(angle)*1.28,level),3)
          if(!j||grid.gates[j])continue
          const p=grid.point(j)
          if(g.wall({x:a.x,z:a.z,y},{x:p.x,z:p.z,y}))continue
          const d=dist(a,p)+dist(p,goal)*.52
          if(d<cost){cost=d;exit=p}
        }
        s.escapeProp={exit,until:g.elapsed+.83}
      }
      if(s.escapeProp.exit){
        g.stance(a,a.y-level>2.05?'prone':'crouch')
        s.decide=g.elapsed+.8
        return walk(a,s.escapeProp.exit,2.12)
      }
    }
    while(a.path.length&&dist(a,a.path[0])<.124)a.path.shift()
    return a.path.length?walk(a,a.path[0],speed):{}
  }

  change(a,stance){
    if(stance!==a.stance&&this.g.elapsed>=a.order.decide&&!a.rope&&!a.airborne){
      this.g.stance(a,stance)
      a.order.decide=this.g.elapsed+.7
    }
  }

  // Shoot three separate intact slats before committing to a boarded
  // passage. Physical traces decide which boards actually come away.
  planks(a,p,dt){
    const rows=p.rows
    let row=-1
    for(let i=0;i<rows;i++){
      const k=(Math.floor(rows*.51)+i)%rows
      if(p.cells[k*p.cols]){row=k;break}
    }
    if(row<0)row=p.cells.findIndex(Boolean)/p.cols|0
    const aim=point(p.x,p.z,p.low+(row+.5)*(p.h-p.low)/rows)
    if(p.axis==='x')aim.z+=clamp(a.z-p.z,-p.d*.31,p.d*.31)
    else aim.x+=clamp(a.x-p.x,-p.w*.31,p.w*.31)
    const block=this.g.wall(eye(a),aim)
    if(block&&block.box?.panel!==p)return null
    return {aim:true,fire:face(a,aim,dt,true)}
  }

  // A broad opening has two exposed edges. The first operator checks the
  // visible angles beyond the threshold while a teammate crosses under
  // cover. Do not stop the entire squad in the middle of an open hall.
  sweep(a,p,next){
    const {g}=this,s=a.order,key=p.axis,across=key==='x'?'z':'x'
    const half=(key==='x'?p.d:p.w)*.5
    const offset=p[key]-a[key],depth=Math.abs(offset)
    if(depth<1.15||depth>3.55||Math.abs(p[across]-a[across])>half+.19||
       (next[key]-a[key])*Math.sign(offset)<dist(a,next)*.55)return
    const peer=g.actors.some(b=>b!==a&&a.team===b.team&&b.alive&&b.order?.corner?.span===p&&
      b.order.corner.until>g.elapsed&&near(a,b)<4.5)
    if(peer){s.checked.add(p);return}
    const side=a[across]>p[across]?1:-1
    const angles=[]
    for(const sign of [side,-side]){
      const aim=point(p.x,p.z,p.y+1.22)
      aim[key]+=Math.sign(offset)*.84
      aim[across]+=sign*(half-.45)
      if(!g.wall(eye(a),aim))angles.push(aim)
    }
    if(!angles.length)return
    s.checked.add(p)
    const [aim,other]=angles,duration=other?rand(.81,1.18):rand(.47,.69)
    s.corner={aim,other,span:p,start:g.elapsed,until:g.elapsed+duration,
      side:Math.sin(yaw(a,aim)-yaw(a,p))>0?-1:1}
  }

  // A free hand on the corner: stop short, check the more exposed
  // angle, then cross. Don't repeat the same check every few frames.
  clearAngle(a,goal,dt){
    const {g}=this,s=a.order
    if(!s.corner&&g.elapsed>s.nextCheck){
      s.nextCheck=g.elapsed+.33
      const next=a.path[0]
      if(!next)return
      for(const p of this.thresholds){
        if(Math.abs(p.y-a.y)>.3||s.checked.has(p))continue
        if(this.spans?.has(p)){
          this.sweep(a,p,next)
          if(s.corner)break
          continue
        }
        const d=dist(a,p)
        if(d<1.2||d>3.45||Math.abs(wrap(yaw(a,next)-yaw(a,p)))>.69)continue
        const aim=point(p.x,p.z,p.y+1.22)
        const hit=g.wall(eye(a),aim)
        if(hit&&(!p.panel||hit.box?.panel!==p.panel))continue
        s.checked.add(p)
        const side=Math.sin(yaw(a,p)-a.yaw)>0?-1:1
        const nearContact=a.memory&&g.elapsed-a.memory.at<3.3
        s.corner={side,aim,start:g.elapsed,until:g.elapsed+(nearContact?1.47:rand(.66,1.39))}
        break
      }
    }
    const c=s.corner
    if(!c)return
    if(c.until<=g.elapsed){s.corner=null;s.nextCheck=g.elapsed+1.47;return}
    const first=c.span?!c.other||g.elapsed<(c.start+c.until)*.5:g.elapsed-c.start<.64
    g.lean(a,first?c.side:-c.side)
    const focus=a.memory?.at>g.elapsed-1.55?a.memory:first||!c.other?c.aim:c.other
    face(a,focus,dt)
    return {aim:true}
  }

  moveTo(a,goal,dt,pace){
    if(!goal)return {}
    const {g}=this,s=a.order,attack=g.attack===a.team
    const live=g.phase==='live'
    const pressure=a.memory?.at>g.elapsed-2.9
    const inside=g.map.inside(a.x,a.z,0,a.y)
    const crossing=s.tunnel&&a.y<-.34&&!pressure
    const rushing=live&&s.interceptor&&goal===s.rush?.p
    const quiet=live&&!rushing&&!crossing&&g.time>23&&(inside||dist(a,g.map.site)<16)&&(!pressure||a.role===2||s.lurker&&!s.recalled)
    const fast=!live||g.time<23||rushing
    const speed=fast?(pace||3.22):crossing?2.94:quiet?1.48:s.tempo*(inside?2.13:2.52)
    this.change(a,quiet&&a.role===2?'crouch':'stand')
    const cmd=this.advance(a,goal,speed),gate=a.path[0]?.gate
    if(rushing&&(gate?.exterior||!g.map.inside(a.x+(cmd.vx||0)*.1,a.z+(cmd.vz||0)*.1,.1,a.y))){
      // An opened exterior shortcut is not part of the interior push.
      s.rush.until=0
      return {}
    }
    if(gate&&gate.removed<gate.cells.length&&dist(a,gate)<4.55){
      const cut=this.planks(a,gate,dt)
      if(cut)return cut
    }
    if(live&&!rushing&&!crossing&&g.time>22&&g.elapsed-this.started<93&&(attack||a.role>=2)){
      const cover=this.clearAngle(a,goal,dt)
      if(cover)return cover
    }
    if(a.memory&&a.memory.at>g.elapsed-s.skill.recall&&dist(a,a.memory)>.8)face(a,a.memory,dt)
    else if(cmd.vx||cmd.vz){
      let aim=point(a.x+cmd.vx,a.z+cmd.vz,a.y+1.48)
      if(a.path.length>1&&dist(a,a.path[0])<.95)aim={...a.path[1],y:a.y+1.48}
      face(a,aim,dt)
    }
    // A quiet walk is slower than contact separation. Recover normal
    // pace at a crowded pinch point instead of deadlocking two allies.
    if(quiet){
      if(g.actors.some(b=>b!==a&&b.team===a.team&&b.alive&&near(a,b)<.82)){
        if(cmd.vx||cmd.vz){cmd.vx*=1.84;cmd.vz*=1.84}
      }else cmd.walk=true
    }
    return cmd
  }

  // A rope really carries the bot. It has to open the boards with the
  // same tool, climb motor and clearance check as a human player.
  climb(a,dt){
    const g=this.g,s=a.order,r=a.rope,t=s.tasks[0]
    const p=t?.panel||r.panel||point(r.x-r.nx,r.z-r.nz,r.top+.65)
    if(t?.action==='window'&&a.y>=Math.round(p.low/H)*H-.05){
      if(p.removed===p.cells.length){
        if(g.rappel(a))s.tasks.shift()
        else t.action='roof'
      }else if(g.elapsed>t.start+61||!a.ammo&&!a.reserve)t.action='roof'
      else{
        // Cutting separate slats with gunfire avoids a close-range blast
        // while suspended. Choose an intact row even after another breach.
        return this.planks(a,p,dt)||{}
      }
      return {}
    }
    if(a.y<r.top-.062){
      g.climb(a,1,0,dt)
      face(a,p,dt)
      return {}
    }
    if(g.rappel(a)){
      s.tasks.length=0
      s.tried=[]
    }
    return {}
  }

  // Cut a hatch, wait away from its edge, then move intentionally into
  // the gap. Replan toward another hatch if the first is protected.
  rooftop(a,dt){
    const {g}=this,s=a.order
    s.tried??=[]
    if(!s.hatch){
      s.hatch=findClosest(g.map.panels,a,
        p=>p.kind==='hatch'&&p.h>roof-.1&&(!p.reinforced||a.gadget==='thermal')&&!s.tried.includes(p.id))
      if(!s.hatch){
        // Last resort after destroyed/disabled charges: walk off the roof
        // above a clear side courtyard to rejoin the ground team.
        const exit=g.map.roofExit
        const dir=exit?Math.sign(exit.z):a.z<0?-1:1
        s.edge??=point(exit?.x??5*dir,exit?.z??19.51*dir,roof)
        if(a.z*dir<s.edge.z*dir-.2||Math.abs(a.x-s.edge.x)>.6)return this.moveTo(a,s.edge,dt)
        return {vz:dir*2.6}
      }
      s.edge=null
      s.lip=point(s.hatch.x+1.64,s.hatch.z,roof)
      s.arrived=0
    }
    const p=s.hatch
    if(near(a,s.lip)>.64&&dist(a,p)>1.98)return this.moveTo(a,s.lip,dt)
    if(!s.arrived)s.arrived=g.elapsed
    const on=face(a,p,dt)
    if(p.removed===p.cells.length){
      a.pitch=clamp(a.pitch,-1.42,-.32)
      return walk(a,p,2.38)
    }
    if(on&&!s.detonateAt&&a.gadgetReady<=g.clock&&activate(g,a,a.gadget!=='thermal'||!a.charges,p)){
      s.pending=p
      return {}
    }
    if(g.elapsed-s.arrived>4.7){
      s.tried.push(p.id)
      s.detonateAt=s.hatch=null
    }
    return {}
  }

  task(a,dt){
    const g=this.g,s=a.order,t=s.tasks[0]
    if(!t)return null
    const {p,panel,action}=t
    t.start??=g.elapsed
    if(g.elapsed-t.start>(action==='hold'?38:t.timeout)||action==='wall'&&(
       panel.removed>panel.cells.length*.35||panel.reinforced&&(g.attack!==a.team||a.gadget!=='thermal'))){
      s.tasks.shift()
      return {}
    }
    if(action==='board'&&!panel.removed){s.tasks.shift();return {}}
    if(near(a,p)>t.radius){
      const cmd=this.moveTo(a,p,dt,g.phase==='prep'?3.2:2.60)
      if(g.phase==='prep'&&!a.path.length&&!cmd.vx&&!cmd.vz){
        t.blocked??=g.elapsed
        if(g.elapsed>t.blocked+1.4){
          // A team-mate may have closed the only door to this corridor.
          // Deploy the electronic device here instead of waiting outside.
          if(action==='place'&&a.gadgetReady<=g.clock)activate(g,a)
          s.tasks.shift()
        }
      }else t.blocked=null
      return cmd
    }
    if(action==='hold'){
      t.until??=g.elapsed+t.timeout
      if(t.until>g.elapsed){
        face(a,a.memory?.at>g.elapsed-2?a.memory:panel,dt)
        this.change(a,'crouch')
        g.lean(a,a.side)
        return {aim:true}
      }
    }
    if(action==='board'){
      // Wait for the reinforcement team to pass the doorway. Covering
      // the adjoining passage also lets a defender notice moving drones.
      if(g.phase==='prep'&&g.elapsed<8.2&&panel.removed){
        face(a,panel,dt)
        g.lean(a,a.side)
        return {aim:true}
      }
      if(panel.removed&&dist(a,panel)<2.4&&g.phase==='prep'){
        if(!face(a,panel,dt))return {}
        if(g.map.nearBarricade(g,a)===panel)g.barricade(a,panel)
      }
    }
    if(action==='window'||action==='roof'||action==='terrace'){
      this.change(a,'stand')
      face(a,p.panel||point(p.x-p.nx,p.z-p.nz,1.33),dt)
      g.rappel(a)
      return {}
    }
    if(action==='place'||action==='wall'){
      // Fully align the tool before the timed installation begins.
      if(panel&&!face(a,panel,dt))return {}
      if(a.gadgetReady>g.clock||a.reload)return {}
      const attacker=a.team===g.attack
      const hard=attacker&&a.gadget==='thermal'&&a.charges>0
      if(activate(g,a,action==='wall'&&!hard,panel)){
        if(attacker)s.pending=panel
      }
    }
    s.tasks.shift()
    return {}
  }

  retreat(a){
    const s=a.order,g=this.g
    const charge=g.devices.find(d=>d.owner===a&&d.kind==='charge'&&d.panel===s.pending)
    s.pending=null
    if(!charge)return
    s.stop=charge.detonateAt+.06;s.charge=charge;s.escape=null
    if(s.hatch===charge.panel)s.detonateAt=charge.detonateAt
    if(charge.panel.kind==='floor'&&a.y>=charge.at.y-.1){
      s.drop={at:charge.at,end:g.elapsed+6}
    }
    const heading=dist(a,charge)>.1?yaw(charge,a):a.yaw+Math.PI
    for(const dir of [0,.86,-.86,1.44,-1.44,2.1,-2.1,Math.PI]){
      const at=point(charge.x-3.26*Math.sin(heading+dir),charge.z-3.26*Math.cos(heading+dir),a.y)
      if(!this.grid.nearest(at,0)||g.wall(eye(a),eye(at)))continue
      // This is a short backstep before the fuse expires. Reject gaps,
      // barricades and low obstacles locally instead of launching up to
      // eight independent, unbudgeted path searches during a firefight.
      const steps=Math.ceil(dist(a,at)/.18)
      let clear=true
      for(let i=1;i<=steps;i++){
        const node=this.grid.nearest(point(a.x+(at.x-a.x)*i/steps,a.z+(at.z-a.z)*i/steps,a.y),0)
        if(!node||this.grid.gates[node]){clear=false;break}
      }
      if(!clear)continue
      s.escape=at
      break
    }
  }

  drop(a,dt){
    // After the blast, approach the near lip, clear the room below
    // through the gap and only then deliberately leave the floor.
    const {g}=this,s=a.order,drop=s.drop,p=drop.at
    if(g.elapsed>drop.end||a.y<p.y-.5||g.ground(p.x,p.z,p.y+.15)>p.y-1.2){
      s.drop=null
      return null
    }
    const d=dist(a,p)
    face(a,point(p.x,p.z,p.y-H+1.1),dt)
    if(d>1.37)return walk(a,p,2.2)
    drop.peek??=g.elapsed+.76
    if(drop.peek>g.elapsed)return {}
    return walk(a,p,1.67)
  }

  disarm(a,dt){
    // Electronics and reconnaissance units have physical hit volumes.
    // The time the player has to pull a rover away varies by opponent.
    const g=this.g,s=a.order,k=s.skill
    if(!s.device&&(!s.inspect||g.elapsed>s.inspect)){
      s.inspect=g.elapsed+rand(.28,.59)*(k.sense/.118)
      for(const devices of [g.recon,g.devices])for(const d of devices){
        const feed=devices===g.recon
        if(feed?d.team===a.team||!d.alive:d.owner.team===a.team||d.until>g.clock)continue
        if(s.skip===d&&s.ignoreUntil>g.elapsed)continue
        const dist=near(a,d)
        if(dist>(feed?(d.kind==='drone'?3.15+1.25*k.level:7.2+k.level):5.9))continue
        if(Math.abs(wrap(yaw(a,d)-a.yaw))>k.cone*.73||g.wall(eye(a),d))continue
        if(feed){
          const chance=d.kind==='drone'?.09+k.level*.101:.24+k.level*.116
          if(Math.random()>chance)continue
        }
        s.device=d;s.feed=feed
        s.ready=g.elapsed+rand(k.lo,k.hi)+(d.kind==='drone'?.22:0);s.giveUp=s.ready+.74
        break
      }
    }
    const d=s.device
    if(!d)return null
    if(!(s.feed?d.alive:g.devices.includes(d))||g.elapsed>s.giveUp||g.wall(eye(a),d)){
      if(g.elapsed>s.giveUp){s.skip=d;s.ignoreUntil=g.elapsed+3}
      s.device=null
      return null
    }
    const on=face(a,d,dt,true)
    const miss=s.feed?.026*k.error:.008
    return {aim:true,fire:on&&g.elapsed>s.ready,errorX:rand(-miss,miss),errorY:rand(-miss,miss)}
  }

  // A close-range arming cue reveals a panel, not the attacker. Get
  // clear of its footprint, then hold an angle at the opening. This also
  // covers a new overhead line of fire when a roof hatch is breached.
  breachAlert(a,dt){
    const {g}=this,s=a.order,now=g.elapsed
    const d=g.devices.find(d=>d.kind==='charge'&&d.owner.team!==a.team&&
      d.until<=now&&!d.paused&&d.placed+.65-.075*s.skill.level<now&&near(d,eye(a))<5.32)
    if(d&&s.hazard?.placed!==d.placed){
      const t=d.at
      const away=yaw(t,a),at=point(t.x,t.z,d.panel.axis==='y'?t.y:t.y+.05)
      const rush=d.panel.axis==='y'?dist(a,t)<2.58:near(eye(a),t)<2.61
      let exit
      if(rush&&!a.airborne){
        for(const off of [0,-.9,.9,-1.7,1.7,2.6,-2.6]){
          const p=point(t.x-3.3*Math.sin(away+off),t.z-3.3*Math.cos(away+off),a.y)
          const i=this.grid.nearest(p,0)
          if(!i||this.grid.gates[i]||g.wall(eye(a),eye(p))||dist(a,p)>3.45)continue
          exit=p
          break
        }
      }
      s.hazard={placed:d.placed,at,exit,until:d.detonateAt+rand(1.02,2.46)}
    }
    const c=s.hazard
    if(!c||c.until<now)return null
    face(a,c.at,dt,true)
    if(c.exit&&dist(c.exit,a)>.23&&now<c.placed+1.82){
      this.change(a,'stand')
      return walk(a,c.exit,3.32)
    }
    if(Math.abs(a.y-c.at.y)>2)this.change(a,'stand')
    else this.change(a,'crouch')
    return {aim:true}
  }

  support(a){
    const g=this.g,s=a.order
    if(!a.charges||a.gadgetReady>g.clock||s.nextDevice>g.elapsed||a.progress>0)return
    s.nextDevice=g.elapsed+.51
    if(a.gadget==='emp'){
      // Use the same nearby electronics readout as the player's EMP.
      const nearby=g.devices.some(b=>b.owner.team!==a.team&&b.until<=g.clock&&near(a,b)<9.7)
      if(nearby&&(!g.actors.some(b=>b!==a&&b.team===a.team&&b.empUntil>g.elapsed&&near(a,b)<7))){
        if(activate(g,a))a.empUntil=g.elapsed+5.1
      }
    }else if(a.gadget==='scan'){
      if(near(a,g.map.site)<12||a.memory?.at>g.elapsed-1&&g.map.inside(a.x,a.z,-2.8,a.y))activate(g,a)
    }
  }

  bot(a,dt){
    if(!a.order)this.orders(a)
    const g=this.g,s=a.order,attack=a.team===g.attack,planted=g.phase==='planted'
    const site=g.map.site,now=g.elapsed
    g.lean(a,0)
    if(a.boardUntil>now||a.install)return {}
    // A hit can interrupt a placed tool. Only back away from a charge
    // the simulation actually attached, after the operator lets go.
    if(s.pending)this.retreat(a)
    if(g.phase==='prep'){
      const response=(!s.lurker||!s.tasks.length)&&this.disarm(a,dt)
      if(response)return response
      if(a.ammo<weapons[a.weapon].mag*.65)g.reload(a)
    }else{
      this.started??=now
      if(!a.searchAt||a.searchAt<=now||a.target&&!a.target.alive)this.observe(a)
      if(attack&&!planted&&s.holdFor){
        // Never wait through a firefight, an ally's contact or an
        // unexpectedly short clock. Only the AI obeys this staging order.
        if(a.target||a.memory?.at>=this.started||now-this.started>=s.holdFor||g.time<50)s.holdFor=0
        else{
          const door=s.tasks.find(t=>t.p?.y===0)?.p||site
          face(a,point(door.x,door.z,1.15),dt)
          return {aim:true}
        }
      }
      if(s.stop>now){
        face(a,s.charge,dt)
        return s.escape&&near(a,s.charge)<2.85?this.advance(a,s.escape,3.48):{}
      }
      if(attack){
        if(!a.target&&!a.rope&&!a.airborne&&!a.reload)this.support(a)
        if(a.install)return {}
      }
      else if(!planted&&!a.target&&g.time>10){
        const response=this.breachAlert(a,dt)
        if(response)return response
      }
      const playerFirst=g.actors.some(b=>b.human&&b.alive&&b.team===a.team)&&
        (attack?now-this.started<12:g.time>23)
      const urgent=g.time<8
      if(!playerFirst&&g.canUse(a)&&(!a.target||urgent||a.progress>.32)&&
         !g.actors.some(b=>b!==a&&b.alive&&b.team===a.team&&b.progress>0)){
        this.change(a,'crouch')
        return {use:true}
      }
      if(!a.ammo&&!a.reserve&&a.weapon!==(a.sidearm||0))g.select(a.sidearm||0,a)
      else if(!a.ammo||!a.target&&a.ammo<weapons[a.weapon].mag*.34)g.reload(a)
      if(!urgent&&s.refuge){
        const cover=withdraw(this,a,dt)
        if(cover)return cover
      }
      if(a.target&&(!urgent||attack===planted||near(a,a.target)<3))return duel(this,a,dt)
      if(!urgent&&!a.target&&!a.rope&&!a.airborne&&!a.reload){
        if(s.followThrough>now&&face(a,a.aimAt,dt,true)){
          return {fire:true,aim:true,errorX:rand(-.034,.034),errorY:rand(-.041,.025)}
        }
        const response=crossDeck(this,a,dt)||this.disarm(a,dt)
        if(response)return response
      }
    }
    if(a.rope)return this.climb(a,dt)
    if(a.airborne)return {}
    if(a.y>roof-.16)return this.rooftop(a,dt)
    if(s.hatch)s.hatch=s.detonateAt=null
    if(s.drop){
      const cmd=this.drop(a,dt)
      if(cmd)return cmd
    }
    if(planted||g.phase!=='prep'&&now-this.started>109&&!s.tasks[0]?.recovery)s.tasks.length=0
    if(a.team!==g.attack&&g.phase==='live'&&now-this.started>4)s.tasks.length=0
    const cmd=this.task(a,dt)
    if(cmd)return cmd
    if(attack&&!planted){
      if(s.floorRevision!==this.grid.revision){
        s.floorRevision=this.grid.revision
        const damaged=g.map.panels.some(p=>p.kind==='floor'&&p.removed&&
          Math.abs(p.h-site.y)<.1&&dist(p,site)<2)
        s.brokenFloor=damaged
        if(damaged)s.home=this.grid.approachSite(a,s.home)
      }
      if(s.brokenFloor&&near(a,site)<4.1&&(!s.reposition||s.reposition<now)){
        s.home=this.grid.approachSite(a,a)
        s.reposition=now+1.62
      }
      // Cover a team-mate handling the transmitter. Avoid converging
      // into the same spot, particularly when only a narrow rim is left.
      const guarding=g.actors.some(b=>b.alive&&b.team===a.team&&b!==a&&b.progress>0)
      if(!guarding)return this.moveTo(a,s.home,dt,2.7)
    }
    if(!attack&&planted){s.recalled=true;return this.moveTo(a,g.bomb,dt,3.46)}

    const goal=!attack&&g.phase==='live'?defenseGoal(this,a):s.post
    if(near(a,goal)>.69)return this.moveTo(a,goal,dt)
    if(!attack&&!planted&&g.phase==='live'&&a.boards>0&&s.nextReseal<=now){
      s.nextReseal=now+6.8
      const p=g.map.nearBarricade(g,a)
      if(p?.changed&&p.removed>p.cells.length*.5&&!(a.memory?.at>now-4.1)&&g.barricade(a,p))return {}
    }
    if(s.low&&a.hp>65)this.change(a,'prone')
    else this.change(a,'crouch')
    const watch=s.watch||site
    const cue=a.memory?.at>now-s.skill.recall?a.memory:point(watch.x,watch.z,a.y+1.02)
    if(g.phase!=='prep'&&a.stance!=='prone'){
      const axis=Math.sin(now*.88+a.id*1.31)
      if(Math.abs(axis)>.46)g.lean(a,Math.sign(axis))
    }
    face(a,cue,dt)
    if(cue!==a.memory)a.yaw+=Math.sin(now*.94+a.id)*dt*.53
    return {}
  }
}
