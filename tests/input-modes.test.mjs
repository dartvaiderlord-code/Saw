import test from 'node:test'
import assert from 'node:assert/strict'
import {Controls} from '../dist/controls.js'
import {loadGraphics} from '../dist/preferences.js'

test('hold and toggle can differ, and taps never keep a lean through recon or a new round',t=>{
  const win=new EventTarget(),doc=new EventTarget(),game=new EventTarget()
  const pointer={style:{display:'none'}}
  doc.getElementById=id=>id==='game'?game:pointer
  doc.body={};doc.querySelectorAll=()=>[]
  const env={window:win,document:doc,innerWidth:1280,innerHeight:720}
  for(const [k,v] of Object.entries(env)){
    const before=Object.getOwnPropertyDescriptor(globalThis,k)
    t.after(()=>before?Object.defineProperty(globalThis,k,before):delete globalThis[k])
    globalThis[k]=v
  }
  const g={mode:'siege',player:{alive:true},phase:'live',action(k){
    if(k==='Digit5')this.player.reconId=this.player.reconId==null?2:null
  }}
  g.view=g.player
  const opts={graphics:loadGraphics({leanMode:'toggle',aimMode:'hold',showHints:false},false)}
  const c=new Controls(g,opts,{},()=>{},{})
  c.start(false)
  const fire=(type,data)=>win.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),data))
  const key=(code,repeat=false)=>fire('keydown',{code,repeat})
  const tap=code=>{key(code);fire('keyup',{code})}
  const click=()=>{for(const type of ['mousedown','mouseup'])fire(type,{button:2})}
  assert.equal(opts.graphics.showHints,false)
  tap('KeyQ');key('KeyQ',true);assert.equal(c.read().lean,-1)
  click();assert.equal(c.read().aim,false)
  tap('KeyE');assert.equal(c.read().lean,1)
  tap('KeyE');assert.equal(c.read().lean,0)
  opts.graphics.aimMode='toggle'
  tap('KeyQ');click()
  assert.equal(c.read().aim,true)
  tap('Digit5');assert.equal(c.read().lean,0);assert.equal(c.read().aim,false)
  tap('Digit5');c.read()
  click();assert.equal(c.read().aim,true)
  click();assert.equal(c.read().aim,false)
  tap('KeyE');click()
  g.player=g.view={alive:true}
  assert.equal(c.read().lean,0);assert.equal(c.read().aim,false)
  opts.graphics.leanMode='hold'
  key('KeyE');assert.equal(c.read().lean,1)
  fire('keyup',{code:'KeyE'});assert.equal(c.read().lean,0)
  c.dispose()
})
