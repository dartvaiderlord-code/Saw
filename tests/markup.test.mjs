import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

test('every DOM id is unique, including symbols, and the pause controls belong to the dialog',()=>{
  const text=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8')
  const ids=new Set()
  for(const [,id] of text.matchAll(/\bid="([^"]+)"/g)) {
    assert(!ids.has(id),'Duplicate id '+id)
    ids.add(id)
  }
  for(const [,ref] of text.matchAll(/href="#([^"]+)"/g)) assert(ids.has(ref))
  assert.match(text,/<div id="pause" hidden>\s*<button [^>]+id="resume"/)
})
