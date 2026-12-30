// Dictation always edits a draft. Sending it is a separate user action.
const voice=(()=>{
 const field=$('question'),row=$('send').parentElement
 row.insertAdjacentHTML('beforebegin','<div id="micStatus" hidden><span role="status"></span><button id="micCancel" type="button">取消</button></div>')
 $('send').insertAdjacentHTML('beforebegin','<button type="button" class="square" id="micButton" aria-label="音声入力" aria-pressed="false" title="音声入力">@mic@</button>')
 const button=$('micButton'),line=$('micStatus'),cancel=$('micCancel')
 let session=null,local=null,checked=false
 const isWindows=/Win/i.test(navigator.platform)
 const hint=isWindows?'入力欄で Windows キーと H を押して音声入力できます。':'お使いのキーボードの音声入力をご利用ください。'
 function draw(text='',recording=false){
   line.hidden=!text
   line.firstElementChild.textContent=text
   cancel.hidden=!session
   button.setAttribute('aria-pressed',String(recording))
   button.setAttribute('aria-label',recording?'録音を停止':'音声入力')
   button.title=recording?'停止して文字にする':'音声入力'
   button.innerHTML=recording?'@square@':'@mic@'
   button.disabled=!!session&&!recording
 }
 function clear(s){
   clearInterval(s.timer);clearTimeout(s.timeout);s.stream?.getTracks().forEach(t=>t.stop())
 }
 function abort(message=''){
   const s=session
   session=null
   if(s){
     clear(s);s.ctrl.abort()
     if(s.recorder?.state==='recording')s.recorder.stop()
     try{s.recognition?.abort()}catch{}
   }
   draw(message)
 }
 function insert(s,text){
   if(session!==s)return
   text=text.trim()
   if(!text)return abort('聞き取れませんでした。もう一度お話しください。')
   const [a,b]=s.value===field.value?[s.a,s.b]:[field.selectionStart,field.selectionEnd]
   const space=field.maxLength-field.value.length+(b-a)
   if(space<text.length)return abort('文字数の上限です。短く区切って入力してください。')
   abort()
   field.setRangeText(text,a,b,'end')
   field.dispatchEvent(new Event('input',{bubbles:true}))
   field.focus();field.scrollTop=field.scrollHeight
 }
 function clock(s){
   const start=Date.now()
   const update=()=>{
     if(s!==session)return
     const n=Math.floor((Date.now()-start)/1000)
     if(n>=45)return finish()
     draw('録音中　'+n+' / 45 秒',true)
   }
   update();s.timer=setInterval(update,1000)
 }
 function finish(){
   const s=session
   if(!s||s.finishing)return
   s.finishing=true;clearInterval(s.timer);draw('文字にしています…')
   if(s.recorder){
     s.recorder.stop();clear(s)
   }else if(s.recognition){
     s.recognition.stop()
     s.timeout=setTimeout(()=>{if(s===session)abort('音声認識がタイムアウトしました。')},12000)
   }
 }
 async function decode(s,chunks){
   if(s!==session)return
   try{
     const blob=new Blob(chunks)
     const ctx=new OfflineAudioContext(1,1,16000)
     const audio=await ctx.decodeAudioData(await blob.arrayBuffer())
     if(s!==session)return
     const pcm=new Int16Array(Math.min(45*16000,audio.length))
     const src=audio.getChannelData(0)
     for(let i=0;i<pcm.length;i++)pcm[i]=Math.round(Math.min(1,Math.max(-1,src[i]))*32767)
     const res=await fetch('/dictation',{method:'POST',signal:s.ctrl.signal,headers:{'Content-Type':'application/octet-stream'},body:pcm})
     const result=await res.json()
     if(s!==session)return
     if(res.ok&&result.text)insert(s,result.text)
     else abort(result.error||hint)
   }catch{if(s===session)abort('音声を変換できません。'+hint)}
 }
 async function record(s){
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,autoGainControl:false,noiseSuppression:false,echoCancellation:false},video:false})
   s.stream=stream
   if(s!==session){clear(s);return}
   const recorder=s.recorder=new MediaRecorder(stream),chunks=[]
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
   recorder.onerror=()=>{if(s===session)abort('録音を中止しました。'+hint)}
   recorder.onstop=()=>{clear(s);decode(s,chunks)}
   recorder.start();clock(s)
 }
 function browserRecognition(s){
   const Rec=window.SpeechRecognition||window.webkitSpeechRecognition
   if(!Rec)return abort(hint)
   if(!checked&&!confirm('ブラウザの音声認識を使います。音声がブラウザ提供元のサーバーに送られる場合があります。続けますか？'))return abort()
   checked=true
   const r=s.recognition=new Rec()
   r.continuous=true;r.lang='ja-JP';r.interimResults=false
   r.onresult=e=>{s.text=Array.from(e.results).filter(x=>x.isFinal).map(x=>x[0].transcript).join('')}
   r.onerror=e=>{if(session===s)abort(e.error==='not-allowed'?'マイクの使用を許可してください。':'音声認識を利用できません。'+hint)}
   r.onend=()=>{if(session===s)insert(s,s.text||'')}
   r.start();clock(s)
 }
 button.onclick=async()=>{
   if(session)return finish()
   field.focus()
   const s=session={a:field.selectionStart,b:field.selectionEnd,value:field.value,ctrl:new AbortController()}
   draw('マイクを準備中…')
   try{
     if(local===null&&isWindows&&location.protocol!=='file:'){
       try{
         const res=await fetch('/dictation',{signal:s.ctrl.signal})
         if(res.ok)local=!!(await res.json()).local
       }catch{}
     }
     if(session!==s)return
     if(local&&window.MediaRecorder&&window.OfflineAudioContext&&navigator.mediaDevices?.getUserMedia)await record(s)
     else browserRecognition(s)
   }catch(e){if(session===s)abort(e.name==='NotAllowedError'?'マイクの使用を許可してください。':'マイクを使用できません。'+hint)}
 }
 cancel.onclick=()=>abort()
 new MutationObserver(()=>{if(desk.hidden)abort()}).observe(desk,{attributes:true,attributeFilter:['hidden']})
 new MutationObserver(()=>{if(modal.open&&session)abort()}).observe(modal,{attributes:true,attributeFilter:['open']})
 document.addEventListener('visibilitychange',()=>{if(document.hidden)abort()})
 addEventListener('pagehide',()=>abort())
 return {abort,active:()=>!!session,finish}
})()
