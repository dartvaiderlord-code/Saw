// The application and the simulation use the same modules as the site.
// Only the window, graphics bindings, sound backend and UI are different.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
const root=path.dirname(fileURLToPath(import.meta.url))
const dist=path.join(root,'../../dist')
if(!process.argv[2])throw Error('Expected path of runtime folder')
const runtime=path.resolve(process.argv[2])
fs.mkdirSync(runtime,{recursive:true})
await build({
  entryPoints:[path.resolve(root,process.argv[3]||'game.js')],
  outfile:path.join(runtime,'game.cjs'),bundle:true,platform:'node',target:'node22',
  format:'cjs',external:['*.node','@napi-rs/canvas','node-web-audio-api'],
  banner:{js:"const assetBase=require('node:url').pathToFileURL(require('node:path').join(__dirname,'game.cjs')).href;"},
  define:{'import.meta.url':'assetBase'},
  plugins:[{name:'local-three',setup(build){
    build.onResolve({filter:/^three(\/|$)/},({path:p})=>({path:path.join(dist,'lib',p==='three'?'three.module.min.js':p.slice(6))}))
  }}]
})
fs.cpSync(path.join(dist,'assets'),path.join(runtime,'assets'),{recursive:true})
fs.copyFileSync(path.join(dist,'lib/three-license.txt'),path.join(runtime,'three-license.txt'))
