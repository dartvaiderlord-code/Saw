// Native loadout and field displays. Click targets use the same 1280 x 720
// coordinate system as the artwork and are rebuilt by the host each frame.
import {weapons,BALANCE,matchGuns} from '../../dist/balance.js'
import {loadouts,primaries,sidearms} from '../../dist/assault.js'
import {calibers,armorHP,label,gear as gearNames,load,capacity,canUse} from '../../dist/loot.js'

const ice='#f4f7f4',teal='#61e9fa',gold='#ffbf66',orange='#ff7957',ink='#0c202b',dim='#9cb6c5',slate='#162f3d',line='#36505e'
const floors=['Подвал','1 этаж','2 этаж','3 этаж','Крыша']
const level=a=>Math.max(-1,Math.min(3,Math.floor(((a.y||0)+.55)/3.6)))
const pad=n=>String(n).padStart(2,'0')
const key=(ui,n)=>ui.key(n)
const circle=Math.PI*2
const maps=new WeakMap(),bags=new WeakMap()
function tx(c,str,x,y,size=16,color=ice,font='Base',align='left',width=1120){
  c.font=size+'px '+font;c.fillStyle=color;c.textAlign=align
  c.fillText(String(str),x,y,width)
}
function box(c,x,y,w,h,col=ink){c.fillStyle=col;c.fillRect(x,y,w,h)}
function dot(c,x,y,r,col){c.beginPath();c.arc(x,y,r,0,circle);c.fillStyle=col;c.fill()}
function ring(c,x,y,r,col,n=2){c.beginPath();c.arc(x,y,r,0,circle);c.lineWidth=n;c.strokeStyle=col;c.stroke()}
function title(c,str,x,y,color=teal){tx(c,str.toUpperCase(),x,y,16,color,'Cond')}
function heading(c,mode,caption,sub=''){
  const grad=c.createLinearGradient(0,0,1280,720)
  grad.addColorStop(0,'#102631f5');grad.addColorStop(.6,'#07131df5');grad.addColorStop(1,'#121d27f5')
  box(c,0,0,1280,720,grad)
  for(let i=0;i<4;i++){
    c.save();c.translate(56+i*8,32);c.transform(1,0,-.24,1,0,0)
    box(c,0,0,5,15,teal);c.restore()
  }
  title(c,mode,99,39)
  tx(c,caption.toUpperCase(),51,82,39,ice,'Cond')
  if(sub)tx(c,sub,1225,41,16,dim,'Base','right')
  box(c,54,115,1172,1,line)
}
function gun(ui,id,x,y,w,h){
  const img=ui.guns?.[id]
  if(!img)return
  const scale=Math.min(w/img.width,h/img.height)
  const dx=img.width*scale,dy=img.height*scale
  ui.c.drawImage(img,x+(w-dx)/2,y+(h-dy)/2,dx,dy)
}
function wrap(c,str,x,y,w,size=15,color=dim){
  c.font=size+'px Base'
  let row=''
  for(const word of str.split(' ')){
    if(row&&c.measureText(row+' '+word).width>w){tx(c,row,x,y,size,color);row='';y+=size+6}
    row+=(row?' ':'')+word
  }
  if(row)tx(c,row,x,y,size,color)
}
function meter(c,x,y,w,pct,col=teal){
  box(c,x,y,w,4,line)
  box(c,x,y,Math.max(0,Math.min(1,pct))*w,4,col)
}
function weapon(ui,id,x,y,w,h,active,fn,desc='',locked=false){
  const {c}=ui,selected=active?teal:dim
  box(c,x,y,w,h,active?'#144151':slate)
  if(active)box(c,x,y,w,3,teal)
  if(locked)c.globalAlpha=.45
  const big=h>130
  gun(ui,id,x+3,y+(big?14:8),w-6,big?h-91:h-50)
  tx(c,weapons[id].name,x+w/2,y-(big?58:27)+h,big?22:18,active?teal:ice,'Cond','center',w-15)
  if(desc)tx(c,desc,x+w/2,y+h-25,15,selected,'Base','center',w-12)
  c.globalAlpha=1
  if(!locked)ui.hit(x,y,w,h,fn)
}
function deployment(ui,g){
  const {c}=ui,a=g.player,m=g.map,def=!!g.attack,accent=def?gold:teal
  heading(c,'Осада     /     '+m.title,'Выбор комплекта','Боты   '+g.difficulty+' / 5      ·      Раунд   '+pad(g.round))
  if(g.round===1){
    ui.button('Атака',905,61,154,43,()=>g.force(0),!def)
    ui.button('Защита',1068,61,158,43,()=>g.force(1),def)
  }else tx(c,def?'ЗАЩИТА':'АТАКА',1226,84,27,accent,'Cond','right')
  for(const [i,k] of loadouts[g.attack].entries()){
    const x=54+395*i,active=a.kit===i
    box(c,x,136,382,171,active?'#183d4b':slate)
    if(active)box(c,x,136,382,3,accent)
    box(c,x+18,155,33,32,active?accent:line)
    tx(c,1+i,x+34,171,17,active?ink:ice,'Mono','center')
    tx(c,k.name,x+66,170,25,active?accent:ice,'Cond')
    tx(c,k.tool,x+18,208,15,active?accent:ice)
    tx(c,weapons[k.gun].name,x+362,209,14,dim,'Base','right')
    wrap(c,k.info,x+18,237,346,14,active?ice:dim)
    ui.hit(x,136,382,171,()=>g.kit(i))
  }
  title(c,'Основное    /    Q    E',54,339)
  title(c,'Запасное    /    R',987,339)
  const ids=[...primaries,...sidearms]
  for(const [i,id] of ids.entries()){
    const x=i<primaries.length?54+i*116:987+123*(i-primaries.length)
    weapon(ui,id,x,361,i<primaries.length?107:116,109,a.primary===id||a.sidearm===id,()=>g.arsenal(id))
  }
  const gun=weapons[a.primary]
  tx(c,gun.type+'   /   '+gun.mag+' патр.     '+gun.rpm+' выстр./мин     '+gun.reload+(gun.tube?' с на патрон':' с перезарядка'),54,503,15,ice)
  tx(c,key(ui,'KeyB')+'    '+(def?'Сталь':'Пролом')+' × '+a.secondary+'      '+key(ui,'KeyG')+'    '+loadouts[g.attack][a.kit].tool+' × '+a.charges,54,533,15,dim)
  ui.button('Оружие комплекта',630,486,246,55,()=>g.arsenal(-1),g.preferredGun===-1)
  ui.button('Y   Высадка    /    '+m.spawnZones[g.spawnZone].name,887,486,339,55,()=>g.switchSpawn())
  box(c,54,566,1172,1,line)
  title(c,'Цель   '+pad(g.currentSite+1)+' / '+m.sites.length+'      '+floors[level(m.site)+1],54,598,gold)
  tx(c,m.site.name,54,632,26,ice,'Cond')
  ui.button('T   Другая цель',377,588,218,57,()=>g.switchSite())
  ui.button('M   Выбрать на плане',604,588,270,57,()=>{g.planFloor=level(m.site);g.plans=true})
  ui.button((def?'К обороне':'К разведке')+'      Enter',887,588,339,57,()=>g.deploy(),true)
  tx(c,key(ui,'KeyQ')+' / '+key(ui,'KeyE')+'    Наклоны       '+key(ui,'KeyC')+'    Присесть       '+key(ui,'KeyZ')+'    Лечь       '+key(ui,'Digit5')+'    '+(def?'Камеры       '+key(ui,'KeyV')+'    Баррикада':'Дрон       '+key(ui,'Space')+'    Трос')+'       '+key(ui,'KeyF')+'    Заряд',54,682,14,dim)
}

function plan(ui,g){
  const {c}=ui,m=g.map,a=g.reconView()||g.view,target=g.bomb||m.site
  const f=g.planFloor??level(target),h=f*3.6
  heading(c,'Осада    /    '+m.title,'План здания',g.choosing?'Выберите цель на плане':'Текущая позиция    /    '+floors[level(a)+1])
  ui.button('5   '+(g.widePlan?'Приблизить':'Весь участок'),715,60,249,44,()=>{g.widePlan=!g.widePlan})
  ui.button('M   '+(g.choosing?'К комплекту':'В игру'),975,60,251,44,()=>{g.plans=false},true)
  const x=54,y=132,w=867,d=551,ox=x+w/2,oz=y+d/2
  const scale=g.widePlan?Math.min(w/(m.width+2),d/(m.depth+1)):m.minY===0?Math.min(w/52,d/39):f===-1?Math.min(w/55,d/34):Math.min(w/78,d/67)
  const X=u=>ox+u.x*scale,Z=u=>oz+u.z*scale
  c.save();c.beginPath();c.rect(x,y,w,d);c.clip()
  box(c,x,y,w,d,'#0b212d')
  c.save();c.translate(ox,oz);c.scale(scale,scale)
  for(let i=-60;i<=60;i+=3){box(c,i,-60,.06,120,'#84a4ba26');box(c,-60,i,120,.06,'#84a4ba26')}
  function block(r,col,min=.05){const w=Math.max(min,r.w),d=Math.max(min,r.d);box(c,r.x-w/2,r.z-d/2,w,d,col)}
  for(const [x,z,w,d] of f===-1?[[0,0,48,21.6]]:m.footprints?.[f]??m.footprint)box(c,x-w/2,z-d/2,w,d,'#1c3a49')
  for(const r of m.rooms)if(level(r)===f)block(r,r.name===m.site.name?'#75522a':r.openAir?'#44616a':'#264857')
  for(const r of m.openings||[])if(Math.abs(r.y-h)<.04)block(r,'#091723')
  for(const b of m.blocks){
    if(b.h<h+.06||b.low>h+1.22||b.kind==='floor'||b.kind==='step'||b.panel?.axis==='y')continue
    const wall=b.kind==='wall'||b.panel
    block(b,b.panel?b.panel.reinforced?'#869dff':'#ee9450':wall?'#b9d2d6':'#486671',wall?.29:.15)
  }
  for(const b of m.stairs)if(Math.abs(h-b.y)<.1||Math.abs(h-b.high)<.1){
    block(b,'#365868')
    for(let j=-3;j<=3;j+=.6)box(c,b.x-1.23,b.z+j,2.46,.2,'#91afba')
  }
  for(const p of m.panels)if(p.axis==='y'&&p.kind==='hatch'&&Math.abs(p.h-h)<.25)block(p,'#feba6599')
  c.restore()
  if(f>=0)for(const p of m.ropes)dot(c,X(p),Z(p),3.5,teal)
  const pins=m.sites.map((s,i)=>({s,i})).filter(({s})=>level(s)===f)
  for(const r of m.rooms)if(level(r)===f&&r.w>4&&r.d>3){
    const pin=g.choosing?pins.some(({s})=>s.name===r.name):target.name===r.name
    tx(c,r.name,X(r),Z(r)+(pin?10:0),12,ice,'Cond','center',Math.max(28,(r.w-.8)*scale))
  }
  if(g.widePlan&&f===0)for(const [i,r] of m.spawnZones.entries()){
    const [sx,sz]=r.spawn[0]
    tx(c,r.name,ox+sx*scale,oz+(sz-1.7)*scale,13,g.spawnZone===i?gold:dim,'Base','center')
  }
  for(const u of g.actors){
    const ally=u.team===g.player.team
    if(!u.alive||(!ally&&(!u.lastSpot||u.markedUntil<=g.elapsed)))continue
    const who=ally?u:u.lastSpot
    if(level(who)===f)dot(c,X(who),Z(who),3.5,ally?teal:orange)
  }
  for(const u of g.recon)if(u.alive&&u.team===g.player.team&&level(u)===f)box(c,X(u)-2.5,Z(u)-2.5,5,5,'#71e89b')
  if(level(a)===f){
    c.save();c.translate(X(a),Z(a));c.rotate(-a.yaw)
    c.beginPath();c.moveTo(0,-10);c.lineTo(6,6);c.lineTo(0,3);c.lineTo(-6,6);c.closePath();c.fillStyle=ice;c.fill();c.restore()
  }
  if(g.choosing){
    for(const {s,i} of pins){
      const px=X(s),py=Z(s)-13
      const active=i===g.currentSite
      dot(c,px,py,12,active?gold:ice)
      tx(c,pad(i+1),px,py,13,ink,'Mono','center')
      ui.hit(px-13,py-13,26,26,()=>g.switchSite(i))
    }
  }else if(level(target)===f){
    dot(c,X(target),Z(target)-11,11,g.bomb?orange:gold)
    tx(c,'А',X(target),Z(target)-11,15,ink,'Base','center')
  }
  c.restore()
  const x0=941
  for(const [i,name] of floors.entries())if(i||m.minY!==0)ui.button(i+'     '+name,x0,y+43*i,285,38,()=>{g.planFloor=i-1},i===f+1)
  title(c,'Цель А    /    '+floors[level(target)+1],x0,384,gold)
  tx(c,m.site.name,x0,416,24,ice,'Cond')
  const legends=[['#ee9450','Разрушаемая стена'],['#869dff','Стальное усиление'],[teal,'Союзники и тросы'],['#71e89b','Средства разведки'],[orange,'Метка противника']]
  for(const [i,[col,str]] of legends.entries()){
    box(c,x0,461+31*i,11,11,col)
    tx(c,str,x0+25,466+31*i,15,dim)
  }
  wrap(c,g.choosing?'Нажмите на номер комнаты, чтобы сменить цель.':m.minY===0?'Для смены этажа используйте клавиши 1–4.':'Для смены этажа используйте клавиши 0–4.',x0,635,280,15)
}

function shop(ui,g){
  const {c}=ui,a=g.player,buy=g.phase==='buy',dead=g.mode==='dm'&&!a.alive
  const selected=dead?a.nextWeapon:a.weapon
  const caption=buy?'Закупка':dead?'Следующее возрождение':'Оружейная'
  const info=buy?'Остаток   '+a.cash+' кр.       /       '+Math.ceil(g.time)+' с':dead?'Возрождение через   '+Math.max(1,Math.ceil(BALANCE.timers.respawn-a.deadFor))+' с':'Клавиши 1–0 и минус   /   Быстрый выбор'
  heading(c,buy?'Тактика   /   Раунд '+g.round:g.mode==='range'?'Полигон':'Дезматч',caption,info)
  const ids=buy?matchGuns:weapons.map((w,i)=>i),n=Math.ceil(ids.length/2),step=1180/n
  for(const [j,i] of ids.entries()){
    const w=weapons[i]
    const x=54+j%n*step+(j>=n?step*.5:0),y=140+Math.floor(j/n)*175
    const locked=buy&&w.price>a.maxCash
    weapon(ui,i,x,y,step-10,164,selected===i,()=>g.select(i),buy?w.price+' кр.':w.type,locked)
    tx(c,key(ui,i===10?'Minus':'Digit'+(i+1)%10),x+12,y+19,14,locked?dim:gold,'Mono','left',46)
  }
  const w=weapons[selected],stats=[
    ['Корпус',w.body+(w.pellets?' × '+w.pellets:''),w.body/100],
    ['Рука',w.arm+(w.pellets?' × '+w.pellets:''),w.arm/60],
    ['Темп',w.rpm+' / мин',w.rpm/900],
    ['Магазин',w.mag+' патр.',w.mag/100],
    [w.tube?'Один патрон':'Перезарядка',w.reload+' с',w.reload/6]
  ]
  for(const [i,[name,value,k]] of stats.entries()){
    const x=54+i*236
    title(c,name,x,528,dim)
    tx(c,value,x,563,25,ice,'Cond')
    meter(c,x,593,202,k,i===4?gold:teal)
  }
  tx(c,dead?'Выбранное оружие выдаётся при возрождении.':buy?'До конца закупки можно менять оружие без потери средств.':'Выберите оружие мышью или клавишей с цифрой.',54,655,16,dim)
  ui.button('Готово',950,625,274,58,()=>{ui.gear=false},true)
}

function inventory(ui,g){
  const {c}=ui,a=g.player,b=a.bag,l=g.loot,used=load(b),max=capacity(b)
  let state=bags.get(g)
  if(!state){state={page:0};bags.set(g,state)}
  const note=value=>{state.note=value;state.until=g.elapsed+2}
  const drop=(what,count)=>note(l.discard(a,what,count)?'Предмет выложен':what==='pack'?'Освободите рюкзак до 45 ед.':'Сейчас недоступно')
  const transfer=(p,i,amount)=>{
    if(!l.near(a).includes(p)||!p.items.includes(i))return note('Предмет уже забрали')
    if(i.kind==='weapon'&&(amount||b.slots.includes(i.gun))){
      const n=l.strip(a,p,i)
      note(n?'Патроны    +'+n:i.loaded?'Рюкзак заполнен':'Магазин пуст')
      return
    }
    const before=i.qty
    note(l.take(a,p,i,amount)?'Взято    /    '+label({...i,qty:before-i.qty}):i.qty?'Рюкзак заполнен':'Предмет недоступен')
  }
  const near=l.near(a).flatMap(p=>p.items.map(i=>({p,i})))
  const n=7,pages=Math.max(1,Math.ceil(near.length/n))
  state.page=Math.min(state.page,pages-1)
  heading(c,'Королевская битва','Инвентарь','В живых    '+g.aliveCount+'      ·      Устранения    '+a.kills)
  ui.button(key(ui,'Tab')+'    В игру',1007,61,219,42,()=>{ui.bag=false},true)
  tx(c,Math.ceil(a.hp)+' HP',662,82,21,a.hp<=35?orange:teal,'Cond')
  tx(c,'Вес    '+Math.ceil(used)+' / '+max,958,83,16,ice,'Base','right')
  meter(c,751,99,207,used/max)
  title(c,'Рядом    /    '+near.length,54,148)
  title(c,'Экипировка',454,148)
  title(c,'Запасы',854,148)
  if(!near.length){
    box(c,54,174,370,111)
    tx(c,a.flight?'В воздухе':a.vehicle?'В транспорте':'Поблизости нет предметов',71,202,19,ice,'Cond')
    wrap(c,a.flight?'Рюкзак доступен после приземления.':a.vehicle?'Выйдите из машины для сбора предметов.':'Подойдите к припасам или ящику с трофеями.',71,233,329,14)
  }
  for(const [j,{p,i}] of near.slice(n*state.page,n*(state.page+1)).entries()){
    const y=174+55*j,allowed=canUse(a,i),gun=i.kind==='weapon'
    const side=gun||i.qty>1
    ui.button(label(i),54,y,side?246:370,48,()=>transfer(p,i),false,allowed?gun?'' : 'Взять':gun&&i.loaded?'Патроны':'')
    if(side)ui.button(gun?'Разрядить':'Половина',306,y,118,48,()=>transfer(p,i,gun?1:Math.ceil(i.qty/2)))
  }
  if(pages>1){
    ui.button('Назад',54,564,113,40,()=>{state.page=(state.page+pages-1)%pages})
    tx(c,(state.page+1)+' / '+pages,239,584,15,dim,'Mono','center')
    ui.button('Далее',310,564,114,40,()=>{state.page=(state.page+1)%pages})
  }
  for(let i=0;i<3;i++){
    const id=b.slots[i],y=174+84*i,weapon=weapons[id],active=id===a.weapon
    box(c,454,y,370,77,active?'#164451':slate)
    if(weapon){
      const reserve=b.ammo[weapon.caliber]||0
      const mag=active?a.ammo:a.mags[id].ammo
      tx(c,i+1,467,y+22,14,active?teal:dim,'Mono')
      gun(ui,id,468,y+6,115,65)
      tx(c,weapon.name,583,y+23,19,active?teal:ice,'Cond','left',126)
      tx(c,(calibers[weapon.caliber]||'')+'    '+mag+' / '+reserve,583,y+53,13,dim,'Base','left',132)
      ui.hit(454,y,265,77,()=>{if(!g.select(id))note('Сейчас недоступно')})
      if(id)ui.button('Выложить',728,y+19,91,39,()=>drop('gun'+id))
    }else tx(c,(i+1)+'     Свободно',471,y+38,16,dim)
  }
  for(const [j,what] of ['helmet','vest','pack'].entries()){
    const y=432+j*57,tier=b[what],hp=b[what+'HP']
    box(c,454,y,370,51,slate)
    tx(c,gearNames[what]+'    '+(tier?'Ур. '+tier:'—'),469,y+25,16,tier?ice:dim)
    if(tier){
      if(what!=='pack')meter(c,631,y+25,75,hp/armorHP[tier])
      ui.button('Выложить',728,y+6,91,39,()=>drop(what))
    }
  }
  const items=Object.keys(b.ammo).filter(cal=>b.ammo[cal])
  if(b.med)items.unshift('med')
  if(!items.length)tx(c,'Нет боеприпасов и аптечек',854,198,15,dim)
  for(const [j,what] of items.entries()){
    const y=174+j*48,med=what==='med',n=med?b.med:b.ammo[what]
    const color=med||b.slots.some(id=>weapons[id].caliber===what)?ice:dim
    box(c,854,y,372,43,slate)
    tx(c,med?'Аптечка':calibers[what],867,y+21,15,color)
    tx(c,'× '+n,1036,y+21,15,color,'Mono','right')
    if(n>1)ui.button('½',1045,y+4,50,35,()=>drop(what,Math.ceil(n/2)))
    ui.button('Выложить',1100,y+4,122,35,()=>drop(what,n))
  }
  ui.button('Собрать всё',54,624,183,48,()=>note(l.collect(a)?'Припасы собраны':'Нет подходящих предметов'))
  ui.button('Лечение',244,624,180,48,()=>{if(l.heal(a))ui.bag=false;else note('Лечение недоступно')})
  ui.button('Обменять слоты   2 / 3',454,624,370,48,()=>note(l.swap()?'Слоты поменяны':'Нужны два основных оружия'))
  if(state.until>g.elapsed)tx(c,state.note,854,647,15,gold,'Base','left',367)
  else wrap(c,'Нажмите на предмет, чтобы взять его. Кнопка ½ выкладывает половину запаса.',854,637,365,14)
}

// One texture is shared by the tactical map and its small moving crop.
// Draw relief from the actual heightfield, including the coastal shallows.
export function islandLayer(c,m){
  if(maps.has(m))return maps.get(m)
  const n=704,scale=n/2304,chart=new c.canvas.constructor(n,n),ctx=chart.getContext('2d')
  const data=ctx.createImageData(n,n),a=data.data
  for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k+=4){
    const x=(i-n/2)/scale,z=(j-n/2)/scale,y=m.ground(x,z)
    if(y<0){
      const depth=Math.max(0,1+y*.07)
      a[k]=17+depth*22;a[k+1]=48+depth*46;a[k+2]=61+depth*45
    }else{
      const bright=(m.ground(x-7,z-4)-y)*4+y*.37+(y<1.8?46:0)
      a[k]=70+bright;a[k+1]=93+bright;a[k+2]=73+bright
    }
    a[k+3]=255
  }
  ctx.putImageData(data,0,0)
  ctx.scale(scale,scale);ctx.translate(1152,1152)
  for(const p of m.aprons||[])box(ctx,p.x-p.w/2,p.z-p.d/2,p.w,p.d,'#5e6863')
  for(const road of m.roads){
    ctx.beginPath()
    for(const [x,z] of road)ctx.lineTo(x,z)
    ctx.lineWidth=7;ctx.strokeStyle='#ddd6b9';ctx.stroke()
  }
  for(const b of m.buildings)box(ctx,b.x-b.w/2,b.z-b.d/2,b.w,b.d,'#c3bbac')
  for(const b of m.landmarks||[])if(b.kind==='bridge')box(ctx,b.x-b.w/2,b.z-b.d/2,b.w,b.d,'#e1bd88')
  for(let x=-1152;x<=1152;x+=192){box(ctx,x,-1152,1,2304,'#ffffff4c');box(ctx,-1152,x,2304,1,'#ffffff4c')}
  maps.set(m,chart)
  return chart
}
function atlas(ui,g){
  const {c}=ui,a=g.player,m=g.map,z=g.zone
  const pin=g.waypoint,zoom=g.atlasZoom||1
  const span=2304/zoom,size=631,scale=size/span,origin=1152-span/2
  const cx=Math.max(-origin,Math.min(origin,pin?.x??a.x)),cz=Math.max(-origin,Math.min(origin,pin?.z??a.z))
  const x=538,y=44,X=u=>x+size/2+scale*(u.x-cx),Z=u=>y+size/2+scale*(u.z-cz)
  heading(c,'Королевская битва','Карта острова')
  c.save();c.beginPath();c.rect(x,y,size,size);c.clip()
  c.drawImage(islandLayer(c,m),X({x:-1152}),Z({z:-1152}),size*zoom,size*zoom)
  ring(c,X(z),Z(z),z.r*scale,teal)
  ring(c,X({x:z.nextX}),Z({z:z.nextZ}),z.nextR*scale,ice)
  c.lineJoin='round'
  for(const t of m.towns){
    const name=t.name.toUpperCase(),px=X(t),py=Z(t)-(zoom===1?10:t.r*scale)
    c.textAlign='center';c.font=(zoom===1?'13':'17')+'px Cond';c.lineWidth=3;c.strokeStyle='#0b1c1ae5';c.strokeText(name,px,py)
    c.fillStyle=t.biome==='military'?gold:ice;c.fillText(name,px,py)
  }
  if(a.flight==='plane')box(c,X(g.plane)-1,y,2,size,'#ffffff64')
  if(pin){
    c.setLineDash([6,6]);c.beginPath();c.moveTo(X(a),Z(a));c.lineTo(X(pin),Z(pin));c.strokeStyle=gold;c.lineWidth=2;c.stroke();c.setLineDash([])
    dot(c,X(pin),Z(pin),8,gold)
  }
  c.translate(X(a),Z(a));c.rotate(-a.yaw)
  c.beginPath();c.moveTo(0,-13);c.lineTo(8,10);c.lineTo(0,5);c.lineTo(-8,10);c.closePath();c.fillStyle=teal;c.strokeStyle=ink;c.lineWidth=2;c.stroke();c.fill()
  c.restore()
  ui.hit(x,y,size,size,(mx,my)=>{g.waypoint={x:cx+(mx-x-size/2)/scale,z:cz+(my-y-size/2)/scale}})
  title(c,'Круг   '+z.phase+' / 7',54,157)
  tx(c,(z.shrinking?'Сжатие':'До сжатия')+'     '+Math.ceil(z.time)+' с',54,196,25,ice,'Cond')
  const dist=u=>Math.round(Math.hypot(a.x-u.x,a.z-u.z))
  const to=Math.max(0,Math.round(Math.hypot(a.x-z.nextX,a.z-z.nextZ)-z.nextR))
  tx(c,to?'До нового круга    '+to+' м':'Внутри нового круга',54,236,16,dim)
  title(c,'Отметка',54,306,gold)
  const town=pin&&m.towns.find(t=>Math.hypot(t.x-pin.x,t.z-pin.z)<t.r+24)
  tx(c,pin?(town?.name||'Точка маршрута')+'    /    '+dist(pin)+' м':'Нажмите на карту',54,348,23,ice,'Cond')
  if(town){
    const tips={city:'Автоматы и P90',industrial:'Автоматы и дробовики',military:'Винтовки, ПКМ и РПГ-7',village:'Дробовики и P90',farm:'Дробовики и револьверы'}
    tx(c,tips[town.biome]||'',54,389,15,dim)
  }
  if(pin)ui.button('Снять отметку',54,421,392,41,()=>{g.waypoint=null})
  for(const [i,n] of [1,2,4].entries())ui.button(n+'×',54+i*133,497,126,44,()=>{g.atlasZoom=n},zoom===n)
  ui.button(key(ui,'KeyM')+'    В игру',54,617,392,58,()=>{ui.atlas=false},true)
}

export function gear(ui,g){
  const c=ui.c
  c.save();c.textBaseline='middle'
  if(g.plans)plan(ui,g)
  else if(g.choosing)deployment(ui,g)
  else if(ui.atlas)atlas(ui,g)
  else if(ui.bag)inventory(ui,g)
  else if(ui.gear)shop(ui,g)
  c.restore()
}
