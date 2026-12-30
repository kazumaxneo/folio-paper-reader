'use strict'

// Serve one local model at a time. The browser supplies a short ID, never a
// path, command line, port number or network destination.
const fs = require('node:fs')
const path = require('node:path')
const net = require('node:net')
const http = require('node:http')
const { spawn } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')

const host = '127.0.0.1'
const engine = path.resolve(__dirname, '../engine')
const models = Object.freeze({ local: 'qwen.gguf', sci: 'sci.gguf', bio: 'bio.gguf' })
const executable = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server'
let current = null
let closing = Promise.resolve()

function findExecutable() {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!path.isAbsolute(dir)) continue
    const file = path.join(dir, executable)
    try {
      fs.accessSync(file, fs.constants.X_OK)
      if (fs.statSync(file).isFile()) return file
    } catch { /* Continue searching the system path. */ }
  }
}

function installed(id) {
  if (typeof id !== 'string' || !Object.hasOwn(models, id)) return false
  try {
    const stat = fs.statSync(path.join(engine, models[id]))
    return stat.isFile() && stat.size > 0
  } catch { return false }
}

function capabilities() {
  const ready = Boolean(findExecutable())
  return {
    engineReady: ready,
    localModels: ready ? Object.keys(models).filter(installed) : [],
    active: current?.ready ? { model: current.id } : null
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(0, host, () => {
      const port = probe.address().port
      probe.close(() => resolve(port))
    })
  })
}

function unload() {
  if (current) {
    const old = current
    current = null
    old.child.kill()
    const force = setTimeout(() => old.child.kill('SIGKILL'), 2500)
    force.unref()
    closing = old.exited.then(() => clearTimeout(force))
  }
  return closing
}

// Connect directly to this process's loopback peer. Never resolve a remote
// hostname, use an environment proxy, or follow a redirect.
function request(runner, route, signal, data) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host, port: runner.port, path: route, agent: false, signal,
      method: data ? 'POST' : 'GET', headers: runner.headers
    }, res => {
      if (res.statusCode === 200) return resolve(res)
      res.resume()
      reject(new Error('Runner not ready'))
    })
    req.once('error', reject)
    req.end(data)
  })
}

async function load(id, signal) {
  if (!installed(id)) throw new Error('Model unavailable')
  if (current?.ready && current.id === id) return current
  await unload()
  const command = findExecutable()
  if (!command) throw new Error('Runner unavailable')
  const port = await freePort()
  signal.throwIfAborted()

  // This ephemeral value authenticates the child on its random loopback port.
  // It never comes from the user's settings and is discarded with the process.
  const secret = randomBytes(32).toString('hex')
  const env = { LLAMA_API_KEY: secret }
  for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'LD_LIBRARY_PATH', 'DYLD_LIBRARY_PATH']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  const child = spawn(command, [
    '--host', host, '--port', String(port), '--offline', '--no-webui', '--no-slots',
    '--log-disable', '-m', path.join(engine, models[id]), '-c', '8192', '-np', '1',
    '-b', '512', '-ub', '128', '--fit', 'on', '--fit-target', '1300',
    '--reasoning', id === 'sci' ? 'on' : 'off'
  ], { env, windowsHide: true, stdio: 'ignore' })
  const handle = {
    id, child, port, ready: false,
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' }
  }
  current = handle
  handle.exited = new Promise(resolve => {
    function finish() {
      if (current === handle) current = null
      resolve()
    }
    child.once('exit', finish)
    child.once('error', finish)
  })
  const deadline = Date.now() + 90000
  while (current === handle && Date.now() < deadline && !signal.aborted) {
    await delay(220)
    if (current !== handle || signal.aborted) break
    try {
      const result = await request(handle, '/health', AbortSignal.timeout(1000))
      result.resume()
      if (current === handle && !signal.aborted) {
        handle.ready = true
        return handle
      }
    } catch { /* The model is still loading. */ }
  }
  if (current === handle) await unload()
  throw new Error('Local model startup failed')
}

async function complete(id, messages, stream, signal) {
  const runner = await load(id, signal)
  signal.throwIfAborted()
  const extra = id === 'sci' ? {
    reasoning_effort: 'low', reasoning_format: 'deepseek',
    reasoning_budget_tokens: 160, top_p: 0.95, top_k: 20
  } : {}
  return request(runner, '/v1/chat/completions', signal, JSON.stringify({
    messages, stream, temperature: stream ? 0.22 : 0.08,
    max_tokens: stream ? 1450 : 3900, ...extra
  }))
}

module.exports = { capabilities, complete, unload }
