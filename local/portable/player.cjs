// The renderer has no preload bridge or Node access. Serve only the shipped
// map of game files, never paths resolved from an incoming URL.
const {readFile}=require('node:fs/promises')
const {join}=require('node:path')
const HOME='breakwater://breakwater.invalid/'
const mime={
  'html':'text/html; charset=utf-8','js':'text/javascript; charset=utf-8',
  'css':'text/css; charset=utf-8','txt':'text/plain; charset=utf-8',
  'png':'image/png','svg':'image/svg+xml','webp':'image/webp','jpg':'image/jpeg',
  'glb':'model/gltf-binary','ttf':'font/ttf','woff2':'font/woff2','wav':'audio/wav','ogg':'audio/ogg'
}
const policy=[
  "default-src 'none'","base-uri 'none'","object-src 'none'","form-action 'none'",
  "script-src 'self'","style-src 'self' 'unsafe-inline'","font-src 'self'",
  "worker-src 'self' blob:","img-src 'self' blob: data:","connect-src 'self' blob: data:",
  "media-src 'self' blob:","frame-ancestors 'none'"
].join('; ')
function server(dir,files){
  const table=new Map(files.map(file=>[new URL(file,HOME).href,file]))
  table.set(HOME,'index.html')
  return async request=>{
    const file=table.get(request.url)
    if(!file||request.method!=='GET')return new Response(null,{status:404})
    try{
      const data=await readFile(join(dir,file))
      return new Response(data,{headers:{
        'Content-Type':mime[file.split('.').at(-1)],'Content-Length':String(data.length),
        'Content-Security-Policy':policy,'X-Content-Type-Options':'nosniff',
        'Cache-Control':'no-store','Referrer-Policy':'no-referrer'
      }})
    }catch{return new Response(null,{status:404})}
  }
}
function toggle(event,input,contents,window){
  if(!(input.key==='F11'||input.alt&&input.key==='Enter'))return
  event.preventDefault()
  if(input.type!=='keyDown'||input.isAutoRepeat)return
  // Keep the game's fullscreen button and its tooltip in sync with F11.
  contents.executeJavaScript('document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({navigationUI:"hide"})',true)
    .catch(()=>{if(!window.isDestroyed())window.setFullScreen(!window.isFullScreen())})
}
const permissions=new Set(['pointerLock','keyboardLock','fullscreen','clipboard-sanitized-write','local-network','local-network-access'])
function permit(contents,permission){
  return !!contents&&!contents.isDestroyed()&&contents.getURL()===HOME&&permissions.has(permission)
}
module.exports={HOME,mime,server,toggle,permit}
