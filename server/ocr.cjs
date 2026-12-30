'use strict'
// The server accepts a bounded in-memory PNG, never an input path or remote URL.
const path=require('node:path')
let busy=false
async function ocr(req,res,json){
 if(busy)return json(409,{error:'別の画像を読み取り中です。'})
 busy=true
 let worker,timer,stop
 try{
   let input=''
   req.setEncoding('utf8')
   for await(const part of req){input+=part;if(input.length>18000000)return json(413,{error:'原文画像が大きすぎます。'})}
   const data=JSON.parse(input)?.png
   if(typeof data!=='string'||!data.startsWith('iVBORw0KGgo'))throw Error()
   const image=Buffer.from(data,'base64')
   if(image.length<40||image.toString('ascii',12,16)!=='IHDR'||image.readUInt32BE(16)>3050||image.readUInt32BE(20)>3050)throw Error()
   const {createWorker}=require('tesseract.js')
   const langPath=path.join(__dirname,'../node_modules/@tesseract.js-data/eng/4.0.0_best_int')
   const cancel=new Promise((resolve,reject)=>{stop=()=>reject(Error('cancel'))})
   res.once('close',stop)
   timer=setTimeout(stop,85000)
   const action=(async()=>{
     const w=await createWorker('eng',1,{langPath,cacheMethod:'none',gzip:true,errorHandler:()=>stop()})
     if(!timer||res.destroyed){await w.terminate();return}
     worker=w
     const {data}=await w.recognize(image)
     return {text:String(data.text||'').slice(0,60000),confidence:data.confidence}
   })()
   const result=await Promise.race([action,cancel])
   if(!res.destroyed)json(200,result)
 }catch{if(!res.destroyed)json(422,{error:'英語の文字を認識できませんでした。'})}
 finally{
   clearTimeout(timer);timer=null
   if(stop)res.off('close',stop)
   if(worker)await worker.terminate().catch(()=>{})
   busy=false
 }
}
module.exports=ocr
