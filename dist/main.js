import {makeLobby} from './lobby.js'
import {preferences,graphics} from './preferences.js'
import {BALANCE as B} from './balance.js'
import {Game} from './sim.js'
import {Controls} from './controls.js'
import {Hud} from './hud.js'
import {Sound} from './sound.js'

const $=id=>document.getElementById(id)
const siegeMaps=['Белый перевал','Северная галерея','Маяк']
const dmMaps=['Порт-Азур','Реактор']
const opts={variant:2,dmVariant:1,difficulty:3,gore:true,level:62,sensitivity:90,touch:'auto',quality:!matchMedia('(pointer:coarse)').matches}
try { Object.assign(opts,JSON.parse(localStorage.getItem('bw.settings.1'))) } catch {}
opts.variant=[0,1,2].includes(opts.variant)?opts.variant:2
opts.dmVariant=opts.dmVariant===0?0:1
function selectMap(id){
  opts.variant=id
  $('menu').classList.toggle('gallery',id===1)
  $('menu').classList.toggle('lighthouse',id===2)
  document.querySelectorAll('[data-map]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.map===id)))
  locationHint()
}
function selectDM(id){
  opts.dmVariant=id
  document.querySelectorAll('[data-dm]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.dm===id)))
  locationHint('dm')
}
selectDM(opts.dmVariant)
selectMap(opts.variant)
document.querySelectorAll('[data-dm]').forEach(b=>b.onclick=()=>{selectDM(+b.dataset.dm);settings()})
document.querySelectorAll('[data-map]').forEach(b=>b.onclick=()=>{selectMap(+b.dataset.map);settings()})
const audio=new Sound()
let g=null,world,hud,controls,modal=null,playing=false,last=0,muted=0,raf=0,pausedAt=0
let network=null,touch=false
for(let i=0;i<22;i++){
  const spark=document.createElement('i')
  spark.style.cssText='left:'+Math.random()*93+'%;animation-delay:-'+Math.random()*16+'s;animation-duration:'+(Math.random()*9+6)+'s'
  $('sparks').append(spark)
}
// The same crosswind is visible before a match. Snowflakes stop
// animating as soon as the menu is hidden.
if(!matchMedia('(prefers-reduced-motion:reduce)').matches){
  for(let i=0;i<67;i++){
    const drop=document.createElement('span')
    const near=i%5===0
    const size=(near?2.5:1)+Math.random()*(near?2:1.25)
    drop.style.cssText='left:'+(Math.random()*114+1)+'%;height:'+size+'px;width:'+size+'px;filter:blur('+(near?.55:.1)+'px);animation-delay:-'+Math.random()*14+'s;animation-duration:'+(Math.random()*6+(near?4:7))+'s'
    $('sparks').append(drop)
  }
}
$('trauma').textContent='При потере руки ('+B.threshold.la+' ед. урона) остаётся только запасное оружие. Перезарядка занимает в '+String(B.arms.reloadMultiplier).replace('.',',')+' раза больше времени. Скорость движения сохраняется.'
const prefs=preferences(opts,settings)
function settings(){
  prefs.render()
  touch=opts.touch==='on'||opts.touch==='auto'&&matchMedia('(pointer:coarse)').matches
  document.body.classList.toggle('touch',touch)
  for(const key of ['level','sensitivity']) $(key).value=opts[key]
  opts.difficulty=[1,2,3,4,5].includes(opts.difficulty)?opts.difficulty:3
  difficultyDisplay()
  if(g?.siegeAI&&!g.multiplayer&&g.difficulty!==opts.difficulty){
    g.difficulty=opts.difficulty
    g.siegeAI.retune()
  }
  $('volVal').textContent=opts.level+'%'
  $('sensVal').textContent=opts.sensitivity+'%'
  $('sound').querySelector('use').setAttribute('href',opts.level?'#volume':'#mute')
  $('sound').title=opts.level?'Выключить звук':'Включить звук'
  $('sound').setAttribute('aria-label',$('sound').title)
  document.querySelectorAll('[data-quality]').forEach(x=>x.classList.toggle('selected',!!+x.dataset.quality===opts.quality))
  document.querySelectorAll('[data-touch]').forEach(x=>x.classList.toggle('selected',x.dataset.touch===opts.touch))
  document.querySelectorAll('[data-gore]').forEach(x=>x.classList.toggle('selected',!!+x.dataset.gore===opts.gore))
  $('game').classList.toggle('noHints',!opts.graphics.showHints)
  if(g){g.gore=opts.gore;g.graphics=graphics(opts)}
  audio.volume(opts.level/100)
  try{localStorage.setItem('bw.settings.1',JSON.stringify(opts))}catch{}
}
settings()
for(const key of ['level','sensitivity','difficulty']) $(key).oninput=e=>{opts[key]=+e.target.value;settings()}
for(const key of ['quality','touch','gore']) document.querySelectorAll('[data-'+key+']').forEach(button=>button.onclick=()=>{
  opts[key]=key!=='touch'?!!+button.dataset[key]:button.dataset[key]
  settings()
})
$('sound').onclick=()=>{
  if(opts.level){muted=opts.level;opts.level=0}else opts.level=muted||62
  settings()
}
$('screen').onclick=async()=>{
  try{
    if(document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen({navigationUI:'hide'})
  }catch{ $('screen').hidden=true }
}
if(!document.fullscreenEnabled)$('screen').hidden=true
document.onfullscreenchange=()=>{
  $('screen').querySelector('use').setAttribute('href',document.fullscreenElement?'#small':'#full')
  $('screen').title=document.fullscreenElement?'Выйти из полноэкранного режима':'Во весь экран'
  $('screen').setAttribute('aria-label',$('screen').title)
}
function difficultyDisplay(){
  const n=g?.multiplayer?g.difficulty:opts.difficulty
  $('difficulty').disabled=!!g?.multiplayer
  $('difficulty').value=n
  $('diffVal').textContent=n+' / 5 · '+(g?.multiplayer?'Комната':['Новичок','Боец','Ветеран','Эксперт','Элита'][n-1])
}
function panel(id){
  modal=id
  difficultyDisplay()
  document.querySelector('.pane').classList.toggle('wide',id==='options')
  $('scrim').hidden=!id
  $('menu').inert=!!id
  $('game').inert=!!id
  if(!id)return
  $('modalHeading').textContent={guide:'Управление',pause:'Пауза',options:'Настройки'}[id]
  for(const n of ['guide','options','pause'])$(n).hidden=n!==id
  document.querySelector('.pane').scrollTop=0
}
function back(){
  if(modal==='pause') resume()
  else panel(g?'pause':null)
}
function pause(){
  if(!playing)return
  playing=false
  network?.pause(true)
  pausedAt=performance.now()
  cancelAnimationFrame(raf)
  controls?.stop()
  audio.active(false)
  panel('pause')
}
function resume(){
  network?.pause(false)
  panel(null)
  controls.start(touch)
  world.configure(opts.quality,g.graphics)
  audio.unlock()
  audio.active(true)
  playing=true
  last=performance.now()
  raf=requestAnimationFrame(frame)
}
function quit(){
  cancelAnimationFrame(raf)
  network?.close()
  network=null
  $('loading').hidden=true
  playing=false
  controls?.dispose()
  hud?.dispose()
  controls=hud=g=null
  panel(null)
  $('results').hidden=$('game').hidden=$('world').hidden=true
  $('menu').hidden=false
  audio.active(false)
}
$('quit').onclick=quit
$('pauseKey').onclick=pause
$('resume').onclick=resume
$('closeModal').onclick=$('apply').onclick=back
$('scrim').onclick=e=>{if(e.target===$('scrim'))back()}
document.querySelectorAll('[data-dialog]').forEach(b=>b.onclick=()=>panel(b.dataset.dialog))
document.addEventListener('keydown',e=>{
  if(e.code==='Escape'&&!e.repeat){
    if(modal){
      if(modal!=='pause'||performance.now()-pausedAt>180)back()
    }else if(playing)pause()
  }
  if(e.code==='KeyP'&&playing&&!e.repeat)pause()
})
document.addEventListener('click',e=>{
  if(e.target.closest('button')&&!playing){
    audio.unlock();audio.ui('tap')
  }
},true)
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
window.addEventListener('blur',()=>{if(playing)pause()})
const resizeGame=()=>{world?.resize();hud?.resize()}
window.addEventListener('resize',resizeGame)
document.addEventListener('fullscreenchange',()=>requestAnimationFrame(resizeGame))
document.addEventListener('contextmenu',e=>e.preventDefault())
document.addEventListener('touchmove',e=>{if(playing)e.preventDefault()},{passive:false})
async function start(mode,room=null){
  if(g)return
  audio.unlock()
  audio.ui('go')
  $('menu').hidden=true
  const variant=room?.config?.variant??(mode==='dm'?opts.dmVariant:opts.variant)
  $('loadText').textContent=mode==='siege'?siegeMaps[variant]+'  /  Осада':mode==='br'?'Остров Ветров  /  Королевская битва':mode==='range'?'Загрузка полигона':mode==='dm'?dmMaps[variant]+'  /  Дезматч':'Загрузка карты «Касба»'
  $('loading').hidden=false
  try{
  network=room
  g=new Game(mode,room?.config||{difficulty:opts.difficulty,variant})
  if(mode==='siege'){g.interactive=true;g.choosing=!room}
  g.graphics=graphics(opts)
  g.zoom=4
  g.gore=opts.gore
  hud=new Hud(g,opts)
  controls=new Controls(g,opts,hud,pause,audio)
  controls.start(touch)
    const {World}=await import('./world.js')
    world ||= new World($('world'))
    if(!g||network!==room)return
    await world.start(g,opts.quality)
    if(room)await room.ready(g)
    if(!g||network!==room)return
    $('world').hidden=$('game').hidden=false
    world.resize()
    hud.resize()
    world.frame(g,.001,false)
    if(mode==='siege'){
      const {prewarm}=await import('./prewarm.js')
      await prewarm(world)
      if(!g||network!==room)return
    }
    hud.frame(.001,world)
    g.events.length=0
    $('loading').hidden=true
    audio.active(true)
    playing=true
    last=performance.now()
    raf=requestAnimationFrame(frame)
  }catch(e){fail(e)}
}
function fail(e){
  console.error(e)
  network?.close();network=null
  controls?.stop()
  playing=false
  $('loading').hidden=false
  $('loadText').textContent=String(e).includes('WebGL')?'Для игры включите WebGL 2 и аппаратное ускорение в браузере.':'Не удалось загрузить игру. Обновите страницу.'
  $('retry').hidden=false
  $('retry').onclick=()=>location.reload()
}
makeLobby(start,opts,quit)
$('siege').onclick=()=>start('siege')
$('br').onclick=()=>start('br')
$('match').onclick=()=>start('match')
$('range').onclick=()=>start('range')
$('dm').onclick=()=>start('dm')
$('again').onclick=()=>{const mode=g.mode;quit();start(mode)}
$('toMenu').onclick=quit
function locationHint(mode='siege'){
  const preview=mode==='dm'?(opts.dmVariant?'reactor':'port'):mode==='match'||mode==='range'?'kasbah':mode==='br'?'island':'siege'
  $('menu').dataset.preview=preview
  if(mode==='siege'||mode==='netplay'||!mode){
    $('mission').textContent=$('locationName').textContent=siegeMaps[opts.variant]
    $('district').textContent=mode==='netplay'?'Приватная комната · до 10 игроков':opts.variant===2?'Береговая станция · 5 на 5':opts.variant?'Большие залы · 5 на 5':'Альпийская станция · 5 на 5'
    return
  }
  if(mode==='br'){
    $('mission').textContent='Остров Ветров'
    $('locationName').textContent='Остров Ветров'
    $('district').textContent='Одна жизнь · 5,31 км²'
    return
  }
  const isDM=mode==='dm', practice=mode==='range'
  $('mission').textContent=isDM?'Каждый за себя':practice?'Тренировка':'Касба'
  $('locationName').textContent=isDM?dmMaps[opts.dmVariant]:practice?'Полигон':'Касба'
  $('district').textContent=isDM?'15 ботов · 15 минут':practice?'Тир · 11 видов оружия':'Старый город'
}
for(const b of document.querySelectorAll('nav button')){
  for(const type of ['pointerenter','focus'])b.addEventListener(type,()=>locationHint(b.hasAttribute('data-dm')?'dm':b.id))
}
document.querySelector('nav').onpointerleave=()=>locationHint()
function finishSolo(){
  playing=false
  controls.stop()
  audio.active(false)
  $('game').hidden=true
  $('results').hidden=false
  const br=g.mode==='br'
  $('results').classList.toggle('solo',br)
  $('resultMode').innerHTML='<i class="bars"></i>'+(br?'Королевская битва <span></span> Остров Ветров':'Дезматч <span></span> '+g.map.title)
  if(br){
    $('outcome').textContent=g.place===1?'Победа':g.place+'-е место'
    $('finalScore').textContent='Из '+g.actors.length+' участников'
    const sec=Math.floor(g.elapsed)
    const killer=g.actors[g.player.killer]
    const cause=g.place===1?'Последний выживший':killer&&killer.id?'Вас устранил '+killer.name:hud.br?.lastCause==='zone'?'За пределами зоны':'Вы выбыли'
    $('ranks').innerHTML='<div class="brEnd"><strong>'+g.player.kills+'</strong>Устранения</div><div class="brEnd"><strong>'+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+'</strong>Время в игре</div><p>'+cause+'</p>'
  }else{
  $('outcome').textContent=g.winner===0?'Победа':g.rank()+'-е место'
  $('finalScore').textContent='Лидер — '+g.ranking()[0].name+'  /  '+g.ranking()[0].kills
  $('ranks').innerHTML=hud.standings()
  }
  $('again').focus({preventScroll:true})
}

let count=0,interval=0
function frame(now){
  if(!playing)return
  try{
    const dt=Math.min(.15,Math.max(.0001,(now-last)/1000))
    const lastFrameTime=last
    last=now
    const meter=$('frameRate')
    meter.hidden=!g.graphics.fps
    if(g.graphics.fps){
      interval+=Math.max(.01,now-lastFrameTime)
      count++
      if(interval>=450){
        meter.value=Math.round(count*1000/interval)+' FPS'
        interval=count=0
      }
    }
    const input=controls.read()
    if(network)network.loop.frame(dt,input)
    else g.tick(dt,input)
    world.frame(g,dt,input.aim)
    audio.update(g,dt)
    hud.frame(dt,world)
    g.events.length=0
    if((g.mode==='dm'||g.mode==='br')&&g.phase==='end'){finishSolo();return}
    raf=requestAnimationFrame(frame)
  }catch(e){fail(e)}
}
