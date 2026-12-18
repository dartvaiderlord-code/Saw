import {syncPanels} from './bastion.js'
import {lookRecon} from './recon.js'

// The owner runs combat, collision, AI and timers. Guests send only inputs.
// Reorder each guest's view so the existing HUD, audio and uniforms still
// see the local player at slot zero and friendlies in the blue squad.
const actorFields=('x y z yaw pitch eyeHeight stance lean speed stride vy airborne alive hp deadFor '+
  'role kit primary sidearm weapon ammo reserve reload reloadTime cooldown heat progress kills deaths '+
  'gadget charges secondary gadgetReady boardUntil boards reconId markedUntil loudUntil hitAt '+
  'life disabled human inspectAt checkAt diedAt').split(' ')
const radioFields=('id kind x y z yaw pitch alive owner pilot team name mount active ready jumpReady '+
  'until jammed light zoom grounded speed spin vy vx vz initialPitch initialYaw').split(' ')
const fixed=n=>typeof n!=='number'?n:Number.isFinite(n)?Math.round(n*10000)/10000:-999
const pack=(fields,obj)=>fields.map(k=>fixed(obj[k]))
function restore(out,fields,values){
  for(let i=0;i<fields.length;i++)out[fields[i]]=values[i]
}
function cells(panel){
  let bits='',byte=0
  for(let i=0;i<panel.cells.length;i++){
    byte|=panel.cells[i]<<(i%8)
    if(i%8===7||i+1===panel.cells.length){bits+=String.fromCharCode(byte);byte=0}
  }
  return btoa(bits)
}
function panelDelta(g,seen){
  const out=[]
  for(const p of g.map.panels){
    if(p.changed===(seen[p.id]||0))continue
    out.push([p.id,p.changed,p.reinforced?1:0,cells(p)])
  }
  return out
}
export function snapshot(g,peer,events){
  if(g.round!==peer.round){peer.round=g.round;peer.seen=[]}
  return {t:'frame',variant:g.variant,round:g.round,phase:g.phase,elapsed:fixed(g.elapsed),time:fixed(g.time),
    attack:g.attack,score:g.score,reason:g.reason,winner:g.winner,bomb:g.bomb,beep:g.beep,
    site:g.map.sites.indexOf(g.map.site),ack:peer.ack||0,
    actors:g.actors.map(a=>[pack(actorFields,a),a.damage,a.lost,a.lastSpot,g.map.ropes.indexOf(a.rope),a.recoil,a.install]),
    devices:g.devices.map(({owner,panel,...d})=>[owner.id,panel?.id,d]),
    radios:g.recon.map(d=>pack(radioFields,d)),panels:panelDelta(g,peer.seen),events}
}
function applyCuts(g,panels){
  const changed=new Set()
  for(const [id,revision,steel,data] of panels){
    const p=g.map.panels[id],bits=atob(data)
    if(!p||bits.length!==Math.ceil(p.cells.length/8))continue
    for(let i=0;i<p.cells.length;i++)p.cells[i]=bits.charCodeAt(i>>3)>>(i%8)&1
    p.reinforced=!!steel
    changed.add(id)
  }
  if(changed.size)syncPanels(g,changed)
}
export function restoreFrame(g,frame,mySeat){
  const side=mySeat>=5?1:0,seat=mySeat%5
  const id=n=>n==null||n<0?n:((n>=5?1:0)^side)*5+(n%5+5-seat)%5
  const variant=[1,2].includes(frame.variant)?frame.variant:0
  if(frame.round!==g.round||g.variant!==variant){
    g.variant=variant
    g.nextSite=frame.site
    g.round=frame.round-1
    g.newRound()
    g.events.length=0
  }
  g.attack=frame.attack^side
  g.currentSite=frame.site
  g.map.site=g.map.sites[frame.site]
  g.map.defend=g.map.site.defend
  g.score=[frame.score[side],frame.score[1-side]]
  g.winner=frame.winner==null?null:frame.winner^side
  for(const key of ['time','phase','elapsed','reason','bomb','beep'])g[key]=frame[key]
  for(let i=0;i<10;i++){
    const a=g.actors[id(i)],[numbers,damage,lost,lastSpot,rope,recoil,install]=frame.actors[i]
    restore(a,actorFields,numbers)
    a.name=id(i)===0?'Вы':g.roster[i].human&&!a.human?'Бот '+i:g.roster[i].name
    // Rig lifetimes are keyed by the wound tables. Replacing these objects
    // every packet would restart poses and death animations 24 times a second.
    for(const zone in a.damage)a.damage[zone]=damage[zone]
    for(const zone in a.lost)a.lost[zone]=lost[zone]
    Object.assign(a,{lastSpot,recoil,install,rope:g.map.ropes[rope]||null})
  }
  if(g.player.alive)g.view=g.player
  else if(!g.view.alive)g.cycleView()
  applyCuts(g,frame.panels)
  // Keep array identity for the VFX pools. Only a new round clears them.
  g.devices.splice(0,g.devices.length,...frame.devices.map(([o,p,d])=>({...d,owner:g.actors[id(o)],panel:g.map.panels[p]})))
  g.recon.length=frame.radios.length
  for(const values of frame.radios){
    const d=g.recon[values[0]]||={}
    restore(d,radioFields,values)
    d.owner=id(d.owner);d.pilot=id(d.pilot);d.team^=side
  }
  for(const e of frame.events){
    const local={...e,id:id(e.id)}
    if(e.target!=null)local.target=id(e.target)
    g.events.push(local)
  }
}

const valid=new Set(['KeyC','KeyZ','KeyG','KeyB','Digit1','Digit2','Digit5','ArrowLeft','ArrowRight','KeyR','KeyX','KeyV','Space','swap'])
const bounded=(n,b=1)=>Number.isFinite(n)?Math.max(-b,Math.min(n,b)):0
export function acceptInput(g,peer,msg){
  const a=g.actors[peer.seat]
  if(!a?.alive||!a.human||a.id===0||msg.round!==g.round||msg.t!=='input'||!Number.isSafeInteger(msg.seq)||msg.seq<=(peer.ack||0))return
  peer.ack=msg.seq
  peer.last=performance.now()
  const {forward,right,lean,aim,walk,fire,use}=msg
  g.look(bounded(msg.yaw,6.3),bounded(msg.pitch,3.2),a)
  if(Array.isArray(msg.keys))for(const key of msg.keys.slice(0,6))if(valid.has(key))g.action(key,a)
  const old=g.remoteInputs.get(a.id)
  g.remoteInputs.set(a.id,{forward:bounded(forward),right:bounded(right),lean:bounded(lean),aim:!!aim,
    walk:!!walk,fire:!!fire||!!old?.pulse,pulse:!!fire||!!old?.pulse,use:!!use})
}
function queuedEvents(events){
  // Bound the cost of a shotgun volley. Always keep objective and kill cues.
  if(events.length<64)return events
  const essential=events.filter(e=>!['step','crumble','penetration','hit'].includes(e.type)||e.target!=null)
  return essential.slice(-64)
}
export function ownerLoop(g,peers){
  let pending=[],elapsed=0,round=g.round
  return {
    input(peer,msg){acceptInput(g,peer,msg)},
    frame(dt,input){
      for(const peer of peers){
        if(performance.now()-peer.last>300)g.remoteInputs.delete(peer.seat)
      }
      g.tick(dt,input)
      for(const u of g.remoteInputs.values())u.pulse=false
      if(g.round!==round){round=g.round;pending=[];g.remoteInputs.clear()}
      pending.push(...g.events)
      elapsed+=dt
      if(elapsed<1/24)return
      elapsed%=1/24
      const cues=queuedEvents(pending)
      for(const peer of peers){
        if(!peer.wire.open||peer.wire.buffered>48000)continue
        const frame=snapshot(g,peer,cues)
        if(peer.wire.send(frame)){
          for(const [id,revision] of frame.panels)peer.seen[id]=revision
        }
      }
      pending=[]
    }
  }
}

export function guestLoop(g,wire,seat){
  let yaw=0,pitch=0,keys=[],seq=0,pending=[],timer=0,queuedFire=false
  // Apply mouse motion immediately, then replay only the deltas the host
  // has not acknowledged. Recoil and hit detection stay on the owner.
  g.sendLook=(x,y)=>{yaw+=x;pitch+=y}
  g.sendAction=k=>{if(valid.has(k)&&keys.length<6)keys.push(k)}
  return {
    receive(frame){
      if(frame.t!=='frame'||frame.round<g.round)return
      if(frame.round!==g.round){pending=[];keys=[];yaw=pitch=0;queuedFire=false}
      restoreFrame(g,frame,seat)
      pending=pending.filter(d=>d.seq>frame.ack)
      for(const d of [...pending,{yaw,pitch}]){
        if(g.player.reconId!=null)lookRecon(g,g.player,d.yaw,d.pitch)
        else{
          g.player.yaw+=d.yaw
          g.player.pitch=bounded(g.player.pitch+d.pitch,1.48)
        }
      }
    },
    frame(dt,input){
      timer+=dt
      queuedFire||=!!input.fire
      if(timer<1/60&&!keys.length||wire.buffered>12000)return
      const msg={...input,t:'input',seq:++seq,round:g.round,keys,yaw,pitch,fire:queuedFire}
      if(wire.send(msg)){
        if(yaw||pitch)pending.push({seq,yaw,pitch})
        if(pending.length>100)pending.shift()
        yaw=pitch=timer=0;keys=[];queuedFire=false
      }
    }
  }
}
