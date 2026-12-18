import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,readdirSync,lstatSync} from 'node:fs'
import vm from 'node:vm'
import {EventEmitter} from 'node:events'
import * as path from 'node:path'
import player from './player.cjs'

const dist=join(import.meta.dirname,'../../dist')
const files=readdirSync(dist,{recursive:true}).filter(f=>lstatSync(join(dist,f)).isFile()).map(s=>s.replaceAll('\\','/'))
const {HOME,server,permit,toggle}=player
const serve=server(dist,files)
const request=url=>serve(new Request(url))

test('All resources, module workers, typefaces and models resolve via the application origin',async()=>{
  const page=await request(HOME)
  assert.equal(page.status,200)
  assert.match(page.headers.get('content-security-policy'),/script-src 'self'/)
  assert.equal(await page.text(),readFileSync(join(dist,'index.html'),'utf8'))
  for(const file of files){
    const reply=await request(new URL(file,HOME))
    assert.equal(reply.status,200)
    assert.ok(reply.headers.get('content-type')?.length)
    assert.deepEqual(Buffer.from(await reply.arrayBuffer()),readFileSync(join(dist,file)))
  }
})
test('No arbitrary files or network endpoints are exposed',async()=>{
  for(const url of [HOME+'main.cjs',HOME+'package.json',HOME+'../../../../secret.txt',
    HOME+'assets/%2e%2e/%2e%2e/main.cjs','file:///C:/Windows/win.ini','https://example.org/']){
    assert.equal((await request(url)).status,404)
  }
  assert.equal((await serve(new Request(HOME,{method:'POST'}))).status,404)
})
test('Pointer lock and invitation copying work exclusively for the game',()=>{
  const win={getURL:()=>HOME,isDestroyed:()=>false}
  for(const permission of ['pointerLock','fullscreen','clipboard-sanitized-write']){
    assert.equal(permit(win,permission),true)
    assert.equal(permit({...win,getURL:()=>HOME+'other'},permission),false)
    assert.equal(permit(null,permission),false)
  }
  for(const permission of ['clipboard-read','openExternal','media','camera','display-capture','geolocation','fileSystem']){
    assert.equal(permit(win,permission),false)
  }
})
test('F11 and Alt+Enter toggle only once per key press. Enter and Alt+F4 remain available',async()=>{
  let requested=0,denied=0,native=0
  const wc={executeJavaScript:(code,user)=>{
    assert.equal(user,true)
    assert.match(code,/documentElement.requestFullscreen/)
    requested++
    return Promise.reject(new Error('No HTML fullscreen'))
  }}
  const window={isDestroyed:()=>false,isFullScreen:()=>false,setFullScreen:state=>{if(state)native++}}
  const key=(name,alt=false,isAutoRepeat=false,type='keyDown')=>toggle(
    {preventDefault:()=>denied++},{key:name,alt,isAutoRepeat,type},wc,window)
  key('F11');key('F11',false,true);key('F11',false,false,'keyUp')
  key('Enter',true);key('Enter');key('F4',true)
  await Promise.resolve()
  assert.deepEqual({requested,denied,native},{requested:2,denied:4,native:2})
})
test('Startup policy for a sandboxed player window and blocked navigation',async()=>{
  const session=new EventEmitter()
  const app=new EventEmitter()
  let setup,window,config,scheme,entry,allowed,hasSandbox=false
  Object.assign(session,{protocol:{handle:(_,fn)=>{entry=fn}},
    setPermissionRequestHandler:()=>{},setPermissionCheckHandler:fn=>{allowed=fn}})
  Object.assign(app,{setName:()=>{},setAppUserModelId:()=>{},enableSandbox:()=>{hasSandbox=true},
    whenReady:()=>({then:fn=>{setup=fn;return Promise.resolve()}})})
  class BrowserWindow extends EventEmitter{
    constructor(options){
      super();window=this;config=options
      this.webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler:fn=>{this.opener=fn}})
    }
    setMenu(menu){assert.equal(menu,null)}
    loadURL(url){this.address=url}
  }
  const electron={app,BrowserWindow,Menu:{setApplicationMenu:()=>{}},
    protocol:{registerSchemesAsPrivileged:v=>{scheme=v[0]}},session:{defaultSession:session},
    screen:{getPrimaryDisplay:()=>({workAreaSize:{width:1918,height:783}})}}
  const deps={electron,'node:path':path,'./files.json':files,'./player.cjs':player}
  vm.runInNewContext(readFileSync(join(import.meta.dirname,'main.cjs'),'utf8'),
    {require:id=>deps[id],__dirname:import.meta.dirname})
  await setup()
  assert.ok(hasSandbox&&scheme.privileges.secure&&scheme.privileges.standard&&scheme.privileges.supportFetchAPI)
  assert.equal(window.address,HOME)
  assert.equal(typeof entry,'function')
  assert.equal(allowed,permit)
  assert.equal(window.opener({url:'https://example.org/'}).action,'deny')
  for(const event of ['will-navigate','will-redirect','will-attach-webview']){
    let blocked=false
    window.webContents.emit(event,{preventDefault:()=>blocked=true})
    assert.ok(blocked)
  }
  const p=config.webPreferences
  assert.ok(p.webgl&&p.sandbox&&p.contextIsolation&&p.webSecurity&&!p.nodeIntegration&&!p.webviewTag)
})
