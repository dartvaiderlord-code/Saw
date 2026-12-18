import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {snapshot,restoreFrame} from '../dist/replica.js'
import {graphics} from '../dist/preferences.js'
import {Tracks} from '../dist/tracks.js'
import {Scene} from '../dist/lib/three.module.min.js'

check('a late guest rebuilds Lighthouse, including a breached hatch and the host-selected objective',a=>{
  const roster=Array.from({length:10},(_,i)=>({human:i===0||i===7,kit:i%3,name:'P'+i}))
  const guest=new Game('siege',{variant:0,site:1,roster})
  for(const variant of [2,1,2,0]){
    const host=new Game('siege',{variant,site:11,roster})
    const hatch=host.map.panels.find(p=>p.kind==='hatch')
    host.map.breach(host,hatch)
    const frame=JSON.parse(JSON.stringify(snapshot(host,{seat:7},host.events)))
    restoreFrame(guest,frame,7)
    a.equal(guest.variant,variant)
    a.equal(guest.map.title,host.map.title)
    a.equal(guest.map.site.name,host.map.sites[11].name)
    a.equal(guest.recon.filter(x=>x.kind==='camera').length,host.recon.filter(x=>x.kind==='camera').length)
    a.equal(guest.map.panels.length,host.map.panels.length)
    a.deepEqual(guest.map.panels[hatch.id].cells,hatch.cells)
    a.notEqual(guest.map.panels[hatch.id].cells,hatch.cells)
    a.equal(guest.player.team,0)
  }
})

check('new lighting controls keep saved values, provide defaults and do not mutate saved settings',a=>{
  const opts={quality:true,graphics:{bounce:false,exposure:true,markLife:-1}}
  const out=graphics(opts)
  a.equal(out.bounce,false)
  a.equal(out.floorReflections,true)
  a.equal(out.exposure,true)
  a.equal(out.markLife,Infinity)
  a.equal(opts.graphics.markLife,-1)
  a.equal(opts.graphics.floorReflections,undefined)
})

check('wet footprints alternate feet, share a bounded draw and disappear on timeout, low quality and reset',a=>{
  const scene=new Scene(),tracks=new Tracks(scene)
  const p={id:0,alive:true,y:0,yaw:0}
  const camera={position:{x:1,z:0}}
  const g={mode:'dm',map:{reactor:true},actors:[p],events:[],graphics:{markLife:90}}
  const step={type:'step',id:0,x:1,y:.08,z:1}
  g.events=[step,step,{...step,y:3.68},{...step,z:25},{...step,type:'shot'}]
  tracks.advance(g,camera,.02,true)
  a.equal(tracks.mesh.count,2)
  a.equal(tracks.ink.getZ(0),-tracks.ink.getZ(1))
  g.events=Array(199).fill(step)
  tracks.advance(g,camera,.02,true)
  a.equal(scene.children.length,1)
  a.equal(tracks.mesh.count,160)
  a.ok(tracks.mesh.visible)
  g.events=[]
  tracks.advance(g,camera,4,true)
  a.ok(!tracks.mesh.visible)
  g.events=[step]
  tracks.advance(g,camera,.02,false)
  a.equal(tracks.mesh.count,0)
  tracks.advance(g,camera,.02,true)
  a.equal(tracks.mesh.count,1)
  tracks.reset()
  a.ok(!tracks.mesh.visible)
  a.equal(tracks.mesh.count,0)
})
