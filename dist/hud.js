import {keyLabels} from './bindings.js'
import {SiegeHud} from './siege-hud.js'
import {parkourHint} from './parkour.js'
import {SurvivalHud} from './survival-hud.js'
import {weapons,matchGuns,BALANCE as B} from './balance.js'
import {Vector3} from './lib/three.module.min.js'
const $=id=>document.getElementById(id)
const zones={head:'Голова',body:'Корпус',la:'Левая рука',ra:'Правая рука',ll:'Левая нога',rl:'Правая нога'}
const paths={head:'M15 1h8l1 7-3 3h-5l-2-3z',body:'M11 12h16l-1 16-2 6H14l-2-6z',la:'M4 13l6-1 1 14-4 12-5-1 2-12z',ra:'M34 13l-6-1-1 14 4 12 5-1-2-12z',ll:'M11 35h7l-1 25-8 1z',rl:'M20 35h7l2 26-8-1z'}
const allGuns=weapons.map((w,i)=>i)
const pad=n=>String(n).padStart(2,'0')
const clock=t=>pad(Math.floor(Math.ceil(t)/60))+':'+pad(Math.ceil(t)%60)
const html=(id,content)=>{const e=$(id);if(e._content!==content){e.innerHTML=content;e._content=content}}
const icon=id=>'<svg><use href="#'+id+'"/></svg>'
const colors=['#68eaff','#ff7750']
const v=new Vector3()
function body(a){
  return '<svg viewBox="0 0 38 62" class="figure">'+Object.entries(paths).map(([z,p])=>{
    const f=a.damage[z]/(B.threshold[z]||100)
    return '<path d="'+p+'" stroke="none" fill="'+(a.lost[z]?'#ff4a38':f>.65?'#ff8b38':f>0?'#ffd859':'#c6ebea')+'" opacity="'+(a.lost[z]?.38:1)+'"/>'
  }).join('')+'</svg>'
}
export class Hud{
  constructor(g,opts){
    this.opts=opts
    this.g=g
    this.siege=g.mode==='siege'?new SiegeHud(g,opts):null
    $('siegeHud').hidden=!this.siege
    $('game').classList.toggle('assault',!!this.siege)
    $('game').classList.toggle('choosing',!!g.choosing)
    this.br=g.mode==='br'?new SurvivalHud(g,this):null
    $('brHud').hidden=!this.br
    $('game').classList.toggle('survival',!!this.br)
    this.range=g.mode==='range'
    this.dm=g.mode==='dm'
    $('game').classList.toggle('deathmatch',this.dm)
    this.pickEnd=0
    this.radar=$('radar').firstElementChild.getContext('2d')
    $('radar').hidden=this.range
    $('game').classList.toggle('training',this.range)
    this.c=$('overlay').getContext('2d')
    this.feed=[];this.marker=this.hurt=this.time=this.ttl=0
    this.round=0
    this.reset()
    this.resize()
  }
  reset(){this.readout=null;this.marker=0}
  rangeHit(ev){
    if(ev.pellet==null){this.readout=ev;return}
    const prev=this.readout
    const active=prev?.shell===this.time&&prev.target===ev.target
    const pelletZones=active?prev.pelletZones:{}
    pelletZones[ev.zone]=ev.total
    this.readout={...ev,shell:this.time,pelletZones,
      hits:(active?prev.hits:0)+1,damage:(active?prev.damage:0)+ev.damage,
      lost:ev.lost||active&&prev.lost}
  }
  resize(){
    const dpr=Math.min(devicePixelRatio,1.75)
    this.w=innerWidth;this.h=innerHeight
    this.c.canvas.width=this.w*dpr;this.c.canvas.height=this.h*dpr
    this.c.scale(dpr,dpr)
  }
  note(text){this.message=text;this.ttl=1.8}
  standings(){
    const actors=this.g.ranking()
    return [0,8].map(start=>'<section><header><span>Место</span><span>Устр.</span><span>Смерти</span></header>'+
      actors.slice(start,start+8).map((a,i)=>'<div class="standing '+(!a.id?'you':a.alive?'':'dead')+'"><span><i>'+pad(start+i+1)+'</i>'+a.name+'</span><span>'+a.kills+'</span><span>'+a.deaths+'</span></div>').join('')+'</section>').join('')
  }
  frame(dt,world){
    const hot=keyLabels(this.opts,this.g.mode)
    const g=this.g,p=g.player,a=g.view,buy=g.phase==='buy',end=g.phase==='end',plant=g.phase==='planted',touch=document.body.classList.contains('touch')
    this.time+=dt
    if(g.round!==this.round){
      this.round=g.round;this.feed.length=0;this.hurt=this.marker=this.ttl=0
    }
    this.ttl-=dt;this.marker-=dt;this.hurt-=dt
    if(!touch&&this.time>=(this.nextVaultCheck||0)){
      this.nextVaultCheck=this.time+.09
      const action=this.siege?'':parkourHint(g,p)
      this.vaultText=action?'<kbd>'+hot.Space+'</kbd> '+action:''
    }
    if(p.vault||p.airborne||touch||!p.alive||world.aim>.1||p.vehicle)this.vaultText=''
    for(const ev of g.events){
      if(ev.type==='hit'&&ev.target!==null){
        if(ev.id===0&&ev.target!==0){
          this.marker=.205;this.fatal=ev.hp<=0;this.critical=ev.lost||ev.zone==='head'
          if(this.range)this.rangeHit(ev)
        }
        if(ev.target===0&&ev.cause!=='zone'){
          this.hurt=.48
          const src=g.actors[ev.id]
          this.sourceAngle=Math.atan2(src.x-p.x,p.z-src.z)
          if(ev.lost)this.note(zones[ev.zone]+' потеряна')
        }
      }
      if(ev.type==='kill'&&!this.range){
        if(ev.cause==='zone'){
          if(this.br&&ev.target===0)this.br.lastCause='zone'
          continue
        }
        const person=i=>'<span style="color:'+colors[g.actors[i].team]+'">'+g.actors[i].name+'</span>'
        this.feed.unshift({time:this.time,html:'<div>'+person(ev.id)+' <small>'+(ev.cause==='trap'?'Ловушка':this.siege&&ev.cause==='explosion'?'Пролом':weapons[ev.weapon].name)+'</small> '+person(ev.target)+'</div>'})
      }
      if(ev.type==='penetration'&&ev.id===0&&this.range){
        const what={wood:'Дерево',metal:'Металл',concrete:'Бетон'}[ev.mat]
        this.note(what+' · Прострел · Осталось '+Math.round(100*ev.remaining)+'% урона')
      }
      if(ev.type==='portal'&&ev.id===0)this.note('Переход через портал')
      if(ev.type==='pickup'&&ev.id===0)this.note(ev.label?'Подобрано · '+ev.label:'+'+ev.amount+(ev.item==='health'?' HP':' патр.'))
      if(ev.type==='respawn'&&ev.id===0){this.hurt=this.marker=this.ttl=0}
      if(ev.type==='plant')this.note('Заряд установлен')
    }
    this.feed=this.feed.filter(f=>f.time+4>this.time).slice(0,4)
    html('feed',this.feed.map(f=>f.html).join(''))
    $('damage').style.opacity=Math.max(0,this.hurt*2)
    if(this.br){this.br.frame(dt,world,html,body,clock);this.reticle(g,world,false);return}
    if(this.range){
      html('score','<div class="rangeLabel"><i class="bars"></i> Полигон</div>')
      const r=this.readout
      const volley=r?.pelletZones
      const details=volley?Object.entries(volley).map(([zone,total])=>'<div class="row">'+zones[zone]+' <em>'+total+(B.threshold[zone]?' / '+B.threshold[zone]:'')+'</em></div>').join(''):''
      html('info',volley?'<div class="eyebrow">Мишень '+pad(r.target)+' <b>−'+r.damage+' HP</b></div><strong>Дробь · '+r.hits+' из '+weapons[r.weapon].pellets+'</strong><div class="row">Общий HP <em>'+r.hp+' / 100</em></div>'+details+(r.lost?'<div class="penalty">Конечность потеряна</div>':''):r?'<div class="eyebrow">Мишень '+pad(r.target)+' <b>−'+r.damage+' HP</b></div><strong>'+zones[r.zone]+'</strong><div class="row">Общий HP <em>'+r.hp+' / 100</em></div><div class="row">Урон по зоне <em>'+r.total+(B.threshold[r.zone]?' / '+B.threshold[r.zone]:'')+'</em></div>'+(r.lost?'<div class="penalty">Конечность потеряна</div>':''):'<div class="eyebrow">Анализ урона</div><div class="ready">Попадите в мишень</div>')
    }else if(this.dm){
      html('score','<span class="team place"><small>Место</small>'+g.rank()+'<small>/ 16</small></span><div class="clock '+(g.time<30?'urgent':'')+'">'+clock(g.time)+'</div><span class="team points">'+p.kills+'<small>Устр.</small></span>')
      html('info','')
      this.map()
    }else{
      const squad=i=>'<span class="team" style="color:'+colors[i]+'"><span class="dots">'+g.actors.filter(a=>a.team===i&&!a.disabled).map(a=>'<i style="opacity:'+(a.alive?1:.2)+'"></i>').join('')+'</span>'+g.score[i]+'</span>'
      html('score',squad(0)+'<div class="clock '+(plant||g.time<10&&!end&&!buy?'urgent':'')+'">'+clock(g.time)+'</div>'+squad(1))
      html('info','')
      this.map()
    }
    if(this.lastWeapon!==p.weapon){
      this.pickEnd=this.time+(this.lastWeapon==null?5:1.75)
      this.lastWeapon=p.weapon
    }
    const dead=this.dm&&!p.alive
    const showSlots=buy||this.range||this.dm&&!end&&(touch||dead||this.time<this.pickEnd&&world.aim<.2)
    const equipped=dead?p.nextWeapon:p.weapon
    const action=g.attack===0?'Установите заряд':'Защитите точку'
    const scope=world.aim>.75&&a.alive&&(a.weapon===2||a.weapon===8||a.weapon===3)
    const lead=this.dm?g.ranking()[0]:null
    if(!this.siege||world.aim>=.7||end)html('instructions',scope?'<b>'+(a.weapon===3?3:g.zoom||4)+'×</b>'+([2,8].includes(a.weapon)&&!touch&&g.graphics?.showHints!==false?' &nbsp; Колесо · кратность':''):this.dm?(g.elapsed<5?g.map.title+' &nbsp; / &nbsp; Каждый за себя':lead.id===0?'Вы лидируете':lead.name+' &nbsp;·&nbsp; '+lead.kills):this.range?'':end?'':(buy?'Раунд '+g.round+' &nbsp; / &nbsp; ':'')+(plant?(g.attack===0?'Прикройте заряд':'Обезвредьте заряд'):action)+' <b>А</b>')
    $('choice').className=buy?'shopping':dead?'respawning':''
    let slots=''
    if(showSlots){
      if(buy)slots='<div class="buyTitle">Покупка <span>'+p.cash+' кр.</span></div>'
      const list=buy?matchGuns:allGuns
      slots+='<div class="slots">'+list.map(i=>{
        const w=weapons[i],shortcut=i===10?hot.Minus:hot[(i+1)%10]
        const info=buy?'<img alt="" src="assets/gun-'+i+'.png"><small>'+w.type+' · '+w.price+'</small>':''
        return '<button title="'+w.name+'" data-slot="'+i+'" class="'+(equipped===i?'chosen':'')+'" '+
          (buy&&p.maxCash<w.price?'disabled':'')+'><kbd>'+shortcut+'</kbd> '+(i===6&&!buy?'.357':w.name)+info+'</button>'
      }).join('')+(this.range?'<button data-reset title="Сброс мишеней ('+hot.T+')" aria-label="Сбросить мишени">'+icon('reload')+'<span> Сброс · '+hot.T+'</span></button>':'')+'</div>'
    }
    html('choice',slots)
    $('inventory').hidden=!this.stats||this.range||end
    if(this.stats&&!this.range&&!end){
      if(this.dm)html('inventory',this.standings())
      else{
      const team=t=>'<section style="--squad:'+colors[t]+'"><header><span>'+(t?'Противники':'Союзники')+' · '+(t===g.attack?'Атака':'Защита')+'</span><span>Устранения</span><span>Смерти</span></header>'+
        g.actors.filter(a=>a.team===t&&!a.disabled).map(a=>'<div class="standing '+(a.alive?'':'dead')+'"><span>'+a.name+'</span><span>'+a.kills+'</span><span>'+a.deaths+'</span></div>').join('')+'</section>'
      html('inventory',team(0)+team(1))
      }
    }
    const injured=a.lost.la||a.lost.ra
    html('status',body(a)+'<div><div class="hp '+(a.hp<=35?'urgent':'')+'">'+a.hp+'<small>HP</small></div><div class="meter"><div style="width:'+a.hp+'%;background:'+(a.hp<=35?'#ff643a':'#72f3ec')+'"></div></div></div>'+(injured?'<div class="penalty">Только пистолет<br>Перезарядка ×'+B.arms.reloadMultiplier+'</div>':''))
    html('ammo','<button data-cycle title="Сменить оружие ('+(this.siege?hot[1]+' / '+hot[2]:hot.Q)+')"><span>'+weapons[a.weapon].name+'</span><span class="mag '+(a.ammo<=3?'urgent':'')+'">'+pad(a.ammo)+' <small>/ '+(this.range?'∞':a.reserve)+'</small></span></button>')
    const can=!this.dm&&g.canUse(p)
    $('use').classList.toggle('ready',can)
    $('use').hidden=this.range||this.dm
    let txt=''
    if(this.dm&&dead&&!end){
      const killer=g.actors[p.killer]
      txt='<div class="spectate">'+(killer?'Вас устранил <b>'+killer.name+'</b> · ':'')+'Возрождение через '+Math.max(1,Math.ceil(B.timers.respawn-p.deadFor))+' с<small>Выберите оружие · '+weapons[p.nextWeapon].name+'</small></div>'
    }
    else if(this.dm&&end)txt=''
    else if(end)txt='<div class="result" style="--team:'+colors[g.winner]+'"><strong>'+(g.winner===0?'Победа':'Поражение')+'</strong><div>'+g.reason+'</div><small>Новый раунд через '+Math.ceil(g.time)+' с</small></div>'
    else if(!p.alive)txt='<div class="spectate">'+(a.alive?'Наблюдение · '+a.name:'Команда устранена')+'</div>'
    else if(can)txt='<div class="useHint">'+(touch?'Удерживайте '+icon('hand'):this.siege?'Зажмите <kbd>'+hot.F+'</kbd>':'Зажмите <kbd>'+hot.E+'</kbd>')+' · '+(plant?'Обезвредить':'Установить')+'</div>'
    else if(a.reload>0)txt='<div class="useHint">'+(weapons[a.weapon].tube?'Заряжаю патрон · '+(a.ammo+1)+' / '+weapons[a.weapon].mag:'Перезарядка')+'</div>'
    else if(a.checkAt!=null&&g.elapsed-a.checkAt>.5&&g.elapsed-a.checkAt<1.4&&!buy){
      const max=weapons[a.weapon].mag
      const rounds=Array.from({length:max},(_,i)=>'<i'+(i<a.ammo?' class="loaded"':'')+'></i>').join('')
      txt='<div class="useHint magCheck"><div>'+rounds+'</div> '+pad(a.ammo)+' / '+max+'</div>'
    }
    else if(this.ttl>0)txt='<div class="useHint">'+this.message+'</div>'
    else if(g.graphics?.showHints!==false&&this.vaultText)txt='<div class="useHint">'+this.vaultText+'</div>'
    else if(this.range&&!this.readout&&this.time<6&&!touch&&g.graphics?.showHints!==false)txt='<div class="intro">'+hot.ShiftLeft+' · Бег &nbsp; '+hot.Space+' · Прыжок и паркур &nbsp; Щит справа · Прострел</div>'
    else if(this.dm&&p.protection>0)txt='<div class="intro">Защита · '+p.protection.toFixed(1)+' с</div>'
    else if(this.dm&&!touch&&g.graphics?.showHints!==false&&g.elapsed<5)txt='<div class="intro">'+hot.slots+' · Оружие &nbsp; '+hot.Tab+' · Рейтинг</div>'
    else if(!this.siege&&!this.dm&&!buy&&!this.range&&g.graphics?.showHints!==false&&g.elapsed<B.timers.buy+3&&!touch)txt='<div class="intro">'+hot.move+' · Движение &nbsp; '+hot.Mouse0+' · Огонь &nbsp; '+hot.E+' · Заряд</div>'
    html('center',txt)
    this.reticle(g,world,can)
    this.siege?.frame(world,html)
  }
  map(){
    if(this.siege)return this.siege.radar(this.radar)
    const g=this.g,c=this.radar
    const {width:w,depth:d}=g.map
    const scale=328/Math.max(w,d)
    if(!this.chart){
      // Rasterize the masonry once. Only contacts and pickups change.
      const chart=this.chart=document.createElement('canvas')
      chart.width=chart.height=360
      const ink=chart.getContext('2d')
      ink.setTransform(scale,0,0,scale,180,180)
      ink.fillStyle='#3d5661';ink.fillRect(-w/2,-d/2,w,d)
      ink.fillStyle='#2c3b43'
      for(const b of g.map.archways)ink.fillRect(b.x-b.w*.5,b.z-b.d*.5,b.w,b.d)
      for(const b of g.map.blocks){
        ink.fillStyle=b.h<1.6?'#a4937d':'#0b202b'
        ink.fillRect(b.x-b.w*.5,b.z-b.d*.5,b.w,b.d)
        ink.strokeStyle='#89b0be9c';ink.lineWidth=.19
        ink.strokeRect(b.x-b.w*.5,b.z-b.d*.5,b.w,b.d)
      }
    }
    c.setTransform(1,0,0,1,0,0)
    c.clearRect(0,0,360,360)
    c.drawImage(this.chart,0,0)
    c.setTransform(scale,0,0,scale,180,180)
    if(this.dm){
      for(const p of g.pickups){
        c.save();c.translate(p.x,p.z)
        c.globalAlpha=p.cooldown>0?.32:1
        c.fillStyle='#031720';c.fillRect(-2,-2,4,4)
        if(p.type==='health'){
          c.fillStyle='#77f6b2'
          c.fillRect(-.47,-1.47,.94,2.94);c.fillRect(-1.47,-.47,2.94,.94)
        }else{
          c.fillStyle='#ffc061'
          for(let j=-1;j<2;j++)c.fillRect(j-.3,-1.25,.6,2.5)
        }
        c.restore()
      }
      for(const p of g.map.portals){
        c.lineWidth=.76;c.strokeStyle='#63ecff';c.beginPath();c.arc(p.x,p.z,1.64,0,Math.PI*2);c.stroke()
      }
      for(const a of g.actors){
        if(a.alive&&a.id&&a.loudUntil>g.elapsed){
          c.fillStyle='#ff8059';c.beginPath();c.arc(a.x,a.z,1.07,0,Math.PI*2);c.fill()
        }
      }
    }else{
    const s=g.bomb||g.map.site
    c.fillStyle=g.bomb?'#ff5932':'#ffb537'
    c.beginPath();c.arc(s.x,s.z,3.55,0,Math.PI*2);c.fill()
    c.font='bold 5px sans-serif';c.textAlign='center';c.fillStyle='#14191b';c.fillText('A',s.x,s.z+1.7)
    }
    for(const a of g.actors){
      if(a.team||!a.alive)continue
      c.save();c.translate(a.x,a.z);c.rotate(-a.yaw)
      if(this.dm)c.scale(1.52,1.52)
      const active=a===g.view
      if(active){
        c.fillStyle='#fff3';c.beginPath();c.moveTo(0,0);c.lineTo(-7,-8);c.lineTo(7,-8);c.fill()
      }
      c.fillStyle=active?'#fff':colors[0];c.beginPath();c.moveTo(0,-2.2);c.lineTo(1.48,1.3);c.lineTo(-1.48,1.3);c.fill()
      c.restore()
    }
  }
  reticle(g,world,can){
    const c=this.c,w=this.w,h=this.h,a=g.view
    c.clearRect(0,0,w,h)
    if(g.phase==='end'||g.phase==='buy'||a.reconId!=null||a.vault||this.br&&(a.flight||a.vehicle||this.br.panel))return
    const camera=world.camera
    if(!this.range&&!this.dm&&!this.br){
      c.font='14px Mono';c.textAlign='center';c.lineJoin='round'
      for(const unit of g.actors){
        if(unit===a||unit.team||!unit.alive)continue
        v.set(unit.x,unit.y+(unit.eyeHeight??1.6)+.5,unit.z).project(camera)
        if(v.z>1||v.z<0)continue
        const x=(v.x+1)*w/2,y=(1-v.y)*h/2
        c.fillStyle=colors[0];c.strokeStyle='#071a23ce';c.lineWidth=3
        c.beginPath();c.moveTo(x-6,y-2);c.lineTo(x+6,y-2);c.lineTo(x,y+4);c.closePath();c.stroke();c.fill()
        if(Math.hypot(unit.x-a.x,unit.z-a.z)<11){c.strokeText(unit.name,x,y-9);c.fillText(unit.name,x,y-9)}
      }
      const target=g.bomb||g.map.site
      const dz=this.siege?target.y-a.y:0,altitude=Math.abs(dz)>1.83?(dz>0?' ↑':' ↓'):''
      const d=Math.hypot(a.x-target.x,a.z-target.z,dz)
      v.set(target.x,this.siege?target.y+1.1:2.45,target.z).project(camera)
      if(!can&&d>3.1&&v.z>0&&v.z<1){
        const x=(v.x+1)*w/2,y=(1-v.y)*h/2
        const half=altitude?39:29
        c.fillStyle='#03111bcb';c.fillRect(x-half,y-12,half*2,24)
        c.fillStyle='#ffc45d';c.fillText('A '+Math.round(d)+'м'+altitude,x,y+5)
      }
    }
    c.save()
    c.translate(Math.round(w/2),Math.round(h/2))
    if(a.alive){
      const size=world.aim>.75?0:4+a.heat*6+Math.min(a.speed,5)*.8
      if(weapons[a.weapon].pellets&&size){
        const radius=weapons[a.weapon].cone*camera.projectionMatrix.elements[5]*h/2
        c.save();c.lineWidth=1.3;c.strokeStyle='#f5f5efbb'
        c.shadowBlur=2;c.shadowColor='#14242c'
        for(let k=0;k<4;k++){
          c.beginPath();c.arc(0,0,radius,.39,1.18);c.stroke()
          c.rotate(Math.PI/2)
        }
        c.restore()
      }
      c.lineCap='round'
      const sightActive=world.aim>.97&&a.weapon>0
      if(!sightActive)for(let i=0;i<2;i++){
        c.strokeStyle=i?'#f2ffea':'#111c';c.lineWidth=i?1.6:3.3
        c.beginPath()
        if(size)for(let k=0;k<4;k++){
          c.moveTo(size,0);c.lineTo(size+6,0)
          c.rotate(Math.PI/2)
        }
        c.moveTo(0,0);c.lineTo(.1,0);c.stroke()
      }
      if(this.marker>0){
        const impulse=(this.marker/.205)**3
        c.save();c.rotate(Math.PI/4)
        c.scale(1+impulse*.36,1+impulse*.36)
        c.globalAlpha=Math.min(1,this.marker*14)
        c.strokeStyle=this.fatal?'#ff552c':this.critical?'#ffc574':'#fff'
        c.lineWidth=(this.fatal?2.45:1.75)+impulse*.7;c.shadowColor='#17202a';c.shadowBlur=2
        for(let i=0;i<4;i++){c.beginPath();c.moveTo(8,0);c.lineTo(16,0);c.stroke();c.rotate(Math.PI/2)}
        c.restore()
      }
      if(a.progress||a.reload){
        const value=a.progress||1-a.reload/a.reloadTime
        c.strokeStyle='#ffae48';c.lineWidth=3;c.beginPath();c.arc(0,0,23,-Math.PI/2,value*Math.PI*2-Math.PI/2);c.stroke()
      }
    }
    if(this.hurt>0){
      c.rotate(this.sourceAngle+g.player.yaw)
      c.lineWidth=5;c.strokeStyle='#ff4a24';c.beginPath();c.arc(0,0,69,-1.95,-1.19);c.stroke()
    }
    c.restore()
  }
  dispose(){this.br?.close();this.c.clearRect(0,0,this.w,this.h)}
}
