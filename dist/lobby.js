import {enterLAN} from './lan.js'
import {link} from './transport.js'
import {ownerLoop,guestLoop} from './replica.js'
import {sitesFor} from './bastion.js'
import {weapons} from './balance.js'
import {loadouts,primaries,sidearms} from './assault.js'

const order=[5,1,6,2,7,3,8,4,9]
const callsigns=['Ведущий','Риф','Эхо','Шторм','Факел','Кобра','Бриз','Кварц','Маяк','Тень']
const alpine=['Канатка','Северный склон','Серпантин']
const allowed={preferredGun:[-1,...primaries],sidearm:sidearms}
const ordinal=i=>String(i+1).padStart(2,'0')
const withGun=s=>s&&allowed.preferredGun.includes(s.preferredGun)&&sidearms.includes(s.sidearm)
const index=(n,max=3)=>Number.isInteger(n)&&n>=0&&n<max
function valid(cfg,seat){
  return cfg&&index(seat,10)&&seat!==0&&index(cfg.variant,3)&&index(cfg.side,2)&&index(cfg.site,sitesFor(cfg.variant).length)&&index(cfg.spawn)&&
    index(cfg.difficulty,6)&&Array.isArray(cfg.roster)&&cfg.roster.length===10&&
    cfg.roster.every(s=>withGun(s)&&index(s.kit)&&typeof s.name==='string'&&s.name.length<=20)&&cfg.roster[seat].human
}
export function makeLobby(start,opts,quit,window=globalThis.window){
  const {document}=window
  const $=id=>document.getElementById(id),box=$('network'),info=$('netStatus')
  const {protocol,hostname}=window.location
  const local=protocol==='http:'&&!!document.querySelector('meta[name="breakwater-lan"]')
  let relay=null
  if(local){
    box.classList.add('lanRoom')
    $('netLAN').closest('label').hidden=true
    $('netInvite').textContent='Получить код комнаты'
    $('netReceive').maxLength=6
    $('netReceive').inputMode='numeric'
    $('netplay').querySelector('small').textContent='LAN'
    box.querySelector('.netNote').textContent='Через локальный сервер. Ведущий управляет матчем. Оставьте его вкладку и окно сервера открытыми до конца игры.'
  }
  const offline=protocol==='file:'||hostname==='breakwater.invalid'
  if(offline||/^(localhost$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname))$('netLAN').checked=true
  if(offline){
    $('netLAN').disabled=true
    $('netInvite').textContent='Создать код'
  }
  let peers=[],pending,active,room,config,seat,hosting,serial
  const selectOptions=(ids,title)=>ids.map(id=>'<option value="'+id+'">'+title(id)+'</option>').join('')
  let listedMap=-1
  for(const field of ['preferredGun','sidearm']){
    const control=$(field)
    control.innerHTML=selectOptions(allowed[field],i=>i<0?'По комплекту':weapons[i].name)
    control.onchange=()=>{
      const gun=Number(control.value)
      if(room||!config||!allowed[field].includes(gun))return
      if(hosting){config.roster[0][field]=gun;render()}
      else peers[0].wire.send({t:'weapon',field,gun})
    }
  }
  $('netVariant').onchange=()=>{
    const variant=Number($('netVariant').value)
    if(hosting&&config&&index(variant,3)){
      config.variant=variant
      if(config.site>=sitesFor(variant).length)config.site=0
      render()
    }
  }
  $('netSite').onchange=()=>{
    const i=Number($('netSite').value)
    if(hosting&&index(i,sitesFor(config.variant).length)){config.site=i;render()}
  }
  const tip=t=>{$('netTip').textContent=t}
  function cancel(){
    pending?.wire.close()
    pending=null
    $('netSend').value=$('netReceive').value=''
    $('netOutput').hidden=true
    $('netRead').hidden=hosting
    $('netInvite').hidden=!hosting
    $('netCancel').hidden=true
    $('netGo').disabled=false
    tip('')
  }
  function reset(){
    relay?.close();relay=null
    cancel()
    for(const p of peers)p.wire.close()
    peers=[];active=room=null
    box.hidden=info.hidden=true
    $('menu').inert=false
  }
  function show(host=true){
    reset()
    box.hidden=false
    $('menu').inert=true
    hosting=host
    serial=1
    seat=host?0:null
    config=host?{variant:index(opts.variant)?opts.variant:0,side:0,site:Math.floor(Math.random()*sitesFor(opts.variant).length),spawn:0,difficulty:opts.difficulty,
      roster:callsigns.map((name,i)=>({name,human:i===0,disabled:false,kit:i%5%3,preferredGun:-1,sidearm:0}))}:null
    cancel()
    $('netHost').setAttribute('aria-pressed',host)
    $('netJoin').setAttribute('aria-pressed',!host)
    $('netSettings').hidden=$('netStart').hidden=!host
    $('netGo').textContent=host?'Принять ответ':'Создать ответ'
    $('netReceive').placeholder=host?'Вставьте ответ друга':'Вставьте приглашение ведущего'
    $('netTitle').textContent=host?'Пригласить друга':'Подключиться к ведущему'
    $('netInstructions').textContent=host?'Создайте отдельное приглашение для каждого друга. Дождитесь ответного кода и вставьте его ниже.':'Откройте приглашение, создайте ответ и передайте код ведущему. Оставьте окно открытым до начала матча.'
    if(local){
      $('netTitle').textContent=host?'Общая комната LAN':'Вход по коду LAN'
      $('netInstructions').textContent=host?'Друзья открывают адрес из окна сервера и вводят один общий код. После подключения выберите состав команд.':'Введите шесть цифр с экрана ведущего. После входа выберите комплект и дождитесь начала матча.'
      $('netReceive').placeholder='Код комнаты'
      $('netGo').textContent='Войти'
    }
    render()
  }
  function render(){
    $('netBoard').hidden=!config
    $('netIdle').hidden=!!config
    $('netVariant').value=config?.variant??opts.variant??0
    $('netVariant').disabled=!config||!hosting
    if(!config)return
    const {roster,side,spawn,site,difficulty,variant}=config
    const sites=sitesFor(variant)
    const spawns=variant===2?['Причал','Волнолом','Стапель']:alpine
    if(listedMap!==variant){
      listedMap=variant
      $('netSite').innerHTML=selectOptions(sites.map((_,i)=>i),i=>ordinal(i)+' · '+sites[i])
    }
    $('netTeams').innerHTML=[0,1].map(team=>{
      const guard=team!==side
      return '<section><h3 class="'+(guard?'def':'')+'">'+(guard?'Оборона':'Штурм')+'<span>'+roster.slice(5*team,5*team+5).filter(s=>!s.disabled).length+' / 5</span></h3>'+
        roster.slice(5*team,5*team+5).map((s,i)=>{
          const n=team*5+i
          const action=!hosting||n===0?'':s.human?'⇄':s.disabled?'+ Бот':'− Бот'
          return '<button data-seat="'+n+'" '+(!action?'disabled':'')+' class="'+(s.disabled?'vacant':s.human?'human':'')+'">'+
            (s.disabled?'Свободно':s.name+(seat===n?' · Вы':''))+'<span>'+action+'</span></button>'
        }).join('')+'</section>'
    }).join('')
    $('netSite').value=site
    $('preferredGun').value=roster[seat].preferredGun
    $('sidearm').value=roster[seat].sidearm
    $('netSpawn').textContent=spawns[spawn]
    $('netLevel').textContent='Боты '+difficulty+'/5'
    $('netKit').innerHTML=loadouts[0].map((s,i)=>'<button data-kitno="'+i+'" aria-pressed="'+(roster[seat].kit===i)+'">'+s.name+'<small>'+loadouts[1][i].name+'</small></button>').join('')
    $('netLegend').textContent=hosting?'Нажмите на слот, чтобы добавить или убрать бота. ⇄ меняет команду друга.':'Цель '+ordinal(site)+' · '+sites[site]+'   /   '+spawns[spawn]+'   /   Боты '+difficulty+'/5'
    $('netStart').disabled=!roster.slice(5).some(s=>!s.disabled)||!!pending
    if(hosting)for(const p of peers)p.wire.send({t:'room',config,seat:p.seat})
  }
  function error(p,message){
    if(pending!==p)return
    cancel();render();tip(message)
  }
  function leave(p){
    if(pending===p)return error(p,'Связь не установлена. Попробуйте новую ссылку или другую сеть.')
    if(!peers.includes(p))return
    if(!hosting){
      if(room)quit()
      show(false)
      tip('Соединение с ведущим закрыто.')
      return
    }
    peers.splice(peers.indexOf(p),1)
    const s=config.roster[p.seat]
    s.human=false;s.name=callsigns[p.seat]
    if(active){
      const a=active.actors[p.seat]
      if(a.reconId!=null)active.action('Digit5',a)
      active.remoteInputs.delete(a.id)
      a.human=false;a.name=s.name
    }
    if(!room){tip('Игрок отключился. Его заменил бот.');render()}
  }
  function launch(){
    if(room)return
    box.hidden=true
    $('menu').inert=false
    if(hosting)relay?.lock()
    if(hosting)for(const p of peers)p.wire.send({t:'launch',config,seat:p.seat})
    const session=room={config,close:reset,
      pause(paused){
        if(hosting)for(const p of peers)p.wire.send({t:'paused',paused})
        else if(paused)active.events.length=0
      },
      async ready(g){
        if(room!==session)return
        active=g
        if(hosting){
          session.loop=ownerLoop(g,peers)
          const until=performance.now()+35000
          while(room===session&&peers.some(p=>!p.ready)&&performance.now()<until){
            $('loadText').textContent='Ожидание игроков · '+peers.filter(p=>p.ready).length+' / '+peers.length
            await new Promise(r=>setTimeout(r,120))
          }
          if(room!==session)return
          for(const p of [...peers])if(!p.ready)p.wire.close(false)
          if(peers.length)session.loop.frame(1/24,{})
        }else{
          session.loop=guestLoop(g,peers[0].wire,seat)
          $('loadText').textContent='Ожидание ведущего'
          peers[0].wire.send({t:'ready'})
          const until=performance.now()+55000
          while(room===session&&!session.synced&&performance.now()<until)await new Promise(r=>setTimeout(r,40))
          if(room===session&&!session.synced)peers[0].wire.close(false)
        }
      }}
    start('siege',session)
  }
  function receive(p,m){
    if(!peers.includes(p))return
    if(hosting){
      if(!room&&m.t==='kit'&&index(m.kit)){config.roster[p.seat].kit=m.kit;render()}
      if(!room&&m.t==='weapon'&&(m.field==='preferredGun'||m.field==='sidearm')&&allowed[m.field].includes(m.gun)){
        config.roster[p.seat][m.field]=m.gun
        render()
      }
      if(room&&m.t==='ready')p.ready=true
      if(room?.loop&&p.ready&&m.t==='input')room.loop.input(p,m)
    }else if(!room){
      if((m.t==='room'||m.t==='launch')&&valid(m.config,m.seat)){
        config=m.config;seat=m.seat
        render()
        if(m.t==='launch')launch()
      }
    }else if(m.t==='paused'){
      info.textContent='Ведущий приостановил игру';info.hidden=!m.paused
    }else if(room.loop&&m.t==='frame'){
      if(active.events.length>128)active.events.length=0
      info.hidden=true
      room.loop.receive(m)
      room.synced=true
    }
  }
  function connect(){
    const p={}
    p.wire=link({internet:!$('netLAN').checked,onmessage:m=>receive(p,m),onclose:()=>leave(p),
      onopen(){
        if(pending!==p)return p.wire.close()
        pending=null;cancel()
        if(hosting){
          p.seat=order.find(i=>!config.roster[i].human)
          if(p.seat==null)return p.wire.close()
          Object.assign(config.roster[p.seat],{human:true,name:'Игрок '+(++serial),disabled:false,kit:0,preferredGun:-1,sidearm:0})
        }
        peers.push(p)
        if(!hosting)$('netRead').hidden=true
        tip(hosting?'Игрок подключился.':'Вы в комнате. Ожидайте старта.')
        render()
      }})
    pending=p
    $('netCancel').hidden=false
    $('netInvite').hidden=true
    $('netGo').disabled=true
    render()
    tip('Устанавливаем соединение…')
    return p
  }
  function exchangeLAN(){
    if(relay)return
    const code=hosting?'':$('netReceive').value.trim()
    if(!hosting&&!/^\d{6}$/.test(code))return tip('Введите шесть цифр.')
    $('netGo').disabled=$('netInvite').hidden=true
    tip('Подключение к серверу…')
    function lost(){
      const inside=!!room,owner=hosting
      if(inside)quit()
      show(owner)
      tip(inside?'Связь с комнатой потеряна.':owner?'Проверьте, запущен ли сервер.':'Нет свободного места или комната закрыта. Проверьте код.')
    }
    try{
      relay=enterLAN(window,code,{
        ready(code){
          $('netSend').value=code
          $('netOutput').hidden=false
          $('netCopy').textContent='Скопировать'
          tip('Комната открыта. Передайте код друзьям.')
        },
        accept(p){
          if(room||peers.length>=9)return p.wire.close()
          if(hosting){
            p.seat=order.find(i=>!config.roster[i].human)
            if(p.seat==null)return p.wire.close()
            Object.assign(config.roster[p.seat],{human:true,name:'Игрок '+(++serial),disabled:false,kit:0,preferredGun:-1,sidearm:0})
          }else $('netRead').hidden=true
          peers.push(p)
          render()
          tip(hosting?'Игрок подключился.':'Вы в комнате. Ожидайте старта.')
        },
        receive,leave,lost
      })
    }catch{lost()}
  }
  async function exchange(){
    if(local)return exchangeLAN()
    if(!globalThis.RTCPeerConnection)return tip('Браузер не поддерживает WebRTC.')
    if(hosting&&peers.length>=9)return tip('Комната заполнена.')
    const text=$('netReceive').value.trim()
    if((!hosting||pending)&&!text)return tip('Вставьте код соединения.')
    let p=pending
    try{
      if(hosting&&p){
        $('netGo').disabled=true
        await p.wire.confirm(text)
        if(pending===p)tip('Ожидаем соединения…')
        return
      }
      if(p||!hosting&&peers.length)return
      p=connect()
      const token=hosting?await p.wire.invite():await p.wire.join(text)
      if(pending!==p)return
      const {origin,pathname}=window.location
      $('netSend').value=hosting&&!offline?origin+pathname+'#join='+token:token
      $('netRead').hidden=!hosting
      $('netOutput').hidden=false
      $('netGo').disabled=false
      $('netCopy').textContent=hosting?offline?'Копировать код':'Копировать ссылку':'Копировать ответ'
      tip(hosting?offline?'Передайте код другу.':'Передайте ссылку другу.':'Передайте ответ ведущему.')
    }catch{
      if(pending===p&&p&&hosting&&$('netSend').value){tip('Не удалось принять ответ. Проверьте код.');$('netGo').disabled=false}
      else if(pending===p)error(p,'Не удалось создать соединение. Проверьте приглашение и доступ к сети.')
    }
  }
  $('netInvite').onclick=$('netGo').onclick=exchange
  $('netCancel').onclick=()=>{cancel();render()}
  $('netCopy').onclick=async()=>{
    const field=$('netSend')
    field.select()
    try{await navigator.clipboard.writeText(field.value);tip('Скопировано.')}catch{tip('Нажмите Ctrl+C для копирования.')}
  }
  $('netStart').onclick=launch
  $('netClose').onclick=reset
  $('netHost').onclick=()=>{if(!hosting)show(true)}
  $('netJoin').onclick=()=>{if(hosting)show(false)}
  $('netplay').onclick=()=>show(true)
  $('netTeams').onclick=e=>{
    const i=Number(e.target.closest('[data-seat]')?.dataset.seat)
    if(!hosting||!index(i,10)||!i)return
    const r=config.roster,s=r[i]
    if(s.human){
      const n=order.find(j=>(j<5)!==(i<5)&&!r[j].human)
      if(n==null)return tip('В другой команде уже пять игроков.')
      peers.find(p=>p.seat===i).seat=n
      r[i]={...r[n],name:callsigns[i]};r[n]=s
    }else s.disabled=!s.disabled
    render()
  }
  $('netKit').onclick=e=>{
    const kit=Number(e.target.closest('[data-kitno]')?.dataset.kitno)
    if(!index(kit))return
    if(hosting){config.roster[0].kit=kit;render()}
    else peers[0].wire.send({t:'kit',kit})
  }
  for(const [id,key,max] of [['netSwap','side',2],['netSpawn','spawn',3],['netLevel','difficulty',5]]){
    $(id).onclick=()=>{
      if(!hosting)return
      config[key]=key==='difficulty'?config[key]%max+1:(config[key]+1)%max
      render()
    }
  }
  document.addEventListener('keydown',e=>{if(!box.hidden&&e.code==='Escape')reset()})
  if(!local&&window.location.hash.startsWith('#join=')){
    show(false)
    $('netReceive').value=window.location.hash.slice(6)
    window.history.replaceState(null,'',window.location.pathname+window.location.search)
  }
}
