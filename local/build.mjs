// Build Breakwater.html without a service worker or server.
// Node + esbuild only, static, deterministic, no network needed after npm ci.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {build} from 'esbuild'
const here=path.dirname(fileURLToPath(import.meta.url))
const root=path.resolve(process.argv[2] || path.join(here,'..','dist'))
const out=path.resolve(process.argv[3] || path.join(here,'Breakwater.html'))
const read=(file,encoding='utf8')=>fs.readFileSync(path.join(root,file),encoding)
const assets=fs.readdirSync(path.join(root,'assets')).sort().map(s=>'assets/'+s)
const mime={png:'image/png',webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg',svg:'image/svg+xml',glb:'model/gltf-binary',ttf:'font/ttf',woff2:'font/woff2',wav:'audio/wav',ogg:'audio/ogg'}
function payload(file){
  const type=mime[file.split('.').pop()]
  if(!type)throw new Error('Missing MIME type for '+file)
  return [type,read(file,'base64')]
}
const embedded=new Set()
function data(file){
  const [type,b64]=payload(file)
  embedded.add(file)
  return 'data:'+type+';base64,'+b64
}
function replaceCSS(_,file){
  const css=read(file).replace(/url\(["']?([^"')]+)["']?\)/g,(s,ref)=>ref.startsWith('#')||ref.startsWith('data:')?s:'url('+data(path.posix.join(path.posix.dirname(file),ref))+')')
  return '<style>\n'+css+'\n</style>'
}
let html=read('index.html')
  .replace(/<link rel="preload"[^>]*>/g,'')
  .replace(/<link rel="stylesheet" href="([^"]+)">/g,replaceCSS)
  .replace(/((?:href|src)=")mark\.svg"/g,(_,pre)=>pre+data('mark.svg')+'"')
const blobs={}
for(const name of assets){
  if(embedded.has(name)||/\.(js|txt)$/.test(name))continue
  blobs[name]=payload(name)
}
const credits=['lib/three-license.txt',...assets.filter(s=>s.endsWith('.txt'))]
  .map(file=>'━━ '+file+' ━━\n'+read(file)).join('\n\n')
function script(id,content,type='text/javascript'){
  return '<script type="'+type+'" id="'+id+'">\n'+content.replace(/<\/script/gi,'<\\/script')+'\n</script>'
}
const loader=String.raw`
const bwEmbeddedAsset=(()=>{
  const packed=JSON.parse(document.getElementById('bw-resources').textContent)
  document.getElementById('bw-resources').remove()
  const urls=Object.create(null)
  return path=>{
    const key=path.replace(/^\.\//,'')
    if(urls[key])return urls[key]
    const pair=packed[key]
    if(!pair)throw new Error('Missing resource: '+key)
    let bytes
    if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(pair[1])
    else{
      const raw=atob(pair[1])
      bytes=new Uint8Array(raw.length)
      for(let i=0;i<raw.length;++i)bytes[i]=raw.charCodeAt(i)
    }
    delete packed[key]
    return urls[key]=URL.createObjectURL(new Blob([bytes],{type:pair[0]}))
  }
})()
let bwAudioWorker
function bwWorkerURL(){
  return bwAudioWorker ||= URL.createObjectURL(new Blob([document.getElementById('bw-audio').textContent],{type:'text/javascript'}))
}
`
const inject={
 name:'breakwater-file-assets',
 setup(ctx){
   ctx.onLoad({filter:/\.js$/},({path:file})=>{
     if(path.dirname(file)!==root)return
     const name=path.basename(file)
     if(name==='sound.js' && ctx.initialOptions.entryPoints[0]!=='sound.js')
       return {contents:'export const Sound=BWAudio.Sound'}
     let src=read(name)
     src=src.replace(/new URL\(([^,\n]+),\s*import\.meta\.url\)\.href/g,(_,expr)=>'bwEmbeddedAsset('+expr+')')
       .replace(/new Worker\(import\.meta\.url,\s*\{type:'module'\}\)/g,'new Worker(bwWorkerURL())')
       .replace(/src="(assets\/[^"\n]+)"/g,(_,expr)=>"src=\"'+bwEmbeddedAsset('"+expr+"')+'\"")
     if(src.includes('import.meta.'))throw new Error('Unmapped import.meta in '+name)
     return {contents:src,loader:'js'}
   })
 }
}
async function bundle(name,extra={}){
 const result=await build({absWorkingDir:root,entryPoints:[name],bundle:true,write:false,
   platform:'browser',format:'iife',charset:'utf8',target:'es2021',
   legalComments:'inline',plugins:[inject],...extra})
 if(result.warnings.length)throw new Error(result.warnings[0].text)
 return result.outputFiles[0].text
}
const audio=await bundle('sound.js',{globalName:'BWAudio'})
const main=await bundle('main.js')
if(!audio.includes('bwWorkerURL()')||!main.includes('BWAudio.Sound'))throw new Error('Unexpected audio bindings')
const entry='<script type="module" src="main.js"></script>'
if(!html.includes(entry))throw Error('Entry point not found')
html=html.replace(entry,()=>[
 script('bw-licenses',credits,'text/plain'),
 script('bw-resources',JSON.stringify(blobs),'application/json'),
 script('bw-runtime',loader),script('bw-audio',audio),script('bw-main',main)
].join('\n'))
fs.writeFileSync(out+'.tmp',html)
fs.renameSync(out+'.tmp',out)
console.log(out,Buffer.byteLength(html),'bytes',Object.keys(blobs).length+embedded.size,'resources','sha256',createHash('sha256').update(html).digest('hex'))
