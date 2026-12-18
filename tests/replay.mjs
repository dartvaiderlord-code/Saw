import assert from 'node:assert/strict'
import {Game} from '../dist/sim.js'
import {until} from './checks.mjs'
import {aim} from './aim.mjs'

const input = {forward:0,right:0,walk:false,fire:false,use:false,aim:false}
export const dt = 1/60
export const ticks = seconds => Math.ceil(seconds / dt)
export function step(game, keys={}, seconds=dt) {
  const keysDown={...input,...keys}
  for(let i=0;i<ticks(seconds);i++) game.tick(dt,keysDown)
}
export function reach(game, property, seconds=100, keys={}) {
  const [field,wanted]=Object.entries(property)[0]
  return until(() => game[field]===wanted, () => step(game,keys), ticks(seconds),
    () => 'expected '+field+'='+wanted+' after '+seconds+'s. Got '+game[field]+' ('+game.reason+')')
}
export function match(live=true) {
  const g=new Game('match')
  g.botAI=()=>({})
  if(live) reach(g,{phase:'live'},20)
  return g
}
export function range() {
  const g=new Game('range')
  const target=g.actors.slice(1).sort((a,b)=>Math.abs(a.x-g.player.x)-Math.abs(b.x-g.player.x))[0]
  return {g,target}
}
export function shoot(game,target,zone,weapon) {
  const player=game.player
  if(player.weapon!==weapon) {
    game.select(weapon)
    assert.equal(player.weapon,weapon)
  }
  step(game,{aim:true},1.6)
  game.events.splice(0)
  Object.assign(player,aim(player,target,zone))
  step(game,{aim:true,fire:true})
  const shots=game.events.filter(e=>e.type==='shot'&&e.id===player.id)
  assert.equal(shots.length,1,JSON.stringify(game.events))
  const hits=game.events.filter(e=>e.type==='hit'&&e.id===player.id)
  assert.ok(hits.length<=1,'Only one collision per bullet')
  if (hits.length) {
    const {x,y,z,dx,dy,dz,nx,ny,nz}=hits[0]
    const {tx,ty,tz}=shots[0]
    assert.deepEqual([x,y,z],[tx,ty,tz],'tracer ends at impact')
    assert.ok(Math.abs(Math.hypot(dx,dy,dz)-1)<1e-6,'unit shot direction')
    assert.ok(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-6,'unit impact normal')
    assert.ok(dx*nx+dy*ny+dz*nz<0,'impact faces incoming bullet')
  }
  return hits[0]
}
export function next(g) {
  const round=g.round
  reach(g,{round:round+1},12)
  assert.equal(g.phase,'buy')
}
