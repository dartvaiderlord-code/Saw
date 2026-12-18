import {setTimeout as wait} from 'node:timers/promises'
import {platform,size,renderSurface,overlay} from './platform.js'
import {interfaceLayer,preferences} from './menu.js'
import {drawHud} from './hud.js'
import {gear} from './gear.js'
import {controls,cursor} from './input.js'
import {network} from './lan.js'
import {simpleSound} from './fallback.js'
import {World} from '../../dist/world.js'
import {Game} from '../../dist/sim.js'
import {graphics} from '../../dist/preferences.js'
import {Sound} from '../../dist/sound.js'
import {prewarm} from '../../dist/prewarm.js'

const win=require('./window.node')
function audioBackend(){
  try{
    const {AudioContext}=require('node-web-audio-api')
    const sound=new Sound(new AudioContext({latencyHint:'interactive'}))
    console.info('Audio: native stereo')
    return sound
  }catch(e){
    console.warn('Using waveOut:',e.message)
    return simpleSound()
  }
}
async function run(){
  platform()
  const hwnd=win.open('BREAKWATER',1280,720)
  const first=win.poll()
  const {canvas,gl}=renderSurface(hwnd,first.width,first.height)
  const world=new World(canvas)
  world.native=true
  const layer=overlay(world.renderer),opts=preferences()
  const video=()=>({...graphics(opts),adaptive:false,resolution:1})
  let screen='home',g=null,input=null,room=null,audio=null,message='',loading=false
  let closed=false,last=0,average=16,sceneReady=false
  const ui=await interfaceLayer(layer.c,opts,{quit,back,choose,menu,mode:()=>g?.mode})
  const lan=network(ui,{start,menu,opts})
  const present=()=>{layer.draw();gl.swap()}
  function quit(){
    if(closed)return
    closed=true
    lan.close()
    audio?.close?.()
    win.lock(false);win.close()
  }
  function menu(info=''){
    message=info
    audio?.active(false)
    g=room=input=null
    lan.close()
    win.lock(false)
    screen='home'
  }
  function back(){
    if(screen==='settings')screen=g?'pause':'home'
    else if(screen==='pause'){
      g.gore=opts.gore
      g.graphics=video()
      if(!room&&g.siegeAI&&g.difficulty!==opts.difficulty){
        g.difficulty=opts.difficulty
        g.siegeAI.retune()
      }
      world.configure(opts.quality,g.graphics)
      audio.volume(opts.level/100)
      audio.active(true)
      input.reset()
      last=performance.now()
      screen='play'
    }
  }
  function choose(mode){
    if(mode==='settings'){screen='settings';return}
    if(mode==='lan'){screen='lan';lan.open();return}
    start(mode)
  }
  async function start(mode,connection=null){
    if(loading)return
    loading=true;screen='loading'
    const variant=connection?.config?.variant??(mode==='dm'?opts.dmVariant:opts.variant)
    ui.loading(mode,variant);present()
    await wait(12)
    try{
      room=connection
      const game=new Game(mode,room?.config||{variant,difficulty:opts.difficulty})
      g=game
      if(mode==='siege'){g.interactive=true;g.choosing=!room}
      g.gore=opts.gore;g.graphics=video();g.zoom=4
      ui.gear=ui.atlas=ui.bag=ui.stats=false
      input=controls(g,ui,opts)
      audio??=audioBackend()
      audio.volume(opts.level/100)
      sceneReady=false
      await world.start(game,opts.quality)
      if(g!==game)return
      if(room)await room.ready(game)
      if(g!==game)return
      world.frame(g,.001,false)
      if(mode==='siege')await prewarm(world)
      if(g!==game)return
      g.events.length=0
      sceneReady=true
      last=performance.now();screen='play'
      audio.active(true)
      input.panels()
      console.info('In game:',g.mode,g.map.title||'',g.actors.length)
    }catch(e){
      console.error(e.stack)
      menu('Не удалось открыть карту. Подробности в журнале last.log')
    }finally{loading=false}
  }
  function pause(){
    if(!g)return
    if(g.phase==='end'&&['br','dm'].includes(g.mode))return menu()
    if(g.plans||ui.gear||ui.atlas||ui.bag){
      g.plans=ui.gear=ui.atlas=ui.bag=false
      return
    }
    screen='pause';input.reset();audio.active(false)
  }
  function handle(s){
    if(loading)return
    const inGame=screen==='play'
    if(!s.focus&&inGame){
      g.plans=ui.gear=ui.atlas=ui.bag=false
      pause();return
    }
    for(const p of s.pressed){
      if(screen==='settings'&&ui.listenKey(p))return
      if(p==='Mouse0'&&(!inGame||cursor(g,ui))){
        if(ui.click(s))return
      }
      if(screen==='lan'){lan.press(p);continue}
      if(p==='Escape'||p==='KeyP'){
        if(inGame)pause()
        else back()
        return
      }
    }
    if(inGame)return input.read(s)
  }
  world.renderer.setSize(first.width,first.height,false)
  console.info('BREAKWATER 15',first.width,first.height,gl.getParameter(gl.RENDERER))
  while(!closed){
    const s=win.poll()
    if(s.quit){quit();break}
    const before=performance.now()
    const elapsed=before-last
    const dt=Math.min(.15,Math.max(.0001,elapsed/1000))
    last=before
    if(s.width>0&&s.height>0&&(s.width!==innerWidth||s.height!==innerHeight)){
      size(s.width,s.height)
      if(sceneReady)world.resize()
      else world.renderer.setSize(s.width,s.height,false)
    }
    if(loading){await wait(12);continue}
    const cmd=handle(s)||{}
    if(closed)break
    if(loading)continue
    if(s.locked!==(screen==='play'&&s.focus&&!cursor(g,ui)))win.lock(!s.locked)
    if(!s.focus&&!room){await wait(50);continue}
    ui.begin(s)
    if(screen==='play'){
      if(room)room.loop.frame(dt,cmd)
      else g.tick(dt,cmd)
      world.frame(g,dt,cmd.aim)
      try{audio.update(g,dt)}catch(e){
        console.warn('Audio:',e.message)
        audio.active(false);audio=simpleSound()
        audio.volume(opts.level/100);audio.active(true)
      }
      input.panels()
      average+=.08*(Math.min(elapsed,500)-average)
      ui.fps=1000/average;ui.dt=dt;ui.aim=!!cmd.aim
      drawHud(ui.c,g,world,ui)
      if(cursor(g,ui))gear(ui,g)
      g.events.length=0
    }else{
      if(room?.loop&&sceneReady&&g){
        room.loop.frame(dt,{})
        g.events.length=0
      }
      if(screen==='home')ui.home(message)
      else if(screen==='settings')ui.settings()
      else if(screen==='pause')ui.pause(g)
      else if(screen==='lan')lan.draw()
    }
    present()
    const ms=(screen==='play'?5.5:25)-(performance.now()-before)
    if(ms>=1)await wait(ms)
    else await new Promise(resolve=>setImmediate(resolve))
  }
}
run().then(()=>process.exit(0),e=>{console.error(e.stack);process.exit(1)})
