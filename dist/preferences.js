import {bindingPanel} from './keybinds-ui.js'
// Persist -1 rather than Infinity, which JSON.stringify would silently turn into null.
const lifetime=[0,5,10,20,30,45,60,90,120,180,300,600,-1]
const labels={low:'Редкая',normal:'Средняя',high:'Густая',full:'Вторая камера',fast:'Увеличение кадра',auto:'Авто'}
const seconds=x=>x<0?'∞  Без таймера':x===0?'Отключить':x>=120?x/60+' мин':x+' с'
const percent=x=>Math.round(x*100)+'%'
const duration=(key,label,initial)=>({key,label,initial,values:lifetime,format:seconds})
export const groups={
  video:[
    {key:'distance',label:'Дальность прорисовки острова',values:[200,400,800,1500,3200],initial:800,light:400,format:x=>x===3200?'3,2 км · весь остров':x+' м'},
    {key:'siegeDistance',label:'Дальность прорисовки осады',values:[45,70,100,150,220],initial:150,light:70,format:x=>x+' м'},
    {key:'vegetation',label:'Растительность',values:['low','normal','high'],initial:'normal',light:'low'},
    {key:'resolution',label:'Масштаб рендера',values:[.5,.67,.75,.85,1,1.15,1.25],format:percent,initial:1},
    {key:'adaptive',label:'Автоподстройка разрешения',initial:true},
    {key:'fov',label:'Угол обзора по вертикали',initial:67,values:[55,60,65,67,70,75,80,85,90],format:x=>x+'°'},
    {key:'scope',label:'Оптика',initial:'auto',values:['auto','full','fast'],high:true},
    {key:'ao',label:'Контактные тени · SSAO',initial:true,high:true},
    {key:'bounce',label:'Отражённый свет · SSIL',initial:true,high:true},
    {key:'exposure',label:'Адаптация к освещению',initial:true,high:true},
    {key:'floorReflections',label:'Отражения в осаде · SSR',initial:true,high:true},
    {key:'antialias',label:'Сглаживание · FXAA',initial:true,high:true},
    {key:'volume',label:'Объёмный свет',initial:true,high:true},
    {key:'bloom',label:'Ореолы ярких источников',initial:true,high:true}
  ],
  effects:[
    {key:'siegeRagdoll',label:'Физика тел в осаде',initial:true},
    duration('corpseLife','Тела',45),
    duration('fragmentLife','Фрагменты и гильзы',20),
    duration('markLife','Следы попаданий и пятна',90),
    {key:'particleLife',label:'Дым, пыль и взвесь',values:['auto',0,1,2,5,10,20,30,60,120,300,-1],initial:'auto',
      format:x=>x==='auto'?'Естественное время':seconds(x)},
    {key:'density',label:'Плотность частиц',values:[.5,1,1.5],initial:1,format:percent,light:.5}
  ],
  basic:[
    ...[['aimMode','Прицеливание'],['leanMode','Наклоны в осаде']].map(([key,label])=>
      ({key,label,initial:'hold',values:['hold','toggle'],format:x=>x==='hold'?'Удерживать':'По нажатию'})),
    {key:'showHints',label:'Подсказки в игре',initial:true},
    {key:'cameraMotion',label:'Покачивание при беге',initial:1,values:[0,.5,1,1.5],format:percent},
    {key:'fps',label:'Показывать FPS',initial:false}
  ]
}
const all=Object.values(groups).flat()
const initial=(row,quality)=>quality?row.initial:row.light??row.initial
const valid=(r,v)=>r.values?r.values.includes(v):typeof v==='boolean'
export function loadGraphics(saved,quality){
  const next={}
  for(const row of all)next[row.key]=valid(row,saved?.[row.key])?saved[row.key]:initial(row,quality)
  return next
}
export function graphics(opts){
  const g=loadGraphics(opts.graphics,opts.quality)
  for(const key of ['corpseLife','markLife','fragmentLife','particleLife']){
    if(g[key]===-1)g[key]=Infinity
    if(g[key]==='auto')g[key]=null
  }
  return g
}
export function preferences(opts,save){
  const $=id=>document.getElementById(id)
  opts.graphics=loadGraphics(opts.graphics,opts.quality)
  const fields=[]
  function render(){
    for(const {row,el} of fields){
      const on=opts.quality||!row.high
      el.disabled=!on
      const value=opts.graphics[row.key]
      if(row.values)el.value=on?String(value):'fast'
      else el.checked=on&&value
      el.closest('.pref').classList.toggle('inactive',!on)
    }
    $('qualityNote').textContent=opts.quality?'Динамические тени и постобработка включены.':'В лёгком режиме отключены динамические тени и постобработка.'
  }
  for(const [id,rows] of Object.entries(groups)){
    const root=$(id+'Fields')
    for(const row of rows){
      const block=document.createElement('div')
      block.className='pref'
      const name=document.createElement('label');name.htmlFor=({scope:'scopeQuality',volume:'volumeLight'})[row.key]||row.key;name.textContent=row.label
      const field=document.createElement(row.values?'select':'input')
      field.id=name.htmlFor
      if(row.values){
        for(const value of row.values){
          const option=document.createElement('option')
          option.value=value;option.textContent=row.format?row.format(value):labels[value]
          field.append(option)
        }
      }else{field.type='checkbox';field.setAttribute('role','switch')}
      block.append(name,field);root.append(block)
      fields.push({row,el:field})
      field.onchange=()=>{
        opts.graphics[row.key]=row.values?row.values.find(x=>String(x)===field.value):field.checked
        save()
      }
    }
  }
  const keys=bindingPanel($('settings-keys'),opts,save)
  function tab(name){
    keys.cancel()
    document.querySelectorAll('#options [data-tab]').forEach(b=>{
      const on=b.dataset.tab===name
      b.setAttribute('aria-selected',String(on))
      $('settings-'+b.dataset.tab).hidden=!on
    })
    $('settingsScroll').scrollTop=0
    $('settingsScroll').dataset.current=name
  }
  document.querySelectorAll('#options [data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab))
  $('resetPanel').onclick=()=>{
    const current=$('settingsScroll').dataset.current
    if(current==='keys')return keys.reset()
    for(const row of groups[current])opts.graphics[row.key]=initial(row,opts.quality)
    if(current==='basic'){opts.sensitivity=90;opts.level=62;opts.difficulty=3;opts.touch='auto'}
    if(current==='effects')opts.gore=true
    save()
  }
  tab('basic')
  return {render,tab}
}
