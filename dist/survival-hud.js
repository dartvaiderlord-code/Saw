import {keyLabels} from './bindings.js'
import {weapons} from './balance.js'
import {label,stock} from './loot.js'
import {Inventory} from './inventory.js'
const $=id=>document.getElementById(id)
const dist=(p,q)=>Math.hypot(q.x-p.x,q.z-p.z)
const worldSize=2304,half=worldSize/2
const heading=a=>Math.round(360-(a.yaw*180/Math.PI)%360)%360
const actions=['С','СВ','В','ЮВ','Ю','ЮЗ','З','СЗ']
const landmarks=[
  'Рынок и часовая башня','Шахтный копёр и силосы','Радиовышки на мысе',
  'Площадь с колоннадой','Каменные руины','Электростанция с градирнями',
  'Порт и контейнерные площадки','Колокольня в сосновой роще','Вагоны на запасном пути',
  'Сельская церковь','Палаточный лагерь','Карьер и подъёмный кран',
  'Часовня у дороги','Маяк и прибрежный рынок','Узел связи и склады',
  'Виноградник и зернохранилище','Силосы и стога','Ярмарочная площадь',
  'Малый маяк и рыбный рынок','Разрушенный форт','Прибрежные амбары',
  'Грузовой самолёт и диспетчерская','Полевой лагерь'
]
const specialty={
  city:'Автоматы, P90',industrial:'Автоматы, М870',
  military:'Винтовки, ПКМ, РПГ-7',farm:'Дробовики, револьверы',village:'М870, P90'
}
const limit=(v,l)=>Math.max(-l,Math.min(l,v))
function baseMap(m){
  const layer=document.createElement('canvas')
  const n=layer.width=layer.height=1152
  const c=layer.getContext('2d'),image=c.createImageData(n,n)
  for(let v=0,i=0;v<n;v++)for(let u=0;u<n;u++,i+=4){
    const x=2*u-half,z=2*v-half,y=m.ground(x,z)
    const depth=Math.min(1,Math.abs(y)*.066)
    const slope=m.ground(x-6,z-6)-y
    const wood=y>1&&(m.grove?.(x,z)??0)>.41
    const iso=y>0&&y%10<.36
    const l=slope*4+(iso?13:0)
    const a=image.data
    a[i]=y<0?33-depth*17:y<2?153:83+l+y*.39-(wood?25:0)
    a[i+1]=y<0?93-depth*41:y<2?149:95+l+y*.46-(wood?14:0)
    a[i+2]=y<0?111-depth*39:y<2?116:76+l+y*.31-(wood?5:0)
    a[i+3]=255
  }
  c.putImageData(image,0,0)
  c.scale(.5,.5);c.translate(half,half)
  for(const a of m.aprons||[]){
    c.fillStyle=a.style==='airstrip'?'#262f32':'#818568'
    c.fillRect(a.x-a.w/2,a.z-a.d/2,a.w,a.d)
    if(a.style==='airstrip'){
      c.fillStyle='#d7d7c8'
      for(let i=-a.w/2+9;i<a.w/2-9;i+=34)c.fillRect(a.x+i,a.z-1.6,15,3.2)
    }
  }
  c.lineCap=c.lineJoin='round'
  for(const road of m.roads){
    c.beginPath()
    for(const [x,z] of road)c.lineTo(x,z)
    c.lineWidth=11;c.strokeStyle='#303b30a1';c.stroke()
    c.lineWidth=5;c.strokeStyle='#d0c7ab';c.stroke()
  }
  for(const b of m.buildings||[]){
    c.fillStyle='#252821';c.fillRect(b.x-b.w/2-1,b.z-b.d/2-1,b.w+2,b.d+2)
    c.fillStyle='#cdc6af';c.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d)
  }
  for(const o of m.landmarks||[]){
    if(o.kind==='runway')continue
    c.fillStyle=o.kind==='bridge'?'#e3c991':'#352f25'
    c.fillRect(o.x-o.w/2,o.z-o.d/2,o.w,o.d)
  }
  c.lineWidth=1.7;c.strokeStyle='#d2e7cc48'
  for(let i=-half;i<=half;i+=192){
    c.beginPath();c.moveTo(i,-half);c.lineTo(i,half);c.moveTo(-half,i);c.lineTo(half,i);c.stroke()
  }
  return layer
}
function drawChart(ctx,g,base,pin,full,focus){
  const p=g.player,z=g.zone,n=ctx.canvas.width
  const extent=full?worldSize/focus.zoom:p.flight?1650:p.vehicle?544:324
  const scale=n/extent,cx=full?focus.x:p.x,cz=full?focus.z:p.z
  const X=x=>n/2+(x-cx)*scale,Z=z=>n/2+(z-cz)*scale
  ctx.setTransform(1,0,0,1,0,0)
  ctx.fillStyle='#153d4d';ctx.fillRect(0,0,n,n)
  ctx.drawImage(base,X(-half),Z(-half),n*worldSize/extent,n*worldSize/extent)
  ctx.save()
  ctx.beginPath();ctx.rect(0,0,n,n);ctx.arc(X(z.x),Z(z.z),z.r*scale,0,2*Math.PI,true)
  ctx.fillStyle='#0863ee52';ctx.fill('evenodd')
  ctx.beginPath();ctx.arc(X(z.x),Z(z.z),z.r*scale,0,Math.PI*2);ctx.strokeStyle='#66cdff';ctx.lineWidth=4;ctx.stroke()
  ctx.beginPath();ctx.arc(X(z.nextX),Z(z.nextZ),z.nextR*scale,0,Math.PI*2);ctx.strokeStyle='#fff';ctx.lineWidth=2.8;ctx.stroke()
  if(g.plane.active){
    ctx.setLineDash([12,8]);ctx.strokeStyle='#ffc166';ctx.beginPath()
    ctx.moveTo(X(0),Z(940));ctx.lineTo(X(0),Z(-940));ctx.stroke();ctx.setLineDash([])
    const q=g.plane,xx=X(q.x),yy=Z(q.z)
    ctx.fillStyle='#ffb048';ctx.fillRect(xx-2,yy-13,4,29);ctx.fillRect(xx-13,yy-5,26,5);ctx.fillRect(xx-6,yy+10,12,4)
  }
  if(!full&&!p.flight){
    for(const v of g.vehicles)if(v.hp&&!v.driver&&dist(v,p)<125){
      ctx.fillStyle='#fff1c8'
      ctx.fillRect(X(v.x)-3,Z(v.z)-6,6,12)
    }
  }
  if(full){
    if(focus.zoom>=2){
      for(const b of g.map.buildings){
        if(Math.abs(b.x-cx)>extent*.55||Math.abs(b.z-cz)>extent*.55)continue
        ctx.fillStyle='#26302e';ctx.strokeStyle='#e8dec2';ctx.lineWidth=1.5
        const at=[X(b.x-b.w/2),Z(b.z-b.d/2),b.w*scale,b.d*scale]
        ctx.fillRect(...at);ctx.strokeRect(...at)
      }
      for(const b of g.map.blocks){
        if(!['container','crate','fence'].includes(b.kind)||Math.abs(b.x-cx)>extent*.55||Math.abs(b.z-cz)>extent*.55)continue
        ctx.fillStyle=b.mat==='metal'?'#b17d52':'#b9bb92'
        ctx.fillRect(X(b.x-b.w/2),Z(b.z-b.d/2),Math.max(2,b.w*scale),Math.max(2,b.d*scale))
      }
      for(const b of g.map.landmarks||[]){
        if(!b.height||b.kind==='bridge')continue
        ctx.fillStyle='#d39948';ctx.fillRect(X(b.x)-3,Z(b.z)-3,6,6)
      }
    }
    ctx.textAlign='center';ctx.lineWidth=6;ctx.lineJoin='round';ctx.strokeStyle='#132322ec'
    for(const t of g.map.towns){
      const name=t.name.toUpperCase(),mil=t.biome==='military'
      ctx.font=(mil||t.biome==='city'?27:22)+'px Cond'
      ctx.fillStyle=mil?'#ffab62':'#fff8e7'
      const y=Z(t.z)-(focus.zoom>=2?scale*t.r*.88:16)
      if(focus.hover===t)ctx.fillStyle='#7afaff'
      ctx.strokeText(name,X(t.x),y);ctx.fillText(name,X(t.x),y)
    }
  }
  const x=X(p.x),y=Z(p.z)
  if(pin){
    const px=X(pin.x),py=Z(pin.z)
    ctx.strokeStyle='#ffce54';ctx.setLineDash([5,7]);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(px,py);ctx.stroke()
    ctx.beginPath();ctx.arc(px,py,10,0,Math.PI*2);ctx.fillStyle='#ffd555';ctx.fill()
  }
  ctx.translate(x,y);ctx.rotate(-p.yaw)
  ctx.fillStyle='#ffffff35';ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,42,-2.16,-.98);ctx.fill()
  ctx.beginPath();ctx.moveTo(0,-15);ctx.lineTo(10,11);ctx.lineTo(0,7);ctx.lineTo(-10,11);ctx.closePath()
  ctx.fillStyle='#64f6ff';ctx.strokeStyle='#03232c';ctx.lineWidth=3;ctx.setLineDash([]);ctx.stroke();ctx.fill()
  ctx.restore()
}
export class SurvivalHud{
  constructor(g,hud){
    this.g=g;this.hud=hud;this.chart=baseMap(g.map)
    this.focus={x:0,z:0,zoom:1,hover:null}
    this.spots=g.map.towns.map(t=>g.map.lootSpots.filter(s=>s.town===t.id).length)
    this.large=$('islandMap').getContext('2d')
    this.close()
    this.mapUpdate=-1
  }
  close(){
    this.panel=''
    this.inventory?.reset()
    $('satchel').hidden=$('atlas').hidden=true
  }
  toggle(panel){
    const next=this.panel!==panel
    this.close()
    if(next){this.panel=panel;$(panel).hidden=false}
    this.mapUpdate=-1
  }
  cursor(x,y){
    const r=$('islandMap').getBoundingClientRect(),f=this.focus
    if(!r.width||x<r.left||y<r.top||x>r.right||y>r.bottom)return null
    return {x:f.x+worldSize*((x-r.left)/r.width-.5)/f.zoom,
      z:f.z+worldSize*((y-r.top)/r.height-.5)/f.zoom}
  }
  hoverMap(x,y){
    const at=this.cursor(x,y),f=this.focus
    f.hover=at&&this.g.map.towns.find(t=>dist(at,t)<t.r+24)
  }
  magnify(x,y,step){
    const f=this.focus,at=this.cursor(x,y)
    if(!at)return
    const factor=f.zoom
    f.zoom=Math.max(1,Math.min(8,factor*(step<0?2:.5)))
    const bound=half*(1-1/f.zoom)
    for(const k of ['x','z'])f[k]=limit(at[k]+(f[k]-at[k])*factor/f.zoom,bound)
    this.hoverMap(x,y);this.mapUpdate=-1
  }
  mark(x,y,button){
    if(button===2)this.pin=null
    else if(button===1)Object.assign(this.focus,{zoom:1,x:0,z:0})
    else this.pin=this.cursor(x,y)||this.pin
    this.hoverMap(x,y);this.mapUpdate=-1
  }
  district(){
    const f=this.focus,b=this.pin||this.g.player
    const t=f.hover||this.g.map.towns.find(k=>dist(b,k)<k.r+24)
    if(!t)return '<b>Выбор маршрута</b>Наведите курсор на поселение, чтобы узнать, что там можно найти.'
    const chance=Math.round(100*stock[t.biome].gun)
    const n=this.spots[t.id]
    const word=n%100>=11&&n%100<=14?'точек':n%10===1?'точка':n%10>=2&&n%10<=4?'точки':'точек'
    return '<b>'+t.name+'</b>'+landmarks[t.id]+'<br>'+specialty[t.biome]+
      '<small>'+n+' '+word+' · '+chance+'% на оружие в точке</small>'
  }
  press(b){
    return this.panel==='satchel'&&!!this.inventory?.press(b)
  }
  inspect(b){if(this.panel==='satchel')this.inventory?.inspect(b)}
  secondary(b){if(this.panel==='satchel')this.inventory?.secondary(b)}
  shortcut(key){if(this.panel==='satchel')this.inventory?.shortcut(key)}
  bag(near,html){
    this.inventory??=new Inventory(this)
    this.inventory.render(near,html)
  }
  frame(dt,world,html,body,clock){
    const hot=keyLabels(this.hud.opts,this.g.mode)
    const {g,hud}=this,p=g.player,b=p.bag,z=g.zone,v=p.vehicle,plane=p.flight==='plane'
    const air=!!p.flight,now=g.elapsed,near=g.loot.near(p),car=g.nearVehicle()
    const out=dist(p,z)>z.r
    const meters=Math.max(0,Math.round(Math.hypot(z.nextX-p.x,z.nextZ-p.z)-z.nextR))
    const direction=Math.round((Math.atan2(z.nextX-p.x,p.z-z.nextZ)*180/Math.PI+360)%360)
    const clockText='Круг '+z.phase+' / 7 &nbsp;·&nbsp; '+(z.shrinking?'Сжатие':'До сжатия')+' &nbsp; '+clock(z.time)
    const zoneText=meters?'До круга '+meters+' м · '+direction+'°':'Внутри следующего круга'
    if(this.mapUpdate<now){
      this.mapUpdate=now+.073
      drawChart(hud.radar,g,this.chart,this.pin,false)
      if(this.panel==='atlas')drawChart(this.large,g,this.chart,this.pin,true,this.focus)
    }
    if(this.panel==='atlas'){
      html('mapStatus',clockText+'<br>'+zoneText)
      html('mapPoi',this.district())
      html('mapZoom',this.focus.zoom+'×')
    }
    if(this.panel==='satchel')this.bag(near,html)
    const dir=heading(p),centre=Math.round(dir/15)*15
    let tape=''
    for(let i=-6;i<=6;i++){
      const at=(centre+i*15+360)%360
      tape+='<span style="left:'+(50+(centre-dir+i*15)*.543)+'%">'+(at%45?at:'<b>'+actions[at/45]+'</b>')+'</span>'
    }
    html('compass',tape+'<strong>'+dir+'°</strong>')
    html('score','<div class="brScore">В живых <b>'+g.aliveCount+'</b> <i></i> Устранения <b>'+p.kills+'</b></div>')
    html('info','');html('instructions','');html('choice','')
    $('inventory').hidden=true;$('use').hidden=false
    $('outside').classList.toggle('warning',out&&!air)
    html('phase',clockText+'<small>'+(air?hot.M+' · Карта острова':zoneText)+'</small>')
    const tags=[]
    if(this.pin){
      const bearing=Math.round((Math.atan2(this.pin.x-p.x,p.z-this.pin.z)*180/Math.PI+360)%360)
      tags.push('◆ '+Math.round(dist(p,this.pin))+' м · '+bearing+'°')
    }
    if(out&&!air)tags.push('Покиньте синюю зону')
    if(!air&&world.aim>.7&&[2,3,8].includes(p.weapon))tags.push((p.weapon===3?3:g.zoom||4)+'×')
    html('signal',tags.join(' &nbsp; / &nbsp; '))
    let tip=''
    if(plane)tip='<kbd>'+hot.Space+'</kbd> Покинуть самолёт · '+Math.ceil(g.plane.duration-g.plane.time)+' с'
    else if(p.flight==='freefall')tip='<kbd>'+hot.Space+'</kbd> Раскрыть парашют'
    else if(p.flight==='chute')tip='<kbd>'+hot.move+'</kbd> Управление парашютом'
    else if(v)tip='<kbd>'+hot.move+'</kbd> Управление &nbsp; <kbd>'+hot.E+'</kbd> Выйти'
    else if(p.healing)tip='Лечение · '+p.healing.toFixed(1)+' с'
    else if(p.reload>0)tip=weapons[p.weapon].tube?'Заряжаю патрон · '+(p.ammo+1)+' / '+weapons[p.weapon].mag:'Перезарядка'
    else if(car)tip='<kbd>'+hot.E+'</kbd> За руль · '+(car.type==='jeep'?'Внедорожник':'Седан')
    else if(hud.ttl>0)tip=hud.message
    else if(near.length){
      const list=near.flatMap(p=>p.items)
      tip='<kbd>'+hot.E+'</kbd> '+label(list[0])+(list.length>1?' +'+(list.length-1):'')+' &nbsp; <kbd>'+hot.Tab+'</kbd> Выбрать'
    }
    else if(hud.vaultText)tip=hud.vaultText
    else if(p.hp<80&&b.med)tip='<kbd>'+hot.H+'</kbd> Аптечка'
    html('center',tip?'<div class="useHint">'+tip+'</div>':'')
    html('altitude',air?'<strong>'+Math.max(0,Math.round(p.y-g.ground(p.x,p.z)))+' м</strong>Высота · '+Math.round(Math.hypot(p.vx,p.vy,p.vz)*3.6)+' км/ч':v?'<strong>'+Math.round(Math.abs(v.speed)*3.6)+' км/ч</strong>Прочность · '+Math.round(100*v.hp/v.maxHp)+'%':'')
    html('kit',air?'':'<b>'+hot.Tab+'</b> Рюкзак '+(b.pack||'—')+' &nbsp; Шлем '+(b.helmet||'—')+' &nbsp; Броня '+(b.vest||'—')+' &nbsp; <b>'+hot.H+'</b> +'+b.med)
    html('status',body(p)+'<div><div class="hp '+(p.hp<=35?'urgent':'')+'">'+p.hp+'<small>HP</small></div><div class="meter"><div style="width:'+p.hp+'%;background:#72f3ec"></div></div></div>')
    html('ammo',air||v?'':'<button data-cycle><span><kbd>'+hot[b.slots.indexOf(p.weapon)+1]+'</kbd> '+weapons[p.weapon].name+'</span><span class="mag">'+p.ammo+' <small>/ '+p.reserve+'</small></span></button>')
  }
}
