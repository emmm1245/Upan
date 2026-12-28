// 在独立 Node 进程中使用微软 MXC 启动只读、断网的 Windows 任务。
const { spawn, getPlatformSupport } = require('@microsoft/mxc-sdk/v1')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const windows = process.env.SystemRoot
const shell = path.join(windows, 'System32', 'cmd.exe')
const python = process.env.PATH.split(';').filter(dir => path.isAbsolute(dir))
  .find(dir => fs.existsSync(path.join(dir, 'python.exe')) && fs.existsSync(path.join(dir, 'Lib', 'os.py')))
let child
let cancelled = false
function stop() {
  cancelled = true
  child?.kill()
}
process.on('disconnect', stop)
process.on('message', async input => {
  if (input === 'stop') return stop()
  let root
  try {
    const supported = getPlatformSupport().availableMethods.includes('processcontainer')
    if (input === 'probe') return process.send({ supported, python: supported && !!python })
    if (!supported || (input.python && !python)) throw Error('当前设备缺少可用的沙箱或 Python。')
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'upan-job-'))
    // 仅导出已确认的输入副本，任务没有写入宿主目录的授权。
    for (const file of input.files) {
      const target = path.resolve(root, file.path)
      if (!target.startsWith(root + path.sep)) throw Error('文件路径无效。')
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, Buffer.from(file.data, 'base64'), { flag: 'wx' })
    }
    const command = input.python
      ? '"' + path.join(python, 'python.exe') + '" -I -B -X utf8 -'
      : '"' + shell + '" /D /Q /U /C "' + input.code + '"'
    child = await spawn({
      command, workingDirectory: root, containment: input.python ? { type: 'processcontainer' } : {
        type: 'processcontainer',
        config: { ui: { isolation: 'desktop', desktopSystemControl: false, systemSettings: 'none', ime: false } },
      },
      filesystem: { readonlyPaths: [root, input.python ? python : shell] },
      network: { egress: { default: 'deny' }, ingress: { default: 'deny', hostLoopback: 'deny' } },
      environment: { SystemRoot: windows, windir: windows, LOCALAPPDATA: root, TEMP: root, TMP: root },
      ui: { disable: input.python, clipboard: 'none', allowInputInjection: false }, timeoutMs: 30000,
    })
    let output = ''
    function capture(chunk) {
      if (output.length >= 32000) return
      output += chunk
      if (output.length >= 32000) child.kill()
    }
    for (const stream of [child.standardOutput, child.standardError]) {
      stream.setEncoding(input.python ? 'utf8' : 'utf16le')
      stream.on('data', capture)
    }
    const stdin = child.standardInput
    stdin.on('error', () => stop())
    stdin.end(input.python ? Buffer.from(input.code, 'utf8') : undefined)
    if (cancelled) stop()
    const status = await child.wait()
    // 临时输入路径在任务结束时即失效，不能用作交付文件的地址。
    const visible = output.slice(0, 32000).replaceAll(root, '[沙箱临时目录]').replaceAll(root.replaceAll('\\', '/'), '[沙箱临时目录]')
    if (process.connected) process.send({ ...status, output: visible, truncated: output.length >= 32000, cancelled })
  } catch (error) {
    if (process.connected) process.send({ error: error.message })
  } finally {
    child?.dispose()
    child = null
    if (root) fs.rmSync(root, { recursive: true, force: true })
    if (process.connected) process.disconnect()
  }
})
