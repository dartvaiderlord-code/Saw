// The client supplies a transparent logical 1280x720 surface. Keep all HUD
// coordinates relative to that surface, irrespective of the 3D resolution.
import {weapons,BALANCE as B} from '../../dist/balance.js'
import {loadouts,ropeNear} from '../../dist/assault.js'
import {deviceHint} from '../../dist/devices.js'
import {parkourHint} from '../../dist/parkour.js'
import {label} from '../../dist/loot.js'
import {islandLayer} from './gear.js'
import {Vector3} from '../../dist/lib/three.module.min.js'

const states=new WeakMap(),v=new Vector3()
const navy='#071723e6',blue='#65edff',amber='#ffcc70',red='#ff7351',ice='#eef8fa',grey='#acc4d1'
const zones={head:'Голова',body:'Корпус',la:'Левая рука',ra:'Правая рука',ll:'Левая нога',rl:'Правая нога'}
const level=a=>Math.max(-1,Math.min(3,Math.floor(((a.y||0)+.55)/3.6)))
const floor=a=>['Подвал','1 этаж','2 этаж','3 этаж','Крыша'][level(a)+1]
const pad=n=>String(n).padStart(2,'0')
function clock(t){t=Math.ceil(Math.max(0,t));return pad(Math.floor(t/60))+':'+pad(t%60)}
const tau=Math.PI*2
function box(c,x,y,w,h,col=navy){c.fillStyle=col;c.fillRect(x,y,w,h)}
function text(c,value,x,y,size=14,col=ice,align='left',font='Base',width=900){
  c.fillStyle=col;c.font=size+'px '+font;c.textAlign=align;c.fillText(String(value),x,y,width)
}
function tag(c,str,x,y,col=ice,size=14){
  if(!str)return
  c.font=size+'px Base'
  const w=Math.ceil(Math.min(690,c.measureText(str).width)/2)+10
  box(c,x-w,y-14,w*2,27)
  text(c,str,x,y,size,col,'center','Base',w*2-18)
}
function poly(c,col,...pts){
  c.fillStyle=col;c.beginPath();c.moveTo(pts[0],pts[1])
  for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1])
  c.closePath();c.fill()
}
function arc(c,x,y,r,color,w,a=0,b=tau){
  c.lineWidth=w;c.strokeStyle=color;c.beginPath();c.arc(x,y,r,a,b);c.stroke()
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)

function events(g,s){
  const p=g.player,t=g.elapsed
  const notify=str=>{s.note=str;s.until=t+1.8}
  for(const e of g.events){
    if(e.type==='hit'&&e.target!=null){
      if(!e.id&&e.target){
        s.hit=t+.205;s.fatal=e.hp<=0;s.critical=e.lost||e.zone==='head'
        if(g.mode==='range'){
          const old=e.pellet!=null&&s.read?.at===t&&e.target===s.read.target?s.read:null
          s.read={...e,at:t,hits:1+(old?.hits||0),damage:e.damage+(old?.damage||0),lost:e.lost||old?.lost,
            totals:{...old?.totals,[e.zone]:e.total}}
        }
      }else if(!e.target&&e.cause!=='zone'){
        const src=g.actors[e.id]
        s.hurt=t+.48;s.angle=src?Math.atan2(src.x-p.x,p.z-src.z):0
        if(e.lost)notify(zones[e.zone]+' потеряна')
      }
    }
    if(e.type==='kill'&&g.mode!=='range'&&e.cause!=='zone'){
      const tool=e.cause==='trap'?'Ловушка':e.cause==='explosion'?'Взрыв':weapons[e.weapon]?.name
      s.feed.unshift([t+4,g.actors[e.id],g.actors[e.target],tool])
    }
    if(e.type==='penetration'&&!e.id&&g.mode==='range')notify('Прострел   /   Осталось '+Math.round(100*e.remaining)+'% урона')
    if(e.type==='portal'&&!e.id)notify('Переход через портал')
    if(e.type==='pickup'&&!e.id)notify(e.label?'Подобрано   /   '+e.label:'+'+e.amount+(e.item==='health'?' HP':' патр.'))
    if(e.type==='respawn'&&!e.id)s.hit=s.hurt=s.until=0
    if(e.type==='plant')notify('Заряд установлен')
  }
  s.feed=s.feed.filter(e=>e[0]>t).slice(0,4)
}
function markers(c,g,world,s,feed){
  const a=g.view,t=g.elapsed,cam=world.camera
  if(!feed&&cam&&(g.mode==='siege'||g.mode==='match')){
    for(const u of g.actors){
      if(!u.alive||u.team!==a.team||u===a)continue
      v.set(u.x,(u.y||0)+(u.eyeHeight??1.6)+.5,u.z).project(cam)
      if(v.z<0||v.z>1)continue
      const x=640*(1+v.x),y=360*(1-v.y)
      poly(c,navy,x-8,y-3,x+8,y-3,x,y+6)
      poly(c,blue,x-6,y-2,x+6,y-2,x,y+4)
      if(dist(u,a)<11&&world.aim<.5)tag(c,u.name,x,y-20,blue,12)
    }
    const obj=g.bomb||g.map.site,dy=(obj.y||0)-(a.y||0),d=Math.hypot(dist(a,obj),dy)
    v.set(obj.x,g.mode==='siege'?obj.y+1.1:2.45,obj.z).project(cam)
    if(v.z>0&&v.z<1&&d>3.1&&world.aim<.7)tag(c,'A   '+Math.round(d)+' м'+(Math.abs(dy)<1.8?'':dy>0?' ↑':' ↓'),640*(1+v.x),360*(1-v.y),amber)
  }
  if(!a.alive||a.vehicle||a.flight||a.vault||g.phase==='buy'||g.phase==='end')return
  c.save();c.translate(640,360);c.lineCap='round'
  const gap=feed?21:world.aim>.75?0:4+(a.heat||0)*6+Math.min(a.speed||0,5)*.8
  function ticks(start,len,color,w){
    c.strokeStyle=color;c.lineWidth=w;c.beginPath()
    for(let i=0;i<4;i++){c.moveTo(start,0);c.lineTo(start+len,0);c.rotate(Math.PI/2)}
    c.stroke()
  }
  if(!feed&&gap&&weapons[a.weapon]?.pellets&&cam){
    const r=weapons[a.weapon].cone*cam.projectionMatrix.elements[5]*360
    for(let i=0;i<4;i++){arc(c,0,0,r,'#ffffffe0',1,.39,1.18);c.rotate(Math.PI/2)}
  }
  if(feed||world.aim<=.97||!a.weapon){
    if(gap){ticks(gap,6,navy,3.2);ticks(gap,6,ice,1.45)}
    arc(c,0,0,1,navy,2);arc(c,0,0,.6,ice,1.25)
  }
  if(s.hit>t){
    c.save();c.rotate(Math.PI/4);c.globalAlpha=Math.min(1,(s.hit-t)*15)
    const gap=8+4*((s.hit-t)/.205)**3
    ticks(gap,8,navy,3.4);ticks(gap,8,s.fatal?red:s.critical?amber:ice,2.1);c.restore()
  }
  const job=a.install
  const progress=job?1-(job.until-t)/job.duration:a.progress||(a.reload&&1-a.reload/a.reloadTime)
  if(progress>0){arc(c,0,0,33,navy,5);arc(c,0,0,33,blue,3,-tau/4,tau*(progress-.25))}
  if(s.hurt>t){
    c.rotate(s.angle+a.yaw);c.globalAlpha=Math.min(1,(s.hurt-t)*3)
    arc(c,0,0,94,'#ff391725',17,-2,-1.14);arc(c,0,0,94,'#ff3a20',5,-1.92,-1.22)
  }
  c.restore()
}

function radar(c,g,s,a){
  const m=g.map,sg=g.mode==='siege',br=g.mode==='br',scale=156/(br?a.flight==='plane'?2310:370:sg?43:Math.max(m.width,m.depth))
  const follow=sg||br&&a.flight!=='plane',cx=follow?a.x:0,cz=follow?a.z:0
  const f=level(a),size=166
  // Cache the expensive floor slice independently of contacts.
  if(!s.chart||s.chartAt<g.elapsed||s.floor!==f||s.scale!==scale||Math.hypot(cx-s.cx,cz-s.cz)*scale>16){
    s.chart??=new c.canvas.constructor(206,206)
    const ink=s.chart.getContext('2d')
    s.floor=f;s.cx=cx;s.cz=cz;s.scale=scale;s.chartAt=g.elapsed+(sg?.28:br?1:30)
    ink.save();box(ink,0,0,206,206,'#10232e');ink.translate(103,103);ink.scale(scale,scale);ink.translate(-cx,-cz)
    const block=(r,col)=>box(ink,r.x-r.w/2,r.z-r.d/2,r.w,r.d,col)
    if(br){
      ink.drawImage(islandLayer(c,m),-1152,-1152,2304,2304)
    }else{
      if(sg)for(const r of m.rooms)if(level(r)===f)block(r,'#314954')
      if(!sg)box(ink,-m.width/2,-m.depth/2,m.width,m.depth,'#47616a')
      const y=f*3.6
      for(const b of m.blocks){
        if(sg&&(b.h<y+.45||b.low>y+2.1||Math.abs(b.x-cx)>30+b.w/2||Math.abs(b.z-cz)>30+b.d/2))continue
        block(b,sg?b.panel?'#f1bb75':b.h<y+1.7?'#5c7780':'#9cbac3':b.h<1.6?'#bca88b':'#112833')
      }
      if(sg)for(const r of m.stairs)if(Math.abs(r.y-y)<4)block(r,'#7d968e')
    }
    ink.restore()
  }
  box(c,21,21,168,168,'#7494a2')
  c.save();c.beginPath();c.rect(22,22,size,size);c.clip()
  c.drawImage(s.chart,2+(s.cx-cx)*scale,2+(s.cz-cz)*scale)
  c.translate(105,105)
  const point=(u,col,r)=>{arc(c,(u.x-cx)*scale,(u.z-cz)*scale,r*.5,col,r)}
  if(br){
    const z=g.zone
    if(g.waypoint)point(g.waypoint,amber,5)
    if(!a.flight)for(const v of g.vehicles)if(v.hp&&!v.driver&&dist(v,a)<125)point(v,'#ffeed3',2.5)
    arc(c,(z.x-cx)*scale,(z.z-cz)*scale,z.r*scale,blue,2)
    arc(c,(z.nextX-cx)*scale,(z.nextZ-cz)*scale,z.nextR*scale,ice,1.4)
  }else{
    const obj=g.bomb||m.site
    if(obj&&g.mode!=='dm'){
      const x=(obj.x-cx)*scale,z=(obj.z-cz)*scale
      point(obj,g.bomb?red:amber,8)
      text(c,level(obj)===f?'A':level(obj)>f?'↑':'↓',x,z,12,navy,'center')
    }
    for(const u of g.actors){
      if(!u.alive||u===a)continue
      if(g.mode==='dm'){if(u.loudUntil>g.elapsed)point(u,red,3);continue}
      if(u.team===g.player.team)point(u,sg&&level(u)!==f?'#74dbea63':blue,3.4)
      else if(u.lastSpot&&u.markedUntil>g.elapsed)point(u.lastSpot,red,4.5)
    }
  }
  c.translate((a.x-cx)*scale,(a.z-cz)*scale);c.rotate(-a.yaw)
  poly(c,'#ffffff35',0,0,-15,-21,15,-21)
  poly(c,ice,0,-7,5,5,0,3,-5,5)
  c.restore()
  text(c,'С',105,31,11,ice,'center')
}

function scores(c,g,attack,obj,ui,aim){
  const dm=g.mode==='dm',sg=g.mode==='siege',plant=!!g.bomb
  const timer=g.time<10||plant?red:ice
  box(c,482,19,316,47);box(c,482,64,158,2,blue);box(c,640,64,158,2,red)
  text(c,clock(g.time),640,44,23,timer,'center','Mono')
  if(dm){
    text(c,g.rank()+' / '+g.actors.length,536,42,20,blue,'center','Mono')
    text(c,g.player.kills+' УСТР.',746,42,21,amber,'center','Cond')
    const lead=g.ranking()[0]
    if(aim<.7)tag(c,!lead.id?'Вы лидируете':'Лидер    '+lead.name+'   /   '+lead.kills,640,85)
    return
  }
  for(let i=0;i<2;i++){
    const col=i?red:blue
    text(c,g.score[i],i?711:569,42,27,col,'center','Cond')
    c.save();c.translate(i?788:492,34);c.transform(i?-1:1,0,-.2,1,0,0)
    let n=0
    for(const u of g.actors)if(u.team===i&&!u.disabled)box(c,9*n++,0,6,17,u.alive?col:'#48606d')
    c.restore()
  }
  if(aim>.7||g.phase==='end')return
  const prep=g.phase==='prep',tips=g.graphics?.showHints!==false
  const task=prep?(attack?'Разведка':'Подготовка')+(tips?'   '+ui.key('Digit5')+'   '+(attack?'Дрон':'Камеры'):'')
    :plant?(attack?'Прикройте заряд':'Обезвредьте заряд'):attack?'Установите заряд':'Защитите точку'
  tag(c,task+'     /     А'+(sg?'    '+(g.map.site?.name||'')+'  ·  '+floor(obj):''),640,85,plant?amber:ice)
}

function survival(c,g,ui){
  const a=g.player,z=g.zone,b=a.bag,v=a.vehicle
  const h=(360-a.yaw*180/Math.PI%360)%360,dir=Math.round(h/15)*15
  box(c,300,14,680,32,'#091925a6')
  for(let i=-5;i<=5;i++){
    const angle=dir+i*15,x=640+(angle-h)*3.92,val=(angle+360)%360
    text(c,val%45===0?['С','СВ','В','ЮВ','Ю','ЮЗ','З','СЗ'][val/45]:val,x,28,14,val%45?ice:amber,'center','Mono')
    box(c,x-1,39,2,5,grey)
  }
  poly(c,amber,635,45,645,45,640,39)
  tag(c,Math.round(h)%360+'°',640,61,amber)
  tag(c,'В живых   '+g.aliveCount+'    /    Устранения   '+a.kills,1138,30)
  const d=Math.max(0,Math.round(Math.hypot(z.nextX-a.x,z.nextZ-a.z)-z.nextR))
  const angle=Math.round((Math.atan2(z.nextX-a.x,a.z-z.nextZ)*180/Math.PI+360)%360)
  box(c,21,195,206,56)
  text(c,'Круг '+z.phase+' / 7   '+(z.shrinking?'Сжатие':'До сжатия')+'   '+clock(z.time),31,211,13,z.shrinking?amber:ice,'left','Base',186)
  text(c,a.flight?ui.key('KeyM')+'  Карта острова':d?'До круга   '+d+' м   /   '+angle+'°':'Внутри нового круга',31,234,13,blue)
  if(g.waypoint){
    const pin=g.waypoint,bearing=Math.round((Math.atan2(pin.x-a.x,a.z-pin.z)*180/Math.PI+360)%360)
    tag(c,'Отметка    '+Math.round(dist(pin,a))+' м    /    '+bearing+'°',640,98,amber)
  }
  if(!a.flight&&dist(a,z)>z.r)tag(c,'Покиньте синюю зону',640,130,blue)
  if(a.flight||v){
    box(c,1018,628,238,66)
    text(c,v?Math.round(Math.abs(v.speed)*3.6)+' км/ч':Math.max(0,Math.round(a.y-g.ground(a.x,a.z)))+' м',1241,650,26,ice,'right','Cond')
    text(c,v?'Прочность  '+Math.round(100*v.hp/v.maxHp)+'%':'Высота    /    '+Math.round(Math.hypot(a.vx,a.vy,a.vz)*3.6)+' км/ч',1241,677,14,blue,'right')
  }
  if(!a.flight)tag(c,ui.key('Tab')+'   Рюкзак '+(b.pack||'—')+'     Шлем '+(b.helmet||'—')+'     Броня '+(b.vest||'—')+'     '+ui.key('KeyH')+'   Аптечки '+b.med,640,674)
}

function siege(c,g,a,feed,k,attack){
  const ref=feed||a,m=g.map,f=level(ref)
  const r=m.rooms.find(r=>Math.abs(ref.x-r.x)<r.w*.5&&Math.abs(ref.z-r.z)<r.d*.5&&level(r)===f)
  const yard=m.variant===2
    ?a.z>19?'Причал':a.z< -19?'Волнолом':a.x>0?'Стапель':'Маяк'
    :a.z>20?'Южный двор':a.z< -20?'Северный двор':a.x>0?'Восток':'Запад'
  const place=feed?.name||r?.name||(a.rope?'Фасад':f===3?'Крыша':yard)
  const stance=a.rope?'Трос':Math.abs(a.lean)>.08?(a.lean<0?'Наклон влево':'Наклон вправо'):a.stance==='stand'?'Стоя':a.stance==='crouch'?'Сидя':'Лёжа'
  const hints=g.graphics?.showHints!==false
  box(c,21,194,207,hints?54:30)
  text(c,floor(ref)+'   /   '+place,31,210,14,ice,'left','Base',187)
  if(hints)text(c,(feed?'Обзор':stance)+'    ·    '+k('KeyM')+'   План',31,232,13,grey)
  if(!a.alive||g.phase==='end')return
  if(!feed){
    if(a.markedUntil>g.elapsed)tag(c,'Вас обнаружили',640,133,red)
    const kit=loadouts[+!attack][a.kit]
    const tools=[[k('KeyG'),kit.tool,a.charges],[k('KeyB'),attack?'Пролом':'Сталь',a.secondary]]
    if(!attack)tools.push([k('KeyV'),'Доски',a.boards])
    let x=640-tools.length*76
    for(const [key,name,n] of tools){
      box(c,x+1,650,149,40);box(c,x+8,658,25,24,'#314552')
      text(c,key,x+20,670,14,ice,'center','Mono',21)
      text(c,name,x+41,670,13,n?ice:grey,'left','Base',76)
      text(c,n,x+134,670,18,n?blue:grey,'right','Mono')
      x+=152
    }
    return
  }
  const feeds=g.recon.filter(x=>x.alive&&x.team===a.team)
  const num=1+feeds.findIndex(x=>x.id===feed.id),drone=feed.kind==='drone'
  const wait=feed.ready-g.elapsed
  box(c,475,601,330,39)
  box(c,489,616,9,9,feed.jammed?red:blue)
  text(c,(drone?'ДРОН':'КАМЕРА')+'  '+num+' / '+feeds.length+'    ·    '+feed.name,510,620,16,ice,'left','Cond',281)
  tag(c,feed.jammed?'Связь прервана':feed.readonly?'Наблюдение':wait>0?'Сканер   '+wait.toFixed(1)+' с':k('Mouse0')+'  Сканировать    /    '+k('Mouse2')+'  Зум',640,133,feed.jammed?red:blue)
  if(hints)tag(c,(drone&&!feed.readonly?'WASD   Движение     '+k('Space')+'   Прыжок     ':'')+'Колесо   Канал     '+k('Digit5')+'   Назад',640,670)
}

function status(c,g,a){
  const col=a.hp<=35?red:blue
  box(c,22,619,201,76);box(c,22,619,3,76,col)
  c.save();c.translate(34,626)
  const part=(z,...pts)=>poly(c,a.lost[z]?red:a.damage[z]?amber:'#ccdde3',...pts)
  part('head',15,1,23,1,24,8,21,11,16,11,14,8)
  part('body',11,12,27,12,26,28,24,34,14,34,12,28)
  part('la',4,13,10,12,11,26,7,38,2,37,4,25)
  part('ra',34,13,28,12,27,26,31,38,36,37,34,25)
  part('ll',11,35,18,35,17,60,9,61)
  part('rl',20,35,27,35,29,61,21,60)
  c.restore()
  text(c,Math.ceil(a.hp),84,647,39,a.hp<=35?red:ice,'left','Cond')
  text(c,'HP',208,658,16,grey,'right','Mono')
  box(c,84,675,124,7,'#38505f');box(c,84,675,124*Math.max(0,a.hp)/100,7,col)
  if(a.lost.la||a.lost.ra){
    box(c,22,588,201,27)
    text(c,'Пистолет  ·  Перезарядка ×'+B.arms.reloadMultiplier,32,602,13,amber,'left','Base',182)
  }
  if(a.vehicle||a.flight)return
  const weapon=weapons[a.weapon]
  box(c,1014,619,244,76);box(c,1255,619,3,76,a.ammo<=3?red:ice)
  text(c,weapon.name,1030,645,21,ice,'left','Cond',113)
  text(c,weapon.type,1030,675,13,grey,'left','Base',113)
  text(c,pad(a.ammo),1204,652,38,a.ammo<=3?red:ice,'right','Cond',55)
  text(c,'/ '+(g.mode==='range'?'∞':a.reserve),1243,658,16,grey,'right','Cond',37)
  box(c,1154,680,89,3,'#38505f');box(c,1154,680,89*a.ammo/weapon.mag,3,amber)
}

function training(c,g,s,k){
  tag(c,'ПОЛИГОН     /     '+k('KeyT')+'   Сброс мишеней',640,37)
  const r=s.read,rows=Object.entries(r?.totals||{})
  box(c,22,22,240,r?113+24*rows.length+(r.lost?24:0):82)
  box(c,22,22,3,82,amber)
  text(c,r?'МИШЕНЬ  '+pad(r.target):'АНАЛИЗ УРОНА',39,44,15,amber,'left','Cond')
  if(!r){text(c,'Попадите в мишень',39,78,16);return}
  text(c,'−'+r.damage+' HP',246,44,17,red,'right','Mono')
  text(c,r.pellet!=null?'Дробь    '+r.hits+' / '+weapons[r.weapon].pellets:zones[r.zone],39,76,23,ice,'left','Cond')
  text(c,'Общий HP',39,110,14,grey)
  text(c,r.hp+' / 100',246,110,15,blue,'right','Mono')
  let y=139
  for(const [key,value] of rows){
    text(c,zones[key],39,y,14,grey)
    text(c,value+(B.threshold[key]?' / '+B.threshold[key]:''),246,y,15,amber,'right','Mono')
    y+=24
  }
  if(r.lost)text(c,'Конечность потеряна',39,y,14,red)
}
function slots(c,g,k){
  const selected=g.player.alive?g.player.weapon:g.player.nextWeapon
  for(const [i,w] of weapons.entries()){
    const x=262+i*69,active=i===selected
    box(c,x,642,66,53,active?amber:navy)
    text(c,k(i===10?'Minus':'Digit'+((i+1)%10)),x+33,655,13,active?navy:amber,'center','Mono',58)
    text(c,i===6?'.357':w.name,x+33,677,16,active?navy:ice,'center','Cond',60)
  }
}
function standings(c,g){
  const dm=g.mode==='dm',units=dm?g.ranking():g.actors.filter(a=>!a.disabled)
  for(let i=0;i<2;i++){
    const squad=dm?units.slice(i*8,i*8+8):units.filter(a=>a.team===i)
    const x=258+386*i,y=211,col=dm||i===0?blue:red
    box(c,x,y,378,53+squad.length*34);box(c,x,y,378,3,col)
    text(c,dm?'МЕСТО':(i?'СОПЕРНИКИ':'СОЮЗНИКИ')+'   /   '+(g.attack===i?'АТАКА':'ЗАЩИТА'),x+19,y+25,16,col,'left','Cond')
    text(c,'Устр.        Смерти',x+358,y+25,14,grey,'right')
    for(const [j,u] of squad.entries()){
      const row=y+61+j*34,ink=!u.id?amber:u.alive?ice:grey
      if(!u.id||!(j%2))box(c,x+8,row-16,362,32,!u.id?'#ffb15122':'#ffffff0c')
      text(c,(dm?pad(1+j+8*i)+'    ':'')+u.name,x+19,row,16,ink,'left','Base',211)
      text(c,u.kills,x+268,row,16,ink,'center','Mono')
      text(c,u.deaths,x+332,row,16,ink,'center','Mono')
    }
  }
}
function prompt(g,a,s,feed,ui,aim){
  const k=ui.key,hints=g.graphics?.showHints!==false,t=g.elapsed
  if(!g.player.alive){
    if(g.mode==='dm'){
      const killer=g.actors[g.player.killer]
      return (killer?'Вас устранил '+killer.name+'    /    ':'')+'Возрождение через '+Math.max(1,Math.ceil(B.timers.respawn-g.player.deadFor))+' с'
    }
    return a.alive?'Наблюдение   /   '+a.name:'Команда устранена'
  }
  const sg=g.mode==='siege'
  if(!feed&&(sg||g.mode==='match')&&g.canUse(a))return 'Удерживайте '+k(sg?'KeyF':'KeyE')+'    /    '+(g.bomb?'Обезвредить':'Установить')
  if(a.install)return a.install.kind==='reinforce'?'Укрепление стены':a.install.kind==='breach'?'Установка заряда':'Применение устройства'
  if(a.reload>0)return weapons[a.weapon].tube?'Заряжаю патрон   /   '+(a.ammo+1)+' из '+weapons[a.weapon].mag:'Перезарядка'
  if(g.callout?.until>t)return g.callout.text
  if(s.until>t)return s.note
  if(g.mode==='br'){
    if(a.flight==='plane')return k('Space')+'   Покинуть самолёт    /    '+Math.ceil(g.plane.duration-g.plane.time)+' с'
    if(a.flight==='freefall')return k('Space')+'   Раскрыть парашют'
    if(a.flight==='chute')return hints?'WASD   Управление парашютом':''
    if(a.vehicle)return k('KeyE')+'   Выйти'
    if(a.healing)return 'Лечение    /    '+a.healing.toFixed(1)+' с'
    if(g.nearVehicle())return k('KeyE')+'   За руль'
    if(aim<.7){
      const items=g.loot.near(a).flatMap(p=>p.items)
      if(items.length)return k('KeyE')+'   '+label(items[0])+(items.length>1?'   +'+(items.length-1):'')+'     '+k('Tab')+'   Выбрать'
    }
  }
  if(g.mode==='dm'&&a.protection>0)return 'Защита    /    '+a.protection.toFixed(1)+' с'
  if(a.checkAt!=null&&t-a.checkAt>.5&&t-a.checkAt<1.4)return 'Магазин    '+a.ammo+' / '+weapons[a.weapon].mag
  if(!hints||aim>.6)return ''
  if(feed)return feed.kind==='drone'&&g.phase==='prep'&&!g.multiplayer?k('KeyN')+'   Пропустить разведку':''
  if(sg){
    if(a.rope)return 'WASD   На тросе     '+k('Space')+'   Отцепиться     '+k('KeyX')+'   Спрыгнуть'
    const u=deviceHint(g,a,false),b=deviceHint(g,a,true)
    if(u==='Прожечь броню'||u.startsWith('Помехи'))return k('KeyG')+'   '+u
    if(b)return k('KeyB')+'   '+b
    if(ropeNear(g,a))return k('Space')+'   На трос'
    if(a.team!==g.attack&&a.boards&&g.map.nearBarricade(g,a))return k('KeyV')+'   Поставить баррикаду'
    if(u)return k('KeyG')+'   '+u
    if(g.phase==='prep'&&a.team===g.attack&&!g.multiplayer)return k('KeyN')+'   Пропустить подготовку'
    return ''
  }
  if(!a.airborne&&!a.vault&&!a.vehicle){
    if(!s.vaultAt||t>s.vaultAt){s.vault=parkourHint(g,a);s.vaultAt=t+.1}
    if(s.vault)return k('Space')+'   '+s.vault
  }
  if(g.mode==='br'&&a.hp<80&&a.bag.med)return k('KeyH')+'   Аптечка'
  if(g.mode==='range'&&!s.read&&t<6)return k('ShiftLeft')+'   Бег     '+k('Space')+'   Прыжок и паркур     Щит справа   Прострел'
  if(g.mode==='dm'&&t<5)return '1–0 и минус   Оружие     '+k('Tab')+'   Рейтинг'
  return ''
}

export function drawHud(c,g,world,ui){
  const a=g.view,p=g.player,k=ui.key,aim=world.aim||0
  const sg=g.mode==='siege',dm=g.mode==='dm',br=g.mode==='br',range=g.mode==='range',end=g.phase==='end'
  const feed=sg&&g.reconView(a),attack=a.team===g.attack
  let s=states.get(g)
  if(!s||s.round!==g.round||s.prevTime>g.elapsed){
    s={round:g.round,feed:[]}
    states.set(g,s)
  }
  // The native menu can repaint while the simulation is paused.
  if(s.prevTime!==g.elapsed||s.last!==g.events.at(-1))events(g,s)
  s.prevTime=g.elapsed;s.last=g.events.at(-1)
  if(s.weapon!==p.weapon){s.showUntil=g.elapsed+(s.weapon==null?5:1.75);s.weapon=p.weapon}
  c.save();c.textBaseline='middle';c.lineJoin='round'
  if(!end){
    if(feed?.jammed)box(c,0,0,1280,720,'#04131dea')
    markers(c,g,world,s,feed)
    if(!range)radar(c,g,s,feed||a)
    status(c,g,a)
    if(sg)siege(c,g,a,feed,k,attack)
    if(br)survival(c,g,ui)
    if(range)training(c,g,s,k)
    if(range||dm&&(g.elapsed<s.showUntil&&aim<.3||!p.alive))slots(c,g,k)
    if(!feed&&aim>.75&&[2,3,8].includes(a.weapon))tag(c,(a.weapon===3?3:g.zoom||4)+'×',640,87,amber)
    tag(c,prompt(g,a,s,feed,ui,aim),640,503)
    let row=br?70:36
    for(const [,killer,target,tool] of s.feed){
      box(c,964,row-13,294,26)
      const col=u=>u&&(br||dm?u.id:u.team)?red:blue
      text(c,killer?.name||'—',1064,row,13,col(killer),'right','Base',91)
      text(c,tool||'—',1111,row,13,grey,'center','Cond',83)
      text(c,target?.name||'—',1158,row,13,col(target),'left','Base',91)
      row+=29
    }
  }
  if(!br&&!range)scores(c,g,attack,g.bomb||g.map.site,ui,aim)
  if(end){
    const col=g.winner===0?blue:red,y=dm?102:277
    box(c,0,0,1280,720,'#04141d66');box(c,386,y,508,dm?92:154);box(c,386,y,508,3,col)
    const title=dm?'МЕСТО   '+g.rank()+' / '+g.actors.length:br?'МЕСТО   '+g.place+' / '+g.actors.length:g.winner===0?'ПОБЕДА':'ПОРАЖЕНИЕ'
    text(c,title,640,y+38,34,col,'center','Cond')
    text(c,g.reason||'',640,y+(dm?72:86),17,ice,'center','Base',457)
    tag(c,dm||br?k('Escape')+'   Меню':'Следующий раунд через '+Math.ceil(g.time)+' с',640,dm?582:y+122,grey)
  }
  if(!range&&!br&&(ui.stats||dm&&end))standings(c,g)
  if(g.graphics?.fps&&ui.fps)text(c,Math.round(ui.fps)+' FPS',1257,708,12,ice,'right','Mono')
  c.restore()
}
