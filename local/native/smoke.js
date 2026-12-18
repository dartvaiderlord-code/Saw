import {platform,renderSurface,overlay,size} from './platform.js'
import {interfaceLayer,preferences} from './menu.js'
import {drawHud} from './hud.js'
import {World} from '../../dist/world.js'
import {graphics} from '../../dist/preferences.js'
import {Game} from '../../dist/sim.js'
import {prewarm} from '../../dist/prewarm.js'
const win=require('./window.node')
function capture(gl,title){
  if(process.env.CAPTURE!=='1')return
  const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
  const {createCanvas}=require('@napi-rs/canvas')
  const out=createCanvas(w,h),ctx=out.getContext('2d')
  const frame=ctx.createImageData(w,h)
  const pixels=new Uint8Array(w*h*4)
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
  // OpenGL packs rows from the bottom up.
  for(let y=0;y<h;y++){
    const offset=(h-1-y)*w*4
    frame.data.set(pixels.subarray(offset,offset+w*4),y*w*4)
  }
  ctx.putImageData(frame,0,0)
  require('node:fs').writeFileSync('frame-'+title+'.png',out.toBuffer('image/png'))
}
async function run(){
  platform()
  const hwnd=win.open('BREAKWATER',960,540)
  const {gl,canvas}=renderSurface(hwnd,960,540)
  console.log('GL',gl.getParameter(gl.RENDERER))
  const world=new World(canvas)
  world.native=true
  const layer=overlay(world.renderer)
  world.renderer.setSize(960,540)
  let current='siege'
  const ui=await interfaceLayer(layer.c,preferences(),{mode:()=>current})
  ui.begin(win.poll())
  ui.home()
  layer.draw()
  capture(gl,'ui')
  gl.swap()
  if(process.env.FULLSCREEN==='1')win.fullscreen()
  const viewport=win.poll()
  size(viewport.width,viewport.height)
  console.log('UI',viewport.width,viewport.height)
  const high=process.env.HIGH==='1'
  const frames=Math.max(3,Number(process.env.FRAMES)||3)
  const dt=1/30
  for(const mode of (process.env.MODES||'range,siege').split(',')){
    current=mode
    const variant=mode==='siege'?2:mode==='dm'?1:0
    const g=new Game(mode,{variant,difficulty:3})
    if(variant&&g.variant!==variant)throw Error('Incorrect map variant '+g.variant+' for '+mode)
    g.graphics={...graphics({quality:high}),adaptive:false}
    g.gore=true
    g.zoom=4
    if(mode==='range'&&process.env.WEAPON){
      if(!g.select(Number(process.env.WEAPON)))throw Error('Invalid test weapon')
      if(process.env.RELOAD==='1'){
        g.player.ammo=0
        if(!g.reload())throw Error('Reload did not start')
      }
    }
    console.log('Loading',mode)
    await world.start(g,high)
    console.log('Loaded',mode)
    for(let n=0;n<frames;n++){
      win.poll()
      g.tick(dt,{forward:1})
      world.frame(g,dt,false)
      if(!n&&mode==='siege')await prewarm(world)
      layer.c.clearRect(0,0,1280,720)
      drawHud(layer.c,g,world,ui)
      g.events.length=0
      layer.draw()
      const px=new Uint8Array(4)
      gl.readPixels(500,260,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)
      if(n===frames-1){
        if(gl.drawingBufferWidth!==viewport.width||gl.drawingBufferHeight!==viewport.height||
           canvas.width!==viewport.width||canvas.height!==viewport.height){
          throw Error('Render size does not match HWND client area')
        }
        capture(gl,mode)
      }
      gl.swap()
      const err=gl.getError()
      console.log('FRAME',mode,n,px.join(','),err)
      if(err!==gl.NO_ERROR)throw Error('GL error '+err)
    }
  }
  gl.destroy()
  win.close()
  console.log('OK')
}
run().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})
