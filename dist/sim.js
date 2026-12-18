import {defendStreets,patrolGoal,watchStreet} from './kasbah-orders.js'
import {eye,lean,tickLean} from './lean.js'
import {toggleRecon,cycleRecon,controlRecon,jumpRecon,lookRecon,reconView,tickRecon,destroyRecon} from './recon.js'
import {startAssault,kit,setArsenal,setPose,rappel,climb,gravity,walk} from './assault.js'
import {tickDevices,destroyDevice,activate,cancelInstall} from './devices.js'
import {reactor} from './reactor.js'
import {planCrossing,followCrossing} from './reactor-ai.js'
import { arena, range, downtown } from './layout.js'
import { BALANCE as B, weapons, matchGuns } from './balance.js'
import {island} from './island.js'
import {Loot} from './loot.js'
import {jumpGround,tickParkour} from './parkour.js'
import {Royale} from './royale.js'
import {Spatial} from './spatial.js'
import {trace,launch,safeLaunch,updateRockets,damageVehicle} from './ballistics.js'
import { freeSegment,createNavigation, islandNavigation, distance } from './navigation.js'

const {timers, money} = B
const names = ['Вы','Риф','Эхо','Шторм','Факел','Кобра','Бриз','Кварц',
  'Маяк','Тень','Гриф','Клин','Кедр','Туман','Ртуть','Север']
const order=(a,b)=>b.kills-a.kills || a.deaths-b.deaths || a.id-b.id
const separation=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2
const clamp = (x,l,h) => Math.min(h, Math.max(l,x))
const random = (lo,hi) => lo + Math.random()*(hi-lo)
const injured = a => a.lost.la || a.lost.ra
const disarmed = a => B.arms.disableBoth && a.lost.la && a.lost.ra
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const yawTo = (a,b) => Math.atan2(a.x-b.x,a.z-b.z)
const radius = .32
const rad = Math.PI/180
const pitchLimit = 1.48
const newRecoil = () => ({pitch:0,yaw:0,n:0,age:0,side:0,impulse:0})
// The view angles are the actual barrel direction. Only the part added by
// recoil can return automatically after a burst. Counter-steering spends it.
function counter(angle,delta) {
  if (angle*delta>=0) return angle
  return Math.abs(delta)>=Math.abs(angle) ? 0 : angle+delta
}
function clearRecoil(a) {
  a.pitch=clamp(a.pitch-a.recoil.pitch,-pitchLimit,pitchLimit)
  a.yaw-=a.recoil.yaw
  a.recoil=newRecoil()
}
function kick(a,aim,horizontal,vertical) {
  const c=B.recoil, p=c.profiles[a.weapon], r=a.recoil
  if (!r.n || r.age>p.hold) {
    r.n=0
    r.side=horizontal<0?-1:1
  }
  const scale=rad*(aim?p.ads:1)*(injured(a)?B.arms.recoilMultiplier:1)
    *(1+(c.moving-1)*Math.min(1,a.speed/B.speed.run))
  const ramp=Math.min(r.n,p.ramp)
  const rise=(p.lift+p.climb*ramp)*(1+vertical*.105)*scale
  // Coherent lateral runs with a change of direction and small individual
  // deviations, rather than a new independent direction for every bullet.
  const sweep=Math.sin(.82+r.n*.64)*r.side
  const impulse=(sweep*.77+horizontal*.32)*(.67+.66*ramp/Math.max(1,p.ramp))
  const drift=p.side*scale*impulse
  const yaw=clamp(r.yaw+drift,-c.maxYaw*rad,c.maxYaw*rad)-r.yaw
  const pitch=Math.max(0,Math.min(rise,pitchLimit-a.pitch,c.maxPitch*rad-r.pitch))
  a.pitch+=pitch
  a.yaw+=yaw
  r.yaw+=yaw
  r.pitch+=pitch
  r.impulse=drift?impulse:0
  r.n++
  r.age=0
}
function recover(a,dt) {
  const r=a.recoil
  if (!r.n) return
  const p=B.recoil.profiles[a.weapon]
  const duration=p.settle+p.extra*Math.min(1,(r.n-1)/Math.max(1,p.ramp))
  const age=r.age
  r.age+=dt
  if (r.age<=p.hold) return
  if (r.age>=p.hold+duration) { clearRecoil(a); return }
  // Ratio of two samples of the same cubic makes recovery independent of
  // frame rate and preserves mouse corrections made during the return.
  const remaining=t=>{
    const u=Math.max(0,(t-p.hold)/duration)
    return (1-u)*(1-u)*(1+2*u)
  }
  const amount=1-remaining(r.age)/remaining(age)
  a.pitch=clamp(a.pitch-r.pitch*amount,-pitchLimit,pitchLimit)
  a.yaw-=r.yaw*amount
  r.pitch*=1-amount
  r.yaw*=1-amount
}
const fullMags = () => weapons.map(w => ({ammo:w.mag,reserve:w.reserve,cooldown:0}))
const fresh = () => ({
  hp:B.hp, alive:true, damage:{head:0,body:0,la:0,ra:0,ll:0,rl:0},
  lost:{la:false,ra:false,ll:false,rl:false}, deadFor:0
})

function spawnActor(game, id, team, point, budget, weapon) {
  const dummy=game.mode==='range' && id!==0
  return {
    id, team, name: dummy ? 'Мишень '+id : names[id]||names[1+id%15]+'-'+(id+1), dummy,
    y:0,vy:0,airborne:false,vault:null,vehicle:null,flight:null,sprint:false,sprinting:false,
    x:point[0], z:point[1], yaw:team===game.attack ? 0 : Math.PI, pitch:0,
    ...fresh(), speed:0, stride:0, progress:0,
    weapon, primary:weapon || null, mags:fullMags(),
    ammo:weapons[weapon].mag, reserve:weapons[weapon].reserve,
    cash:budget-weapons[weapon].price, maxCash:budget,
    reload:0, pumpTrigger:false, reloadTime:weapons[weapon].reload, cooldown:0, heat:0, recoil:newRecoil(),
    kills:game.actors[id]?.kills || 0, deaths:game.actors[id]?.deaths || 0,
    life:1, nextWeapon:weapon, protection:0, portalCooldown:0, killer:null,
    loadout:weapon, switchAt:0, cover:null, coverUntil:0, nextCover:0, hitAt:-Infinity,
    attacker:null, noise:null, forget:0, destination:null, memory:null, loudUntil:0,
    target:null, reaction:0, burst:0, side:random(-1,1)>0?1:-1,
    shift:0, path:[], role:id%3, goal:null, nextPath:0
  }
}

function equip(a,index) {
  clearRecoil(a)
  a.inspectAt=a.checkAt=null
  a.mags[a.weapon]={ammo:a.ammo,reserve:a.reserve,cooldown:a.cooldown}
  a.weapon=index
  Object.assign(a,a.mags[index])
  a.reload=0;a.pumpTrigger=false
  a.reloadTime=weapons[index].reload * (injured(a)?B.arms.reloadMultiplier:1)
  a.heat=0
}

export class Game {
  constructor(mode='match',options={}) {
    this.variant=mode==='siege'&&[1,2].includes(options.variant)?options.variant:mode==='dm'&&options.variant===1?1:0
    this.difficulty=options.difficulty||3
    this.roster=options.roster
    this.multiplayer=!!this.roster
    this.openSide=options.side||0
    this.nextSite=options.site
    this.preferredGun=-1
    this.sidearm=0
    this.spawnZone=options.spawn||0
    this.remoteInputs=new Map()
    this.mode=mode
    this.map=mode==='br' ? island : mode==='range' ? range : mode==='dm' ? (this.variant?reactor:downtown) : arena
    this.rects=this.map.blocks.map(b=>({
      x0:b.x-b.w*.5, x1:b.x+b.w*.5, z0:b.z-b.d*.5, z1:b.z+b.d*.5,
      h:b.h, low:b.low??0, kind:b.kind, mat:b.mat
    }))
    // Keep overhead cover out of navigation and foot collisions.
    this.ceilings=this.map.archways.map(b=>({
      x0:b.x-b.w*.5, x1:b.x+b.w*.5, z0:b.z-b.d*.5, z1:b.z+b.d*.5,
      low:b.low??4.7, h:b.h, mat:b.mat??'concrete'
    }))
    this.surfaces=this.rects.concat(this.ceilings)
    this.spatial=new Spatial(this.map,this.surfaces)
    this.rockets=[]
    this.rocketId=0
    this.vehicles=[]
    if (mode==='match'||mode==='dm') this.nav=createNavigation(this.rects)
    if (mode==='br')this.nav=islandNavigation(island,this.rects)
    if (mode==='dm') {
      this.spawns=this.map.spawn.map(([x,z,yaw])=>({x,z,yaw}))
      // Local obstacle lists confine foot collision to the current 6 m cell.
      this.grid=new Map()
      for (const b of this.rects) {
        for(let x=Math.floor((b.x0-1)/6);x<=Math.floor((b.x1+1)/6);x++)
          for(let z=Math.floor((b.z0-1)/6);z<=Math.floor((b.z1+1)/6);z++) {
            const key=x*1024+z
            if(!this.grid.has(key))this.grid.set(key,[])
            this.grid.get(key).push(b)
          }
      }
    }
    this.score=[0,0]
    this.round=0
    this.events=[]
    this.actors=[]
    this.newRound()
  }

  newRound(replan=false) {
    this.rockets.length=0
    if(this.mode==='siege')return startAssault(this,spawnActor,replan)
    if(this.mode==='br'){
      this.round=1
      this.elapsed=0
      this.phase='br'
      this.attack=this.winner=this.bomb=null
      this.reason=''
      this.actors=[]
      this.events.length=0
      for(let id=0;id<B.br.players;id++)
        this.actors.push(spawnActor(this,id,+(id!==0),[0,0],0,0))
      this.player=this.view=this.actors[0]
      this.royale=new Royale(this)
      this.loot=new Loot(this)
      this.emit('round',this.player)
      return
    }
    if(this.mode==='dm')return this.startDM()
    this.reports=[null,null]
    this.attack=this.round%2
    this.round++
    this.phase=this.mode==='range' ? 'range' : 'buy'
    this.time=this.phase==='buy' ? timers.buy : 0
    this.elapsed=0
    let budget=money.start
    if (this.player) {
      budget=Math.min(money.cap, this.player.cash+(this.winner===0?money.win:money.loss))
    }
    const next=[]
    for (let team=0;team<=1;team++) {
      const points=team===this.attack ? this.map.spawn : this.map.defend
      const count=this.phase==='range' && team===0 ? 1 : points.length
      for (let i=0;i<count;i++) {
        const id=next.length
        const weapon=id===0 ? +(this.phase==='buy') : i===1&&this.round%3===2 ? 10 : +(i!==2)
        next.push(spawnActor(this,id,team,points[i],id===0?budget:money.start,weapon))
      }
    }
    this.actors=next
    this.view=this.player=next[0]
    this.winner=null
    this.reason=''
    this.bomb=null
    this.beep=0
    if (this.phase==='buy') {
      this.planPositions()
      this.emit('round',this.player)
    }
  }

  get clock(){return this.elapsed}
  notice(text,seconds=1.8){this.callout={text,until:this.elapsed+seconds}}
  eye(a){return eye(a)}
  lean(a,axis){return lean(this,a,axis)}
  reconView(a=this.view){return a?.reconId==null?null:reconView(this,a)}
  beginRecon(){
    for(const a of this.actors)if(a.human&&a.alive&&a.team===this.attack&&a.reconId==null)toggleRecon(this,a)
  }
  barricade(a=this.player,candidate=null){
    if(!a.alive||a.team===this.attack||a.rope||a.airborne||a.reconId!=null||a.progress||a.boardUntil>this.elapsed||this.phase==='end')return false
    const p=candidate?.panel||candidate||this.map.nearBarricade?.(this,a)
    if(!a.boards||!p||Math.hypot(p.x-a.x,p.y-(a.y+1.19),p.z-a.z)>3.1||!this.map.barricade(this,p)){
      if(a===this.player)this.notice(!a.boards?'Баррикады закончились':'Подойдите ближе к свободному проёму')
      return false
    }
    a.boards--;a.boardUntil=this.elapsed+1.18
    a.cooldown=Math.max(a.cooldown,1.18);a.reload=0
    this.emit('board',a,p,{panel:p.id})
    return true
  }
  // The same commands are validated for keyboard users and remote players.
  action(key,a=this.player){
    if(!a?.alive||this.phase==='end'||this.mode!=='siege')return false
    if(this.sendAction&&a===this.player){this.sendAction(key);return true}
    if(a.install&&['KeyV','KeyC','KeyZ','KeyR','KeyX','Space','Digit1','Digit2','Digit5','swap'].includes(key))cancelInstall(this,a)
    if(key==='Digit5')return toggleRecon(this,a)
    if(key==='KeyN'&&this.phase==='prep'&&a.team===this.attack&&!this.multiplayer){
      this.tick(this.time,{})
      this.events.length=0
      this.emit('round',this.player)
      return true
    }
    if(a.reconId!=null){
      if(key==='Space')return jumpRecon(this,a)
      if(['ArrowLeft','ArrowRight','Digit1','Digit2'].includes(key))return cycleRecon(this,a,key==='ArrowLeft'||key==='Digit1'?-1:1)
      return false
    }
    if(key==='KeyV')return this.barricade(a)
    if(key==='KeyC'||key==='KeyZ'){
      const posture=key==='KeyC'?'crouch':'prone'
      return this.stance(a,a.stance===posture?'stand':posture)
    }
    if(key==='KeyG'||key==='KeyB')return activate(this,a,key==='KeyB')
    if(key==='KeyR')return this.reload(a)
    if(key==='KeyX'&&a.rope)return this.rappel(a,true)
    if(key==='Space')return this.rappel(a)
    if(key==='Digit1'||key==='Digit2'||key==='swap')return this.select(key==='Digit2'||key==='swap'&&a.weapon===a.primary?a.sidearm:a.primary,a)
    return false
  }
  kit(i){return kit(this,i,equip)}
  arsenal(i){return setArsenal(this,i,equip)}
  redraw(site=this.currentSite){
    const choice=this.player.kit
    this.nextSite=site
    this.round--
    this.newRound(true)
    this.kit(choice)
  }
  stance(a,name){return this.mode==='siege'&&setPose(this,a,name)}
  rappel(a=this.player,drop=false){return this.mode==='siege'&&rappel(this,a,drop)}
  climb(a,vertical,lateral,dt){if(this.mode==='siege')climb(this,a,vertical,lateral,dt)}
  gadget(secondary=false){return this.mode==='siege'&&activate(this,this.player,secondary)}
  force(side){
    if(!this.choosing||this.round!==1||side===this.attack||![0,1].includes(side))return
    this.openSide=side
    this.redraw()
  }
  switchSite(id=(this.currentSite+1)%this.map.sites.length){
    if(this.mode!=='siege'||!this.choosing||!Number.isInteger(id)||!this.map.sites[id])return
    this.redraw(id)
  }
  switchSpawn(){
    if(!this.choosing||!this.map.spawnZones?.length)return
    this.spawnZone=(this.spawnZone+1)%this.map.spawnZones.length
    this.redraw()
  }
  deploy(){
    if(this.mode!=='siege'||this.phase!=='prep')return
    this.choosing=this.plans=false
    if(this.interactive)this.beginRecon()
    else if(!this.attack)this.tick(this.time,{})
  }

  jump(a=this.player){
    if(this.mode==='siege')return this.rappel(a)
    if(!a.alive||this.phase==='end')return false
    return a.flight?this.royale.jump(a):jumpGround(this,a)
  }

  nearVehicle(a=this.player){
    return this.royale?.near(a)||null
  }

  enterVehicle(a=this.player){
    if(this.phase!=='br'||!a.alive)return false
    if(!this.royale.enter(a))return false
    clearRecoil(a)
    return true
  }

  nearby(x,z){return this.spatial.near(x,z)}

  ground(x,z,y=Infinity){return this.spatial.ground(x,z,y)}

  ranking() {
    return this.actors.slice().sort(order)
  }

  rank(a=this.player) {
    let place=1
    for (const b of this.actors) if(order(b,a)<0)place++
    return place
  }

  startDM() {
    this.phase='dm'
    this.time=timers.dm
    this.round=1
    this.elapsed=0
    this.winner=this.attack=this.bomb=null
    this.reason=''
    this.actors=[]
    this.events.length=0
    this.pickups=(this.map.pickups||[]).map(p=>({...p,cooldown:0}))
    this.portals=this.map.portals||[]
    for(let id=0;id<B.dm.players;id++)this.spawnDM(id)
    this.view=this.player=this.actors[0]
    this.emit('round',this.player)
  }

  spawnDM(id) {
    const old=this.actors[id]
    let point=this.spawns[0]
    if(id||old) {
      let best=-Infinity
      // Penalise recent death locations and exposed sight lines. Distance
      // still dominates, so a hidden point beside an enemy cannot win.
      for (const p of this.spawns) {
        let nearest=32*32, threats=0
        for (const b of this.actors) {
          if(!b.alive || b.id===id)continue
          const d2=separation(p,b)
          nearest=Math.min(nearest,d2)
          if (d2<26*26&&!this.wall(eye(p),eye(b),1))threats+=1+(d2<12*12?2:0)
        }
        const score=Math.sqrt(nearest)-threats*4-(nearest<36?100:0)-
          (old&&separation(p,old)<100?6:0)+random(0,3)
        if(score>best){best=score;point=p}
      }
    }
    let gun=id===0?(old?.nextWeapon??1):old?Math.floor(random(1,weapons.length)):1+(id-1)%(weapons.length-1)
    // Reserve launchers for occasional specialists. The player has no quota.
    if(id&&gun===9&&this.actors.some(b=>b.id&&b.id!==id&&b.alive&&b.loadout===9))gun=5
    const next=spawnActor(this,id,+(id!==0),[point.x,point.z],money.start,gun)
    Object.assign(next,{
      yaw:point.yaw??yawTo(point,{x:0,z:0}), protection:old?timers.protection:0, life:(old?.life||0)+1,
      searchAt:this.elapsed+random(.025,.2), memory:null, roamUntil:0,
      loudUntil:0, targetLife:0, inspectAt:null, checkAt:null, crossing:null, nextCrossing:0, reaction:random(.48,1.05)
    })
    if(old) {
      Object.assign(old,next)
      this.emit('respawn',old)
    }else this.actors.push(next)
  }

  finishDM() {
    const leader=this.ranking()[0]
    this.winner=leader.id
    this.reason='Победитель — '+leader.name
    this.phase='end'
    this.time=0
    this.elapsed=timers.dm
    for(const a of this.actors)a.speed=0
    this.emit('end',this.player,eye(this.player),{winner:this.winner})
  }

  emit(type, actor, point=eye(actor), data={}) {
    if(type==='shot'||type==='step'||type==='vault'||type==='land'){
      const radius=type==='shot'?(this.royale?88:34):type==='step'?(actor.sprint?14:8):11
      // A footstep on the same frame must not erase a gunshot.
      if(!actor.noise||actor.noise.until<=this.elapsed||actor.noise.radius<=radius)
        actor.noise={x:point.x,y:actor.y,z:point.z,at:this.elapsed,until:this.elapsed+(type==='shot'?.7:.34),radius}
    }
    this.events.push({type,id:actor.id,x:point.x,y:point.y??.16,z:point.z,...data})
  }

  resetTargets() {
    if (this.phase!=='range') return
    this.cleanFx=true
    this.rockets.length=0
    for (const a of this.actors) if (a.dummy) Object.assign(a,fresh())
    this.player.mags=fullMags()
    this.player.cooldown=0
    this.player.ammo=weapons[this.player.weapon].mag
    this.player.reserve=weapons[this.player.weapon].reserve
    equip(this.player,this.player.weapon)
  }

  cycleView() {
    if (this.player.alive || this.mode!=='match'&&this.mode!=='siege') return
    const allies=this.actors.filter(a=>a.alive && a.team===this.player.team)
    if (!allies.length) return
    this.view=allies[(allies.indexOf(this.view)+1)%allies.length]
  }

  look(deltaYaw,deltaPitch,a=this.player) {
    if (!a.alive || this.phase==='end' || !Number.isFinite(deltaYaw) || !Number.isFinite(deltaPitch)) return
    if(this.sendLook&&a===this.player)this.sendLook(deltaYaw,deltaPitch)
    if(a.reconId!=null)return lookRecon(this,a,deltaYaw,deltaPitch)
    const pitch=clamp(a.pitch+deltaPitch,-pitchLimit,pitchLimit)
    a.recoil.yaw=counter(a.recoil.yaw,deltaYaw)
    a.recoil.pitch=counter(a.recoil.pitch,pitch-a.pitch)
    a.yaw+=deltaYaw
    a.pitch=pitch
    if(a.lean)tickLean(this,a,0)
  }

  select(index,a=this.player) {
    if(this.mode==='match'&&!matchGuns.includes(index))return false
    if (!Number.isInteger(index) || !weapons[index] || this.phase==='end') return false
    if(!a.alive){
      if(this.phase!=='dm')return false
      a.nextWeapon=index
      return true
    }
    if(a.flight||a.vehicle||a.vault)return false
    if (injured(a) && B.arms.forcePistol && index!==(a.sidearm||0)) return false
    if (this.phase==='buy') {
      if (weapons[index].price>a.maxCash) return false
      a.cash=a.maxCash-weapons[index].price
      a.primary=index || null
    } else if (this.phase==='range' || this.phase==='dm') {
      a.primary=index || null
      a.nextWeapon=index
    } else if(this.mode==='br'){
      if(!a.bag.slots.includes(index))return false
    } else if (index!==(a.sidearm||0) && index!==a.primary) return false
    if (a.weapon!==index) {
      this.loot?.sync(a)
      equip(a,index)
      this.loot?.refresh(a)
      if ((this.mode==='match'||this.mode==='siege') && this.phase!=='buy') a.cooldown=Math.max(a.cooldown,.25)
    }
    return true
  }

  reload(a=this.player) {
    if (!a.alive || a.reload>0 || !a.reserve || a.ammo===weapons[a.weapon].mag ||
        a.progress || a.flight || a.vehicle || a.vault || a.healing || disarmed(a) || this.phase==='end') return false
    a.reload=a.reloadTime
    a.pumpTrigger=false
    a.inspectAt=a.checkAt=null
    this.emit('reload',a,eye(a),{weapon:a.weapon})
    return true
  }

  // A tube is fed one shell at a time. Credit each completed insertion, then
  // carry fractional frame time into the next one. Switching away cancels
  // only the unfinished insertion, even with a shared reserve on the island.
  advanceReload(a,dt){
    const w=weapons[a.weapon]
    a.reload-=dt
    if(a.reload>1e-8)return
    const carry=Math.max(0,-a.reload)
    a.reload=0
    const count=Math.min(w.tube?1:w.mag,w.mag-a.ammo,a.reserve)
    a.ammo+=count
    if(this.phase!=='range')a.reserve-=count
    this.loot?.sync(a)
    if(w.tube&&!a.pumpTrigger&&a.reserve&&a.ammo<w.mag){
      a.reload=a.reloadTime-carry
      this.emit('reload',a,eye(a),{weapon:a.weapon})
    }
  }

  canUse(a) {
    if (!a?.alive||a.install||a.vault||a.airborne||a.rope||a.reconId!=null||a.boardUntil>this.elapsed) return false
    if(this.mode==='siege'&&Math.abs(a.y-(this.bomb||this.map.site).y)>.48)return false
    if (this.phase==='live' && a.team===this.attack)
      return distance(a,this.map.site)<=this.map.site.r
    if (this.phase==='planted' && a.team!==this.attack)
      return distance(a,this.bomb)<=B.defuseRadius && this.wall(eye(a),{...this.bomb,y:(this.bomb.y||0)+.2},1)===null
    return false
  }

  use(a,dt) {
    const planting=this.phase==='live'
    a.reload=0;a.pumpTrigger=false
    a.inspectAt=a.checkAt=null
    a.progress=Math.min(1, a.progress + dt/(planting?timers.plant:timers.defuse))
    if (a.progress<1-1e-8) return
    if (planting) {
      this.phase='planted'
      this.time=timers.planted
      this.bomb={x:a.x,z:a.z}
      if(this.mode==='siege')this.bomb.y=a.y
      this.planter=a
      this.emit('plant',a,this.bomb)
    } else {
      this.emit('defuse',a,this.bomb)
      this.finish(a.team,'Заряд обезврежен')
    }
    for (const other of this.actors) other.progress=0
  }

  finish(team,reason) {
    if (this.phase==='end' || this.phase==='range') return
    this.winner=team
    this.reason=reason
    this.score[team]++
    this.phase='end'
    this.time=timers.end
    for (const a of this.actors) {
      a.progress=0
      a.speed=0
      if(a.install)cancelInstall(this,a,'')
    }
    this.emit('end',this.player)
  }

  checkVictory() {
    if(this.mode!=='match'&&this.mode!=='siege')return
    const attackers=this.actors.some(a=>a.alive && a.team===this.attack)
    const defenders=this.actors.some(a=>a.alive && a.team!==this.attack)
    if (!defenders) this.finish(this.attack,'Защита устранена')
    else if (!attackers && this.phase!=='planted') this.finish(1-this.attack,'Атака устранена')
  }

  // Ray parameter is in [0,limit]. With limit=1, "to" is an absolute end point.
  wall(origin,to,limit=1) {
    return this.spatial.cast(origin,to.x-origin.x,to.y-origin.y,to.z-origin.z,limit)
  }

  wound(shooter,victim,zone,at,orientation={}) {
    if(this.phase==='prep'||!victim.alive || victim.lost[zone] || victim.protection>0 || this.phase==='end')return
    const weapon=orientation.weapon??shooter.weapon
    const cause=orientation.cause||'shot'
    const w=weapons[weapon]
    const base=orientation.damage??w[zone]??w[zone==='la'||zone==='ra'?'arm':'leg']
    let damage=Math.max(1,Math.round(base*(orientation.factor??1)))
    if(this.loot&&cause!=='zone')damage=this.loot.reduce(victim,zone,damage)
    if(victim!==shooter){
      victim.attacker=shooter.id
      victim.hitAt=this.elapsed
    }
    victim.damage[zone]+=damage
    victim.inspectAt=victim.checkAt=null
    victim.hp=Math.max(0,victim.hp-damage)
    const lost=B.threshold[zone]!==undefined && victim.damage[zone]>=B.threshold[zone]
    if (lost) {
      victim.lost[zone]=true
      if (injured(victim) && B.arms.forcePistol && victim.weapon!==(victim.sidearm||0)){
        this.loot?.sync(victim)
        equip(victim,victim.sidearm||0)
        this.loot?.refresh(victim)
      }
      victim.reloadTime=weapons[victim.weapon].reload*(injured(victim)?B.arms.reloadMultiplier:1)
      if (victim.reload>0) victim.reload=victim.reloadTime
    }
    const rupture=w.rupture && victim.hp===0
    this.emit('hit',shooter,at,{...orientation,target:victim.id,mat:'body',zone,damage,
      total:victim.damage[zone],hp:victim.hp,lost,weapon,rupture,cause})
    if (victim.hp===0) {
      victim.alive=false
      victim.reload=victim.progress=victim.speed=0
      victim.deaths++
      victim.diedAt=this.elapsed
      victim.killer=shooter===victim?null:shooter.id
      if(shooter!==victim)shooter.kills++
      this.emit('kill',shooter,at,{target:victim.id,weapon,zone,rupture,cause})
      if(this.royale)this.royale.eliminate(victim)
      if (this.view===victim) this.cycleView()
      if (this.mode==='match'||this.mode==='siege') this.checkVictory()
    }
  }

  shoot(a,aim,errorX=0,errorY=0) {
    const w=weapons[a.weapon]
    if(a.install||this.phase==='prep'&&a.team===this.attack||a.reconId!=null)return
    if(!a.alive||a.vehicle||a.flight||a.vault||this.phase==='end'||disarmed(a))return
    if(a.reload){
      if(!w.tube)return
      // An empty pump must finish its first shell before the queued shot.
      // If the action is cycling, it still has to respect the fire interval.
      a.pumpTrigger=true
      if(!a.ammo)return
      a.reload=0
    }
    if(a.cooldown>1e-7)return
    a.pumpTrigger=false
    if (!a.ammo) { this.reload(a); return }
    const controlled=a===this.player||a.human
    if(!controlled&&a.weapon===9&&!safeLaunch(this,a,eye(a),a.yaw+errorX,a.pitch+errorY))return
    a.healing=null
    a.ammo--
    a.protection=0
    // Carry only the fractional remainder of the current simulation step.
    a.cooldown=60/w.rpm+Math.min(0,a.cooldown)
    a.loudUntil=this.elapsed+.7
    let spread=w.spread * (a.heat + .42*a.speed/B.speed.run) * (aim ? .34 : 1)
    if (controlled) spread*=a.recoil.n ? B.recoil.dispersion : 0
    if (this.phase==='range' && a.speed<.05) spread=0
    if(a.stance==='prone')spread*=.57
    if(a.stance==='crouch')spread*=.8
    if (injured(a)) spread*=B.arms.spreadMultiplier
    a.heat=Math.min(1,a.heat+.32)
    const horizontal=random(-1,1), vertical=random(-1,1)
    const yaw=a.yaw+errorX+horizontal*spread
    const pitch=a.pitch+errorY+(.2+.8*vertical)*spread
    a.inspectAt=a.checkAt=null
    const origin=eye(a)
    if(a.weapon===9){
      launch(this,a,origin,yaw,pitch)
      if(controlled)kick(a,aim,horizontal,vertical)
      return
    }
    const central=this.trace(a,origin,yaw,pitch)
    const at=central.at
    this.emit('shot',a,origin,{weapon:a.weapon,tx:at.x,ty:at.y,tz:at.z})
    if (controlled) kick(a,aim,horizontal,vertical)
    if(!w.pellets)return this.impact(a,central)
    // Trace an entire shell before resolving it. A pellet cannot travel
    // through a target that another pellet from the same shot just killed.
    const contacts=[central], angle=random(0,Math.PI*2)
    for(let n=1;n<w.pellets;n++){
      const azimuth=angle+n*2.39996323+random(-.18,.18)
      const offset=w.cone*Math.sqrt((n-.42)/(w.pellets-1))*random(.88,1.07)
      contacts.push(this.trace(a,origin,yaw+Math.cos(azimuth)*offset/Math.cos(pitch),
        pitch+Math.sin(azimuth)*offset))
    }
    for(let n=0;n<contacts.length;n++)this.impact(a,contacts[n],n)
  }

  trace(a,origin,yaw,pitch) {
    return trace(this,a,origin,yaw,pitch)
  }

  impact(a,{hit,at,dir,factor},pellet) {
    if (hit) {
      const {x:dx,y:dy,z:dz}=dir
      if(hit.recon)destroyRecon(this,a,hit.recon,at)
      if(hit.device)destroyDevice(this,a,hit.device,at)
      if(hit.vehicle)damageVehicle(this,hit.vehicle,a,Math.max(1,Math.round(weapons[a.weapon].body*factor)))
      if (hit.victim) this.wound(a,hit.victim,hit.zone,at,{dx,dy,dz,nx:-dx,ny:-dy,nz:-dz,pellet,factor})
      else this.emit('hit',a,at,{target:null,mat:hit.mat,zone:null,damage:0,total:0,hp:0,lost:false,
        dx,dy,dz,nx:hit.nx,ny:hit.ny,nz:hit.nz,pellet,weapon:a.weapon,rupture:false})
    }
  }

  // Offset routes for the entry player and a flanker. The other team takes
  // positions with sight lines onto the site before pushing an occupied site.
  planPositions() {
    const site=this.map.site
    const start=Math.floor(Math.random()*3)
    const order=Math.random()<.5?1:2
    for (const a of this.actors) {
      if (a===this.player) continue
      const attack=a.team===this.attack
      const side=[0,-1,1][a.role]
      const choose=(x,z,watchSite) => {
        for (let i=0; i<30; i++) {
          const p={x:x+random(-1,1)*(i*.16),z:z+random(-1,1)*(i*.16)}
          if (Math.abs(p.x)>this.map.width/2-1 || Math.abs(p.z)>this.map.depth/2-1) continue
          if (!this.nav.canStand(p,.6)) continue
          if (watchSite && this.wall(eye(p),{...site,y:1.2},1)) continue
          if (this.nav.route(a,p).length) return p
        }
        return site
      }
      // A fast entry under the arcade, a shorter market flank and a long open approach.
      const market=[{x:-10,z:10},{x:-9.9,z:.4}]
      const coast=[{x:16.5,z:12},{x:14,z:-4.8}]
      const arcade=[]
      const patrol=[{x:-8,z:-17.6},{x:-8.5,z:-5},{x:-6,z:-1.7}]
      const lanes=[market,arcade,coast]
      const northRoad=[{x:14,z:-16},{x:14,z:-4.8}]
      a.waypoints=attack ? lanes[(start+order*a.role)%3] : [[],patrol,northRoad][a.role]
      const hold=attack ? [[6.5,-.4],[-1,-1.7],[10.8,-5.7]]
                        : [[2,-11.2],[-1.2,-4.3],[7.6,-3.6]]
      a.hold=choose(...hold[a.role],true)
      const plant={x:site.x+side*site.r*.46,z:site.z+site.r*.18}
      a.plant=this.nav.canStand(plant,.55) ? plant : site
    }
    defendStreets(this)
  }

  navigate(a,goal,dt) {
    a.nextPath-=dt
    if (a.goal!==goal || a.nextPath<=0) {
      a.path=this.nav.route(a,goal)
      a.nextPath=this.mode==='dm'?random(2,3.8):random(.8,1.3)
      a.goal=goal
    }
    while (a.path.length && distance(a,a.path[0])<.15) a.path.shift()
    const p=a.path[0] || goal
    const length=distance(a,p)
    if (length<.15) return {vx:0,vz:0}
    const speed=B.speed.bot/length
    return {vx:(p.x-a.x)*speed,vz:(p.z-a.z)*speed}
  }

  // Perception is sampled at a low rate. An occluded sound only reveals the
  // noisy location at the time of the event. It cannot supply a firing target.
  perceive(a,range){
    const origin=eye(a),now=this.elapsed
    const sx=-Math.sin(a.yaw),sz=-Math.cos(a.yaw)
    let sight=null,heard=null,priority=Infinity,loud=1
    for(const b of this.actors){
      if(b===a||!b.alive||b.flight||b.protection>0)continue
      const cue=b.noise
      if(cue&&cue.until>now){
        const amount=separation(a,cue)/(cue.radius*cue.radius)
        if(amount<loud){
          const blocked=this.wall(origin,eye(cue))
          const intensity=amount*(blocked?3.2:1)
          if(intensity<loud){heard=cue;loud=intensity}
        }
      }
      const dx=b.x-a.x,dz=b.z-a.z,dist2=dx*dx+dz*dz
      if(dist2>range*range)continue
      if(dist2>2.7**2&&a.target!==b&&sx*dx+sz*dz<.15*Math.sqrt(dist2))continue
      // Prefer an active threat, then a nearby target. Maintain focus
      // unless another threat is clearly more important.
      const returning=a.attacker===b.id&&a.hitAt>now-1.5
      const ready=b.loudUntil>now&&(dx*Math.sin(b.yaw)+dz*Math.cos(b.yaw))>.90*Math.sqrt(dist2)
      const score=dist2*(a.target===b?.60:1)*(returning?.32:ready?.62:1)
      if(score>=priority||this.wall(origin,{x:b.x,y:b.y+1.5,z:b.z}))continue
      sight=b;priority=score
    }
    if(sight!==a.target||sight&&sight.life!==a.targetLife){
      a.target=sight;a.targetLife=sight?.life
      a.reaction=this.royale?random(.51,1.19):random(.43,.88)
      a.burst=a.shift=0
      a.plan=a.roamUntil=0
    }
    if(sight){
      const b=sight,last=a.memory,dt=now-last?.at
      // Only estimate motion between continuous sightings, never after
      // a teleport, behind cover or from an unrelated sound contact.
      const track=last?.id===b.id&&dt>0&&dt<.4&&separation(last,b)<(dt*9)**2
      a.memory={id:b.id,x:b.x,y:b.y,z:b.z,at:now,
        vx:track?(b.x-last.x)/dt:0,vz:track?(b.z-last.z)/dt:0}
      a.forget=now+2.9
    }else if(heard&&heard.at>(a.memory?.at??-1)){
      const angle=a.id*2.4+Math.floor(now*1.8)
      const uncertainty=.44+Math.sqrt(loud)*1.9
      a.memory={x:heard.x+Math.sin(angle)*uncertainty,y:heard.y,z:heard.z+Math.cos(angle)*uncertainty,at:heard.at}
      a.forget=now+1.8
      a.roamUntil=0
    }
    return sight
  }

  // Probe reachable hard cover to either side of the line of fire. Use a
  // body-width sweep for the escape route, a head-height ray for concealment.
  shelter(a,threat){
    if(a.cover&&a.coverUntil>this.elapsed)return a.cover
    a.cover=null
    if(!threat||a.nextCover>this.elapsed||a.airborne||a.vault)return null
    if(!(a.reload||a.healing||!a.ammo||a.hitAt>this.elapsed-.85&&a.hp<54))return null
    a.nextCover=this.elapsed+1.4
    const away=yawTo(a,threat)+Math.PI,source=eye(threat)
    const boxes=this.nearby(a.x,a.z).filter(b=>b.h>a.y+.23&&b.low<a.y+1.72)
    for(const r of [1.45,2.75,4.6]){
      for(const sector of [1.4,-1.4,.79,-.79,1.98,-1.98,0]){
        const dir=away+sector*a.side
        const x=a.x-r*Math.sin(dir),z=a.z-r*Math.cos(dir)
        const y=this.map.ground?.(x,z)??0
        const point={x,y,z}
        if(Math.abs(y-a.y)>1.25||!freeSegment(a,point,boxes,.31))continue
        if(!this.wall(source,{x,y:y+1.69,z}))continue
        if(this.vehicles.some(v=>separation(point,v)<2.5**2))continue
        a.coverUntil=this.elapsed+Math.max(1.2,r/4+.5,a.healing||a.reload||0)
        a.nextCover=a.coverUntil+1.15
        return a.cover=point
      }
    }
    return null
  }

  // Bots in DM take a primary and their sidearm. On the island their
  // choices are restricted to weapons and ammunition actually scavenged.
  chooseGun(a,seen){
    if(injured(a)||a.healing||a.switchAt>this.elapsed||a.vault)return
    const d=seen?distance(a,seen):35
    const guns=a.bag?.slots??[a.loadout,0]
    let pick=a.weapon,highest=-1
    for(const i of guns){
      const current=i===a.weapon
      const rounds=current?a.ammo:a.mags[i].ammo
      const stash=current?a.reserve:a.bag?(a.bag.ammo[weapons[i].caliber]||0):a.mags[i].reserve
      if(!rounds&&!stash)continue
      let score
      switch(i){
        case 0: score=1.5;break
        case 2: case 8:score=d<6?1:d<26?3:7;break
        case 3: score=d<10?3.9:5;break
        case 10: score=d<7?7.4:d<14?4.1:d<26?1.7:.5;break
        case 4: score=d<9?7:d<21?3.7:d<40?1.8:.6;break
        case 7: score=d<19?6: d<43?4:2;break
        case 9: score=d<B.rocket.radius+3?-2:seen?.vehicle?9:d<60?5.6:2;break
        default: score=4.6
      }
      if(!rounds&&seen&&d<18&&(!current||a.reload>.55||!a.reload))score*=.16
      if(current)score+=.32
      if(score>highest){pick=i;highest=score}
    }
    if(pick!==a.weapon&&this.select(pick,a)){
      a.switchAt=this.elapsed+.78;a.burst=0
      a.reaction=Math.max(a.reaction,.25)
    }
  }

  aimPoint(a,b){
    if(a.weapon!==9)return {x:b.x,y:b.y+1.285,z:b.z}
    const t=distance(a,b)/B.rocket.speed
    const m=a.memory
    return {x:b.x+t*(m?.vx||0),y:b.y+.46+.5*t*t*B.rocket.gravity,z:b.z+t*(m?.vz||0)}
  }

  scanDM(a) {
    a.searchAt=this.elapsed+random(.12,.21)
    const seen=this.perceive(a,[2,8].includes(a.weapon)?42:31)
    this.chooseGun(a,seen)
    this.shelter(a,seen)
  }

  roamDM(a) {
    let goal=null
    const need=(a.hp<70?'health':a.reserve<weapons[a.weapon].mag?'ammo':null)
    if(need){
      for (const p of this.pickups)if(!p.cooldown && p.type===need && separation(a,p)<27**2 &&
        (!goal||separation(a,p)<separation(a,goal)))goal=p
    }
    if(!goal && a.memory && a.forget>this.elapsed && separation(a,a.memory)>1.4**2 && this.nav.canStand(a.memory))
      goal=a.memory
    if(!goal&&this.map.crossings&&!a.portalCooldown&&Math.random()<.36)goal=planCrossing(this,a)
    if(!goal && !a.portalCooldown && this.portals.length===2 && Math.random()<.14)
      goal=this.portals[+(separation(a,this.portals[0])>separation(a,this.portals[1]))]
    if(!goal) {
      // Rotate through known supply hubs and avoid recently visited lanes.
      let best=-Infinity
      for(let j=0;j<7;j++){
        const p=this.spawns[Math.floor(random(0,this.spawns.length))]
        const d=separation(p,a)
        if(d<8**2)continue
        let score=random(0,3)-Math.abs(Math.sqrt(d)-22)*.15
        for(const supply of this.pickups)if(separation(p,supply)<8**2)score+=.45
        if(a.destination&&separation(p,a.destination)<10**2)score-=2
        if(score>best){best=score;goal=p}
      }
    }
    a.destination=goal||this.spawns[(a.id+4)%this.spawns.length]
    a.roamUntil=this.elapsed+random(4.5,8.5)
  }

  duel(a,dt) {
    if(this.elapsed>=a.searchAt||a.target&&(!a.target.alive||a.target.life!==a.targetLife))this.scanDM(a)
    const target=a.target,w=weapons[a.weapon]
    const cover=a.coverUntil>this.elapsed?a.cover:null
    if(!a.reload&&(!a.ammo||(!target||cover)&&a.ammo<w.mag*.42))this.reload(a)
    a.sprint=a.sprinting=false
    const crossing=a.crossing&&followCrossing(this,a,dt)
    if(crossing?.climbing)return crossing
    if(!target){
      if(!crossing&&!cover&&(!a.destination||this.elapsed>=a.roamUntil||separation(a,a.destination)<.45**2))this.roamDM(a)
      const move=crossing||this.navigate(a,cover||a.destination,dt)
      const alert=a.forget>this.elapsed&&a.memory&&distance(a,a.memory)>1
      const look=alert?yawTo(a,a.memory):Math.atan2(-move.vx,-move.vz)
      a.yaw+=clamp(wrap(look-a.yaw),-dt*4.8,dt*4.8)
      a.pitch*=Math.exp(-dt*5)
      if(!crossing&&!alert&&!a.reload&&!cover&&distance(a,a.destination)>12){
        a.sprint=a.sprinting=true
        move.vx*=1.75;move.vz*=1.75
      }
      return move
    }
    const d=Math.max(.2,distance(a,target))
    const point=this.aimPoint(a,target),facing=yawTo(a,point),turn=wrap(facing-a.yaw)
    a.yaw+=clamp(turn,-dt*5.2,dt*5.2)
    const pitch=Math.atan2(point.y-a.y-1.6,d)
    a.pitch+=clamp(pitch-a.pitch,-dt*3,dt*3)
    a.reaction-=dt
    a.shift-=dt
    const marksman=a.weapon===8||a.weapon===2
    if(a.shift<=0){
      a.side=-a.side
      a.shift=random(.47,1.29)
      const reach=w.pellets?5:marksman?23:13
      a.advance=a.reload||d<(marksman||a.weapon===9?11:3)?-2:d>reach?2.4:random(-.8,1.2)
      // Change strafing direction before running into geometry.
      const x=a.x+a.side*Math.cos(facing)*1.15,z=a.z-a.side*Math.sin(facing)*1.15
      if(!this.nav.canStand({x,z}))a.side=-a.side
    }
    const c=Math.cos(facing),s=Math.sin(facing)
    const step=a.side*(marksman?.77:1.45)
    const move=crossing||(cover?this.navigate(a,cover,dt):{vx:step*c-s*a.advance,vz:-step*s-c*a.advance})
    if(a.reaction<=0&&Math.abs(turn)<.083&&Math.abs(a.pitch-pitch)<.052&&a.ammo&&(!a.reload||w.tube)&&a.cooldown<=1e-7&&
       !target.protection&&!this.wall(eye(a),point)){
      if(!a.burst)a.burst=w.pellets?Math.min(a.ammo,2):w.rpm<250?1:Math.floor(random(2,d>19?4:6))
      const error=(marksman?.44:.59)+d*(marksman?.019:.034)+target.speed*.036
      move.errorX=Math.atan2(random(-error,error),d)
      move.errorY=Math.atan2(random(-.69,.67)*error,d)
      move.fire=true;move.aim=marksman||d>16
      if(!--a.burst)a.reaction=random(.49,1.14)
    }
    return move
  }

  contactsDM(a,dt) {
    a.portalCooldown=Math.max(0,a.portalCooldown-dt)
    if(!a.portalCooldown&&this.portals.length===2){
      for(let i=0;i<2;i++){
        const entry=this.portals[i], exit=this.portals[1-i]
        if(separation(a,entry)>1.1**2)continue
        const x=exit.x-Math.sin(exit.yaw)*1.68,z=exit.z-Math.cos(exit.yaw)*1.68
        if(this.actors.some(b=>b!==a && b.alive && separation(b,{x,z})<.74**2))break
        this.emit('portal',a,{x:entry.x,y:1,z:entry.z},{tx:exit.x,ty:1,tz:exit.z})
        a.x=x; a.z=z; a.yaw=exit.yaw; a.pitch=0; a.portalCooldown=2
        a.recoil=newRecoil()
        a.goal=a.destination=a.memory=a.target=a.cover=null
        a.searchAt=this.elapsed+.12
        break
      }
    }
    for(const p of this.pickups) {
      if(p.cooldown>0||separation(a,p)>B.dm.pickupRadius**2)continue
      const w=weapons[a.weapon]
      const heal=p.type==='health'
      const amount=heal?Math.min(B.dm.health,B.hp-a.hp):
        Math.min(w.mag*B.dm.magazines,w.reserve-a.reserve)
      if(amount<=0)continue
      if(heal)a.hp+=amount
      else a.reserve+=amount
      p.cooldown=timers.pickup
      this.emit('pickup',a,p,{item:p.type,amount})
    }
  }

  botAI(a,dt) {
    if (this.royale)return this.royale.bot(a,dt)
    if (this.mode==='dm')return this.duel(a,dt)
    const attack=a.team===this.attack, planted=this.phase==='planted'
    const site=this.map.site
    if (a.waypoints.length && distance(a,a.waypoints[0])<.55) a.waypoints.shift()
    let best=Infinity, target=null
    for (const b of this.actors) {
      if (!b.alive || b.team===a.team) continue
      const pressure=a.attacker===b.id&&a.hitAt>this.elapsed-1
      const d=distance(a,b)*(a.target===b ? .74 : 1)*(pressure?.8:1)
      if (d>17 || d>=best) continue
      // Nearby footsteps or a gunshot can draw attention outside the view cone.
      if (a.target!==b && d>4 && !(b.loudUntil>this.elapsed) &&
          Math.abs(wrap(yawTo(a,b)-a.yaw))>1.92) continue
      if (this.wall(eye(a),{x:b.x,z:b.z,y:b.y+1.5},1)) continue
      target=b
      best=d
    }
    if (target!==a.target) {
      a.target=target
      a.reaction=random(.52,1.05)
      a.burst=0
    }

    // A short-lived radio report survives a lost sightline. Other squad
    // members may face it but still have to see their own firing target.
    if(target&&distance(target,site)<site.r+3)
      this.reports[a.team]={x:target.x,z:target.z,until:this.elapsed+2.4}
    const report=this.reports[a.team],alert=report?.until>this.elapsed
    const playerHasPriority=this.player.alive && a.team===0 && this.player.progress>0
    const delayUse=a.team===0 && this.player.alive &&
      (attack ? this.elapsed<timers.buy+10 : this.time>timers.planted-6)
    const urgent=!attack && planted && this.time<9
    const freeToUse=!playerHasPriority && !delayUse && (a.progress>0 ||
      !this.actors.some(b=>b!==a && b.alive && b.team===a.team && b.progress>0))
    // A bot under close fire clears the site first, unless already committed or out of time.
    const commitPlant=attack && (best>8 || this.time<8 || a.progress>.35)
    if (freeToUse && this.canUse(a) && (!target || commitPlant || urgent || a.progress>.5)) {
      return {use:true}
    }
    if (!a.ammo || (!target && a.ammo<weapons[a.weapon].mag*.25)) this.reload(a)

    const roaming=a.patrol&&!planted
    let goal
    if (attack) {
      if(a.stage&&(target||alert||planted||this.elapsed>=a.stage.until||a.hitAt>this.elapsed-1))a.stage=null
      goal=planted ? a.hold : a.stage || a.waypoints[0] || a.plant
    } else {
      goal=roaming ? patrolGoal(this,a,target) : planted ? this.bomb : (alert || this.time<timers.live-18 ? a.plant : a.waypoints[0] || a.hold)
    }
    const teammateUsing=this.actors.some(b=>b.team===a.team&&b.alive&&b!==a&&b.progress>0)
    if(teammateUsing&&distance(a,site)<site.r+3.5)goal=a.hold
    const cover=!urgent&&this.time>8&&this.shelter(a,target)
    if(cover)goal=cover
    let move=this.navigate(a,goal,dt)
    if(roaming&&a.patrol.push&&!target&&!cover){
      move.vx*=1.31;move.vz*=1.31
    }
    let fire=false, errorX=0, errorY=0
    if (target) {
      a.reaction-=dt
      const d=distance(a,target)
      const facing=yawTo(a,target)
      const turn=wrap(facing-a.yaw)
      a.yaw+=clamp(turn,-dt*6,dt*6)
      const pitch=Math.atan2(target.y-a.y-.33,d)
      a.pitch+=clamp(pitch-a.pitch,-dt*3,dt*3)
      if (a.reaction<=0 && Math.abs(turn)<.1 && (!a.reload||weapons[a.weapon].tube) && a.cooldown<=1e-7 && a.ammo) {
        if (!a.burst) a.burst=weapons[a.weapon].pellets ? Math.min(2,a.ammo) : a.weapon===0 ? 2 : 2+Math.floor(Math.random()*3)
        const drift=.68+d*.034+target.speed*.045
        errorX=Math.atan2(random(-drift,drift),d)
        errorY=Math.atan2(random(-drift*.75,drift*.70),d)
        fire=true
        a.burst--
        if (!a.burst) a.reaction=random(.58,1.28)
      }
      if (!cover && !urgent && !teammateUsing && !(attack && !planted)) {
        a.shift-=dt
        if (a.shift<0) {
          a.side=-a.side
          a.shift=random(.45,1.05)
        }
        const back=d<2 ? 1.4 : 0
        move={vx:a.side*Math.cos(facing)*1.12 + Math.sin(facing)*back,
              vz:-a.side*Math.sin(facing)*1.12 + Math.cos(facing)*back}
      }
    } else {
      const glance=roaming?watchStreet(a,this.elapsed):null
      const look=glance??(alert&&distance(a,site)<12?yawTo(a,report):(move.vx || move.vz) ? Math.atan2(-move.vx,-move.vz) : yawTo(a,planted?this.bomb:site))
      a.yaw+=clamp(wrap(look-a.yaw),-dt*5,dt*5)
      a.pitch*=Math.exp(-dt*8)
    }
    return {...move,fire,errorX,errorY}
  }

  move(a,vx,vz,dt,quiet) {
    if(this.mode==='siege')return walk(this,a,vx,vz,dt,quiet)
    if(tickParkour(this,a,vx,vz,dt))return
    // Crossing water is slower for every participant. Do not affect a
    // freefall or an elevated structure such as the road across the lake.
    if(this.royale&&!a.airborne&&a.y<=.02&&this.map.ground(a.x,a.z)<0){
      a.sprint=a.sprinting=false
      const drag=Math.min(.52,2.6/Math.max(1,Math.hypot(vx,vz)))
      vx*=drag;vz*=drag
    }
    const before={x:a.x,z:a.z}
    a.x+=vx*dt
    a.z+=vz*dt
    // Soft agent spacing lets teammates pass through tight doorways.
    for (const b of this.actors) {
      if (a===b || !b.alive || Math.abs(a.y-b.y)>1.65) continue
      if(Math.abs(a.x-b.x)>.67 || Math.abs(a.z-b.z)>.67)continue
      const d=distance(a,b)
      if (d>=.67 || d===0) continue
      const push=Math.min(.67-d,dt*(b.dummy?6:1.9))/d
      a.x+=(a.x-b.x)*push
      a.z+=(a.z-b.z)*push
    }
    if(this.royale){
      a.x=clamp(a.x,-1145,1145)
      a.z=clamp(a.z,-1145,1145)
      for(const v of this.vehicles){
        const x=a.x-v.x,z=a.z-v.z
        if(Math.abs(x)>3||Math.abs(z)>3||Math.abs(v.y-a.y)>2)continue
        const c=Math.cos(v.yaw),s=Math.sin(v.yaw)
        const lx=c*x-s*z,lz=s*x+c*z
        const dx=1.27-Math.abs(lx),dz=2.49-Math.abs(lz)
        if(dx<0||dz<0)continue
        const side=dx<=dz?(Math.sign(lx)||1)*dx:0
        const nose=dz<dx?(Math.sign(lz)||1)*dz:0
        a.x+=c*side+s*nose
        a.z+=c*nose-s*side
      }
    }
    const obstacles=this.royale?this.nearby(a.x,a.z):this.grid?(this.grid.get(Math.floor(a.x/6)*1024+Math.floor(a.z/6))||[]):this.rects
    // The tight joints between paired obstacles need several projections,
    // while a free step only visits the local obstacle list once.
    for (let pass=0;pass<(this.grid?8:2);pass++) {
      let adjusted=false
      for (const b of obstacles) {
        if(b.h<=a.y+.22 || b.low>a.y+1.75)continue
        const dx=a.x-clamp(a.x,b.x0,b.x1), dz=a.z-clamp(a.z,b.z0,b.z1)
        const squared=dx*dx+dz*dz
        if (squared>=radius*radius || squared===0) continue
        const push=radius/Math.sqrt(squared)-1
        a.x+=dx*push
        a.z+=dz*push
        adjusted||=push>1e-8
      }
      if(!adjusted)break
    }
    if(!a.airborne){
      const floor=this.ground(a.x,a.z,a.y+.22)
      if(floor<a.y-.35){a.airborne=true;a.vy=0}
      else a.y=floor
    }
    const moved=distance(a,before)
    a.speed=moved/dt
    a.stride+=moved
    if (a.stride>1.55&&!a.airborne) {
      a.stride=0
      if (!quiet) this.emit('step',a,{x:a.x,y:a.y+.08,z:a.z})
    }
  }

  playerInput({forward=0,right=0,aim=false,walk=false,fire=false,use=false,sprint=false},actor=this.player) {
    const yaw=actor.yaw
    const s=Math.sin(yaw), c=Math.cos(yaw)
    const running=actor.sprint=actor.sprinting=!!(this.mode!=='siege'&&sprint&&!walk&&!aim&&!fire&&!this.player.healing&&(forward||right))
    const pace=(running?B.speed.sprint:walk?B.speed.walk:aim?B.speed.aim:B.speed.run)/Math.max(1,Math.hypot(forward,right))
    return {vx:(right*c-forward*s)*pace,vz:(-right*s-forward*c)*pace,aim,walk,fire,use}
  }

  tick(dt,input={}) {
    if (this.choosing||!Number.isFinite(dt) || dt<=0) return
    // Bound displacements and avoid frame-rate-dependent tunnelling.
    const n=Math.ceil(dt*60)
    for (let i=0;i<n;i++) this.step(dt/n,input)
  }

  step(dt,input) {
    if((this.royale||this.mode==='dm')&&this.phase==='end')return
    if(this.choosing)return
    this.elapsed+=dt
    const siege=this.mode==='siege'
    if(siege&&this.phase!=='end'){
      for(const a of this.actors)if(a.human&&a.install){
        const cmd=a===this.player?input:this.remoteInputs.get(a.id)
        if(cmd&&(cmd.forward||cmd.right||cmd.lean||cmd.use||cmd.fire))cancelInstall(this,a)
      }
      tickDevices(this,dt)
      tickRecon(this,dt)
      if(this.bomb)this.bomb.y=this.ground(this.bomb.x,this.bomb.z,this.bomb.y+.015)
    }
    if (this.player.alive) {
      recover(this.player,dt)
      if (input.aim) this.player.checkAt=this.player.inspectAt=null
    }
    if(this.royale)this.royale.tick(dt)
    else if(this.mode==='dm') {
      this.time=Math.max(0,this.time-dt)
      if(this.time<1e-7)return this.finishDM()
      for(const p of this.pickups)p.cooldown=Math.max(0,p.cooldown-dt)
    }else if (this.phase!=='range') {
      this.time=Math.max(0,this.time-dt)
      if (this.time<1e-8) {
        if (this.phase==='end') { this.newRound(); return }
        if (this.phase==='live') { this.finish(1-this.attack,'Время вышло'); return }
        if (this.phase==='planted') {
          this.emit('explode',this.planter,this.bomb)
          this.finish(this.attack,'Заряд взорван')
          return
        }
        this.phase='live'
        this.time=siege?215:timers.live
        if(siege)for(const a of this.actors)if(a.team===this.attack&&a.reconId!=null)toggleRecon(this,a)
      } else if (this.phase==='buy' || this.phase==='end') return
      if (this.phase==='planted') {
        this.beep-=dt
        if (this.beep<=0) {
          this.emit('beep',this.planter,this.bomb)
          this.beep=clamp(this.time/16,.15,1.1)
        }
      }
      this.checkVictory()
      if (this.phase==='end') return
    }
    for (const a of this.actors) {
      if (!a.alive) {
        a.deadFor=this.mode==='dm'&&a.diedAt!=null?this.elapsed-a.diedAt:a.deadFor+dt
        if (a.dummy && a.deadFor>=timers.reset) Object.assign(a,fresh())
        if(this.mode==='dm'&&a.deadFor>=timers.respawn-1e-8){
          const carry=Math.max(0,a.deadFor-timers.respawn)
          this.spawnDM(a.id)
          a.protection=Math.max(0,a.protection-carry)
        }
        continue
      }
      if (a.dummy) continue
      if(this.royale&&this.royale.actor(a,input,dt)){
        if(this.phase==='end')break
        continue
      }
      if (a.protection>0)a.protection=a.protection<dt+1e-8?0:a.protection-dt
      a.cooldown=a.cooldown>1e-7 ? a.cooldown-dt : 0
      for (const mag of a.mags) if (mag.cooldown>0) mag.cooldown=Math.max(0,mag.cooldown-dt)
      a.heat=Math.max(0,a.heat-dt*1.85)
      if(a.pumpTrigger&&(!a.reload&&!a.ammo||a.install||a.vault||a.reconId!=null||a.vehicle||a.flight||a.healing))a.pumpTrigger=false
      if(a.reload>0)this.advanceReload(a,dt)
      const user=a===this.player?input:a.human?this.remoteInputs.get(a.id)||{}:null
      if(siege){
        gravity(this,a,dt)
        if(a.human&&a!==this.player)recover(a,dt)
        if(a.install){
          a.progress=a.speed=a.lean=a.leanInput=0
          continue
        }
        if(a.human&&a.reconId!=null){
          controlRecon(this,a,user,dt)
          a.progress=a.speed=a.lean=a.leanInput=0
          continue
        }
        if(this.phase==='prep'&&a.team===this.attack)continue
        if(user)lean(this,a,user.lean||0)
      }
      const cmd=user ? this.playerInput(user,a) : siege ? this.siegeAI.bot(a,dt)||{} : this.botAI(a,dt)
      if(a.rope&&user)this.climb(a,user.forward||0,user.right||0,dt)
      if(a.vehicle)continue
      if (cmd.use && this.canUse(a)) {
        a.speed=0
        this.use(a,dt)
      } else {
        a.progress=0
        this.move(a,cmd.vx||0,cmd.vz||0,dt,cmd.walk)
        if(siege)tickLean(this,a,dt)
        if(this.mode==='dm')this.contactsDM(a,dt)
        if (cmd.fire||a.pumpTrigger&&a.ammo) this.shoot(a,cmd.aim,cmd.errorX,cmd.errorY)
      }
      if (this.phase==='end') break
    }
    if(this.rockets.length&&this.phase!=='end')updateRockets(this,dt)
  }
}
