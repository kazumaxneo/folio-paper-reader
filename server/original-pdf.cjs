'use strict'
// Native desktop only. Never accept a filesystem path, URL, or executable name.
const fs=require('node:fs/promises'),path=require('node:path')
const max=128*1024*1024
module.exports=async function original(req,origin,end,desktop){
  if(!desktop||req.method!=='POST'||req.socket.remoteAddress!=='127.0.0.1'||
    req.headers.origin!==origin||req.headers['x-desk']!=='1'||req.headers['content-type']!=='application/pdf')return end(403)
  const chunks=[]
  let bytes=0
  try{
    for await(const data of req){
      bytes+=data.length
      if(bytes>max)return end(413)
      chunks.push(data)
    }
    const pdf=Buffer.concat(chunks)
    if(!pdf.subarray(0,1024).includes('%PDF-')||!pdf.subarray(-8192).includes('%%EOF'))return end(400)
    const dir=await fs.mkdtemp(path.join(desktop.app.getPath('temp'),'Folio-'))
    const file=path.join(dir,'Folio.pdf')
    await fs.writeFile(file,pdf,{flag:'wx',mode:0o600})
    const remove=async()=>{
      try{await fs.unlink(file);await fs.rmdir(dir)}catch{}
    }
    if(req.destroyed&&req.aborted){await remove();return end(400)}
    const err=await desktop.shell.openPath(file)
    if(err){await remove();return end(500)}
    // A separate reader can keep this open after Folio quits. Leave cleanup to the OS.
    return end(204)
  }catch{return end(500)}
}
