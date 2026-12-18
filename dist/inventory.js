import {weapons} from './balance.js'
import {armorHP,calibers,canUse,capacity,gear,label,load,mass,resistance} from './loot.js'

const $=id=>document.getElementById(id)
const iconPaths={
  pack:'M9 7V5q0-2 2-2h6q2 0 2 2v2 M6 12q0-6 8-6t8 6v11q0 2-2 2H8q-2 0-2-2Z M6 13H3v8h3m16-8h3v8h-3 M10 14h8v7h-8zM12 10h4',
  vest:'M6 3h4q4 7 8 0h4l1 5-3 4 3 3v9H5v-9l3-3-3-4Z M10 11h8v6h-8z M6 21h16m-12-2v4m8-4v4',
  helmet:'M3 16q0-13 12-13 10 1 10 13l-8 1-3 6H7l-1-5H3z M9 10l-1 4h11 M17 17l5 6',
  ammo:'M3 22V11l2-6 2 6v11zm9 0V8l2-6 2 6v14zm9 0V11l2-6 2 6v11z M3 13h4m5-3h4m5 3h4M2 25h24',
  rocket:'M7 20l4-8 10-8 4-1-1 4-8 10-8 4Zm1-1-5 5m1-4-1 4 4-1m6-12 4 4',
  med:'M3 7h22v17H3z M9 7V4h10v3 M12 10h4v3h3v4h-3v3h-4v-3H9v-4h3z',
  weapon:'M3 11h22M8 10V8h7v2M1 18l4-5h12l4 5h-4l-3-4m-4-1-2 5m6-1h-3l2-4',
  swap:'M3 9h21l-5-5M25 19H4l5 5',
  sort:'M4 6h16M4 13h11M4 20h6m11-8v12l-4-4m4 4 4-4',
  all:'M4 4h8v8H4zm12 0h8v8h-8zM4 16h8v8H4zm12 0h8v8h-8z',
  drop:'M14 3v14m-6-6 6 6 6-6M4 17v6h20v-6',
  close:'M6 6l16 16m0-16L6 22'
}
const icon=k=>'<svg viewBox="0 0 28 28" aria-hidden="true"><path d="'+iconPaths[k]+'"/></svg>'
const picture=gun=>'<img src="assets/gun-'+gun+'.png" alt="">'
const txt=(n,d=1)=>String(+n.toFixed(d)).replace('.',',')
const bar=(value,maximum)=>'<i class="invMeter"><i style="width:'+Math.min(100,100*value/maximum)+'%"></i></i>'
const roman=['—','I','II','III']
const level=k=>'Ур. '+roman[k]
const armorInfo=(key,tier,hp)=>key==='pack'?'Объём '+capacity({pack:tier}):hp+' / '+armorHP[tier]+' · Защита '+Math.round(resistance[tier]*100)+'%'
const filters={all:'Все',weapon:'Оружие',ammo:'Патроны',vest:'Экипировка',med:'Аптечки'}
const mounted=(b,cal)=>b.slots.filter(id=>weapons[id].caliber===cal)
const total=(b,key)=>key==='med'?b.med:b.ammo[key]||0
const name=key=>key.startsWith('gun')?weapons[+key.slice(3)].name:gear[key]||calibers[key]
const dose=(key,n)=>txt(n*(mass[key]||8))
const damage=w=>w.body*(w.pellets||1)
const delta=(v,base)=>{
  const d=v-base
  return !d?'':' <b class="'+(d>0?'gain':'loss')+'">'+(d>0?'+':'')+d+'</b>'
}
function compare(w,held){
  return 'Урон в корпус '+(w.pellets?w.pellets+'×':'')+w.body+delta(damage(w),damage(held))+
    ' &nbsp; Темп '+w.rpm+delta(w.rpm,held.rpm)+' / мин &nbsp; Магазин '+w.mag+delta(w.mag,held.mag)
}

function skeleton(){
  return '<div class="invRoot">'+
    '<header><h2>'+icon('pack')+'Рюкзак</h2><span id="invVitals"></span><div id="invWeight"></div>'+
      '<button data-close="1" aria-label="Закрыть рюкзак"><kbd>Tab</kbd>'+icon('close')+'</button></header>'+
    '<div class="bagGrid">'+
      '<div class="invCol"><div class="invHeading"><h3>Рядом <em id="invCount"></em></h3><button data-collect="1"><kbd>E</kbd> Собрать</button></div>'+
        '<div id="invTools"></div><section id="invGround" aria-label="Предметы рядом"></section></div>'+
      '<div class="invCol"><div class="invHeading"><h3>Снаряжение</h3></div>'+
        '<section aria-label="Снаряжение и запасы"><div id="invGear"></div><h3>Запасы</h3><div id="invStock"></div></section></div>'+
      '<div class="invCol"><div class="invHeading"><h3>Оружие</h3><button id="invSwap" data-swap="1">'+icon('swap')+' 2 ↔ 3</button></div>'+
        '<section id="invSlots" aria-label="Слоты оружия"></section></div>'+
    '</div><footer><div id="invHelp"></div><div id="invNotice" role="status"></div></footer></div>'
}

function gearRow(b,key){
  const tier=b[key],hp=b[key+'HP']
  const desc=tier?armorInfo(key,tier,hp):key==='pack'?'Базовый объём 45':'Без защиты'
  const durability=tier&&key!=='pack'?bar(hp,armorHP[tier]):''
  return '<div class="invItem equipment tier'+tier+'">'+icon(key)+
    '<div><strong>'+gear[key]+'</strong> <em>'+roman[tier]+'</em><small>'+desc+'</small>'+durability+'</div>'+
    (tier?dropButton(key):'')+'</div>'
}
const dropButton=(key,split=false)=>'<button class="invDrop" data-'+(split?'split':'drop')+'="'+key+'" aria-label="Выложить · '+name(key)+'">'+icon('drop')+'</button>'

function splitRow(key,n,count){
  return '<div class="invSplit"><div><button data-adjust="-1">−</button><strong>'+count+'</strong><button data-adjust="1">+</button>'+
    '<button data-adjust="half">½</button><button data-adjust="all">Все</button></div>'+
    '<div><button data-adjust="cancel">Отмена</button><button data-drop="'+key+'" data-amount="'+count+'">Выложить '+count+' / '+n+'</button></div></div>'
}
function stockRow(b,key,split,canHeal){
  const n=total(b,key),med=key==='med'
  const match=med?[]:mounted(b,key)
  const color=med?'medic':match.length?'compatible':'unused'
  const desc=med?'+60 HP · 3 с':match.length?match.map(id=>weapons[id].name).join(', '):'Нет оружия'
  const body=med?'<button data-heal="1" '+(canHeal?'':'disabled')+'>Лечить</button>':''
  const selected=split?.key===key
  return '<div class="invItem supply '+color+(selected?' splitting':'')+'">'+icon(key==='rocket'?'rocket':med?'med':'ammo')+
    '<div><strong>'+name(key)+'</strong> <em>×'+n+'</em><small>'+desc+' · '+dose(key,n)+' ед.</small></div>'+
    body+dropButton(key,n>1)+'</div>'+(selected?splitRow(key,n,Math.min(split.qty,n)):'')
}

function gunPanel(a,index){
  const b=a.bag,id=b.slots[index],slot='<kbd>'+(index+1)+'</kbd>'
  if(id===undefined)return '<div class="invGun empty">'+slot+'<span>Свободный слот</span></div>'
  const w=weapons[id],armed=id===a.weapon
  const ammo=armed?a.ammo:a.mags[id].ammo,reserve=b.ammo[w.caliber]||0
  return '<div class="invGun '+(armed?'equipped':'')+'"><button data-slot="'+id+'">'+
    '<span class="invGunTop">'+slot+'<strong>'+w.name+'</strong>'+(armed?'<em>В руках</em>':'')+'</span>'+
    picture(id)+
    '<span class="invGunInfo"><span>'+calibers[w.caliber]+'</span><strong class="'+(ammo?'':'loss')+'">'+ammo+'</strong> / '+reserve+'</span>'+
    '</button>'+(id?dropButton('gun'+id):'')+'</div>'
}

function groundRow(entry,a){
  const {id,i,meters}=entry,k=i.kind,w=weapons[i.gun],b=a.bag,dup=w&&b.slots.includes(i.gun)
  const compat=k==='ammo'&&mounted(b,i.cal).length
  const isBetter=!!i.tier&&canUse(a,i),available=canUse(a,i)||dup&&i.loaded
  const glyph=w?picture(i.gun):icon(i.cal==='rocket'?'rocket':k)
  const title=w?w.name:k==='ammo'?calibers[i.cal]:gear[k]
  const value=i.tier?level(i.tier):i.qty?'×'+i.qty:''
  const text=w?dup?(i.loaded?'Разрядить · '+i.loaded:'Магазин пуст'):calibers[w.caliber]+' · '+i.loaded+' / '+w.mag:
    k==='med'?'+60 HP':k==='ammo'?compat?'Подходят':'Без оружия':
    isBetter?'Улучшение':'Уже есть лучше'
  return '<button class="invItem floorItem tier'+(i.tier||0)+(k==='med'?' medic':'')+(available?'':' blocked')+'" data-take="'+id+'">'+
    '<span class="invThumb">'+glyph+'</span><span><strong>'+title+'</strong> <em>'+value+'</em><small class="'+(compat||isBetter?'gain':'')+'">'+text+'</small></span>'+
    '<small>'+meters+' м</small></button>'
}

function details(a,i){
  if(i.kind==='weapon'){
    const w=weapons[i.gun],held=weapons[a.weapon],b=a.bag,owned=b.slots.includes(i.gun)
    const replacing=!owned&&b.slots.length===3
    const current=weapons[b.slots[Math.max(1,b.slots.indexOf(a.weapon))]]
    const message=owned?'Забрать патроны из магазина':replacing?'Заменить '+current.name:'Взять'
    return '<strong>'+w.name+' · '+message+'</strong>'+(owned?'':' &nbsp; ПКМ · Забрать патроны')+
      '<small>'+compare(w,replacing?current:held)+'</small>'
  }
  if(i.kind==='ammo'||i.kind==='med'){
    const key=i.cal||'med'
    return '<strong>'+label(i)+'</strong> &nbsp; Занимает '+dose(key,i.qty)+' ед.'+
      '<small>ЛКМ · Взять сколько поместится'+(i.qty>1?' &nbsp; ПКМ · Взять половину':'')+'</small>'
  }
  const k=i.kind,b=a.bag
  return '<strong>'+label(i)+'</strong> &nbsp; '+armorInfo(k,i.tier,i.hp)+
    '<small>Сейчас '+(b[k]?level(b[k])+' · '+armorInfo(k,b[k],b[k+'HP']):'свободно')+'</small>'
}

export class Inventory {
  constructor(owner){
    this.owner=owner
    this.g=owner.g
    this.entries=new Map()
    this.reset()
  }
  reset(){
    this.filter='all';this.priority=false;this.split=null;this.hover=null
    this.notice='';this.noticeTo=0;this.refresh=true;this.focusSplit=false
  }
  note(s){
    this.notice=s
    this.noticeTo=this.g.elapsed+1.8
    this.refresh=true
  }
  inspect(btn){
    this.hover=btn?.dataset||null
    this.help()
  }
  help(){
    if(!$('invHelp'))return
    const a=this.g.player,d=this.hover||{},i=this.entries.get(d.take)?.i
    let text
    if(i)text=details(a,i)
    else if(d.slot!=null){
      const w=weapons[d.slot]
      text='<strong>'+w.name+' · '+w.type+'</strong> &nbsp; '+(a.weapon===+d.slot?'В руках':'ЛКМ · Взять в руки')+(+d.slot?' &nbsp; ПКМ · Выложить':'')+'<small>'+compare(w,weapons[a.weapon])+'</small>'
    }else if(d.drop||d.split){
      const key=d.drop||d.split
      text='<strong>'+name(key)+'</strong><small>'+(key==='pack'?'Без рюкзака доступно 45 ед. объёма':d.split?'ЛКМ · Разделить пачку &nbsp; ПКМ · Выложить всё':'Выложить на землю')+'</small>'
    }else if(d.filter)text='Показать · '+filters[d.filter]
    else if(d.collect)text='Собрать улучшения, подходящие патроны и оружие в свободные слоты'
    else if(d.swap)text='Поменять местами оружие во втором и третьем слотах'
    else if(d.sort)text='Сортировка · '+(this.priority?'Сначала полезное':'Сначала ближайшее')
    else text='<strong>ЛКМ</strong> · Взять или выбрать &nbsp; <strong>ПКМ</strong> · Половина или разрядка<small>1–3 · Слоты &nbsp; H · Лечение &nbsp; Нажмите '+icon('drop')+', чтобы выложить предмет</small>'
    const node=$('invHelp')
    if(node._last!==text){node.innerHTML=text;node._last=text}
  }
  take(id,secondary=false){
    const entry=this.entries.get(id),{g}=this,a=g.player,l=g.loot
    if(!entry||!l.near(a).includes(entry.p)||!entry.p.items.includes(entry.i)){this.note('Предмет уже забрали');return}
    const {p,i}=entry,k=i.kind
    if(k==='weapon'&&(secondary||a.bag.slots.includes(i.gun))){
      const n=l.strip(a,p,i)
      this.note(n?'Взято патронов · '+n:i.loaded?'Рюкзак заполнен':'Магазин пуст')
      return
    }
    const qty=i.qty,caption=qty?name(i.cal||'med'):label(i)
    if(l.take(a,p,i,secondary&&qty?Math.ceil(qty/2):Infinity)){
      this.note('Взято · '+caption+(qty?' ×'+(qty-i.qty):''))
    }else this.note(qty?'Рюкзак заполнен':k==='weapon'?'Недоступно при травме рук':'Уже есть такое или лучше')
  }
  drop(key,count){
    const {g}=this,a=g.player
    const qty=count??total(a.bag,key)
    if(g.loot.discard(a,key,qty||undefined)){
      this.split=null
      this.note('Выложено · '+name(key)+(qty?' ×'+qty:''))
    }else this.note(a.healing?'Идёт лечение':key==='pack'?'Освободите рюкзак до 45 ед.':'Сейчас недоступно')
  }
  secondary(btn){
    if(!btn)return
    const d=btn.dataset
    if(d.take)this.take(d.take,true)
    else if(d.split||d.drop)this.drop(d.split||d.drop)
    else if(+d.slot)this.drop('gun'+d.slot)
  }
  shortcut(key){
    if(key==='KeyE')this.collect()
    else if(key==='KeyH')this.heal()
    else if(key==='KeyQ')this.swap()
    else if(/^Digit[1-3]$/.test(key)){
      const gun=this.g.player.bag.slots[+key.at(-1)-1]
      if(gun===undefined)this.note('Свободный слот')
      else this.select(gun)
    }
  }
  select(gun){
    if(this.g.select(gun))this.note('В руках · '+weapons[gun].name)
    else this.note('Сейчас недоступно')
  }
  collect(){
    const amount=this.g.loot.collect()
    this.note(amount?'Собрано · '+amount:'Нет подходящих предметов')
  }
  heal(){
    if(this.g.loot.heal())this.owner.close()
    else this.note('Лечение недоступно')
  }
  swap(){
    if(this.g.loot.swap())this.note('Слоты 2 и 3 обменены')
    else this.note('Займите оба основных слота')
  }
  press(btn){
    const d=btn.dataset
    if(d.take)this.take(d.take)
    else if(d.drop)this.drop(d.drop,+d.amount||undefined)
    else if(d.slot!=null)this.select(+d.slot)
    else if(d.heal)this.heal()
    else if(d.swap)this.swap()
    else if(d.collect)this.collect()
    else if(d.filter||d.sort){
      if(d.filter)this.filter=d.filter
      else this.priority=!this.priority
      $('invGround').scrollTop=0
    }else if(d.split){
      const n=total(this.g.player.bag,d.split)
      this.split=this.split?.key===d.split?null:{key:d.split,qty:Math.ceil(n/2)}
      this.focusSplit=!!this.split
    }else if(d.adjust&&this.split){
      const x=this.split,n=total(this.g.player.bag,x.key)
      if(d.adjust==='cancel')this.split=null
      else x.qty=d.adjust==='half'?Math.ceil(n/2):d.adjust==='all'?n:Math.max(1,Math.min(n,x.qty+Number(d.adjust)))
    }else if(d.close)this.owner.close()
    else return false
    this.refresh=true
    return true
  }
  render(near,html){
    const {g}=this,a=g.player,b=a.bag,cap=capacity(b),weight=load(b)
    if(this.refresh||this.next<=g.elapsed||!$('invHelp')){
      this.next=g.elapsed+.12
      this.refresh=false
      html('satchel',skeleton())
      html('invWeight','<div>Загрузка <strong>'+txt(weight,2)+' / '+cap+'</strong></div>'+bar(weight,cap))
      html('invVitals','<span class="'+(a.hp>35?'':'loss')+'">'+a.hp+' HP</span>'+bar(a.hp,100))
      html('invTools',Object.entries(filters).map(([key,title])=>'<button data-filter="'+key+'" aria-pressed="'+(this.filter===key)+'" aria-label="'+title+'">'+(key==='all'?'Все':icon(key))+'</button>').join('')+
        '<button aria-label="Сортировка" aria-pressed="'+this.priority+'" data-sort="1">'+icon('sort')+'</button>')
      this.entries.clear()
      const rows=[]
      for(const p of near){
        const meters=txt(Math.hypot(p.x-a.x,p.z-a.z))
        p.items.forEach((i,k)=>{
          const group=i.tier?'vest':i.kind
          if(this.filter!=='all'&&this.filter!==group)return
          const score=!canUse(a,i)?0:i.kind==='ammo'?(mounted(b,i.cal).length?4:1):i.tier?5:i.kind==='med'?3:2
          const e={id:p.id+'-'+k,i,p,score,meters}
          rows.push(e)
          this.entries.set(e.id,e)
        })
      }
      if(this.priority)rows.sort((s,t)=>t.score-s.score)
      html('invCount',String(rows.length))
      const empty=this.filter!=='all'?'Нет предметов этой категории':a.flight?'Дождитесь приземления':a.vehicle?'Выйдите из машины':'Рядом нет предметов'
      html('invGround',rows.length?rows.map(e=>groundRow(e,a)).join(''):'<div class="invEmpty">'+icon('pack')+'<strong>'+empty+'</strong><small>'+(this.filter!=='all'?'Выберите другой фильтр':'Подбор в радиусе 3 м')+'</small></div>')
      html('invGear',['helmet','vest','pack'].map(k=>gearRow(b,k)).join(''))
      const keys=Object.keys(b.ammo).filter(k=>b.ammo[k])
      keys.sort((x,y)=>Number(!!mounted(b,y).length)-Number(!!mounted(b,x).length))
      if(b.med)keys.unshift('med')
      if(this.split&&!keys.includes(this.split.key))this.split=null
      html('invStock',keys.map(k=>stockRow(b,k,this.split,a.hp<100&&!a.healing&&!a.reload&&!a.flight&&!a.vehicle)).join('')||'<div class="invEmpty">Нет патронов и аптечек</div>')
      if(this.focusSplit){
        $('invStock').querySelector('.invSplit')?.scrollIntoView?.({block:'nearest'})
        this.focusSplit=false
      }
      $('invSwap').disabled=b.slots.length<3
      html('invSlots',[0,1,2].map(n=>gunPanel(a,n)).join(''))
      this.help()
    }
    html('invNotice',this.noticeTo>g.elapsed?this.notice:'Бой продолжается')
  }
}
