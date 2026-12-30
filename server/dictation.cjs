'use strict'
// Windows desktop speech engine. No network calls, file recording or microphone
// access here. Accept only bounded mono 16-bit/16 kHz samples from this app.
const {spawn}=require('node:child_process')
const path=require('node:path')
const maxBytes=46*32000
const init=String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$recognizer=[System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object {$_.Culture.Name -eq 'ja-JP'} | Select-Object -First 1
if(!$recognizer){exit 2}
`
const decode=String.raw`
$stream=New-Object System.IO.MemoryStream
[Console]::OpenStandardInput().CopyTo($stream)
$stream.Position=0
$engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($recognizer)
try{
  $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
  $format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
  $engine.SetInputToAudioStream($stream,$format)
  $engine.InitialSilenceTimeout=[TimeSpan]::FromSeconds(12)
  for($i=0;$i -lt 80;$i++){
    try{$result=$engine.Recognize()}catch [System.InvalidOperationException]{if($i -gt 0){break};throw}
    if(!$result){break}
    [Console]::Write($result.Text)
  }
}finally{$engine.Dispose();$stream.Dispose()}
`
function engine(pcm,signal){
  if(process.platform!=='win32')return Promise.reject(Error())
  return new Promise((resolve,reject)=>{
    const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
    const ps=spawn(exe,['-NoLogo','-NonInteractive','-NoProfile','-Command',init+(pcm?decode:'')],{
      signal,windowsHide:true,timeout:pcm?45000:4500,stdio:['pipe','pipe','ignore']
    })
    let output=''
    ps.stdout.setEncoding('utf8')
    ps.stdout.on('data',s=>{output+=s;if(output.length>8000)ps.kill()})
    ps.once('error',reject)
    ps.stdin.on('error',()=>{})
    ps.stdin.end(pcm)
    ps.once('close',code=>code===0?resolve(output.trim()):reject(Error()))
  })
}
let speechReady,working=false
function supported(){
  speechReady??=engine(null).then(()=>true,()=>false)
  return speechReady
}
async function route(req,res,sameOrigin){
  const send=(s,x)=>{if(!res.destroyed){res.statusCode=s;res.end(JSON.stringify(x))}}
  res.setHeader('Content-Type','application/json; charset=utf-8')
  if(req.method==='GET')return send(200,{local:await supported()})
  if(!sameOrigin||req.method!=='POST'||req.headers['content-type']!=='application/octet-stream')return send(403,{})
  const n=Number(req.headers['content-length'])
  if(!Number.isSafeInteger(n)||n<3200||n>maxBytes||n%2)return send(400,{error:'録音時間を確認してください。'})
  if(!await supported())return send(400,{error:'Windowsの日本語音声認識が必要です。'})
  if(working)return send(409,{error:'音声認識が進行中です。'})
  working=true
  const abort=new AbortController()
  res.once('close',()=>abort.abort())
  try{
    const chunks=[]
    let size=0
    for await(const chunk of req){
      size+=chunk.length
      if(size>n)return send(413,{})
      chunks.push(chunk)
    }
    if(size!==n||res.destroyed)return
    const text=await engine(Buffer.concat(chunks),abort.signal)
    if(text)send(200,{text})
    else send(422,{error:'音声を聞き取れませんでした。もう一度お話しください。'})
  }catch{send(503,{error:'音声認識を開始できません。Windows の日本語音声認識を確認してください。'})}
  finally{working=false}
}
module.exports={route,busy:()=>working}
