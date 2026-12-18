import {loadImage} from '@napi-rs/canvas'
import path from 'node:path'
import fs from 'node:fs'
import {bindings,keyName,bind,resetBindings} from '../../dist/bindings.js'
import {loadGraphics,groups} from '../../dist/preferences.js'

const ice='#f6f6ee',dim='#b7ced9',line='#a0c1ce44',accent='#ff6534',cyan='#6ceaff',ink='#04151e'
const maps=['Белый перевал','Северная галерея','Маяк']
const dmMaps=['Порт-Азур','Реактор']
const names={siege:'Осада',br:'Королевская битва',match:'Тактика',dm:'Дезматч',range:'Полигон'}
const file=path.join(process.env.LOCALAPPDATA||__dirname,'Breakwater','Native','options.json')
export function preferences(){
  const o={level:62,sensitivity:90,variant:2,dmVariant:1,difficulty:3,gore:true,quality:true}
  try{Object.assign(o,JSON.parse(fs.readFileSync(file,'utf8')))}catch{}
  o.graphics=loadGraphics(o.graphics,o.quality)
  if(![0,1,2].includes(o.variant))o.variant=2
  o.dmVariant=o.dmVariant===0?0:1
  return o
}
const options=[
  {key:'quality',label:'Качество графики',format:b=>b?'Высокое':'Лёгкое'},
  {key:'difficulty',label:'Сложность ботов',values:[1,2,3,4,5],format:v=>v+' / 5'},
  {key:'level',label:'Громкость',max:100},{key:'sensitivity',label:'Чувствительность',min:10,max:200},
  {key:'gore',label:'Кровь и повреждения'}
]
const labels={low:'Редкая',normal:'Средняя',high:'Густая',full:'Вторая камера',fast:'Увеличение кадра',auto:'Авто'}
export async function interfaceLayer(c,opts,events){
  const img=name=>loadImage(path.join(__dirname,'assets',name))
  const art=await Promise.all(['white-pass.webp','gallery14.webp','lighthouse.webp','reactor.webp'].map(img))
  const guns=await Promise.all(Array.from({length:11},(_,i)=>img('gun-'+i+'.png')))
  let mx=0,my=0,actions=[],panel=0,listen=null
  const inside=(x,y,w,h)=>mx>=x&&my>=y&&mx<x+w&&my<y+h
  function point(s){
    mx=s.x*1280/s.width
    my=s.y*720/s.height
  }
  function begin(s){
    point(s)
    actions=[]
    c.clearRect(0,0,1280,720)
    c.textBaseline='middle'
    c.textAlign='left'
  }
  function hit(x,y,w,h,fn){actions.push({x,y,w,h,fn})}
  function click(s){
    point(s)
    const target=actions.findLast(({x,y,w,h})=>inside(x,y,w,h))
    if(target){target.fn(mx,my);return true}
    return false
  }
  function text(str,x,y,size=18,color=ice,font='Base',align='left',max=1280){
    c.font=size+'px '+font
    c.textAlign=align;c.textBaseline='middle';c.fillStyle=color
    c.fillText(String(str),x,y,max)
  }
  function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
  function button(label,x,y,w,h,fn,selected=false,detail=''){
    const hot=inside(x,y,w,h)
    const size=Math.min(22,Math.round(h*.51))
    const fg=selected?ink:ice
    rect(x,y,w,h,selected?hot?'#ff8953':accent:hot?'#294959':'#0b2635ed')
    rect(x,y,w,1,selected?'#ffc698':hot?cyan:line)
    if(hot&&!selected)rect(x,y,3,h,cyan)
    const pad=h<35?9:15
    c.font='14px Cond'
    const t=detail?Math.min(c.measureText(detail).width+12,w*.51):0
    text(label,x+pad,y+h/2-1,size,fg,'Cond','left',Math.max(4,w-pad*2-t))
    if(detail)text(detail,x+w-pad,y+h/2-1,14,selected?ink:dim,'Cond','right',t)
    hit(x,y,w,h,fn)
  }
  function save(){
    try{
      fs.mkdirSync(path.dirname(file),{recursive:true})
      fs.writeFileSync(file,JSON.stringify(opts,null,2))
    }catch(e){console.warn(e.message)}
  }
  function backdrop(dark=false,reactor=false){
    const image=art[reactor?3:opts.variant]
    const scale=Math.max(1280/image.width,720/image.height)
    c.drawImage(image,(1280-image.width*scale)/2,(720-image.height*scale)/2,image.width*scale,image.height*scale)
    const shade=c.createLinearGradient(0,0,950,0)
    shade.addColorStop(0,'#00111de8')
    shade.addColorStop(.46,'#06182199')
    shade.addColorStop(1,'#09182300')
    rect(0,0,1280,720,shade)
    if(dark)rect(0,0,1280,720,'#051824da')
  }
  function bars(x,y){
    c.save();c.translate(x,y);c.transform(1,0,-.34,1,0,0)
    for(let i=0;i<3;i++)rect(i*10,0,6,16,accent)
    c.restore()
  }
  function home(message){
    const preview=opts.dmVariant===1&&inside(79,466,556,47)
    backdrop(false,preview)
    text('BREAKWATER',75,92,90,ice,'Brand','left',540)
    bars(84,152)
    text('ТАКТИЧЕСКИЙ FPS   /   '+(preview?dmMaps[1]:maps[opts.variant]).toUpperCase(),124,159,17,ice,'Cond')
    for(let i=0;i<maps.length;i++){
      const x=79+187*i
      const selected=opts.variant===i
      rect(x,206,184,40,inside(x,206,184,40)?'#295065':'#0b2330de')
      text(maps[i].toUpperCase(),x+92,224,16,selected?ice:dim,'Cond','center')
      rect(x,244,184,2,selected?accent:line)
      hit(x,206,184,40,()=>{opts.variant=i;save()})
    }
    const modes=[['siege','5 НА 5'],['lan','LAN'],['br','64'],['match','3 НА 3'],['dm','15 МИН'],['range',''],['settings','']]
    modes.forEach(([id,hint],i)=>{
      const label=({lan:'Сетевая осада',settings:'Настройки',match:'Касба'})[id]||names[id]
      button(label.toUpperCase(),79,254+i*53,371,47,()=>events.choose(id),!i,hint)
      if(id==='dm')button(dmMaps[opts.dmVariant],453,254+i*53,184,47,()=>{
        opts.dmVariant=1-opts.dmVariant
        save()
      },false,'СМЕНИТЬ')
    })
    button('ВЫХОД',79,652,116,36,events.quit)
    text('F11    ВО ВЕСЬ ЭКРАН',221,670,14,dim,'Mono')
    if(message){rect(482,636,762,49,'#061723f7');text(message,505,660,17,ice,'Base','left',710)}
    else{
      rect(891,614,389,72,'#03161dd9')
      rect(890,614,3,72,accent)
      text((preview?dmMaps[1]:maps[opts.variant]).toUpperCase(),918,635,20,ice,'Cond')
      text(preview?'Дезматч  /  Электростанция':['Альпийская станция  /  28 целей','Большие залы  /  28 целей','Береговая станция  /  12 целей'][opts.variant],918,663,15,dim)
    }
  }
  function loading(mode,variant){
    backdrop(true,mode==='dm'&&variant===1)
    bars(86,478)
    text('ЗАГРУЗКА   /   '+names[mode].toUpperCase(),124,486,18,dim,'Cond')
    text(mode==='siege'?maps[variant]:mode==='dm'?dmMaps[variant]:names[mode],78,555,64,ice,'Cond')
    rect(80,635,1110,2,line);rect(80,635,310,2,accent)
  }
  function pause(g){
    backdrop(true)
    bars(86,160)
    text('ПАУЗА   /   '+names[g.mode].toUpperCase(),125,167,19,ice,'Cond')
    text(g.mode==='siege'?g.map.title:g.mode==='dm'?dmMaps[g.variant]:names[g.mode],79,224,50,ice,'Cond')
    button('ПРОДОЛЖИТЬ',80,306,353,52,events.back,true,'Esc')
    button('НАСТРОЙКИ',80,366,353,52,()=>events.choose('settings'))
    button('В ГЛАВНОЕ МЕНЮ',80,426,353,52,()=>events.menu())
    button('ВЫХОД',80,486,353,52,events.quit)
  }
  const sections=['Основные','Графика','Эффекты','Клавиши  /  Осада','Клавиши  /  другие режимы']
  function settings(){
    backdrop(true)
    text('НАСТРОЙКИ',64,56,42,ice,'Cond')
    button('НАЗАД',1040,32,175,44,events.back,false,'Esc')
    sections.forEach((label,i)=>button(label,64+i*231,100,227,44,()=>{panel=i},panel===i))
    if(panel>=3){
      const mode=panel===3?'siege':'other'
      const rows=bindings(opts,mode)
      const page=Math.ceil(rows.length/2)
      rows.forEach(({code,label,physical},i)=>{
        const x=64+583*Math.floor(i/page),y=165+i%page*33
        rect(x,y,563,30,'#0d2533c9')
        text(label,x+12,y+15,16,ice,'Base','left',380)
        button(keyName(physical),x+416,y,147,30,()=>{listen={mode,code,label}},listen?.code===code)
      })
      text('Нажмите на клавишу, затем назначьте новую. Занятые клавиши поменяются местами.',64,672,16,dim)
      button('ПО УМОЛЧАНИЮ',979,652,232,42,()=>{resetBindings(opts,mode);save()})
      if(listen){
        rect(0,0,1280,720,'#01121ce4')
        text(listen.label,640,320,42,ice,'Cond','center')
        text('Нажмите клавишу или кнопку мыши     /     Esc для отмены',640,392,20,cyan,'Base','center')
      }
      return
    }
    const list=panel===0?[...options,...groups.basic]:panel===1?groups.video.filter(r=>!['resolution','adaptive'].includes(r.key)):groups.effects
    list.forEach((row,i)=>{
      const {key,label,format,values}=row
      const o=options.includes(row)?opts:opts.graphics
      const value=o[key]
      const y=165+i*51
      const cycle=dir=>{
        o[key]=values?values[(values.indexOf(value)+dir+values.length)%values.length]:
          row.max?Math.min(row.max,Math.max(row.min||0,value+dir*5)):!value
        save()
      }
      rect(64,y,1150,47,'#091e2ad9')
      text(label.replace(/ · (ПКМ|Q \/ E)/,''),85,y+24,19,row.high&&!opts.quality?dim:ice)
      const display=format?format(value):row.max?value+'%':labels[value]||(value?'Вкл.':'Выкл.')
      button('−',786,y,48,47,()=>cycle(-1))
      text(display,1000,y+24,19,row.high&&!opts.quality?dim:cyan,'Base','center',286)
      hit(834,y,330,47,()=>cycle(1))
      button('+',1166,y,48,47,()=>cycle(1))
    })
  }
  function listenKey(code){
    if(!listen)return false
    if(code==='Escape')listen=null
    else if(bind(opts,listen.mode,listen.code,code)){listen=null;save()}
    return true
  }
  function key(code){
    const mode=events.mode()
    const row=bindings(opts,mode).find(row=>row.code===code)
    return keyName(row?.physical||code)
  }
  return {c,guns,rect,button,text,key,hit,home,settings,pause,loading,listenKey,click,begin}
}
