'use strict'
// Use only official, pinned llama.cpp release assets. No installer, elevated
// privileges, shell commands or global PATH changes are required.
const fs=require('node:fs')
const path=require('node:path')
const {promisify}=require('node:util')
const run=promisify(require('node:child_process').execFile)
const releases={
  'win32-x64':{tag:'b13368',file:'llama-b13368-bin-win-vulkan-x64.zip',size:30696248,
    sha:'77549767d85ad0fa04d8c5823394baad7b24ee032e2f444b065c65d51e125a07',backend:'Vulkan'},
  'darwin-arm64':{tag:'b13368',file:'llama-b13368-bin-macos-arm64.tar.gz',size:17629551,
    sha:'615d610946ca893197d29d6fe4fced29db4a65aafc06c6883617902cdf8b066c',backend:'Metal'},
  'darwin-x64':{tag:'b10000',file:'llama-b10000-bin-macos-x64.tar.gz',size:11030229,
    sha:'09c292d995de9fb09c60cb37e563b79d4605d41b78f3de4cb39eb84e2fecb1e8',backend:'CPU'}
}
function runtime(engine,platform=process.platform,arch=process.arch){
  const win=platform==='win32'
  const asset=releases[platform+'-'+arch]
  const exe=win?'llama-server.exe':'llama-server'
  const dir=asset&&path.join(engine,asset.tag+'-'+platform+'-'+arch)
  const command=asset&&path.join(dir,exe)
  const spec=asset?{size:asset.size,backend:asset.backend,build:asset.tag}:null
  async function install(receive,signal,progress){
    if(!asset)throw Error('この端末では実行エンジンを自動導入できません。')
    if(fs.existsSync(dir))throw Error('エンジンの保存先に既存のフォルダがあります。中身を確認してください。')
    fs.mkdirSync(engine,{recursive:true})
    const disk=await fs.promises.statfs(engine)
    if(disk.bavail*disk.bsize<asset.size+256*1024*1024)throw Error('エンジンを展開する空き容量がありません。')
    const stage=await fs.promises.mkdtemp(path.join(engine,'.llama-'))
    try{
      const archive=path.join(stage,asset.file)
      const unpacked=path.join(stage,'bin')
      const source='https://github.com/ggml-org/llama.cpp/releases/download/'+asset.tag+'/'+asset.file
      await receive({...asset,source},archive,signal,progress,'engine')
      signal.throwIfAborted()
      progress({phase:'extract'})
      // Extract only after matching the entire archive to the release digest.
      const tar=win?path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'):'/usr/bin/tar'
      await fs.promises.mkdir(unpacked)
      const opts={cwd:stage,windowsHide:true,signal,timeout:45000,maxBuffer:256*1024}
      try{
        await run(tar,['-xf',archive,'-C',unpacked],opts)
      }catch{signal.throwIfAborted();throw Error('実行エンジンを展開できません。端末の tar と空き容量を確認してください。')}
      const root=win?unpacked:path.join(unpacked,'llama-'+asset.tag)
      const candidate=path.join(root,exe)
      try{
        if(!fs.lstatSync(candidate).isFile())throw Error()
        const {stdout,stderr}=await run(candidate,['--version'],{...opts,cwd:root,timeout:15000})
        if(!(stdout+stderr).includes(asset.tag.slice(1)))throw Error()
      }catch{signal.throwIfAborted();throw Error('実行エンジンの動作を確認できません。OSと対応機種を確認してください。')}
      signal.throwIfAborted()
      await fs.promises.rename(root,dir)
    }finally{
      // Only this installation's unique staging directory, never a user's model.
      await fs.promises.rm(stage,{force:true,recursive:true,maxRetries:3}).catch(()=>{})
    }
  }
  return {command,spec,install}
}
module.exports={runtime}
