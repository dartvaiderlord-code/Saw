import {keyLabels} from './bindings.js'
import {weapons} from './balance.js'
import {loadouts,primaries,sidearms,ropeNear} from './assault.js'
import {deviceHint} from './devices.js'
const $=id=>document.getElementById(id)
const label={'-1':'Подвал',0:'1 этаж',1:'2 этаж',2:'3 этаж',3:'Крыша'}
const level=a=>Math.max(-1,Math.min(3,Math.floor((a.y+.55)/3.6)))
const badges={
  thermal:'M8 30h16L20 21h-8zM16 21v-8M4 7l6 8M28 7l-6 8M16 2v6M3 19h4m18 0h4',
  emp:'M18 3 8 17h7l-1 12 10-16h-7zM8 5Q-3 16 7 26M24 5q11 11 1 21',
  scan:'M4 11V4h7m10 0h7v7m0 10v7h-7m-10 0H4v-7M9 16a7 7 0 1 0 14 0 7 7 0 1 0-14 0M16 14v4m-2-2h4',
  jammer:'M6 20h20v9H6zM9 20V6m14 14V6M12 4q-6 5 0 9M20 4q6 5 0 9M11 24h2m4 0h4',
  trap:'M3 28h26l-3-9H6zM6 19 3 9l8 5 5-10 5 10 8-5-3 10M11 24h10',
  sensor:'M3 16q13-19 26 0-13 19-26 0M11 16a5 5 0 1 0 10 0 5 5 0 1 0-10 0M16 2v3m0 22v3'
}
const symbol=kit=>'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="'+badges[kit.badge]+'"/></svg>'
const number=i=>String(i+1).padStart(2,'0')
function arsenal(a){
  const gun=weapons[a.primary]
  const pick=i=>{
    const w=weapons[i],title=i===6?'.357':w.name
    return '<button data-arm="'+i+'" aria-label="'+w.name+'" aria-pressed="'+(a.primary===i||a.sidearm===i)+'" title="'+w.type+' · '+w.mag+' патр. · '+w.rpm+' выстр./мин'+(w.tube?' · Зарядка по одному патрону':'')+'"><img alt="" src="assets/gun-'+i+'.png">'+title+'</button>'
  }
  return '<div class="armory"><div class="armTitle"><span>Основное <kbd>Q</kbd> <kbd>E</kbd></span>'+
    '<span>'+gun.mag+' патр. &nbsp; / &nbsp; '+gun.rpm+' выстр./мин</span></div><div class="armTitle">Запасное <kbd>R</kbd></div>'+
    '<div class="arms">'+primaries.map(pick).join('')+'</div><div class="arms backup">'+sidearms.map(pick).join('')+'</div></div>'
}
function draft(g,hot){
  const a=g.player,defense=!!g.attack,t=g.map.site
  const tab=(name,i)=>'<button data-force="'+i+'" aria-pressed="'+(g.attack===i)+'">'+name+'</button>'
  const cards=loadouts[g.attack].map((k,i)=>'<button class="loadout" aria-pressed="'+(a.kit===i)+'" data-kit="'+i+'">'+
    '<div class="plate">'+symbol(k)+'<strong>'+k.name+'</strong><kbd>'+(i+1)+'</kbd></div>'+
    '<div class="spec"><b><kbd>'+hot.G+'</kbd> '+k.tool+' × '+(k.badge==='trap'?3:2)+'</b><p>'+k.info+'</p></div></button>').join('')
  return '<div class="brief '+(defense?'guard':'')+'">'+
    '<div class="brow"><i class="bars"></i>Осада &nbsp; / &nbsp; '+g.map.title+' <span>Боты '+g.difficulty+'/5 &nbsp; · &nbsp; Раунд '+g.round+'</span></div>'+
    '<header><h2>Выбор комплекта</h2><div class="forces">'+(g.round===1?tab('Атака',0)+tab('Защита',1):'<strong>'+(defense?'Защита':'Атака')+'</strong>')+'</div></header>'+
    '<div class="cards">'+cards+'</div>'+arsenal(a)+
    '<div class="secondary"><kbd>'+hot.B+'</kbd> '+(defense?'Укрепление × 2 <span>Обшейте сталью стену или люк до штурма.':'Заряд × 2 <span>Пробейте деревянную стену, ставни или перекрытие.')+'</span><button data-arm="-1">Оружие комплекта ↺</button></div>'+
    '<div class="entryBar"><button data-spawn><kbd>Y</kbd> Высадка · <b>'+g.map.spawnZones[g.spawnZone].name+'</b> &nbsp; ⇄</button><span>'+hot.Q+' / '+hot.E+' · Наклоны в бою &nbsp; '+hot[5]+' · '+(defense?'Камеры &nbsp; '+hot.V+' · Баррикада':'Дрон &nbsp; '+hot.Space+' · Трос')+'</span></div>'+
    '<footer><div><b>A</b><strong>'+t.name+' · '+label[level(t)]+'</strong><small>Цель '+number(g.currentSite)+' / '+g.map.sites.length+' · '+(defense?'Подготовка':'Разведка')+' 40 с</small></div>'+
    '<div class="study"><button data-site><kbd>T</kbd> Другая цель</button><button data-study><kbd>M</kbd> Выбрать на плане</button></div>'+
    '<button data-deploy class="action primary">'+(defense?'К обороне':'К разведке')+'<kbd>Enter</kbd></button></footer>'+
    '<div class="bKeys">'+hot.C+' · Присесть &nbsp; '+hot.Z+' · Лечь &nbsp; '+hot.G+' · Гаджет &nbsp; '+hot.B+' · Снаряжение &nbsp; '+hot.F+' · Цель</div></div>'
}
const color={soft:'#fa9a4f',metal:'#88a0fd',deck:'#c1a772',hatch:'#ffb468',rope:'#70e9fd'}
function layout(g,c,f,large){
  const side=c.canvas.width,H=c.canvas.height
  const y=f*3.6,m=g.map
  c.setTransform(1,0,0,1,0,0)
  c.fillStyle='#081c28';c.fillRect(0,0,side,H)
  const close=large&&!g.widePlan,coast=m.variant===2
  // The smaller headland needs a tighter crop. Keep the team's off-plan
  // markers at the nearest edge and leave a margin around the shutter pins.
  const extentX=coast?59:79,extentZ=coast?47:66
  const s=close?Math.min(side/extentX,H/extentZ):large?Math.min(side/(m.width+2),H/(m.depth+1)):side/(m.width+1)
  const cx=side/2
  c.setTransform(s,0,0,s,cx,H/2)
  for(let i=-48;i<=48;i+=3){
    c.fillStyle='#95cbdf10';c.fillRect(-48,i,96,.07);c.fillRect(i,-43,.07,86)
  }
  c.fillStyle='#1f3e4c'
  for(const [x,z,w,d] of f<0?[[0,0,48,21.6]]:m.footprints?.[f]??m.footprint)c.fillRect(x-w/2,z-d/2,w,d)
  for(const r of m.rooms)if(r.y===y){
    c.fillStyle=r.name===m.site.name?'#c47d264f':r.openAir?'#43626b':'#264956'
    c.fillRect(r.x-r.w/2+.05,r.z-r.d/2+.05,r.w-.1,r.d-.1)
  }
  for(const hole of m.openings||[])if(Math.abs(hole.y-y)<.04){
    c.fillStyle='#07151e';c.strokeStyle='#76cbd6';c.lineWidth=.088
    c.fillRect(hole.x-hole.w/2,hole.z-hole.d/2,hole.w,hole.d)
    c.strokeRect(hole.x-hole.w/2,hole.z-hole.d/2,hole.w,hole.d)
    if(large){
      c.font='.94px Base';c.fillStyle='#97d4e4';c.textAlign='center'
      c.fillText('Атриум ↓',hole.x,hole.z+.3)
    }
  }
  for(const b of m.blocks){
    if(b.h<=y+.06||b.low>y+1.22||b.kind==='floor'||b.kind==='step'||b.panel?.axis==='y')continue
    const wall=b.kind==='wall'||b.panel
    c.fillStyle=b.panel?(b.panel.reinforced?color.metal:color.soft):wall?'#acc3c8':'#456370'
    const w=Math.max(wall?.27:.15,b.w),d=Math.max(wall?.27:.15,b.d)
    c.fillRect(b.x-w*.5,b.z-d*.5,w,d)
  }
  if(f<3)for(const b of m.stairs){
    if(Math.abs(y-b.y)>.01&&Math.abs(y-b.high)>.01)continue
    c.fillStyle='#849eab'
    for(let j=-3;j<=3;j+=.6)c.fillRect(b.x-1.23,b.z+j,2.46,.18)
    c.fillStyle='#122832';c.fillRect(b.x-.6,b.z-.78,1.2,1.56)
    c.fillStyle='#fff';c.textAlign='center';c.font='1.12px Base';c.fillText((y>b.y+.01?-1:1)*b.dir>0?'↓':'↑',b.x,b.z+.41)
  }
  for(const r of m.ropes){
    if(f<0||y>r.top+.01)continue
    c.fillStyle=color.rope
    c.beginPath();c.arc(r.x,r.z,.48,0,Math.PI*2);c.fill()
    c.fillRect(r.x-.12,r.z-.12,.24+r.nx*1.15,.24+r.nz*1.15)
  }
  for(const b of m.panels)if(b.axis==='y'&&Math.abs(b.h-y)<.03&&b.removed<b.cells.length){
    c.fillStyle=b.reinforced?color.metal:color.deck
    c.globalAlpha=.55;c.fillRect(b.x-b.w*.5,b.z-b.d*.5,b.w,b.d);c.globalAlpha=1
    c.strokeStyle=b.reinforced?color.metal:color.hatch;c.lineWidth=.14;c.strokeRect(b.x-b.w*.5,b.z-b.d*.5,b.w,b.d)
  }
  if(large){
    // The same destructible panel appears as a floor above and a ceiling below.
    c.save();c.lineWidth=.097;c.setLineDash([.24,.14])
    for(const p of m.panels)if(p.axis==='y'&&Math.abs(p.h-y-3.6)<.03&&p.removed<p.cells.length){
      c.strokeStyle=p.reinforced?color.metal:'#a9f3cb'
      c.strokeRect(p.x-p.w*.5+.16,p.z-p.d*.5+.16,p.w-.32,p.d-.32)
    }
    c.restore()
    c.textAlign='center'
    for(const r of m.rooms){
      if(r.y!==y)continue
      c.save();c.translate(r.x,r.labelZ??r.z)
      if(r.w<4||r.w<5&&r.d>7)c.rotate(-Math.PI/2)
      // Measure at normal text size. A 1px font rounds glyph advances on
      // some WebView2 builds before the plan transform is applied.
      const k=coast?20:1
      if(coast){c.scale(1/k,1/k);c.letterSpacing='0px'}
      c.font=coast?'21px Base':'.99px Base';c.fillStyle='#091c27ec'
      const w=Math.min(r.w<4||r.w<5&&r.d>7?r.d-.2:r.w-.2,c.measureText(r.name).width/k+.58)
      c.fillRect(-w*k/2,-.57*k,w*k,1.16*k);c.fillStyle='#e1f1ef'
      c.fillText(r.name,0,.32*k,(w-.3)*k);c.restore()
    }
    c.font='1.24px Mono';c.fillStyle='#91b7be'
    if(coast){
      c.fillText('СЕВЕР',0,close?-21.65:-29.36)
      c.fillText('ЮГ',0,close?22:34.65)
    }else{
      c.fillText('С Е В Е Р',0,-31.1);c.fillText('Ю Ж Н Ы Й   Д В О Р',0,31.9)
    }
  }
  const feed=g.reconView()
  for(const d of g.recon){
    if(!d.alive||d.team!==g.player.team||level(d)!==f)continue
    c.fillStyle=d.jammed?'#ff7653':feed?.id===d.id?'#fff':'#49f7c4'
    const r=feed?.id===d.id?1.27:.54
    c.fillRect(d.x-r,d.z-r,2*r,2*r)
    if(feed?.id===d.id){
      c.save();c.translate(d.x,d.z);c.rotate(-d.yaw)
      c.fillStyle='#5cffe47a';c.beginPath();c.moveTo(0,0);c.lineTo(-5,-8);c.lineTo(5,-8);c.fill();c.restore()
    }
  }
  if(large&&!close&&f===0){
    c.textAlign='center';c.font='1.18px Cond'
    for(const [i,s] of m.spawnZones.entries()){
      const [x,z]=s.spawn[0]
      c.fillStyle=i===g.spawnZone?'#f8bf70':'#a4c3d3'
      c.fillText(s.name,x,z-1.66)
    }
  }
  const t=g.bomb||m.site
  if(large){
    const pins=[]
    if(g.choosing)for(const [i,site] of m.sites.entries()){
      if(level(site)!==f)continue
      const rx=(cx+s*site.x)/side*100,ry=(H/2+s*(site.z-1.76))/H*100
      pins.push('<button data-pin="'+i+'" aria-pressed="'+(site===t)+'" aria-label="'+site.name+'" title="'+site.name+'" style="left:'+rx+'%;top:'+ry+'%">'+number(i)+'</button>')
    }
    const node=$('planPins'),links=pins.join('')
    if(node._content!==links){node._content=links;node.innerHTML=links}
  }
  if(!large||!g.choosing&&level(t)===f){
    const dz=large?-1.67:0
    c.fillStyle=g.bomb?'#ff5b2a':'#f8c057'
    c.beginPath();c.arc(t.x,t.z+dz,large?.78:1.46,0,Math.PI*2);c.fill()
    c.fillStyle='#14202c';c.font=large?'1px Cond':'1.9px Cond';c.textAlign='center'
    c.fillText(level(t)===f?'A':level(t)>f?'↑':'↓',t.x,t.z+dz+(large?.38:.69))
  }
  for(const a of g.actors){
    if(!a.alive)continue
    const enemy=a.team!==g.player.team
    if(enemy&&(!(a.markedUntil>g.elapsed)||!a.lastSpot))continue
    const p=enemy?a.lastSpot:a
    if(f!==level(p)&&a!==g.view)continue
    if(a===g.view&&large&&level(p)!==f)continue
    const edgeX=extentX/2-1.5,edgeZ=extentZ/2-1
    c.save();c.translate(close?Math.max(-edgeX,Math.min(edgeX,p.x)):p.x,close?Math.max(-edgeZ,Math.min(edgeZ,p.z)):p.z)
    c.fillStyle=enemy?'#ff5b2c':a===g.view?'#fff':'#4bedfb'
    if(large)c.scale(.6,.6)
    if(a===g.view){
      c.rotate(-a.yaw);c.beginPath();c.moveTo(0,-1.69);c.lineTo(1,1.02);c.lineTo(0,.59);c.lineTo(-1,1.02);c.closePath();c.fill()
    }else{c.beginPath();c.arc(0,0,.68,0,Math.PI*2);c.fill()}
    c.restore()
  }
}
function mapKey(g){
  const plan=g.planFloor
  return '<div class="brow"><i class="bars"></i> '+g.map.title+'</div><h3>План станции</h3>'+
    (g.choosing?'<div class="pinHint">Нажмите на номер комнаты для выбора цели</div>':'')+
    (g.map.minY===0?[0,1,2,3]:[-1,0,1,2,3]).map(i=>'<button data-floor="'+i+'" aria-pressed="'+(i===plan)+'"><kbd>'+(i+1)+'</kbd>'+label[i]+'</button>').join('')+
    '<button data-scale><kbd>5</kbd>'+(g.widePlan?'К зданию':'Весь участок')+'</button>'+
    '<p><b>'+(g.choosing?number(g.currentSite):'A')+'</b>'+g.map.site.name+' · '+label[level(g.map.site)]+'</p>'+
    [['soft','Слабая стена'],['metal','Укрепление'],['deck','Люк или настил'],['rope','Трос']].map(([id,txt])=>'<div class="sKey"><i style="background:'+color[id]+'"></i>'+txt+'</div>').join('')+
    '<div class="sKey"><i class="ceilingKey"></i>Слабый потолок</div>'+
    '<button class="sBack" data-back>Закрыть <kbd>M</kbd></button>'
}
export class SiegeHud{
  constructor(g,opts){this.g=g;this.opts=opts;this.at=-1}
  radar(c){
    const g=this.g
    if(g.choosing||g.plans)return
    if(g.elapsed<this.at+.072&&g.elapsed>=this.at&&g.map===this.last&&this.rev===g.map.revision)return
    this.at=g.elapsed;this.last=g.map;this.rev=g.map.revision
    layout(g,c,level(g.reconView()||g.view),false)
  }
  frame(world,html){
    const g=this.g,a=g.view,t=g.map.site,f=level(a),hot=keyLabels(this.opts,'siege')
    $('deployment').hidden=!g.choosing
    $('game').classList.toggle('choosing',!!g.choosing)
    if(g.phase==='end')g.plans=false
    $('floorPlan').hidden=!g.plans
    const channel=!g.choosing&&!g.plans&&g.reconView(a)
    $('game').classList.toggle('monitoring',!!channel)
    $('reconHud').hidden=!channel
    if(g.choosing&&!g.plans){html('deployment',draft(g,hot));return}
    if(g.plans){
      html('floorKey',mapKey(g))
      layout(g,$('planCanvas').getContext('2d'),g.planFloor,true)
    }
    if(g.choosing)return
    const tips=g.graphics?.showHints!==false
    if(channel){
      const drone=channel.kind==='drone'
      const feeds=g.recon.filter(x=>x.alive&&x.team===a.team)
      const id=feeds.findIndex(x=>x.id===channel.id)+1
      const wait=Math.ceil((channel.ready-g.elapsed)*10)/10
      $('reconHud').classList.toggle('jammed',!!channel.jammed)
      html('sPing',channel.jammed?'Связь прервана':a.hitAt>g.elapsed-.85?'Под огнём · '+hot[5]+' · Назад':'')
      html('sLoc','<b>'+label[level(channel)]+'</b> · '+channel.name+'<small>'+hot.M+' · План этажей</small>')
      html('monitor','<i></i>'+(drone?'ДРОН':'КАМЕРА')+' &nbsp; '+id+' / '+feeds.length+' &nbsp; '+channel.name)
      html('feedStats',channel.jammed?'ПОЗИЦИЯ ВНЕ СЕТИ':channel.readonly?'Наблюдение':
         (wait>0?'Сканер · '+wait.toFixed(1)+' с':hot.Mouse0+' · Сканировать')+' &nbsp; / &nbsp; '+hot.Mouse2+' · Зум')
      html('instructions',g.phase==='prep'?'Подготовка &nbsp; · &nbsp; <b>'+t.name+'</b>':'Разведка &nbsp; · &nbsp; <b>'+t.name+'</b>')
      html('sKit',(drone&&!channel.readonly?'<span>'+hot.move+' · Движение &nbsp; '+hot.Space+' · Прыжок</span>':'')+
        '<span>Колесо · Канал</span><span><kbd>'+hot[5]+'</kbd>Назад</span>')
      html('sTip',g.callout?.until>g.elapsed?g.callout.text:tips&&g.phase==='prep'&&drone&&!g.multiplayer?'<kbd>'+hot.N+'</kbd> Пропустить разведку':'')
      return
    }
    const room=g.map.rooms.find(r=>Math.abs(a.x-r.x)<r.w/2&&Math.abs(a.z-r.z)<r.d/2&&level(r)===f)
    const name=room?.name||(a.rope?'Фасад':f===-1?'Подвал':f===3?'Крыша станции':a.z>20?'Южный двор':a.z<-20?'Северный двор':a.x>0?'Восток':'Запад')
    const posture=a.rope?'Трос':Math.abs(a.lean)>.08?(a.lean<0?'Наклон влево':'Наклон вправо'):a.stance==='stand'?'Стоя':a.stance==='crouch'?'Сидя':'Лёжа'
    html('sLoc','<b>'+label[f]+'</b> · '+name+'<small>'+posture+' &nbsp; / &nbsp; '+hot.M+' · План</small>')
    const attacking=a.team===g.attack
    const kit=loadouts[+!attacking][a.kit]
    const count=(key,title,n)=>'<span class="'+(n?'':'spent')+'"><kbd>'+key+'</kbd>'+title+' <b>'+n+'</b></span>'
    html('sKit',g.phase==='end'||!a.alive?'':symbol(kit)+count(hot.G,kit.tool,a.charges)+count(hot.B,attacking?'Пролом':'Сталь',a.secondary)+(attacking?'':count(hot.V,'Доски',a.boards)))
    const prep=g.phase==='prep',inUse=g.canUse(a)
    if(world.aim<.7&&g.phase!=='end'){
      const mission=prep&&!tips?(attacking?'Разведка':'Подготовка'):prep?(attacking?'Разведка · '+hot[5]+' · Дрон':'Подготовка · '+hot[5]+' · Камеры'):g.bomb?(attacking?'Прикройте заряд':'Обезвредьте заряд'):attacking?'Установите заряд':'Обороняйте точку'
      html('instructions',mission+' &nbsp; <b>A</b> &nbsp; '+(g.bomb?'':t.name+' · ')+label[level(g.bomb||t)])
    }
    html('sPing',a.markedUntil>g.elapsed&&a.alive?'Вас обнаружили':'')
    let hint=''
    if(a===g.player&&a.alive&&g.phase!=='end'&&tips){
      const r=ropeNear(g,a)
      if(g.callout?.until>g.elapsed)hint=g.callout.text
      else if(a.rope){
        const deck=Math.round(a.y/3.6),p=r.panels[deck-1]
        const exit=a.y>=r.top-.13?hot.Space+' · На крышу':p&&Math.abs(a.y-3.6*deck)<.63?(p.removed===p.cells.length?hot.Space+' · В окно':hot.Mouse0+' / '+hot.B+' · Разбить ставни'):hot.Space+' · Отцепиться'
        hint=hot.W+' / '+hot.S+' · Высота &nbsp; '+hot.A+' / '+hot.D+' · Вбок &nbsp; <b>'+exit+'</b> &nbsp; '+hot.X+' · Спрыгнуть'
      }else if(r)hint='<kbd>'+hot.Space+'</kbd> На трос'
      if(!inUse&&world.aim<.55){
        const s=deviceHint(g,a,true),u=deviceHint(g,a,false)
        if(!a.rope&&!(g.callout?.until>g.elapsed)){
          if(u==='Прожечь броню'||u.startsWith('Помехи'))hint='<kbd>'+hot.G+'</kbd> '+u
          else if(s)hint='<kbd>'+hot.B+'</kbd> '+s
          else if(!hint&&u)hint='<kbd>'+hot.G+'</kbd> '+u
        }
      }
    }
    if(a===g.player&&a.alive&&g.phase!=='end'){
      const d=g.devices.find(d=>d.owner===a&&d.kind==='charge')
      if(d){
        const radius=Math.hypot(a.x-d.at.x,a.y+.66*a.eyeHeight-d.at.y,a.z-d.at.z)
        const delay=Math.max(0,d.detonateAt-g.elapsed).toFixed(1).replace('.',',')
        hint=d.paused?'Помехи · терморез остановлен':('<b>'+delay+' с</b> &nbsp; '+
          (radius<2.5?(a.rope?hot.W+' / '+hot.S+' · Отойдите от окна':'Отойдите от заряда'):'Вне радиуса взрыва'))
      }
    }
    if(g.phase!=='end'&&a===g.player&&a.alive){
      if(!tips&&!hint&&g.callout?.until>g.elapsed)hint=g.callout.text
      if(!tips&&!a.install){html('sTip',hint);return}
      if(!hint&&!attacking&&a.boards&&g.map.nearBarricade(g,a))hint='<kbd>'+hot.V+'</kbd> Поставить баррикаду'
      if(!hint&&prep&&attacking)hint='<kbd>'+hot[5]+'</kbd> Разведка дроном'+(g.multiplayer?'':' &nbsp; <kbd>'+hot.N+'</kbd> Пропустить')
      if(!hint&&prep&&!attacking)hint=hot.V+' · Баррикада &nbsp; '+hot[5]+' · Камеры'
      if(!hint&&!prep&&!inUse&&g.elapsed<42&&world.aim<.2)hint=hot.Q+' / '+hot.E+' · Наклоны &nbsp; '+hot[5]+' · '+(attacking?'Дрон':'Камеры')+' &nbsp; '+hot.F+' · Цель'
    }
    if(a.install&&a.alive&&g.phase!=='end'){
      const job=a.install,left=Math.max(0,job.until-g.elapsed)
      const title=job.kind==='reinforce'?'Монтаж стальной панели':job.kind==='breach'?'Установка заряда':kit.tool
      const pc=Math.round(100*Math.max(0,1-left/job.duration))
      hint='<div class="sWork"><span>'+title+'</span><b>'+left.toFixed(1).replace('.',',')+' с</b><i style="--done:'+pc+'%"></i></div>'
    }
    html('sTip',hint)
  }
}
