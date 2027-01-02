'use strict'
const {app,BrowserWindow,Menu,shell,dialog,session,screen}=require('electron')
const fs=require('node:fs'),path=require('node:path')
app.setName('Folio')
if(process.platform==='win32')app.setAppUserModelId('org.folioreader.desktop')
process.env.FOLIO_PORT='18796'
if(process.platform==='darwin')process.env.PATH='/opt/homebrew/bin:/usr/local/bin:'+process.env.PATH
const geometry=path.join(app.getPath('userData'),'window.json')
let win,service,closing=false
if(!app.requestSingleInstanceLock())app.quit()
else {
 app.on('second-instance',()=>{if(win){win.restore();win.show();win.focus()}})
 app.on('web-contents-created',(_,contents)=>{
   function internal(url){try{return new URL(url).origin===service.origin}catch{return false}}
   function external(url){if(/^https?:\/\//i.test(url))shell.openExternal(url).catch(()=>{})}
   contents.setWindowOpenHandler(({url})=>{
     if(internal(url))return {action:'allow',overrideBrowserWindowOptions:{webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true}}}
     external(url);return {action:'deny'}
   })
   for(const event of ['will-navigate','will-redirect'])contents.on(event,(e,url)=>{
     if(!internal(url)){e.preventDefault();external(url)}
   })
   contents.on('will-attach-webview',e=>e.preventDefault())
 })
 app.whenReady().then(async()=>{
   // Keep downloaded weights outside signed application resources after an update.
   const portable=path.join(__dirname,'engine')
   process.env.FOLIO_ENGINE_DIR ||= fs.existsSync(portable)?portable:path.join(app.getPath('userData'),'engine')
   process.env.FOLIO_DESKTOP_EXE=app.getPath('exe')
   service=require('./server/service.cjs')
   await service.listen({app,shell})
   session.defaultSession.setPermissionRequestHandler((_,permission,cb)=>cb(permission==='clipboard-sanitized-write'))
   Menu.setApplicationMenu(Menu.buildFromTemplate([
     ...(process.platform==='darwin'?[{role:'appMenu'}]:[]),
     {label:'ファイル',submenu:[{role:'close',label:'閉じる'},{role:'quit',label:'終了'}]},
     {role:'editMenu',label:'編集'},
     {label:'表示',submenu:[{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},
     {role:'windowMenu',label:'ウインドウ'}
   ]))
   let bounds={width:1400,height:900}
   try{
     const last=JSON.parse(fs.readFileSync(geometry,'utf8'))
     if(screen.getDisplayMatching(last).workArea && screen.getAllDisplays().some(({workArea:r})=>last.x>=r.x && last.y>=r.y && last.x<r.x+r.width-100 && last.y<r.y+r.height-60))bounds=last
   }catch{}
   const area=screen.getDisplayMatching({x:0,y:0,...bounds}).workArea
   win=new BrowserWindow({...bounds,width:Math.min(bounds.width,area.width),height:Math.min(bounds.height,area.height),
     minWidth:780,minHeight:520,title:'Folio',show:false,backgroundColor:'#eff5f6',icon:path.join(__dirname,'Core/dist/paper.ico'),
     webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true}})
   win.once('ready-to-show',()=>win.show())
   win.on('close',()=>{
     try{fs.writeFileSync(geometry,JSON.stringify(win.getNormalBounds()))}catch{}
     session.defaultSession.flushStorageData()
   })
   win.on('closed',()=>{win=null;if(!closing)app.quit()})
   await win.loadURL(service.origin+'/paper')
 }).catch(e=>{dialog.showErrorBox('Folio',e.code==='EADDRINUSE'?'ポート18796が使用中です。':e.message);app.quit()})
 app.on('before-quit',()=>{closing=true})
 app.on('will-quit',()=>service?.stop())
}
