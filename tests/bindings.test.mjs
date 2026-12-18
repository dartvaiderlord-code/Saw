import {check} from './checks.mjs'
import {bind,bindable,bindings,remap,keyLabels,keyName,resetBindings} from '../dist/bindings.js'

check('Shift walks in Siege, sprints elsewhere and retains legacy Alt walk',assert=>{
  for(const mode of ['siege','dm','br','range','match']){
    const opts={}
    for(const side of ['Left','Right']){
      assert.equal(remap(opts,mode,'Shift'+side),mode==='siege'?'AltLeft':'ShiftLeft')
      assert.equal(remap(opts,mode,'Alt'+side),'AltLeft')
    }
    assert.equal(keyLabels(opts,mode).move,'WASD')
    assert.equal(keyLabels(opts,mode).Mouse0,'ЛКМ')
    assert.equal(keyLabels(opts,mode).Mouse2,'ПКМ')
    const rows=bindings(opts,mode)
    assert.equal(new Set(rows.map(r=>r.physical)).size,rows.length)
    for(const r of rows)assert.equal(remap(opts,mode,r.physical),r.code)
  }
})

check('swaps survive persistence and movement, mouse and combat prompts update together',assert=>{
  const o={}
  assert.ok(bind(o,'siege','KeyS','KeyW'))
  assert.ok(bind(o,'siege','Mouse0','Mouse2'))
  assert.ok(bind(o,'siege','AltLeft','Mouse3'))
  assert.ok(bind(o,'siege','KeyG','AltRight'))
  assert.ok(bind(o,'dm','Mouse0','KeyW'))
  const restored=JSON.parse(JSON.stringify(o))
  for(const opts of [o,restored]){
    assert.equal(remap(opts,'siege','KeyS'),'KeyW')
    assert.equal(remap(opts,'siege','KeyW'),'KeyS')
    assert.equal(remap(opts,'siege','Mouse0'),'Mouse2')
    assert.equal(remap(opts,'siege','Mouse2'),'Mouse0')
    assert.equal(remap(opts,'siege','ShiftLeft'),'')
    assert.equal(remap(opts,'siege','AltLeft'),'KeyG')
    assert.equal(remap(opts,'siege','Mouse3'),'AltLeft')
    assert.equal(keyLabels(opts,'siege').G,'Alt')
    assert.equal(keyLabels(opts,'siege').move,'SAWD')
    assert.equal(keyLabels(opts,'siege').Mouse0,'ПКМ')
    assert.equal(keyLabels(opts,'siege').AltLeft,keyName('Mouse3'))
    for(const mode of ['dm','range','match','br']){
      assert.equal(remap(opts,mode,'Mouse0'),'KeyW')
      assert.equal(remap(opts,mode,'KeyW'),'Mouse0')
    }
    resetBindings(opts,'siege')
    assert.equal(remap(opts,'siege','Mouse0'),'Mouse0')
    assert.equal(remap(opts,'br','Mouse0'),'KeyW')
  }
})

check('invalid bindings never hijack pause, disable a second action or inject markup',assert=>{
  const opts={bindings:{siege:{KeyW:'KeyS'},other:{KeyG:'Escape',KeyW:'<em>'}}}
  for(const mode of ['siege','other']){
    for(const k of ['Escape','KeyP','F11','MetaLeft',null,'<em>']){
      assert.equal(bindable(k),false)
      assert.equal(bind(opts,mode,'KeyW',k),false)
    }
    assert.equal(bind(opts,mode,'Unknown','KeyK'),false)
    assert.equal(remap(opts,mode,'KeyW'),'KeyW')
    assert.equal(remap(opts,mode,'KeyS'),'KeyS')
    assert.equal(keyLabels(opts,mode).W,'W')
  }
})
