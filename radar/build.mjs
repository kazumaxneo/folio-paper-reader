import {build} from 'esbuild'
import fs from 'node:fs'
const dist='../Core/dist'
fs.writeFileSync(dist+'/index.html','<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="/paper.ico"><link rel="stylesheet" href="/radar.css"><title>Paper Radar × Folio ｜ 文献ライブラリ</title></head><body><div id="root"></div><script defer src="/radar.js"></script></body></html>')
for(const file of ['pdf.min.mjs','pdf.worker.min.mjs'])fs.copyFileSync('../node_modules/pdfjs-dist/build/'+file,dist+'/'+file)
const result=await build({metafile:true,entryPoints:['src/app.jsx'],bundle:true,external:['/radar/*.mjs','/*.webp','/*.woff2'],target:['chrome103'],loader:{'.png':'dataurl','.dotm':'binary','.docx':'binary'},minify:true,outfile:dist+'/radar.js',legalComments:'eof',define:{'process.env.NODE_ENV':'"production"'}})

fs.writeFileSync('inputs.json',JSON.stringify(Object.keys(result.metafile.inputs).filter(k=>k.startsWith('src/'))))
