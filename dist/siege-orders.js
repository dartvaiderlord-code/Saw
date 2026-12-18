import {skill} from './siege-tactics.js'
import {lurkerChance,siegeOpening} from './balance.js'

const point=(x,z,y=0)=>({x,z,y})
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const rand=(a,b)=>a+Math.random()*(b-a)
const pick=items=>items[Math.floor(Math.random()*items.length)]
const H=3.6
function best(items,valid,weight){
  let chosen=null,score=Infinity
  for(const t of items){
    if(!valid(t))continue
    const cost=weight(t)
    if(cost<score){chosen=t;score=cost}
  }
  return chosen
}
function standing(ai,p,reach=9){
  const i=ai.grid.nearest(p,reach)
  return i?ai.grid.point(i):null
}

// Choose a real work surface, including the accessible side of the
// partition. Check tool range and eye clearance before assigning the job.
function access(ai,p,origin,reverse=false){
  const {g}=ai,axis=p.axis,y=H*Math.round(p.low/H)
  const sign=(origin[axis]<p[axis]?-1:1)*(reverse?-1:1)
  const span=(axis==='x'?p.d:p.w)*.28
  for(const shift of [0,span,-span])for(const depth of [1.38,1.85,.84]){
    const dx=axis==='x'?sign*depth:shift,dz=axis==='z'?sign*depth:shift
    const at=standing(ai,point(p.x+dx,p.z+dz,y),1)
    if(!at||!g.map.inside(at.x,at.z,.45,y)||Math.abs(at.y-y)>.1||dist(at,p)>2.08)continue
    const hit=g.wall({...at,y:y+1.6},p)
    if(!hit||hit.box?.panel===p)return at
  }
  return null
}

// Find a firing angle near a room, landing or door, preferring cover to
// the side of the sight line. Samples belong to the actual walkable deck.
function vantage(ai,a,anchor,watch,radius){
  const {g,grid}=ai
  let winner=null,score=-Infinity
  for(let i=0;i<21;i++){
    const angle=rand(0,2*Math.PI),r=rand(.65,radius)
    const p=standing(ai,point(anchor.x+Math.cos(angle)*r,anchor.z+Math.sin(angle)*r,anchor.y),1)
    if(!p||Math.abs(p.y-anchor.y)>.11||!g.map.inside(p.x,p.z,.5,p.y)||dist(p,watch)<1.1||
       grid.gates[grid.nearest(p,0)])continue
    const from={...p,y:p.y+1.06},focus={...watch,y:p.y+1.16}
    const hit=g.wall(from,focus)
    if(hit&&(!watch.panel||hit.box?.panel!==watch.panel))continue
    const dy=Math.atan2(watch.z-p.z,watch.x-p.x)
    const dx=-Math.sin(dy)*.83,dz=Math.cos(dy)*.83
    const cover=g.wall(from,{x:p.x+dx,z:p.z+dz,y:from.y})||g.wall(from,{x:p.x-dx,z:p.z-dz,y:from.y})
    const crowded=g.actors.some(t=>t!==a&&t.team===a.team&&t.order?.post&&
      Math.abs(p.y-t.order.post.y)<1&&dist(p,t.order.post)<1.45)
    const value=rand(0,2.6)+(cover?.9:0)-(crowded?4:0)
    if(value>score){score=value;winner=p}
  }
  return {p:winner||standing(ai,anchor)||a.order.home,watch}
}

// In the larger exhibition rooms a sentry by the door has no support on
// either side. Look across the hall from an offset, crouch-height firing
// position instead. A companion already holding that line makes a second
// angle across the same lane preferable to standing on top of them.
function overwatch(ai,a){
  const {g,grid,sector}=ai,site=g.map.site
  const lanes=sector.lanes
  if(!lanes?.length)return
  const peers=g.actors.filter(b=>b!==a&&b.alive&&b.team===a.team&&b.order?.post&&
    Math.abs(b.order.post.y-site.y)<.25)
  let choice,value=-Infinity
  for(let i=0;i<28;i++){
    const watch=lanes[i%lanes.length]
    const dir=i*2.39996+a.role,range=rand(1.58,5.6)
    const node=grid.nearest(point(site.x+Math.cos(dir)*range,site.z+Math.sin(dir)*range,site.y),1)
    if(!node||grid.gates[node])continue
    const p=grid.point(node),d=dist(p,watch)
    if(Math.abs(p.y-site.y)>.1||d<3.8||!g.map.inside(p.x,p.z,.48,p.y)||
       peers.some(b=>dist(b.order.post,p)<2.25))continue
    const origin={...p,y:p.y+1.06},target={...watch,y:watch.y+1.17}
    if(g.wall(origin,target))continue
    // Is there cover below the sights or immediately to either side?
    const dx=(watch.z-p.z)*1.06/d,dz=(p.x-watch.x)*1.06/d
    const cover=g.wall({...origin,y:p.y+.59},target,1.8/d)||
      g.wall(origin,point(p.x+dx,p.z+dz,origin.y))||g.wall(origin,point(p.x-dx,p.z-dz,origin.y))
    if(!cover)continue
    const cross=peers.some(b=>b.order.watch===watch&&dist(b.order.post,p)>4)
    const score=rand(0,2.1)+(cross?1.4:0)+Math.min(1,d*.1)-.1*range
    if(score>value){choice={p,watch,covered:true};value=score}
  }
  return choice
}

function sector(ai){
  const {g}=ai,{site,doors,panels}=g.map
  const floor=site.y
  const sort=(items,noise)=>items.map(p=>({p,score:dist(p,site)+rand(0,noise)}))
    .sort((a,b)=>a.score-b.score).map(t=>t.p)
  const gates=sort(doors.filter(p=>!p.exterior&&p.y===floor),2)
  const walls=sort(panels.filter(p=>p.kind==='wall'&&p.low===floor&&dist(p,site)<8.9),2.7)
  const work=[]
  for(const panel of walls){
    const at=access(ai,panel,site)||access(ai,panel,site,true)
    if(at)work.push({panel,at})
    if(work.length===3)break
  }
  const arches=(g.map.archways||[]).filter(p=>p.y===floor)
  const lanes=g.map.spans?.filter(p=>p.y===floor&&dist(site,p)<10).sort((p,q)=>dist(p,site)-dist(q,site)).slice(0,6)
  const ways=[...gates,...arches].filter(p=>dist(p,site)<5.75)
  const angles=(ways.length>1?ways:gates.slice(0,2))
  // Some rounds use a tight crossfire. Others send a pair to the outer
  // gallery while a third operator watches the opposite stair landing.
  const formation=pick(['hold','split','screen'])
  const cellar=[]
  for(const t of g.map.stairs)if(t.y<0){
    const offset=t.dir*(t.d*.5+1.16)
    const lower=standing(ai,point(t.x,t.z-offset,t.y),4)
    const upper=standing(ai,point(t.x,t.z+offset,t.high),4)
    if(lower&&upper)cellar.push({lower,upper,stair:t})
  }
  return {angles,gates,walls,work,formation,cellar,lanes}
}

// Each bot draws independently, including the lead defender. There need
// not be anyone left on the objective in a particularly mobile round.
export function defenseRoles(g,formation){
  const bots=g.actors.filter(a=>a.team!==g.attack&&a.alive&&!a.human&&!a.disabled)
  const chance=lurkerChance*(formation==='hold'?.35:formation==='screen'?1.65:1)
  const lurkers=new Set(bots.filter(()=>Math.random()<chance))
  const anchor=bots.find(a=>!lurkers.has(a))
  const interceptors=new Set()
  const aggressive=Math.random()<siegeOpening.interceptChance
  if(aggressive){
    const candidates=bots.filter(a=>a!==anchor||bots.length===1)
    const count=Math.min(candidates.length,1+Math.floor(Math.random()*3))
    while(interceptors.size<count){
      const pick=Math.floor(Math.random()*candidates.length)
      interceptors.add(candidates.splice(pick,1)[0])
    }
  }
  // One shared observation window and a short stagger between entry
  // pairs. This draw is deliberately independent of the defenders' roll.
  const cautious=Math.random()<siegeOpening.cautiousChance
  const wait=cautious?rand(siegeOpening.waitMin,siegeOpening.waitMax-2):0
  return {anchor,lurkers,interceptors,wait,aggressive}
}

function away(site,p){
  return Math.abs(p.y-site.y)>2.6||dist(p,site)>Math.max(6.6,site.r+3.8)
}

// Pick a distinct wing. Find crouch-visible angles on a doorway, landing
// or wide span, then a pair of alternate holds in the *same* sector.
// This avoids a patrol crossing the plant on every change of post.
function patrol(ai,a,push){
  const {g}=ai,{site,doors,archways}=g.map,s=a.order
  const team=g.actors.filter(b=>b!==a&&b.team===a.team&&b.order?.lurker)
  const exits=[...doors,...archways].filter(t=>Math.abs(t.y-site.y)<H+.1&&
    dist(t,site)<21&&dist(t,site)>6.6&&!t.exterior)
  const other=Math.random()<.32
  const ranked=exits.map(watch=>{
    const separation=Math.min(10,...team.map(b=>dist(b.order.post,watch)+Math.abs(b.order.post.y-watch.y)))
    const score=rand(0,5)+separation-Math.abs(dist(site,watch)-13)*.35+((watch.y!==site.y)===other?6:0)
    return {watch,score}
  }).sort((a,b)=>b.score-a.score)
  const stations=[]
  for(const {watch} of ranked){
    const lead=stations[0]?.p
    if(lead&&(Math.abs(lead.y-watch.y)>.1||dist(lead,watch)>10))continue
    const pos=vantage(ai,a,watch,watch,3.55)
    if(!away(site,pos.p)||stations.some(t=>dist(t.p,pos.p)<2.4))continue
    if(lead&&(!away(site,point((lead.x+pos.p.x)/2,(lead.z+pos.p.z)/2,lead.y))||dist(pos.p,lead)>11))continue
    stations.push(pos)
    if(stations.length===4)break
  }
  if(!stations.length)return false
  const first=stations[0]
  // A cellar branch can have a single door. Move between two covered
  // lines on that door instead of standing in one spot indefinitely.
  if(stations.length===1){
    for(let i=0;i<12;i++){
      const alternate=vantage(ai,a,first.watch,first.watch,4.8)
      if(away(site,alternate.p)&&dist(alternate.p,first.p)>2.35){
        stations.push(alternate)
        break
      }
    }
  }
  Object.assign(s,{lurker:true,stations,post:first.p,watch:first.watch,mobile:true,low:false,
    delay:rand(4.7,8.2),nextStation:0})
  // Keep reinforcement duties in prep, but move before allies seal doors.
  // Electronics now defend the approach chosen by this operator.
  push(first.p,'place',null,.66,28)
  return true
}

function patrolGoal(ai,a){
  const {g}=ai,s=a.order,now=g.elapsed
  if(!g.actors.some(b=>b!==a&&b.alive&&b.team===a.team)){
    s.recalled=true
    return s.home
  }
  s.nextStation ||= now+s.delay
  // Real sound estimates and camera marks can change the watched
  // doorway. A report on the objective alone does not recall the patrol.
  const clue=a.memory?.at>now-s.skill.recall?a.memory:null
  const fresh=clue&&clue.at>(s.lastReport??-1)&&now>(s.listenUntil||0)
  const rotate=now>s.nextStation&&(dist(a,s.post)<1.4||now>s.nextStation+7)
  if(fresh||rotate){
    const eligible=s.stations.filter(t=>!rotate||t.p!==s.post)
    const next=fresh?best(eligible,t=>dist(t.watch,clue)<11&&Math.abs(t.watch.y-clue.y)<2.6,
      t=>dist(t.watch,clue)+dist(t.p,a)*.32):null
    if(fresh){s.lastReport=clue.at;s.listenUntil=now+3.4}
    const goal=next||(rotate&&pick(eligible))
    if(goal){
      s.post=goal.p;s.watch=goal.watch
      s.nextStation=now+s.delay+Math.min(7,dist(a,s.post)*.56)
    }
  }
  return s.post
}

function defend(ai,a,push,sector){
  const {g}=ai,s=a.order,r=a.role,{site,doors}=g.map,Y=site.y
  const {angles,gates,work,formation}=sector
  s.anchor=ai.defense.anchor===a
  const entry=angles[r%angles.length]||site
  const level=Y<=0?Y+H:Y===H&&ai.flank>0?2*H:Y-H
  const reinforce=n=>{
    const job=work[n]
    if(job)push(job.at,'wall',job.panel,.42,18)
  }
  const secure=(gate,place=true)=>{
    if(!gate){if(place)push(s.home,'place');return}
    const at=access(ai,gate.panel,site)||access(ai,gate.panel,site,true)
    if(place)push(at||site,'place')
    if(at)push(at,'board',gate.panel,.47,14)
  }
  if(g.phase==='prep'&&ai.defense.lurkers.has(a)){
    if(r>=1&&r<=3)reinforce(r-1)
    if(patrol(ai,a,push))return
    s.tasks.length=0
  }
  if(r===0)push(s.home,'place')
  if(r===1||r===2){
    reinforce(r-1)
    secure(entry.panel?entry:gates[r-1])
  }
  if(r===3){
    reinforce(2)
    const relay=pick(gates.slice(2,6))
    push(relay&&access(ai,relay.panel,site)||s.home,'place')
    secure(relay,false)
  }
  // A trapped cellar approach can be defended from either landing.
  // During a retake the same operator must use the actual stairs.
  const cellar=sector.cellar
  if(!s.anchor&&r===4&&cellar.length&&Y===0&&formation==='screen'){
    const leg=best(cellar,()=>true,t=>dist(t.upper,site)+rand(0,9))
    const {upper,lower,stair}=leg
    push(upper,'place')
    s.stations=[{p:lower,watch:stair},{p:upper,watch:stair},
      vantage(ai,a,lower,lower,3.2),vantage(ai,a,upper,upper,3.7)]
    s.post=lower;s.watch=stair;s.mobile=s.investigate=true
    s.delay=rand(4.4,8.7);s.returnAfter=rand(.6,1.55)
    return
  }
  const mobile=!s.anchor&&formation!=='hold'&&(r===4||r===(ai.flank>0?3:2))
  const offSite=mobile&&r===4&&formation==='split'
  if(offSite){
    const gate=best(doors,d=>!d.exterior&&d.y===level,d=>dist(d,site)+rand(0,4))
    secure(gate)
  }else if(r===4)push(gates[2]||site,'place')
  const pool=offSite?doors.filter(d=>!d.exterior&&d.y===level):gates
  const outer=pool.filter(p=>dist(site,p)>6&&dist(site,p)<(formation==='screen'?21:15))
  const flank=outer.length?outer:gates.length>2?gates.slice(2,9):angles
  const rotate=!s.anchor&&(r===2||r===3)
  s.mobile=mobile
  s.investigate=!s.anchor&&r>=2
  s.stations=[]
  for(let i=0;i<4;i++){
    if(mobile||rotate&&i%2===1){
      const lock=pick(mobile?flank:gates.slice(1,6))||entry
      s.stations.push(vantage(ai,a,lock,lock,3.55))
    }else{
      const lane=i%2===0&&overwatch(ai,a)
      s.stations.push(lane||vantage(ai,a,site,i&&angles.length?pick(angles):entry,3.24))
    }
  }
  s.post=s.stations[0].p;s.watch=s.stations[0].watch;s.covered=s.stations[0].covered
  s.nextStation=0
  s.delay=mobile?rand(3.4,7):rand(6.5,13.7)
  s.returnAfter=rand(.64,2.85)
  s.low=!s.stations[0].covered&&Math.random()<.22
}

// Commit to a real entrance from *inside*. A scout in the cellar
// intercepts at the stair foot. A guard upstairs can challenge a rope
// insertion. Marks can bias the lane, never provide a hidden target.
function intercept(ai,a){
  const {g}=ai,{doors,panels,stairs,site}=g.map
  const y=H*Math.round(a.y/H),s=a.order
  const entries=doors.filter(t=>t.exterior&&t.y===y)
  if(y<0)for(const t of stairs)if(t.y===y)entries.push(point(t.x,t.z-t.dir*(t.d*.5+.6),y))
  if(y>0)for(const panel of panels)if(panel.kind==='window'&&Math.abs(panel.low-y)<1.6)
    entries.push({...point(panel.x,panel.z,y),panel})
  const cue=a.memory?.at>g.elapsed-s.skill.recall?a.memory:null
  const claimed=ai.claimed??=new Set()
  const ranked=entries.map(t=>({t,score:dist(t,a)+(claimed.has(t.panel||t)?18:0)+
    (cue?dist(t,cue)*.76:0)+rand(0,6)})).sort((a,b)=>a.score-b.score)
  for(const {t} of ranked){
    if(dist(a,t)>26)continue
    const pos=vantage(ai,a,t,t,4.9)
    if(!g.map.inside(pos.p.x,pos.p.z,.48,y)||Math.abs(pos.p.y-y)>.1||
        dist(pos.p,t)<1.25||dist(pos.p,a)<2||s.lurker&&!away(site,pos.p))continue
    claimed.add(t.panel||t)
    return {...pos,until:ai.started+rand(siegeOpening.interceptMin,siegeOpening.interceptMax)}
  }
  return null
}

// Decisions at a hold point use only sighted/last reported positions and
// sounds heard by this squad. An interceptor never follows a hidden actor.
export function defenseGoal(ai,a){
  const {g}=ai,s=a.order,now=g.elapsed,site=g.map.site
  if(s.interceptor){
    if(s.rush===undefined)s.rush=intercept(ai,a)
    if(s.rush&&now<s.rush.until&&g.actors.some(b=>b!==a&&b.alive&&b.team===a.team)){
      s.watch=s.rush.watch
      return s.rush.p
    }
    s.interceptor=false
    s.watch=s.stations.find(t=>t.p===s.post)?.watch
  }
  if(s.lurker)return patrolGoal(ai,a)
  const clue=a.memory,report=ai.calls[a.team]
  const urgent=g.time<27||g.actors.filter(b=>b.team===a.team&&b.alive).length<3
  const threatened=report&&dist(report,site)<6.6&&Math.abs(report.y-site.y)<2.2&&now-report.at<8
  if(urgent||threatened){
    s.recalled??=now+(urgent?0:s.returnAfter)
    if(now<s.recalled)return s.post
    // Commit to the retake. Switching back to an outer sentry point the
    // moment we cross the 3.6 m boundary can request a path every tick.
    if(Math.abs(s.post.y-site.y)>.3||dist(s.post,site)>3.6)return s.home
    return s.post
  }else s.recalled=null
  if(!urgent&&s.investigate&&clue&&now-clue.at<2.8&&dist(a,clue)<(s.mobile?22:11)){
    const y=Math.min(2*H,Math.max(-H,Math.round((clue.y-1.1)/H)*H))
    // A flanker may intercept at a gate several metres ahead of a sound.
    // Compare the new sound to the previous cue, not to that gate. Otherwise
    // a stationary last sighting restarts the same search every frame.
    if(!s.cue||s.cue.y!==y||dist(s.cue,clue)>1.55||s.cue.rev!==ai.grid.revision){
      const p=point(clue.x,clue.z,y)
      s.cue={...p,rev:ai.grid.revision}
      s.search=null
      if(g.map.inside(p.x,p.z,.5,p.y)){
        const gates=ai.sector.gates
        const cut=best(gates,d=>d.y===y&&dist(d,p)<5,d=>dist(d,p)+dist(d,a)*.56)
        s.search=standing(ai,s.mobile&&cut?cut:p)
      }
    }
    if(s.search&&Math.abs(s.search.y-y)<1&&dist(s.search,clue)<5)return s.search
  }
  if(!s.nextStation)s.nextStation=now+s.delay
  if(now>s.nextStation&&(dist(a,s.post)<1.25||now>s.nextStation+6)&&(!clue||now-clue.at>1.8)){
    const options=s.stations.filter(t=>t.p!==s.post&&dist(t.p,s.post)>1.95&&(!urgent||dist(t.p,site)<3.6))
    const next=options.length?pick(options):urgent?{p:s.home,watch:site}:pick(s.stations)
    s.post=next.p;s.watch=next.watch;s.covered=next.covered
    s.nextStation=now+s.delay+Math.min(9,dist(a,next.p)*.6)+rand(.2,3.8)
    s.low=!next.covered&&!s.mobile&&Math.random()<.24
  }
  return s.post
}

export function orders(ai,a){
  const g=ai.g,{site,panels,ropes,doors}=g.map,Y=site.y
  const s=a.order={skill:skill(g,a),tempo:rand(.89,1.13),tasks:[],rev:-1,refresh:0,
    nextDevice:0,decide:0,checked:new Set(),nextCheck:0,nextReseal:0,
    home:point(site.x+rand(-.9,.9),site.z+rand(-.9,.9),Y)}
  const push=(p,action='',panel=null,radius=.69,timeout=30)=>{
    if(!p.panel&&!p.top)p=standing(ai,p)||p
    s.tasks.push({p,action,panel,radius,timeout})
  }
  s.home=standing(ai,s.home)||site
  const zone=ai.sector??=sector(ai)
  ai.defense??=defenseRoles(g,zone.formation)
  if(a.team!==g.attack){
    s.interceptor=g.phase==='prep'&&!!ai.defense.interceptors?.has(a)
    return defend(ai,a,push,zone)
  }
  if(ai.defense.wait&&!a.human)s.holdFor=ai.defense.wait+Math.floor(a.role/2)
  const guard=overwatch(ai,a)||vantage(ai,a,site,pick(zone.angles)||site,3.44)
  s.post=guard.p;s.watch=guard.watch;s.covered=guard.covered
  const r=ai.assaultPlan[a.role]
  // A short rope ends on an open terrace. Only the main roof leads to
  // the ceiling hatches, and a window insertion requires an actual sash
  // on the intended storey. A terrace flank takes the boarded side door.
  const rope=(route,level=H)=>{
    const window=t=>t.panels?.find(p=>Math.round(p.low/H)*H===level)
    const valid=t=>route==='roof'?t.top>=3*H:route==='terrace'?t.top<3*H:!!window(t)
    const lane=best(ropes,t=>!ai.assigned.has(t)&&valid(t),
      t=>dist(t,a)*.81+dist(t,site)*(route==='roof'?.48:.89)+Math.abs(t.top-level)*.4+rand(0,10))
    if(!lane)return false
    ai.assigned.add(lane)
    push(lane,route,route==='window'?window(lane):null,1.07,60)
    return true
  }
  const deck=(base,above)=>{
    const y=base+(above?H:0)
    const panel=best(panels,b=>b.kind==='floor'&&Math.abs(b.h-base-H)<.2,b=>dist(b,site))
    if(!panel||dist(panel,site)>=2.2)return
    const door=best(doors,d=>d.y===Y&&!d.exterior,d=>dist(d,panel))
    let at=point(panel.x,panel.z,y)
    if(door&&dist(door,panel)<3.6){
      // Leave the threshold intact when opening a ceiling from below.
      const shift=1.18/Math.max(.4,dist(door,panel))
      const away=point(at.x+(panel.x-door.x)*shift,at.z+(panel.z-door.z)*shift,y)
      at=standing(ai,away,1)||at
    }
    push(at,'wall',panel,.49,base<0?68:46)
  }
  const wall=lane=>{
    const sites=zone.walls.map(panel=>({panel,at:access(ai,panel,site,true)})).filter(t=>t.at)
    const job=best(sites,t=>true,t=>dist(t.panel,site)+dist(t.at,lane)*.48+rand(0,3.7))
    if(job)push(job.at,'wall',job.panel,.46,66)
  }
  const check=(p,watch,hold)=>push(p,'hold',watch,1.05,hold)
  const entry=()=>{
    const outer=best(doors,t=>t.exterior&&t.y===0,t=>dist(a,t)+dist(t,site)*.53+
      (ai.assigned.has(t)?(r===2?1:16):0)+rand(0,11))
    ai.assigned.add(outer)
    let nx=outer.axis==='x'?1:0,nz=outer.axis==='z'?1:0
    if(g.map.inside(outer.x+nx,outer.z+nz)){nx=-nx;nz=-nz}
    const p=point(outer.x+nx*1.48,outer.z+nz*1.48)
    if(dist(a,p)>14){
      const n=ai.grid.nearest(point(a.x+(p.x-a.x)*.54,a.z+(p.z-a.z)*.54))
      if(n)check(ai.grid.point(n),point(outer.x,outer.z,1.36),rand(1.62,3.22))
    }
    push(p,'',null,.86,41)
    push(point(outer.x-nx*1.51,outer.z-nz*1.51),'',null,.88,14)
    return outer
  }
  // The underground crossing costs extra travel. Pick it to bypass
  // the exposed atrium when the opposite stair is closer to the site.
  const tunnel=lane=>{
    const steps=zone.cellar
    if(steps.length<2)return false
    const first=best(steps,()=>true,t=>dist(lane,t.upper))
    const last=best(steps,t=>t!==first,t=>dist(t.upper,site))
    const gain=dist(first.upper,site)-dist(last.upper,site)
    const convenient=dist(lane,first.upper)<27&&gain>1
    const chance=(Y===0?.51:Y===H?.31:.12)*(convenient?1:.17)
    if(!(ai.underpass??(Math.random()<chance)))return false
    push(first.lower,'',null,.68,38)
    push(last.lower,'',null,.69,46)
    push(last.upper,'',null,.64,18)
    s.tunnel=true
    return true
  }
  if(r===0)wall(entry())
  else if(r===1){
    const lane=entry()
    if(Y>0)deck(Y-H,false)
    else if(zone.cellar.length&&ai.strategy>0&&ai.flank<0&&
      panels.some(p=>p.kind==='floor'&&p.h===0&&dist(p,site)<2.2)){
      // Reach the ground-level objective from the service tunnel.
      // The cut gives a firing angle; returning still requires stairs.
      s.tunnel=true
      deck(-H,false)
    }else if(ai.strategy>0)wall(lane)
  }else if(r===2){
    const lane=entry()
    if(tunnel(lane))return
    const inner=best(doors,p=>!p.exterior&&p.y===0&&dist(lane,p)>4.5,
      p=>dist(lane,p)+dist(p,site)*.66+rand(0,4))
    const p=inner&&access(ai,inner.panel,lane)
    if(p)check(p,point(inner.x,inner.z,1.28),rand(1.86,3.53))
  }else if(r===3){
    if(Y===0&&ai.flank<0){
      if(!rope('window'))entry()
      wall(a)
    }else if((Y<0||Y>0&&ai.flank<0)&&rope('terrace',Math.max(H,Y)))return
    else if(!rope('roof'))entry()
  }else{
    if(Y<0)entry()
    else if(!rope('window',Math.min(2*H,Y+H))&&!rope('terrace',Y))entry()
    if(Y<2*H)deck(Y,true)
  }
}

// Use the completed route search to pick the accessible side of a wall
// separating the team from the objective. Re-evaluate after each cut.
export function alternateBreach(ai,a){
  const {g,grid}=ai,s=a.order,site=g.map.site
  if(g.time<15||s.tasks.length||s.nextBreach>g.elapsed)return
  s.nextBreach=g.elapsed+3
  const hard=a.gadget==='thermal'&&a.charges>0
  if(!hard&&!a.secondary)return
  s.attempts??=new Set()
  for(const panel of ai.sector.walls){
    if(s.attempts.has(panel.id)||panel.removed>.32*panel.cells.length||panel.reinforced&&!hard)continue
    const p=access(ai,panel,site,true)
    if(!p||grid.stamp[grid.nearest(p)]!==grid.turn)continue
    const inRoom=access(ai,panel,site)
    if(!inRoom||grid.stamp[grid.nearest(inRoom)]===grid.turn)continue
    s.attempts.add(panel.id)
    s.tasks.push({p,action:'wall',panel,radius:.49,timeout:55,recovery:true})
    break
  }
}
