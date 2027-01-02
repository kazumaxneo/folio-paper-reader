'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {execFile,spawn}=require('node:child_process')
const run=require('node:util').promisify(execFile)
const windows=process.env.SystemRoot||'C:\\Windows'

// Only the native picker on this machine supplies a new path. Paths are
// never interpolated in commands or accepted as browser input.
async function choose(start,signal){
  const options={signal,windowsHide:true,timeout:300000}
  if(process.platform==='win32'){
    const script=`
      $ErrorActionPreference='Stop'
      [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
      Add-Type -AssemblyName System.Windows.Forms
      [System.Windows.Forms.Application]::EnableVisualStyles()
      $dialog=New-Object System.Windows.Forms.FolderBrowserDialog
      $owner=New-Object System.Windows.Forms.Form
      try {
        $owner.TopMost=$true
        $dialog.Description='Folio のモデル保存先を選択してください。保存済みのモデルは移動しません。'
        $dialog.SelectedPath=$env:FOLIO_PICK_START
        if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {
          [Console]::Write($dialog.SelectedPath)
        }
      } finally { $dialog.Dispose(); $owner.Dispose() }`
    const exe=path.join(windows,'System32','WindowsPowerShell','v1.0','powershell.exe')
    const {stdout}=await run(exe,['-NoLogo','-NoProfile','-NonInteractive','-STA','-WindowStyle','Hidden','-Command',script],
      {...options,env:{...process.env,FOLIO_PICK_START:start}})
    return stdout
  }
  if(process.platform==='darwin'){
    const script=`on run argv
try
  set here to POSIX file (item 1 of argv) as alias
  activate
  return POSIX path of (choose folder with prompt "Folio のモデル保存先を選択してください。保存済みのモデルは移動しません。" default location here)
on error number -128
  return ""
end try
end run`
    const {stdout}=await run('/usr/bin/osascript',['-e',script,start],options)
    return stdout.replace(/\n$/,'')
  }
  try{
    const {stdout}=await run('/usr/bin/zenity',['--file-selection','--directory','--title=Folio のモデル保存先','--filename='+start+path.sep],options)
    return stdout.replace(/\n$/,'')
  }catch(e){if(e.code===1)return '';throw e}
}
async function open(dir,file){
  const win=process.platform==='win32',mac=process.platform==='darwin'
  const exe=win?path.join(windows,'explorer.exe'):mac?'/usr/bin/open':'/usr/bin/xdg-open'
  const args=file&&(win||mac)?[win?'/select,':'-R',file]:[dir]
  await new Promise((resolve,reject)=>{
    const child=spawn(exe,args,{windowsHide:true,stdio:'ignore'})
    child.once('error',reject)
    child.once('spawn',()=>{child.unref();resolve()})
  })
}
function location(engine){
  const home=path.resolve(engine)
  const config=path.join(home,'.folio-model-folder.json')
  let dir=home
  try{
    const saved=JSON.parse(fs.readFileSync(config,'utf8')).path
    dir=typeof saved==='string'&&path.isAbsolute(saved)?saved:null
  }catch(e){if(e.code!=='ENOENT')dir=null}
  function state(){
    let available=false
    try{available=!!dir&&fs.statSync(dir).isDirectory()}
    catch(e){available=dir===home&&e.code==='ENOENT'}
    return {path:dir||'',isDefault:dir===home,available}
  }
  function ensure(){
    if(dir===home)fs.mkdirSync(home,{recursive:true})
    if(!state().available)throw Error('保存先が見つかりません。ドライブの接続または保存先を確認してください。')
    return dir
  }
  function set(next){
    if(next===home){
      try{fs.unlinkSync(config)}catch(e){if(e.code!=='ENOENT')throw e}
    }else{
      fs.mkdirSync(home,{recursive:true})
      const tmp=config+'.'+randomUUID()
      try{
        fs.writeFileSync(tmp,JSON.stringify({path:next}),{flag:'wx',mode:0o600})
        fs.renameSync(tmp,config)
      }finally{try{fs.unlinkSync(tmp)}catch{}}
    }
    dir=next
  }
  return {home,state,ensure,set,get dir(){return dir}}
}
// Scan only Folio installation layouts adjacent to the running desktop app.
// The result is a read-only search path for GGUF weights, never for executables.
function previous(executable,home){
  if(!executable)return []
  const dirs=new Set()
  function add(dir){
    if(!dir||!path.isAbsolute(dir)||/^[\\/]{2}/.test(dir)||path.resolve(dir)===path.resolve(home))return
    try{if(fs.statSync(dir).isDirectory())dirs.add(dir)}catch{}
  }
  function engine(dir){
    add(dir)
    try{add(JSON.parse(fs.readFileSync(path.join(dir,'.folio-model-folder.json'),'utf8')).path)}catch{}
  }
  let here=path.dirname(executable)
  if(path.basename(here)==='MacOS')here=path.resolve(here,'../..')
  const parent=path.dirname(here)
  const places=new Set([here,parent])
  if(/^folio(?:$|[-_. ])/i.test(path.basename(parent)))places.add(path.dirname(parent))
  for(const base of places){
    add(base)
    add(path.join(base,'models'))
    engine(path.join(base,'engine'))
    try{
      const names=fs.readdirSync(base,{withFileTypes:true})
        .filter(e=>e.isDirectory()&&/^folio(?:$|[-_. 0-9])/i.test(e.name))
        .map(e=>e.name).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))
      for(const name of names.slice(0,60)){
        const root=path.join(base,name)
        for(const f of [root,path.join(root,'Folio'),path.join(root,'Folio.app')]){
          for(const suffix of ['engine','resources/app/engine','Contents/Resources/app/engine','runtime/engine']){
            engine(path.join(f,suffix))
          }
          add(path.join(f,'models'))
        }
      }
    }catch{}
  }
  return [...dirs]
}
module.exports={choose,open,location,previous}
