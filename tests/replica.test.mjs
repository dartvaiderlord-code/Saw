import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {snapshot,restoreFrame,acceptInput,ownerLoop,guestLoop} from '../dist/replica.js'

function fixture(seat=7){
  const roster=Array.from({length:10},(_,n)=>({name:'Игрок '+n,human:!n||n===seat,disabled:n===9,kit:n%3}))
  const host=new Game('siege',{roster,site:2,spawn:1}),client=new Game('siege',{roster,site:2,spawn:1})
  const peer={seat}
  const copy=x=>JSON.parse(JSON.stringify(x))
  const send=()=>{
    const msg=copy(snapshot(host,peer,host.events))
    restoreFrame(client,msg,seat)
    for(const [id,revision] of msg.panels)peer.seen[id]=revision
    host.events.length=0
    return msg
  }
  return {host,client,peer,send,copy}
}

check('guest projection rotates both teams and restores the new round and local drone',a=>{
  const {host,client,send}=fixture()
  send()
  a.equal(client.player.id,0)
  a.equal(client.player.team,0)
  a.equal(client.attack,1)
  a.equal(client.player.kit,host.actors[7].kit)
  a.equal(client.actors[2].disabled,true)
  a.equal(client.actors[8].name,host.actors[0].name)
  a.equal(client.map.site.name,'Библиотека')
  a.equal(client.reconView(),null)
  host.finish(1,'Защита победила')
  send()
  a.equal(client.winner,0)
  a.deepEqual(client.score,[1,0])
  host.tick(host.time+.1)
  send()
  a.equal(client.round,2)
  a.equal(client.attack,0)
  a.equal(client.reconView().owner,0)
  a.equal(client.reconView().kind,'drone')
})

check('only changed panel masks cross the wire and wound tables preserve rig lifetime',a=>{
  const {host,client,send}=fixture()
  const actor=client.actors[0],{damage,lost}=actor
  a.equal(send().panels.length,0)
  const door=host.map.panels.find(p=>p.kind==='door'&&p.exterior)
  host.map.breach(host,door)
  const wall=host.map.panels.find(p=>p.kind==='wall')
  host.map.reinforce(host,wall)
  host.phase='live'
  host.wound(host.player,host.actors[7],'la',host.actors[7],{damage:61})
  const packet=send()
  a.equal(packet.panels.length,2)
  a.deepEqual(client.map.panels[door.id].cells,door.cells)
  a.ok(client.map.panels[wall.id].reinforced)
  a.equal(actor.lost,lost)
  a.equal(actor.damage,damage)
  a.equal(actor.hp,39)
  a.ok(lost.la)
  a.equal(damage.la,61)
  a.ok(client.events.some(e=>e.type==='hit'&&e.target===0&&e.id===8))
  a.equal(send().panels.length,0)
  host.map.barricade(host,door)
  a.equal(send().panels.length,1)
  a.equal(client.map.panels[door.id].removed,0)
})

check('a guest can command only their seat, with bounded axes, no prep skip or repeated packets',a=>{
  const {host,peer}=fixture()
  const m={t:'input',round:1,seq:1,forward:77,right:Infinity,lean:-3,keys:['KeyC','KeyN'],hp:999,seat:0}
  acceptInput(host,peer,m)
  a.equal(host.actors[7].stance,'crouch')
  a.equal(host.player.stance,'stand')
  a.equal(host.actors[7].hp,100)
  a.equal(host.phase,'prep')
  const input=host.remoteInputs.get(peer.seat)
  a.equal(input.lean,-1);a.equal(input.forward,1);a.equal(input.right,0)
  acceptInput(host,peer,m)
  acceptInput(host,peer,{...m,seq:2,round:2})
  a.equal(host.actors[7].stance,'crouch')
  a.equal(peer.ack,1)
})

check('camera switch and buffered inputs survive snapshot backpressure',a=>{
  const {host,peer,client,copy}=fixture(5)
  const out=[]
  peer.wire={open:true,buffered:60000,send(m){out.push(copy(m));return true}}
  const owner=ownerLoop(host,[peer])
  const guest=guestLoop(client,{buffered:0,send(m){owner.input(peer,copy(m));return true}},5)
  owner.frame(.06,{})
  a.equal(out.length,0)
  peer.wire.buffered=0
  owner.frame(.06,{})
  guest.receive(out.shift())
  client.action('Digit5')
  guest.frame(.04,{})
  owner.frame(.04,{})
  guest.receive(out.shift())
  a.equal(client.reconView().kind,'camera')
  a.equal(client.reconView().pilot,0)
  const camera=client.reconView().id
  client.action('ArrowRight');guest.frame(.04,{})
  owner.frame(.06,{})
  guest.receive(out.shift())
  a.notEqual(client.reconView().id,camera)
})

check('clients see a running placement, cancellation without spending and a single completed device',assert=>{
  const {host,client,send}=fixture(7)
  for(const a of host.actors)a.human=true
  const defender=host.actors[7],mirror=client.player
  send()
  assert.ok(host.action('KeyG',defender))
  host.tick(.22)
  send()
  assert.equal(mirror.install.kind,defender.gadget)
  assert.ok(mirror.install.until>client.elapsed)
  assert.equal(client.devices.length,0)
  assert.equal(mirror.charges,defender.charges)
  host.action('KeyG',defender)
  send()
  assert.equal(mirror.install,null)
  assert.equal(mirror.charges,3)
  assert.ok(host.action('KeyG',defender))
  host.tick(defender.install.duration+.04)
  send()
  assert.equal(mirror.install,null)
  assert.equal(mirror.charges,2)
  assert.equal(client.devices.length,1)
  assert.equal(client.devices[0].owner,mirror)
})

check('a breach on a panel with an ID above one byte survives the network round trip',assert=>{
  const {host,client,send}=fixture(5)
  send()
  const p=host.map.panels.find(p=>p.id>255&&p.kind==='wall')
  assert.ok(p)
  host.map.breach(host,p)
  const net=send()
  assert.equal(net.panels[0][0],p.id)
  assert.ok(p.removed>0)
  assert.deepEqual(client.map.panels[p.id].cells,p.cells)
  assert.equal(send().panels.length,0)
})
