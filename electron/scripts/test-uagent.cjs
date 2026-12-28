// 使用临时数据库、模拟模型和真实 Electron 页面验收项目、审批、沙箱与持久化。
const { app, BrowserWindow, ipcMain } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
const root = path.resolve(__dirname, '../..')
const serverRoot = path.join(root, 'server')
const temp = fs.mkdtempSync(path.join(app.getPath('temp'), 'upan-workspace-test-'))
app.setPath('userData', temp)
const { startServer } = require('../../server/bundle/server.js')
const Database = require('../../server/node_modules/better-sqlite3')
const material = path.join(temp, '测试资料')
fs.mkdirSync(material)
fs.writeFileSync(path.join(material, '说明.md'), '测试资料正文')
const tests = [
  ['list_directory', { directory: '../no-access' }],
  ['list_directory', { directory: '../no-access' }],
  ['list_directory', { directory: '../no-access' }],
  ['glob', { pattern: '**/*.md' }],
  ['list_directory', { directory: material }],
  ['read_file', { path: path.join(material, '说明.md') }],
  ['ask_user', { question: '需要几天的复习计划？' }],
  ['write_file', { path: '复习/大纲.md', content: '# 复习计划\n第 1 天：微积分\n第 2 天：线性代数' }],
  ['read_file', { path: '复习/大纲.md' }],
  ['run_python', { code: 'print(6*7)' }],
]
let step = 0
let budget
let readFixture = false
let buildingPage = false
let pausedTool = false
let interruptAt = -1
let resumed = false
let summaryAt = -1
let summarized = false
const html = '<!DOCTYPE html><title>工作文件测试</title>'
const model = http.createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const body = JSON.parse(raw)
  budget = body.thinking_budget
  const last = body.messages.at(-1)
  if (step === summaryAt) summarized = JSON.stringify(body.messages).includes('本轮最后一步') &&
    (!body.tools?.length || body.tool_choice === 'none')
  if (step === 3) pausedTool = !body.tools?.some(tool => tool.function.name === 'list_directory')
  if (step === interruptAt) {
    interruptAt = -1
    res.writeHead(400, { 'Content-Type':'application/json' })
    res.end(JSON.stringify({ error: { message:'测试连接中断', type:'test' } }))
    return
  }
  if (body.messages.some(m => JSON.stringify(m.content).includes('从上次中断处继续原任务'))) {
    resumed = body.messages.some(m => m.role === 'assistant' && JSON.stringify(m.content).includes('pelican-bike/index.html'))
  }
  if (last.role === 'tool' && JSON.stringify(last.content).includes('测试资料正文')) readFixture = true
  console.log('model', step, last.role, JSON.stringify(last.content).slice(0, 150))
  const current = tests[step++]
  const delta = current ? { tool_calls: [{ index: 0, id: 'call_' + step, type: 'function', function: { name: current[0], arguments: JSON.stringify(current[1]) } }] } : { content: buildingPage ? '网页已保存到项目文件夹。' : '已完成两天复习计划，文件保存在「复习/大纲.md」。' }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  for (const [part, reason] of [[{ role: 'assistant', ...delta }, null], [{}, current ? 'tool_calls' : 'stop']]) {
    res.write('data: ' + JSON.stringify({ id: 'test-' + step, model: 'local-test', created: 1, object: 'chat.completion.chunk', choices: [{ index: 0, delta: part, finish_reason: reason }] }) + '\n\n')
  }
  res.end('data: [DONE]\n\n')
})
let server
let win
async function main() {
  await new Promise(resolve => model.listen(0, '127.0.0.1', resolve))
  server = await startServer({ dataDir: path.join(temp, 'data'), resourceDir: serverRoot, port: 0, logger: false, rendererDir: path.join(root, 'web/dist') })
  const db = new Database(path.join(temp, 'data', 'upan.db'))
  db.prepare("INSERT INTO ai_templates(id,name,base_url,api_key,models_json,default_model) VALUES('test','本地测试',?,'test','[\"local-test\"]','local-test')").run('http://127.0.0.1:' + model.address().port)
  db.prepare("INSERT OR REPLACE INTO ai_feature_bindings(feature_key,template_id,model) VALUES('uagent.main','test','local-test')").run()
  const url = 'http://127.0.0.1:' + server.port
  db.prepare("UPDATE ai_templates SET provider_type='siliconflow',models_json=? WHERE id='test'").run(JSON.stringify([{ id: 'local-test', reasoningOverride: 'enabled' }]))
  const localRoot = path.join(temp, '网页练习')
  fs.mkdirSync(localRoot)
  fs.writeFileSync(path.join(localRoot, '原稿.md'), '初稿')
  ipcMain.handle('upan:choose-project-folder', () => server.prepareProjectFolder(localRoot))
  let openedFolder
  let located
  ipcMain.handle('upan:locate-project-file', (_event, id, name) => { located = server.projectFile(id, name) })
  ipcMain.handle('upan:open-project-folder', (_event, id) => { openedFolder = server.getProjectFolder(id) })
  console.log('screenshots', temp)
  const { sandbox } = await (await fetch(url + '/api/uagent/projects')).json()
  console.log('sandbox', sandbox)
  if (!sandbox.python) tests.pop()
  const storage = new Map()
  ipcMain.on('upan:is-development', event => { event.returnValue = false })
  ipcMain.on('upan:storage-get-sync', (event, key) => { event.returnValue = storage.get(key) ?? null })
  ipcMain.on('upan:storage-set-sync', (event, { key, value }) => { storage.set(key, value); event.returnValue = true })
  ipcMain.on('upan:storage-remove-sync', (event, key) => { storage.delete(key); event.returnValue = true })
  for (const channel of ['set-title-bar-theme','close-pet-window','send-pet-snapshot','open-pet-window']) {
    ipcMain.handle('upan:' + channel, () => ({ ok: true }))
  }
  win = new BrowserWindow({ width: 1280, height: 820, show: false, webPreferences: {
    preload: path.join(root, 'electron/dist/preload.js'), backgroundThrottling: false,
  } })
  const wc = win.webContents
  wc.on('console-message', (details) => {
    if (details.level === 'error' || details.level === 3) console.log('renderer', details.message.slice(0, 300))
  })
  const evaluate = (fn, ...args) => wc.executeJavaScript('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')')
  async function until(fn, text) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate(fn, text)) return
      await wait(120)
    }
    throw Error('未出现 ' + text)
  }
  const visible = text => until(label => document.body.innerText.includes(label), text)
  const click = async text => {
    await until(label => {
      const button = [...document.querySelectorAll('button')].find(b => !b.disabled && (b.innerText.trim() === label || b.title === label || b.getAttribute('aria-label') === label))
      if (!button) return false
      button.click()
      return true
    }, text)
    await wait(320)
  }
  const fill = async (selector, value) => {
    await evaluate((selector, value) => {
      const input = document.querySelector(selector)
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }, selector, value)
    await wait(120)
  }
  await wc.loadURL(url + '/uagent')
  await visible('今天想完成什么')
  await wait(450)
  await capture('welcome')
  await click('审批方式')
  await capture('modes')
  await evaluate(() => [...document.querySelectorAll('.approvals button')].find(b => b.innerText.includes('只读')).click())
  await visible('只读')
  assert.equal(db.prepare('SELECT approval_mode FROM uagent_sessions').get().approval_mode, 'read')
  await click('思考预算与模型')
  await fill('input[aria-label="思考预算"]', '2')
  await capture('budget')
  assert.ok(await evaluate(() => document.querySelector('.fill').getAnimations({ subtree: true }).some(a => a.playState === 'running')))
  await fill('input[aria-label="思考预算"]', '3')
  assert.equal(await evaluate(() => document.querySelector('.budget.maximum') !== null && !document.querySelector('.budget .max')), true)
  await capture('max')
  await click('恢复默认预算')
  await fill('input[aria-label="思考预算"]', '3')
  await click('思考预算与模型')
  await click('新建项目')
  await capture('create')
  await fill('input[placeholder*="高等数学"]', '高等数学复习')
  await click('创建项目')
  await visible('项目设置')
  await fill('textarea[placeholder*="在项目中"]', '帮我制定复习计划')
  await capture('project')
  await click('发送')
  await visible('只读授权 · 外部目录')
  await capture('external')
  await click('允许本轮读取')
  await visible('需要你补充信息')
  assert.equal(readFixture, true)
  assert.equal(pausedTool, true)
  assert.equal(db.prepare("SELECT count(*) n FROM uagent_run_events WHERE type='tool-result' AND json_extract(payload_json,'$.error') IS NOT NULL").get().n, 3)
  assert.equal(db.prepare("SELECT count(*) n FROM uagent_run_events WHERE type='run-failed'").get().n, 0)
  assert.equal(db.prepare('SELECT status FROM uagent_runs').get().status, 'running')
  console.log('PASS three identical tool errors, temporary pause, alternative tool and recovery')
  await fill('textarea[placeholder*="输入回复"]', '两天')
  await click('回复并继续')
  await visible('新建 复习/大纲.md')
  await wait(350)
  await capture('approval')
  await click('允许一次')
  if (sandbox.python) {
    await visible('运行 Python · 只读沙箱')
    await click('允许一次')
  }
  await visible('已完成两天复习计划')
  await wait(1000)
  await capture('chat')
  assert.equal(await evaluate(() => document.querySelectorAll('.delivery .entry').length), 1)
  assert.equal(budget, 32768)
  await evaluate(() => document.querySelector('.meter').dispatchEvent(new MouseEvent('mouseenter')))
  await visible('上下文窗口')
  await capture('context')
  await evaluate(() => document.querySelector('.meter').dispatchEvent(new MouseEvent('mouseleave')))
  assert.equal(db.prepare('SELECT count(*) n FROM uagent_files').get().n, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM uagent_runs WHERE status = ?').get('completed').n, 1)
  if (sandbox.python) assert.match(JSON.stringify(db.prepare('SELECT * FROM uagent_run_events').all()), /42\\r\\n|42\\\\r\\\\n/)
  await click('工作文件')
  await visible('最近授权')
  assert.equal(db.prepare("SELECT count(*) n FROM uagent_run_events WHERE type='approval'").get().n, sandbox.python ? 3 : 2)
  await capture('files')
  const api = url + '/api/uagent'
  const project = db.prepare('SELECT id FROM uagent_projects').get().id
  const first = db.prepare('SELECT id FROM uagent_sessions WHERE project_id IS NULL').get().id
  const endpoint = api + '/files/project/' + project
  const body = new FormData()
  body.append('file', new Blob(['x,y\n1,2']), 'data.csv')
  const uploaded = await fetch(endpoint, { method: 'POST', body })
  assert.equal(uploaded.status, 200)
  const downloaded = await fetch(endpoint + '/content?path=data.csv')
  assert.equal(await downloaded.text(), 'x,y\n1,2')
  const privateFiles = () => fetch(api + '/files/session/' + first).then(res => res.json())
  assert.equal((await privateFiles()).length, 0)
  const move = async projectId => {
    const res = await fetch(api + '/sessions/' + first + '/project', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }),
    })
    assert.equal(res.status, 200)
  }
  await move(project)
  assert.equal((await privateFiles()).length, 2)
  await move('')
  assert.equal((await privateFiles()).length, 0)
  console.log('PASS upload, download, move in and out')
  await wc.loadURL(url + '/uagent')
  await visible('已完成两天复习计划')
  await click('新建会话')
  await visible('今天想完成什么')
  await evaluate(() => document.querySelector('[aria-label*="切换"]').click())
  await wait(450)
  await capture('theme')
  win.setSize(740, 680)
  await wait(500)
  await capture('compact')
  await click('展开侧栏')
  await click('搜索会话')
  await fill('input[placeholder="搜索项目与会话"]', '帮我制定')
  await visible('帮我制定复习计划')
  await click('帮我制定复习计划')
  await visible('已完成两天复习计划')
  const updated = await fetch(api + '/projects/' + project, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '数学', mode: 'read' }),
  })
  assert.equal((await updated.json()).name, '数学')
  assert.equal((await fetch(api + '/projects/' + project, { method: 'DELETE' })).status, 200)
  assert.equal(db.prepare('SELECT count(*) n FROM uagent_files').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM uagent_sessions WHERE project_id IS NOT NULL').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM uagent_runs').get().n, 1)
  console.log('PASS compact search, rename, project deletion keeps conversations')
  win.setSize(1280, 820)
  await wc.loadURL(url + '/uagent')
  await visible('新建会话')
  await click('新建项目')
  await click('添加')
  await visible(localRoot)
  await capture('chosen')
  await click('创建项目')
  await click('打开文件夹')
  assert.equal(openedFolder, localRoot)
  await click('审批方式')
  await evaluate(() => [...document.querySelectorAll('.approvals button')].find(b => b.innerText.includes('帮我批准')).click())
  await visible('帮我批准')
  buildingPage = true
  tests[step] = ['write_file', { path: 'pelican-bike/index.html', content: html }]
  interruptAt = step + 1
  tests[step + 1] = ['read_file', { path: '原稿.md' }]
  tests[step + 2] = ['edit_file', { path:'pelican-bike/index.html', oldText:'工作文件测试', newText:'修改后的网页' }]
  await fill('textarea[placeholder*="在项目中"]', '生成 HTML 页面')
  await click('发送')
  await visible('继续任务')
  await until(() => document.querySelector('.delivery .entry') !== null, '中断前写好的文件')
  await capture('resume')
  await click('继续任务')
  await visible('修改 本地文件')
  await capture('comparison')
  await click('允许一次')
  await visible('网页已保存到项目文件夹')
  assert.equal(resumed, true)
  const target = path.join(localRoot, 'pelican-bike', 'index.html')
  assert.match(fs.readFileSync(target, 'utf8'), /修改后的网页/)
  await click('定位文件')
  assert.equal(located, target)
  await capture('delivery')
  await click('历史')
  await visible('恢复此版本')
  await capture('versions')
  await click('恢复此版本')
  await click('确认恢复')
  await visible('已恢复文件')
  console.log('PASS interrupted run resumed from checkpoint, delivery, location and restore')
  assert.equal(fs.readFileSync(target, 'utf8'), html)
  await click('工作文件与沙箱任务')
  await visible('pelican-bike/index.html')
  await capture('local')
  const linked = db.prepare('SELECT project_id FROM uagent_project_folders').get()
  assert.equal((await fetch(api + '/projects/' + linked.project_id, { method: 'DELETE' })).status, 200)
  assert.equal(db.prepare('SELECT count(*) n FROM uagent_project_folders').get().n, 0)
  assert.equal(fs.readFileSync(target, 'utf8'), html)
  assert.equal(fs.readFileSync(path.join(localRoot, '原稿.md'), 'utf8'), '初稿')
  console.log('PASS approval menu, budget propagation, bound project HTML, original and generated files retained')
  summaryAt = step + 19
  for (let i = step; i < summaryAt; i++) tests[i] = ['glob', { pattern: '**/*.md' }]
  const longTask = await fetch(api + '/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: first, message: { id: 'step-limit', role: 'user', parts: [{ type: 'text', text: '测试长任务' }] } }),
  })
  assert.equal(longTask.status, 200)
  await longTask.text()
  assert.equal(summarized, true)
  assert.equal(step, summaryAt + 1)
  console.log('PASS last step reserved for summary')
  for (const [provider, id, expected] of [
    ['deepseek', 'deepseek-v4-flash', ['minimal', 'low', 'high', 'max']],
    ['modelscope', 'local-thinking', ['minimal', 'high']],
  ]) {
    db.prepare("UPDATE ai_templates SET provider_type=?,models_json=?,default_model=? WHERE id='test'")
      .run(provider, JSON.stringify([{ id, reasoningOverride: 'enabled' }]), id)
    db.prepare("UPDATE ai_feature_bindings SET model=? WHERE feature_key='uagent.main'").run(id)
    const runtime = (await (await fetch(api + '/runtime')).json()).item
    assert.deepEqual(runtime.reasoningControl.efforts, expected)
    await wc.loadURL(url + '/uagent')
    await click('思考预算与模型')
    assert.equal(await evaluate(() => document.querySelectorAll('.ticks i').length), expected.length)
    if (provider === 'deepseek') {
      await fill('input[aria-label="思考预算"]', '2')
      await capture('high')
      await fill('input[aria-label="思考预算"]', '3')
      await capture('highest')
    }
  }
  console.log('PASS provider-driven slider, four and two positions')
  console.log('PASS electron workspace')
  db.close()
}
async function capture(name) {
  await win.webContents.capturePage()
  await wait(380)
  await win.webContents.capturePage()
  await wait(100)
  const image = (await win.webContents.capturePage()).resize({ width: win.getSize()[0] })
  fs.writeFileSync(path.join(temp, name + '.png'), image.toPNG())
}
app.whenReady().then(main).catch(async error => {
  console.error(error)
  if (win) {
    console.log(await win.webContents.executeJavaScript('document.body.innerText.slice(0,900)'))
    await capture('failure')
  }
  process.exitCode = 1
}).finally(async () => {
  win?.destroy()
  model.close()
  await server?.close()
  app.exit(process.exitCode ?? 0)
})
