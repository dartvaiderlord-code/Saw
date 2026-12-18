// Offline payload audit. Pass the dist folder and generated page if nonstandard.
import {readFileSync,readdirSync} from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'
const root=path.resolve(process.argv[2] || fileURLToPath(new URL('../dist/',import.meta.url)))
const artifact=process.argv[3] || new URL('Breakwater.html',import.meta.url)
const page=readFileSync(artifact,'utf8')
const scripts=new Map()
const tags=page.replace(/<script [^>]*id="(bw-[^"]+)">([\s\S]*?)<\/script>/g,(_,id,body)=>{scripts.set(id,body);return ''})
assert.deepEqual([...scripts.keys()],['bw-licenses','bw-resources','bw-runtime','bw-audio','bw-main'])
for(const id of ['bw-runtime','bw-audio','bw-main'])new Script(scripts.get(id))
const pack=JSON.parse(scripts.get('bw-resources'))
const assets=readdirSync(path.join(root,'assets')).sort().map(name=>'assets/'+name)
const files=[...assets,'mark.svg','grit.svg','lib/three-license.txt']
let embedded=0,credits=0,glbs=0,styles=0
for(const file of files){
 if(file.endsWith('.js'))continue
 const raw=readFileSync(path.join(root,file))
 if(file.endsWith('.txt')){
   assert(scripts.get('bw-licenses').includes(raw.toString('utf8')),file+' credit missing')
   credits++;continue
 }
 if(file.endsWith('.glb')){
   assert.equal(raw.toString('ascii',0,4),'glTF')
   assert.equal(raw.readUInt32LE(8),raw.length)
   const json=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12)))
   for(const data of [...(json.buffers||[]),...(json.images||[])])assert(!data.uri||data.uri.startsWith('data:'),'External gltf reference '+data.uri)
   glbs++
 }
 if(pack[file]){
   assert(raw.equals(Buffer.from(pack[file][1],'base64')),'Bytes differ '+file)
   embedded++
 }else {
   assert(tags.includes(raw.toString('base64')),'No copy of '+file)
   styles++
 }
}
for(const [,value] of tags.matchAll(/\b(?:src|href)="([^"]+)"/g))if(!/^(?:#|data:)/.test(value))throw Error('External attribute '+value.slice(0,120))
for(const [,value] of tags.matchAll(/url\(([^)]+)\)/g))if(!/^(?:#|data:)/.test(value))throw Error('External CSS '+value.slice(0,120))
for(const id of ['bw-main','bw-audio'])for(const suspect of ['import.meta','import("./','import(\'./','src="assets/']){
 if(scripts.get(id).includes(suspect))throw Error('Unresolved reference in '+id+' '+suspect)
}
console.log({embedded,styles,glbs,credits,sha256:createHash('sha256').update(page).digest('hex')})
