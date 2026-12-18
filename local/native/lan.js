// Standalone LAN transport. The owner simulates combat and AI. A visitor
// can only choose their kit and send player inputs. No web server or relay.
import net from 'node:net'
import {networkInterfaces} from 'node:os'
import {randomInt} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {sitesFor} from '../../dist/bastion.js'
import {weapons} from '../../dist/balance.js'
import {loadouts,primaries,sidearms} from '../../dist/assault.js'
import {ownerLoop,guestLoop} from '../../dist/replica.js'

const PORT=30514
const names=['Ведущий','Риф','Эхо','Шторм','Факел','Кобра','Бриз','Кварц','Маяк','Тень']
const maps=['Белый перевал','Северная галерея','Маяк']
const entries=['Канатка','Северный склон','Серпантин']
const choices={kit:[0,1,2],preferredGun:[-1,...primaries],sidearm:sidearms}
const order=[5,1,6,2,7,3,8,4,9]
const privateIP=ip=>net.isIPv4(ip)&&/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
const inRange=(n,count)=>Number.isInteger(n)&&n>=0&&n<count
function validConfig(c,i){
  return c&&inRange(i,10)&&i>0&&inRange(c.variant,maps.length)&&inRange(c.site,sitesFor(c.variant).length)&&
    inRange(c.spawn,3)&&inRange(c.side,2)&&inRange(c.difficulty-1,5)&&typeof c.difficulty==='number'&&
    Array.isArray(c.roster)&&c.roster.length===10&&c.roster.every(s=>s&&
      typeof s.name==='string'&&s.name.length<=20&&typeof s.human==='boolean'&&
      typeof s.disabled==='boolean'&&!(s.human&&s.disabled)&&
      Object.keys(choices).every(k=>choices[k].includes(s[k])))&&c.roster[i].human&&c.roster[0].human
}
function validFrame(m,c){
  return m.variant===c.variant&&Number.isSafeInteger(m.round)&&m.round>0&&inRange(m.site,sitesFor(c.variant).length)&&
    Number.isFinite(m.time)&&Number.isFinite(m.elapsed)&&inRange(m.attack,2)&&
    Array.isArray(m.actors)&&m.actors.length===10&&m.actors.every(a=>Array.isArray(a)&&Array.isArray(a[0])&&a[1]&&a[2])&&
    Array.isArray(m.events)&&m.events.length<=64&&Array.isArray(m.score)&&m.score.length===2&&
    Array.isArray(m.panels)&&m.panels.length<=4096&&m.panels.every(p=>Array.isArray(p)&&inRange(p[0],4096)&&typeof p[3]==='string')&&
    Array.isArray(m.devices)&&m.devices.length<=256&&m.devices.every(d=>Array.isArray(d)&&inRange(d[0],10))&&
    Array.isArray(m.radios)&&m.radios.length<=256&&m.radios.every(d=>Array.isArray(d)&&inRange(d[0],256))
}

// TCP packets may split or combine messages. Bound both incomplete records
// and message rate. In particular a guest may never upload a world snapshot.
function attach(socket,host,receive,lost){
  const max=host?2048:512*1024
  let data='',count=0,since=Date.now()
  const peer={wire:{
    get open(){return !socket.destroyed&&socket.writable},
    get buffered(){return socket.writableLength},
    send(message){
      if(!this.open)return false
      const line=JSON.stringify(message)+'\n'
      if(line.length>512*1024||socket.writableLength>1024*1024){socket.destroy();return false}
      socket.write(line)
      return true
    },
    close(){socket.destroy()}
  },accept(){socket.setTimeout(0);socket.setKeepAlive(true,15000)}}
  socket.setEncoding('utf8').setNoDelay(true).setTimeout(9000)
  socket.on('timeout',()=>socket.destroy())
  socket.on('error',()=>socket.destroy())
  socket.once('close',()=>lost(peer))
  socket.on('data',chunk=>{
    data+=chunk
    if(Date.now()-since>=1000){count=0;since=Date.now()}
    let end
    while((end=data.indexOf('\n'))>=0&&!socket.destroyed){
      if(end>max||++count>300)return socket.destroy()
      try{
        const message=JSON.parse(data.slice(0,end))
        if(!message||typeof message.t!=='string')return socket.destroy()
        receive(peer,message)
      }catch{return socket.destroy()}
      data=data.slice(end+1)
    }
    if(data.length>max)socket.destroy()
  })
  return peer
}

export function network(ui,{start,menu,opts}){
  const {text,rect,button}=ui
  let page,addresses,ip,pin,field,host,server,room,config,active,seat,serial,notice
  const peers=[],pending=new Set()
  function close(){
    room=config=active=null
    if(server){server.close();server=null}
    for(const p of [...peers,...pending])p.wire.close()
    peers.length=0;pending.clear()
    page='closed'
  }
  function back(reason=''){close();menu(reason)}
  function open(){
    close()
    addresses=[...new Set(Object.values(networkInterfaces()).flat().filter(i=>!i.internal&&privateIP(i.address)).map(i=>i.address)),'127.0.0.1']
    host=true;ip=addresses[0];pin='';field='ip';page='setup';notice=''
  }
  function sendRoom(t='room'){
    for(const p of peers)p.wire.send({t,seat:p.seat,config})
  }
  function lost(p){
    if(pending.delete(p)){
      if(!host){page='setup';notice='Не удалось войти. Проверьте адрес, код комнаты и доступ к сети.'}
      return
    }
    if(!peers.includes(p))return
    if(!host)return back('Ведущий закрыл комнату или связь потеряна.')
    peers.splice(peers.indexOf(p),1)
    const slot=config.roster[p.seat]
    slot.human=false
    slot.name=names[p.seat]
    if(active){
      const a=active.actors[p.seat]
      if(a.reconId!=null)active.action('Digit5',a)
      active.remoteInputs.delete(a.id)
      a.human=false;a.name=slot.name
    }else if(!room)sendRoom()
  }
  function launch(){
    if(room||page!=='lobby')return
    if(host){
      if(!config.roster.slice(5).some(s=>!s.disabled)){notice='Добавьте хотя бы одного соперника.';return}
      server.close();server=null
      for(const p of pending)p.wire.close()
      pending.clear()
      sendRoom('launch')
    }
    page='match'
    const session=room={config,close,pause(paused){
      if(host)for(const p of peers)p.wire.send({t:'paused',paused})
      else if(active&&paused)active.events.length=0
    },async ready(g){
      if(room!==session)return
      active=g
      if(host){
        session.loop=ownerLoop(g,peers)
        const until=Date.now()+60000
        while(room===session&&peers.some(p=>!p.ready)&&Date.now()<until)await wait(60)
        if(room!==session)return
        for(const p of [...peers])if(!p.ready){p.wire.close();lost(p)}
        if(peers.length)session.loop.frame(1/24,{})
      }else{
        session.loop=guestLoop(g,peers[0].wire,seat)
        peers[0].wire.send({t:'ready'})
        const until=Date.now()+90000
        while(room===session&&!session.synced&&Date.now()<until)await wait(40)
        if(room===session&&!session.synced)back('Истекло время ожидания ведущего.')
      }
    }}
    start('siege',session)
  }
  function receive(p,m){
    if(host){
      if(pending.has(p)){
        const i=order.find(n=>!config.roster[n].human)
        if(room||m.t!=='bw15'||m.pin!==pin||i==null)return p.wire.close()
        pending.delete(p);p.accept();p.seat=i;peers.push(p)
        Object.assign(config.roster[i],{name:'Игрок '+(++serial),human:true,disabled:false,kit:0,preferredGun:-1,sidearm:0})
        sendRoom()
        return
      }
      if(!peers.includes(p))return
      if(!room&&m.t==='choice'&&Object.hasOwn(choices,m.key)&&choices[m.key].includes(m.value)){
        config.roster[p.seat][m.key]=m.value
        sendRoom()
      }
      if(room&&m.t==='ready')p.ready=true
      if(room?.loop&&p.ready&&m.t==='input')room.loop.input(p,m)
    }else if(!room){
      if(!pending.has(p)&&!peers.includes(p))return
      if(!['room','launch'].includes(m.t)||!validConfig(m.config,m.seat))return p.wire.close()
      if(pending.delete(p)){p.accept();peers.push(p)}
      seat=m.seat;config=m.config;page='lobby';notice=''
      if(m.t==='launch')launch()
    }else if(peers.includes(p)&&room.loop&&m.t==='frame'){
      if(!validFrame(m,config))return p.wire.close()
      if(active.events.length>128)active.events.length=0
      room.loop.receive(m);room.synced=true;room.paused=false
    }else if(m.t==='paused')room.paused=m.paused===true
  }
  function connect(){
    if(page!=='setup')return
    if(!privateIP(ip)){notice='Введите локальный IPv4, например 192.168.1.20';return}
    if(!host&&!/^\d{6}$/.test(pin)){notice='Введите шесть цифр кода.';field='pin';return}
    page='wait';notice=''
    if(!host){
      const socket=net.createConnection({host:ip,port:PORT,family:4})
      const p=attach(socket,false,receive,lost)
      pending.add(p)
      socket.once('connect',()=>p.wire.send({t:'bw15',pin}))
      return
    }
    const s=server=net.createServer(socket=>{
      if(s!==server||room||peers.length===9||pending.size>=12||!privateIP(socket.remoteAddress))return socket.destroy()
      pending.add(attach(socket,true,receive,lost))
    })
    s.on('error',()=>{if(server===s){open();notice='Не удалось открыть порт '+PORT+'. Проверьте доступ к сети.'}})
    s.listen({host:ip,port:PORT,exclusive:true},()=>{
      if(server!==s)return s.close()
      seat=0;pin=String(randomInt(100000,1000000));serial=1
      config={variant:opts.variant,side:0,spawn:0,site:randomInt(sitesFor(opts.variant).length),
        difficulty:[1,2,3,4,5].includes(opts.difficulty)?opts.difficulty:3,
        roster:names.map((name,i)=>({name,human:i===0,disabled:false,kit:i%5%3,preferredGun:-1,sidearm:0}))}
      page='lobby'
    })
  }
  function swap(i){
    if(!host||!i)return
    const r=config.roster,s=r[i]
    if(!s.human)s.disabled=!s.disabled
    else{
      const n=order.find(j=>(j<5)!==(i<5)&&!r[j].human)
      if(n==null){notice='В другой команде уже пять игроков.';return}
      peers.find(p=>p.seat===i).seat=n
      r[i]={...r[n],name:names[i]};r[n]=s
    }
    notice='';sendRoom()
  }
  function cycle(key,n){
    if(!host)return
    config[key]=key==='difficulty'?config[key]%n+1:(config[key]+1)%n
    if(key==='variant')config.site%=sitesFor(config.variant).length
    sendRoom()
  }
  function choose(key){
    const s=config.roster[seat],list=choices[key],value=list[(list.indexOf(s[key])+1)%list.length]
    if(host){s[key]=value;sendRoom()}
    else peers[0].wire.send({t:'choice',key,value})
  }
  function press(code){
    if(code==='Escape'){back();return}
    if(code==='Enter'||code==='NumpadEnter'){
      if(host&&page==='lobby')launch()
      else if(!host&&page==='setup'&&field==='ip'&&privateIP(ip))field='pin'
      else connect()
      return
    }
    if(page!=='setup'||host)return
    if(code==='Tab'){field=field==='ip'?'pin':'ip';return}
    const digit=/^(?:Numpad|Digit)(\d)$/.exec(code)?.[1]||''
    if(field==='ip'){
      if(code==='Backspace')ip=ip.slice(0,-1)
      else if(ip.length<15)ip+=['Period','Comma','NumpadDecimal'].includes(code)?'.':digit
    }else if(code==='Backspace')pin=pin.slice(0,-1)
    else if(pin.length<6)pin+=digit
  }
  function draw(){
    const cyan='#72e7fa',gray='#acbec9',white='#f4f7fa'
    rect(0,0,1280,720,'rgba(7,16,23,.94)')
    text('ОСАДА    /    ЛОКАЛЬНАЯ СЕТЬ',64,63,34,white,'Cond')
    button('Назад',1020,30,196,55,()=>back())
    if(page==='setup'){
      button('Создать комнату',64,133,350,67,open,host)
      button('Подключиться',430,133,350,67,()=>{if(host){host=false;pin=ip=notice='';field='ip'}},!host)
      if(host){
        text('Адрес ведущего',64,265,20,gray)
        button(ip,64,290,420,70,()=>{ip=addresses[(addresses.indexOf(ip)+1)%addresses.length]},true)
        text(ip==='127.0.0.1'?'Только этот компьютер. Выберите сетевой адрес для игры с друзьями.':
          'Сообщите друзьям этот адрес и код, который появится после создания комнаты.',64,410,19,white)
        text('Разрешите приложению доступ к частной сети в брандмауэре Windows.',64,451,18,gray)
      }else{
        text('IPv4 ведущего',64,265,20,gray);text('Код комнаты',535,265,20,gray)
        button(ip+(field==='ip'?'_':''),64,290,450,70,()=>{field='ip'},field==='ip')
        button(pin+(field==='pin'?'_':''),535,290,245,70,()=>{field='pin'},field==='pin')
        text('Введите адрес цифрами через точку. Tab переключает поля, Enter подтверждает ввод.',64,410,19,white)
      }
      text('Играйте в одной доверенной сети. Для входа нужна нативная версия 15.',64,510,18,gray)
      button(host?'Создать':'Войти',64,590,350,68,connect,true)
    }else if(page==='wait')text('Подключение…',65,340,26,cyan)
    else if(page==='lobby'){
      text(ip+'     /     КОД   '+pin,64,117,23,cyan,'Mono')
      const {roster,side,variant,difficulty,site,spawn}=config
      for(let team=0;team<2;team++){
        const x=64+352*team
        text(team===side?'ШТУРМ':'ОБОРОНА',x,170,22,team===side?cyan:'#ff9973','Cond')
        for(let j=0;j<5;j++){
          const i=team*5+j,s=roster[i]
          const suffix=i===seat?'  ·  Вы':s.human?host?'   ⇄':'':s.disabled?'':'  ·  Бот'
          button((s.disabled?'+  Бот':s.name)+suffix,x,190+61*j,335,53,()=>swap(i),i===seat)
        }
      }
      const x=797,w=419
      const siteNames=sitesFor(variant)
      const zones=variant===2?['Причал','Волнолом','Стапель']:entries
      button(maps[variant],x,134,w,53,()=>cycle('variant',maps.length),true)
      button('Цель  ·  '+siteNames[site],x,194,w,53,()=>cycle('site',siteNames.length))
      button('Вход  ·  '+zones[spawn],x,254,w,53,()=>cycle('spawn',3))
      button('Боты  ·  '+difficulty+' / 5',x,314,w,53,()=>cycle('difficulty',5))
      if(host)button('Сменить стороны',x,374,w,53,()=>cycle('side',2))
      text(host?'Нажмите на бота, чтобы убрать его. Нажмите на друга, чтобы сменить команду.':'Выберите снаряжение и дождитесь старта.',64,525,17,gray)
      const me=roster[seat]
      button(loadouts[Number((seat>=5)!==!!side)][me.kit].name,64,557,218,60,()=>choose('kit'))
      button(me.preferredGun<0?'По комплекту':weapons[me.preferredGun].name,292,557,245,60,()=>choose('preferredGun'))
      button(weapons[me.sidearm].name,547,557,204,60,()=>choose('sidearm'))
      if(host)button('Начать матч',x,557,w,60,launch,true)
    }
    if(notice)text(notice,65,687,18,'#ffba80')
  }
  return {open,draw,press,close}
}
