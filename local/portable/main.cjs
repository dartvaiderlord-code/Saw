const {app,BrowserWindow,Menu,protocol,session,screen,dialog}=require('electron')
const {join}=require('node:path')
const {HOME,server,permit,toggle}=require('./player.cjs')

app.setName('Breakwater')
app.setAppUserModelId('Breakwater.Desktop.Portable')
app.enableSandbox()
protocol.registerSchemesAsPrivileged([{scheme:'breakwater',privileges:{
  standard:true,secure:true,corsEnabled:true,supportFetchAPI:true
}}])
let win
app.on('window-all-closed',()=>app.quit())
async function start(){
  Menu.setApplicationMenu(null)
  const local=session.defaultSession
  local.protocol.handle('breakwater',server(join(__dirname,'game'),require('./files.json')))
  local.setPermissionRequestHandler((wc,permission,done)=>done(permit(wc,permission)))
  local.setPermissionCheckHandler(permit)
  local.on('will-download',event=>event.preventDefault())
  const area=screen.getPrimaryDisplay().workAreaSize
  win=new BrowserWindow({
    title:'BREAKWATER',show:false,backgroundColor:'#04151d',
    width:Math.floor(area.width*.93),height:Math.floor(area.height*.93),
    minWidth:Math.min(800,area.width),minHeight:Math.min(500,area.height),
    fullscreenable:true,autoHideMenuBar:true,
    webPreferences:{
      contextIsolation:true,sandbox:true,webSecurity:true,nodeIntegration:false,
      nodeIntegrationInWorker:false,webviewTag:false,devTools:false,webgl:true,
      spellcheck:false,navigateOnDragDrop:false,allowRunningInsecureContent:false,
      autoplayPolicy:'no-user-gesture-required'
    }
  })
  win.setMenu(null)
  const wc=win.webContents
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('will-navigate',event=>event.preventDefault())
  wc.on('will-redirect',event=>event.preventDefault())
  wc.on('will-attach-webview',event=>event.preventDefault())
  wc.on('before-input-event',(event,input)=>toggle(event,input,wc,win))
  win.once('ready-to-show',()=>win.show())
  wc.on('render-process-gone',(_event,details)=>{
    if(details.reason!=='clean-exit'&&!win.isDestroyed()){
      dialog.showErrorBox('BREAKWATER','Не удалось продолжить отрисовку. Перезапустите игру и попробуйте лёгкую графику.')
      app.quit()
    }
  })
  await win.loadURL(HOME)
}
app.whenReady().then(start).catch(error=>{
  dialog.showErrorBox('BREAKWATER','Не удалось открыть игру. Распакуйте архив целиком в новую папку.\n\n'+error.message)
  app.quit()
})
