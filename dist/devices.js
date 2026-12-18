import {rayBox} from './hitboxes.js'

// One specialist item plus the shared tool for that side. A scan is a
// snapshot for the team, never a live feed of the enemy's current position.
const offensive=['thermal','emp','scan'],defensive=['jammer','trap','sensor']
const range={thermal:2.6,breach:2.6,reinforce:2.6,jammer:4.4,emp:10,scan:13,sensor:6.5,trap:1.65}
export const installTime={reinforce:3.35,thermal:1.15,breach:.95,sensor:.81,trap:.94,jammer:1.05,scan:.62,emp:.52}
const readyTime={thermal:.36,breach:.36,reinforce:.24,emp:3,scan:5,jammer:.24,trap:.24,sensor:.24}
const driverStrokes=[.23,.51,.81]
const bounded=(v,l,r)=>Math.max(l,Math.min(v,r))
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const eye=a=>({x:a.x,y:a.y+(a.eyeHeight??1.6),z:a.z})
const chest=a=>({x:a.x,y:a.y+(a.eyeHeight??1.6)*.66,z:a.z})
const say=(g,a,msg)=>{if(a===g.player)g.notice?.(msg,1.9)}
const event=(g,a,p,kind,extra={})=>g.emit('device',a,p,{kind,...extra})
const failed=reason=>({ok:false,reason})
const occupied=(p,a)=>a.alive&&Math.abs(a.x-p.x)<p.w/2+.32&&Math.abs(a.z-p.z)<p.d/2+.32&&
  a.y<p.h-.025&&a.y+(a.eyeHeight??1.6)+.16>p.low+.025
// The same readout and pulse include fixed surveillance cameras. Resolve
// the EMP on activation so frame-end event draining cannot eat the pulse.
function empTargets(g,a,point){
  const close=d=>distance(d,point)<=range.emp
  return g.devices.filter(d=>d.owner.team!==a.team&&close(d))
    .concat((g.recon||[]).filter(d=>d.alive&&d.kind==='camera'&&d.team!==a.team&&close(d)))
}
const jammerNear=(g,point)=>g.devices.some(d=>d.kind==='jammer'&&d.until<=g.clock&&distance(d,point)<=range.jammer)

export function bindDevices(g,a){
  a.gadget=(g.attack===a.team?offensive:defensive)[a.kit]||'scan'
  a.charges=a.gadget==='trap'?3:2
  a.secondary=2
  a.install=null
  a.gadgetReady=0
  a.usedDevice=false
  a.markedUntil=0
  a.lastSpot=null
}
export function setupDevices(g){
  g.devices=[]
  for(const a of g.actors)bindDevices(g,a)
}

// Place at the sighted surface, including the underside of a floor. Bots
// specify a candidate panel but must still be close with a clear path.
function surface(g,a,candidate){
  const o=g.eye?.(a)||eye(a)
  if(!candidate){
    const r=range.breach,cp=Math.cos(a.pitch)
    const dx=-Math.sin(a.yaw)*cp,dy=Math.sin(a.pitch),dz=-Math.cos(a.yaw)*cp
    const hit=g.spatial.cast(o,dx,dy,dz,r)
    if(!hit?.box?.panel)return null
    return {panel:hit.box.panel,point:{x:o.x+dx*hit.time,y:o.y+dy*hit.time,z:o.z+dz*hit.time},
      normal:{x:hit.nx,y:hit.ny,z:hit.nz}}
  }
  if(!g.map.panels.includes(candidate))return null
  const p=candidate,k=p.axis
  const pt={x:bounded(o.x,p.x-p.w/2,p.x+p.w/2),
    z:bounded(o.z,p.z-p.d/2,p.z+p.d/2),y:bounded(o.y,p.low,p.h)}
  const n={x:0,y:0,z:0}
  n[k]=Math.sign(o[k]-p[k])||1
  pt[k]=p[k]+n[k]*(k==='y'?p.h-p.low:k==='x'?p.w:p.d)*.5
  if(distance(pt,o)>range.breach)return null
  const hit=g.wall(o,pt,.995)
  if(hit&&hit.box?.panel!==p)return null
  return {panel:p,point:pt,normal:n}
}

function placement(g,a,kind){
  if(a.rope||a.airborne)return failed('Нужна опора под ногами')
  const o=g.eye?.(a)||eye(a),dx=-Math.sin(a.yaw),dz=-Math.cos(a.yaw)
  // Looking down chooses an exact spot. Looking forward deploys at the
  // feet. The casing, not only the pivot, must fit on the support.
  const aimed=a.pitch<-.15?(o.y-a.y)/Math.tan(-a.pitch):Infinity
  const offsets=aimed>=.08&&aimed<1.62?[aimed,.62,.18]:[1.14,.62,.18]
  for(const offset of offsets){
    const x=a.x+dx*offset,z=a.z+dz*offset,y=g.ground(x,z,a.y+.16)
    const point={x,y,z}
    if(Math.abs(y-a.y)>.31||g.wall(o,{x,y:y+.085,z},.999))continue
    if(g.devices.some(d=>distance(d,point)<.55)||g.actors.some(t=>t!==a&&t.install?.panel===-1&&distance(t.install.point,point)<.55))continue
    if(!baseClear(g,point,kind))continue
    if(g.wall({x,y:y+.01,z},{x,y:y+(kind==='jammer'?.4:.19),z}))continue
    return {ok:true,kind,point,normal:{x:0,y:1,z:0}}
  }
  return failed('Нет места у ног')
}

function baseClear(g,p,kind){
  const r=kind==='jammer'?.203:kind==='trap'?.145:.115
  for(const dx of [-r,r])for(const dz of [-r,r]){
    if(Math.abs(g.ground(p.x+dx,p.z+dz,p.y+.1)-p.y)>.052)return false
  }
  const top=p.y+(kind==='jammer'?.31:kind==='sensor'?.197:.09)
  for(const b of g.nearby(p.x,p.z)){
    if(b.h>p.y+.02&&b.low<top&&b.x0<p.x+r&&b.x1>p.x-r&&b.z0<p.z+r&&b.z1>p.z-r)return false
  }
  return true
}

export function preview(g,a,secondary=false,candidate=null){
  if(!a?.alive||!g.devices||g.phase==='end')return failed('')
  const attacker=g.attack===a.team
  const kind=secondary?(attacker?'breach':'reinforce'):a.gadget
  if(g.phase==='prep'&&attacker)return failed('Дождитесь штурма')
  if(a[secondary?'secondary':'charges']<=0)return failed('Запас исчерпан')
  if(a.gadgetReady>g.clock)return failed('Подождите '+(a.gadgetReady-g.clock).toFixed(1)+' с')
  if(a.install||a.progress||a.vault||a.reconId!=null||a.boardUntil>g.clock)return failed('Завершите действие')
  if(a.lost.la&&a.lost.ra)return failed('Нужна свободная рука')
  if(a.airborne&&!a.rope)return failed('Нужна опора под ногами')
  if(kind==='scan'||kind==='emp'){
    const point=chest(a)
    if(kind==='scan'&&jammerNear(g,point))return failed('Помехи · нужен ЭМИ')
    return {ok:true,kind,point}
  }
  if(kind==='jammer'||kind==='sensor'||kind==='trap')return placement(g,a,kind)
  const face=surface(g,a,candidate)
  if(!face)return failed(kind==='reinforce'?'Наведитесь на стену или люк':'Наведитесь на панель с расстояния до 2,6 м')
  const {panel:p,point}=face
  if(p.removed>=p.rows*p.cols)return failed('Панель разрушена')
  if(p.reinforced&&kind!=='thermal')return failed(attacker?'Броня · нужен терморез':'Уже укреплено')
  if(g.devices.some(d=>d.panel===p))return failed('Установлен заряд')
  if(g.actors.some(t=>t!==a&&t.team===a.team&&t.install?.panel===p.id))return failed('Секция занята союзником')
  if(kind==='reinforce'){
    if(!g.map.canReinforce(p))return failed('Нельзя укрепить эту секцию')
    if(g.actors.some(actor=>occupied(p,actor)))return failed('Проём занят')
  }
  if(kind==='thermal'&&jammerNear(g,point))return failed('Помехи · нужен ЭМИ')
  return {ok:true,kind,...face}
}

export function deviceHint(g,a,secondary=false){
  if(!a?.alive||!g.devices||a.install||a.gadgetReady>g.clock||g.phase==='end')return ''
  const kind=secondary?(a.team===g.attack?'breach':'reinforce'):a.gadget
  if(!(secondary?a.secondary:a.charges))return ''
  if(kind==='scan'&&jammerNear(g,chest(a)))return 'Помехи · нужен ЭМИ'
  if(kind==='emp'){
    const n=empTargets(g,a,chest(a)).filter(d=>d.until<=g.clock).length
    return n?'ЭМИ · устройств рядом '+n:''
  }
  if(!['thermal','breach','reinforce'].includes(kind)||!surface(g,a))return ''
  const s=preview(g,a,secondary)
  if(!s.ok)return s.reason
  return kind==='reinforce'?(s.panel.kind==='hatch'?'Укрепить люк':'Укрепить стену'):
    kind==='thermal'?(s.panel.reinforced?'Прожечь броню':'Терморез'):'Сделать пролом'
}

// A second obstacle can conceal an intact armoured face. Check every
// crossed slab, preserving the real opening if the steel was cut.
function shielded(g,from,to){
  const x=to.x-from.x,y=to.y-from.y,z=to.z-from.z
  return g.rects.some(b=>b.panel?.reinforced&&
    rayBox(from.x,from.y,from.z,x,y,z,b.x0,b.x1,b.low,b.h,b.z0,b.z1)<.995)
}

function mark(g,a,duration){
  a.markedUntil=Math.max(a.markedUntil,g.clock+duration)
  a.lastSpot=chest(a)
}

function place(g,a,s){
  const {kind,point,normal,panel}=s
  const charge=!!panel
  const radius=kind==='jammer'?.21:kind==='sensor'?.125:kind==='trap'?.165:.19
  const half=kind==='jammer'?.148:kind==='sensor'?.102:kind==='trap'?.046:.055
  const d={kind:charge?'charge':kind,owner:a,until:0,ready:g.clock+.6,
    placed:g.clock,panel,normal,at:point,hard:kind==='thermal',
    detonateAt:charge?g.clock+1.75:Infinity}
  for(const k of ['x','y','z']){
    d[k]=point[k]+normal[k]*(half+.007)
    d['r'+k]=normal[k]?half:radius
  }
  g.devices.push(d)
  event(g,a,d,d.kind,{hard:d.hard})
  if(charge)say(g,a,'Заряд установлен · отойдите на 2,5 м')
  else say(g,a,{jammer:'Помехи · радиус 4,4 м',sensor:'Датчик движения · 6,5 м',trap:'Ловушка · взведена'}[kind])
}

export function cancelInstall(g,a,reason='Установка прервана'){
  const job=a?.install
  if(!job)return false
  a.install=null
  g.emit('install',a,job.point,{action:'cancel',kind:job.kind,duration:job.duration})
  if(reason&&a.alive&&g.phase!=='end')say(g,a,reason)
  return true
}

// A job reserves only the interaction. Inventory, topology and effects
// are committed together after the last stroke if the target is valid.
export function activate(g,a,secondary=false,candidate=null){
  if(a?.install){
    if(a.install.secondary===secondary&&a.human)cancelInstall(g,a,'Действие отменено')
    return false
  }
  const result=preview(g,a,secondary,candidate)
  if(!result.ok){if(result.reason)say(g,a,result.reason);return false}
  const {kind,point,panel,normal}=result
  const duration=installTime[kind]
  a.install={kind,point,normal:normal||{x:0,y:1,z:0},panel:panel?.id??-1,secondary,
    start:g.clock,duration,until:g.clock+duration,x:a.x,y:a.y,z:a.z,hp:a.hp,
    yaw:a.yaw,pitch:a.pitch,weapon:a.weapon,stance:a.stance,stroke:0}
  a.inspectAt=a.checkAt=null
  a.reload=0
  a.speed=0
  g.emit('install',a,point,{kind,action:'start',duration})
  return true
}

function advanceInstall(g,a){
  const job=a.install
  if(!a.alive||g.phase==='end'||a.hp<job.hp||a.progress||a.reconId!=null||a.reload||
    a.weapon!==job.weapon||a.stance!==job.stance||distance(a,job)>.155||a.airborne&&!a.rope)
    return cancelInstall(g,a)
  const yaw=Math.atan2(Math.sin(a.yaw-job.yaw),Math.cos(a.yaw-job.yaw))
  if(Math.hypot(yaw,a.pitch-job.pitch)>(job.panel<0?.84:.49))return cancelInstall(g,a,'Вы отвернулись')
  const {kind,point,normal,secondary}=job
  const panel=g.map.panels[job.panel]
  if(kind==='reinforce'){
    const progress=(g.clock-job.start)/job.duration
    while(job.stroke<driverStrokes.length&&progress>=driverStrokes[job.stroke]){
      g.emit('install',a,point,{kind,action:'driver',duration:job.duration,stroke:job.stroke++})
    }
  }
  if(g.clock+1e-7<job.until)return
  if(panel){
    const blocked=g.wall(g.eye?.(a)||eye(a),point,.985)
    if(blocked&&blocked.box?.panel!==panel||panel.removed>=panel.cells.length||
      g.devices.some(d=>d.panel===panel))return cancelInstall(g,a,'Проём изменился')
    if(kind==='reinforce'){
      if(!g.map.canReinforce(panel)||g.actors.some(t=>occupied(panel,t)))return cancelInstall(g,a,'Проём занят')
    }else{
      if(kind!=='thermal'&&panel.reinforced)return cancelInstall(g,a,'Стена укреплена')
      if(kind==='thermal'&&jammerNear(g,point))return cancelInstall(g,a,'Помехи · нужен ЭМИ')
    }
  }else if(kind==='scan'||kind==='emp'){
    if(kind==='scan'&&jammerNear(g,point))return cancelInstall(g,a,'Помехи · нужен ЭМИ')
  }else if(!baseClear(g,point,kind)||g.devices.some(d=>distance(d,point)<.55)){
    return cancelInstall(g,a,'Нет опоры для установки')
  }
  a.install=null
  commit(g,a,secondary,{point,normal,kind,panel})
}

function commit(g,a,secondary,result){
  const {kind,point,panel}=result
  if(kind==='reinforce'){
    if(!g.map.reinforce(g,panel))return false
    event(g,a,point,'reinforce')
    say(g,a,panel.kind==='hatch'?'Люк укреплён':'Стена укреплена')
  }else if(kind==='scan'){
    let count=0
    for(const t of g.actors){
      if(!t.alive||t.team===a.team)continue
      const target=chest(t),r=distance(target,point)
      if(r>range.scan||jammerNear(g,target))continue
      const cover=g.wall(point,target,.995)
      // Behind cover only a recent gunshot or moving footfall carries.
      // Steel, interference and silent crawling defeat that indirect scan.
      if(cover&&(r>10||!(t.loudUntil>g.clock||t.speed>1.18&&t.stance!=='prone')||
        shielded(g,point,target)))continue
      mark(g,t,3)
      count++
    }
    event(g,a,point,kind,{count})
    say(g,a,count?'Обнаружено целей · '+count:'Нет сигнала в радиусе 13 м')
  }else if(kind==='emp'){
    const targets=empTargets(g,a,point),count=targets.length
    for(const d of targets)d.until=g.clock+10
    event(g,a,point,kind,{count})
    say(g,a,count?'ЭМИ на 10 с · отключено '+count:'Нет устройств в радиусе 10 м')
  }else place(g,a,result)
  a[secondary?'secondary':'charges']--
  a.gadgetReady=g.clock+readyTime[kind]
  a.usedDevice=true
  a.checkAt=a.inspectAt=null
  a.cooldown=Math.max(a.cooldown||0,kind==='reinforce'?.61:.29)
  return true
}

// The hit volumes stay separate from static collision so a disabled
// detector can be shot, walked over or dropped through a newly opened floor.
export function deviceHit(g,o,dir,limit){
  let best=null
  for(const d of g.devices||[]){
    const time=rayBox(o.x,o.y,o.z,dir.x,dir.y,dir.z,d.x-d.rx,d.x+d.rx,d.y-d.ry,d.y+d.ry,d.z-d.rz,d.z+d.rz)
    if(time>=limit)continue
    const hit={time,device:d,mat:'metal',nx:0,ny:0,nz:0}
    let closest=Infinity,k='y'
    for(const axis of ['x','y','z']){
      const error=Math.abs(Math.abs(o[axis]+dir[axis]*time-d[axis])-d['r'+axis])
      if(error<closest){closest=error;k=axis}
    }
    hit['n'+k]=-Math.sign(dir[k])
    limit=time;best=hit
  }
  return best
}
export function destroyDevice(g,a,d,point=d){
  const i=g.devices.indexOf(d)
  if(i<0)return false
  g.devices.splice(i,1)
  event(g,a,point,'break',{item:d.kind})
  if(d.owner.team!==a.team)say(g,a,d.kind==='charge'?'Заряд уничтожен':'Устройство уничтожено')
  return true
}

function blast(g,d){
  const point=d.at
  if(!g.map.breach(g,d.panel,point,d.hard)){
    event(g,d.owner,point,'break')
    return
  }
  event(g,d.owner,point,d.hard?'thermal':'breach',{nx:d.normal.x,ny:d.normal.y,nz:d.normal.z})
  d.owner.noise={...point,at:g.clock,until:g.clock+.8,radius:35}
  for(const t of g.actors){
    if(!t.alive||t.team===d.owner.team&&t!==d.owner)continue
    const target=chest(t),r=distance(target,point)
    if(r>=2.5||g.wall(point,target,.98))continue
    const n=1/Math.max(r,.001)
    g.wound(d.owner,t,'body',target,{cause:'explosion',damage:Math.ceil((1-r/2.5)*67),
      dx:(target.x-point.x)*n,dy:(target.y-point.y)*n,dz:(target.z-point.z)*n})
  }
  for(const other of [...g.devices]){
    if(distance(other,point)<2.5&&!g.wall(point,other,.99))destroyDevice(g,d.owner,other)
  }
}

function detect(g,d){
  for(const t of g.actors){
    if(!t.alive||t.team===d.owner.team||Math.abs(t.y-d.at.y)>1.36)continue
    const from=chest(t)
    if(distance(d,{x:t.x,y:t.y+.1,z:t.z})>range[d.kind])continue
    if(d.kind==='trap'){
      if(g.wall(d,from,.995))continue
      event(g,d.owner,d,'zap')
      g.devices.splice(g.devices.indexOf(d),1)
      mark(g,t,2)
      g.wound(d.owner,t,'body',from,{damage:45,cause:'trap',dx:0,dy:1,dz:0})
      say(g,d.owner,'Ловушка сработала')
      return
    }
    if(t.stance==='prone'||t.speed<.31)continue
    mark(g,t,1.7)
    if(d.ready<=g.clock){
      d.ready=g.clock+1.32
      event(g,d.owner,d,'ping')
    }
  }
}

// Recheck only after a geometry change. A bullet pinhole does not
// unmount a charge, but a full cut does, even during an EMP outage.
function supported(g,d){
  const p=d.panel
  if(!p)return g.ground(d.x,d.z,d.at.y+.05)>=d.at.y-.3
  if(!p.removed)return true
  const u=p.axis==='x'?(d.z-p.z)/p.d:(d.x-p.x)/p.w
  const v=p.axis==='y'?(d.z-p.z)/p.d:(d.y-p.y)/(p.h-p.low)
  const col=bounded(Math.floor((u+.5)*p.cols),0,p.cols-1)
  const row=bounded(Math.floor((v+.5)*p.rows),0,p.rows-1)
  for(let j=Math.max(0,row-1);j<=Math.min(p.rows-1,row+1);j++)
    for(let i=Math.max(0,col-1);i<=Math.min(p.cols-1,col+1);i++)
      if(p.cells[j*p.cols+i])return true
  return false
}

export function tickDevices(g,dt){
  if(!g.devices)return
  for(const a of g.actors)if(a.install)advanceInstall(g,a)
  if(g.phase==='end'||!g.devices.length)return
  for(let i=g.devices.length-1;i>=0;i--){
    const d=g.devices[i]
    if(!d||d.lastTick===g.clock)continue
    d.lastTick=g.clock
    if(d.revision!==g.map.revision){
      d.revision=g.map.revision
      if(!supported(g,d)){
        destroyDevice(g,d.owner,d)
        continue
      }
    }
    if(d.until>g.clock)continue
    if(d.kind==='charge'){
      if(d.hard&&jammerNear(g,d.at)){
        if(!d.paused)say(g,d.owner,'Помехи · заряд остановлен')
        d.detonateAt+=dt;d.paused=true
      }else{
        d.paused=false
        if(d.detonateAt<=g.clock){
          g.devices.splice(i,1)
          blast(g,d)
        }
      }
    }else if(d.ready<=g.clock&&d.kind!=='jammer')detect(g,d)
  }
}
