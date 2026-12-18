// Physical controls are preferences only. Network commands and the simulation
// always receive their original logical codes, independent of keyboard layout.
const movement=[
  ['KeyW','Вперёд'],['KeyS','Назад'],['KeyA','Влево'],['KeyD','Вправо']
]
const weapons=[['Mouse0','Огонь'],['Mouse2','Прицеливание'],['KeyR','Перезарядка']]
const profiles={
  siege:[
    ...movement,['AltLeft','Тихий шаг','ShiftLeft'],['KeyC','Присесть'],['KeyZ','Лечь'],
    ['KeyQ','Наклон влево'],['KeyE','Наклон вправо'],['Space','Трос / прыжок дрона'],['KeyX','Отстегнуться'],
    ...weapons,['Digit1','Основное оружие'],['Digit2','Запасное оружие'],
    ['KeyF','Установка / обезвреживание'],['KeyG','Гаджет'],['KeyB','Пролом / укрепление'],['KeyV','Баррикада'],
    ['Digit5','Дрон / камеры'],['ArrowLeft','Предыдущая камера'],['ArrowRight','Следующая камера'],
    ['KeyM','План здания'],['KeyN','Пропустить подготовку'],['Tab','Результаты']
  ],
  other:[
    ...movement,['ShiftLeft','Бег'],['AltLeft','Тихий шаг'],['Space','Прыжок / паркур'],
    ...weapons,['KeyQ','Сменить оружие'],['KeyC','Проверка магазина'],['KeyF','Осмотр оружия'],
    ['KeyE','Взаимодействие'],['Tab','Результаты / рюкзак'],['KeyM','Карта'],['KeyI','Рюкзак'],['KeyH','Аптечка'],
    ['KeyT','Сброс мишеней'],
    ...Array.from({length:10},(_,i)=>['Digit'+((i+1)%10),'Оружие '+(i+1)]),['Minus','Двустволка «Дуплет»']
  ]
}
const names={
  Mouse0:'ЛКМ',Mouse2:'ПКМ',Mouse1:'СКМ',Mouse3:'Мышь 4',Mouse4:'Мышь 5',
  ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Space:'Пробел',Tab:'Tab',
  ShiftLeft:'Shift',AltLeft:'Alt',ControlLeft:'Ctrl',CapsLock:'Caps',Backquote:'Ё',
  Comma:',',Period:'.',Slash:'/',Semicolon:';',Quote:"'",BracketLeft:'[',BracketRight:']',
  Minus:'-',Equal:'=',Backslash:'\\',Home:'Home',End:'End',PageDown:'PgDn',PageUp:'PgUp',
  Insert:'Ins',Delete:'Del',Backspace:'⌫'
}
const aliases={ShiftRight:'ShiftLeft',AltRight:'AltLeft',ControlRight:'ControlLeft'}
const normalize=k=>Object.hasOwn(aliases,k)?aliases[k]:k
const profile=mode=>mode==='siege'?'siege':'other'
export function keyName(physical){
  const k=normalize(physical)
  return names[k]||String(k??'').replace(/^(Key|Digit)/,'').replace(/^Numpad/,'Num ')
}
export function bindable(physical){
  const k=normalize(physical)
  return typeof k==='string'&&k!=='KeyP'&&(Object.hasOwn(names,k)||/^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(k))
}

const defaults={},cache=new WeakMap()
function layout(opts,mode){
  const id=profile(mode),saved=opts?.bindings?.[id]
  const custom=saved&&typeof saved==='object'
  if(custom&&cache.get(saved)?.id===id)return cache.get(saved)
  if(!custom&&defaults[id])return defaults[id]
  const make=useSaved=>{
    const rows=[],byPhysical=new Map()
    for(const [code,label,fallback=code] of profiles[id]){
      const physical=useSaved&&Object.hasOwn(saved,code)?normalize(saved[code]):fallback
      if(!bindable(physical)||byPhysical.has(physical))return null
      byPhysical.set(physical,code)
      rows.push({code,label,physical})
    }
    // Keep legacy Alt for siege unless the player has changed walk or used Alt.
    if(id==='siege'&&byPhysical.get('ShiftLeft')==='AltLeft'&&!byPhysical.has('AltLeft'))byPhysical.set('AltLeft','AltLeft')
    return {id,rows,byPhysical}
  }
  const value=make(custom)||make(false)
  if(custom)cache.set(saved,value)
  else defaults[id]=value
  return value
}
export function remap(opts,mode,physical){
  const k=normalize(physical)
  return layout(opts,mode).byPhysical.get(k)??(bindable(k)?'':k)
}
export function bindings(opts,mode){
  return layout(opts,mode).rows.map(r=>({...r}))
}
export function bind(opts,mode,code,physical){
  const id=profile(mode),k=normalize(physical)
  const rows=bindings(opts,mode),selected=rows.find(r=>r.code===code)
  if(!selected||!bindable(k))return false
  const previous=rows.find(r=>r.physical===k)
  if(previous)previous.physical=selected.physical
  selected.physical=k
  opts.bindings={...opts.bindings,[id]:Object.fromEntries(rows.map(r=>[r.code,r.physical]))}
  return true
}
export function resetBindings(opts,mode){
  if(opts.bindings)delete opts.bindings[profile(mode)]
}

// Cached by the same immutable preference snapshot as remap(), so HUD hints
// are cheap to read every frame and update immediately after a mid-game edit.
export function keyLabels(opts,mode){
  const map=layout(opts,mode)
  if(map.labels)return map.labels
  const labels=Object.fromEntries(map.rows.map(({code,physical})=>[
    code.replace(/^(?:Key|Digit)/,''),keyName(physical)
  ]))
  const move=[labels.W,labels.A,labels.S,labels.D]
  labels.move=move.join(move.every(k=>k.length===1)?'':' / ')
  labels.slots=Array.from({length:10},(_,i)=>labels[i]===String(i)).every(Boolean)?'1–0 / '+labels.Minus:'Колесо'
  return map.labels=labels
}
