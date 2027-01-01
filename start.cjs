'use strict'
const path = require('node:path')
const { execFile } = require('node:child_process')
const service = require('./server/service.cjs')

function openBrowser() {
  if (process.env.FOLIO_NO_OPEN === '1') return
  const [program, args] = process.platform === 'win32'
    ? [path.join(process.env.SystemRoot, 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', service.origin+'/paper']]
    : [process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', [service.origin+'/paper']]
  execFile(program, args, { windowsHide: true }, err => {
    if (err) console.log('ブラウザで開いてください　' + service.origin+'/paper')
  })
}

async function start() {
  try {
    await service.listen()
  } catch (err) {
    if (err.code !== 'EADDRINUSE' || !(await service.exists())) throw err
    console.log('起動中の Folio を開きます。')
    openBrowser()
    return
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, service.stop)
  process.once('exit', service.stop)
  console.log('Folio  ' + service.origin+'/paper' + '    Ctrl+C で終了')
  openBrowser()
}

start().catch(err => {
  console.error(err.code === 'EADDRINUSE'
    ? 'ポート 8796 は使用中です。以前のバージョンの Folio が起動中なら終了してください。'
    : 'Folio を起動できませんでした。' + (err.code || ''))
  process.exitCode = 1
})
