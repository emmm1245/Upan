// 使用独立临时数据库测试工作文件边界、用户授权和真实 Windows 沙箱。
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const http = require('node:http')
const { setTimeout: wait } = require('node:timers/promises')
require('tsx/cjs')
const { configureRuntimePaths } = require('../src/config/paths.ts')
const { getDatabase, closeDatabase } = require('../src/db/database.ts')
const { ensureUAgentColumns } = require('../src/db/bootstrap.ts')
const { workspaceTools } = require('../src/modules/uagent/tools/workspace-tools.ts')
const { saveFile, readFile, saveProject, filePath } = require('../src/modules/uagent/workspace.ts')
const { prepareProjectFolder, bindProjectFolder } = require('../src/modules/uagent/project-folder.ts')
const { resolveAgentReasoning } = require('../src/modules/ai/reasoning-controls.ts')
const { ask, answerInteraction, pendingInteractions } = require('../src/modules/uagent/interactions.ts')
const { runJob, jobAction, sandboxStatus, stopJobs } = require('../src/modules/uagent/sandbox.ts')
const local = http.createServer((_req, res) => res.end('fixture'))
const { trimMessages } = require('../src/modules/uagent/agent.ts')
const { listGrants, clearSessionGrants, revokeGrant } = require('../src/modules/uagent/turn-files.ts')
async function test() {
  assert.deepEqual(resolveAgentReasoning('deepseek', 'deepseek-v4-flash', true, false).efforts, ['minimal', 'low', 'high', 'max'])
  assert.equal(resolveAgentReasoning('deepseek', 'deepseek-v4-flash', true, true).mode, 'none')
  assert.deepEqual(resolveAgentReasoning('modelscope', 'test', true, false).efforts, ['minimal', 'high'])
  assert.equal(resolveAgentReasoning('siliconflow', 'test', false, false).mode, 'none')
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'upan-test-'))
  configureRuntimePaths({ dataDir, resourceDir: path.resolve(__dirname, '..') })
  getDatabase()
  const legacy = new (require('better-sqlite3'))(':memory:')
  legacy.exec("CREATE TABLE uagent_schedule_tasks (id TEXT); CREATE TABLE uagent_runs (id TEXT); CREATE TABLE uagent_sessions (id TEXT); INSERT INTO uagent_sessions VALUES ('old')")
  ensureUAgentColumns(legacy)
  ensureUAgentColumns(legacy)
  assert.deepEqual(legacy.prepare('SELECT id,project_id FROM uagent_sessions').get(), { id: 'old', project_id: null })
  legacy.close()
  for (const bad of ['../secret', 'c:/data', '/outside', 'x\\y', 'NUL.txt', 'a/./b', 'x/.', 'CON', 'a//b']) {
    assert.throws(() => filePath(bad))
  }
  const project = saveProject({ name: '代数', mode: 'review', instructions: '', memory: '', external: false })
  const scope = 'project/' + project.id
  saveFile(scope, '资料/练习.md', Buffer.from('甲\n方程'))
  assert.equal(readFile('session/private', '资料/练习.md'), undefined)
  const controller = new AbortController()
  const options = { scope, project, sessionId: 'one', runId: 'test', signal: controller.signal, scheduled: false, sandbox: await sandboxStatus() }
  const tools = workspaceTools(options)
  const execute = (name, input) => tools[name].execute(input, { toolCallId: 'test', messages: [] })
  assert.deepEqual((await execute('glob', { pattern: '**/*.md' })).paths, ['资料/练习.md'])
  assert.equal((await execute('grep', { query: '方程' })).matches[0].line, 2)
  assert.equal((await execute('read_file', { path: '资料/练习.md', start: 2, lines: 1 })).text, '方程')
  assert.equal(workspaceTools({ ...options, scheduled: true }).write_file, undefined)
  assert.equal(workspaceTools({ ...options, project: undefined, mode: 'read' }).write_file, undefined)
  const linked = saveProject({ name: '磁盘', mode: 'auto', instructions: '', memory: '', external: false })
  const root = path.join(dataDir, 'files')
  fs.mkdirSync(root)
  const selection = prepareProjectFolder(root)
  assert.throws(() => bindProjectFolder(linked.id, root))
  bindProjectFolder(linked.id, selection.ticket)
  assert.throws(() => bindProjectFolder(project.id, selection.ticket))
  const disk = 'project/' + linked.id
  const diskTools = workspaceTools({ ...options, project: { ...linked, folder: root }, scope: disk })
  await diskTools.write_file.execute({ path: 'web/index.html', content: 'test' })
  const overwrite = diskTools.write_file.execute({ path: 'web/index.html', content: 'new', overwrite: true })
  answerInteraction(pendingInteractions()[0].id, 'one', null)
  await assert.rejects(overwrite, /拒绝/)
  const file = readFile(disk, 'web/index.html')
  assert.equal(file.content.toString(), 'test')
  fs.writeFileSync(path.join(root, 'web/index.html'), 'changed')
  assert.throws(() => saveFile(disk, 'web/index.html', Buffer.from('write'), file.revision), /变动/)
  saveFile(disk, 'web/index.html', Buffer.from('write'), readFile(disk, 'web/index.html').revision)
  assert.equal(fs.readFileSync(path.join(root, 'web/index.html'), 'utf8'), 'write')
  assert.throws(() => saveFile(disk, '.git/hidden.txt', Buffer.from('test')))
  const other = path.join(dataDir, 'other')
  fs.mkdirSync(other)
  fs.symlinkSync(other, path.join(root, 'jump'), 'junction')
  assert.throws(() => saveFile(disk, 'jump/test.txt', Buffer.from('test')))
  assert.equal(fs.existsSync(path.join(other, 'test.txt')), false)
  console.log('PASS folder grants, overwrite denial, stale file, hidden path and junction checks')
  const external = { ...options, scope: 'session/one', project: undefined, mode: 'auto' }
  const ordinary = workspaceTools(external)
  const list = ordinary.list_directory.execute({ directory: root })
  const parallel = ordinary.list_directory.execute({ directory: root })
  assert.equal(pendingInteractions().length, 1)
  assert.ok(pendingInteractions()[0].detail.includes(root))
  answerInteraction(pendingInteractions()[0].id, 'one', 'yes')
  assert.deepEqual((await list).entries, ['web/'])
  await parallel
  const absolute = path.join(root, 'web', 'index.html')
  const input = { path: absolute, start: 1, lines: 30 }
  assert.equal((await ordinary.read_file.execute(input)).text, 'write')
  assert.equal(pendingInteractions().length, 0)
  await assert.rejects(ordinary.list_directory.execute({ directory: path.join(root, 'jump') }), /链接/)
  await assert.rejects(ordinary.write_file.execute({ path: absolute, content: 'not allowed' }), /相对路径/)
  assert.equal(fs.readFileSync(absolute, 'utf8'), 'write')
  const next = workspaceTools({ ...external, runId: 'next' })
  const again = next.read_file.execute(input)
  assert.ok(pendingInteractions()[0].title.includes('外部文件'))
  answerInteraction(pendingInteractions()[0].id, 'one', null)
  await assert.rejects(again, /拒绝/)
  await assert.rejects(next.read_file.execute(input), /拒绝/)
  for (const restriction of [{ scheduled: true }, { mode: 'read' }]) {
    await assert.rejects(workspaceTools({ ...external, ...restriction }).read_file.execute(input), /不允许/)
  }
  assert.equal(pendingInteractions().length, 0)
  console.log('PASS external read approval, grant scope, isolation, denial and expiry between runs')
  for (const duration of ['session', 'trusted']) {
    const approval = workspaceTools(external).list_directory.execute({ directory: root })
    answerInteraction(pendingInteractions()[0].id, 'one', duration)
    await approval
    const saved = listGrants(external.scope, 'one')[0]
    assert.equal(saved.trusted, duration === 'trusted')
    assert.equal(listGrants('session/other', 'other').length, 0)
    assert.equal((await workspaceTools(external).read_file.execute(input)).text, 'write')
    clearSessionGrants()
    closeDatabase()
    if (duration === 'trusted') {
      assert.equal(listGrants(external.scope, 'one').length, 1)
      revokeGrant(external.scope, 'one', saved.id)
    }
    assert.equal(listGrants(external.scope, 'one').length, 0)
  }
  for (const duration of ['session', 'trusted']) {
    const approval = workspaceTools(options).read_file.execute(input)
    answerInteraction(pendingInteractions()[0].id, 'one', duration)
    await approval
    const saved = listGrants(scope, 'one')[0]
    assert.equal(listGrants(scope, 'two').length, duration === 'trusted' ? 1 : 0)
    assert.equal(listGrants(disk, 'one').length, 0)
    assert.equal(listGrants(external.scope, 'one').length, 0)
    clearSessionGrants()
    closeDatabase()
    if (duration === 'trusted') {
      const sibling = workspaceTools({ ...options, sessionId: 'two' })
      assert.equal((await sibling.read_file.execute(input)).text, 'write')
      revokeGrant(scope, 'two', saved.id)
      const after = sibling.read_file.execute(input)
      answerInteraction(pendingInteractions()[0].id, 'two', null)
      await assert.rejects(after, /拒绝/)
    }
    assert.equal(listGrants(scope, 'one').length, 0)
  }
  console.log('PASS project and session grants after database reopen, revocation during run')
  for (let i = 0; i < 250; i++) fs.writeFileSync(path.join(root, i + '.md'), '命中 ' + i)
  const leaf = path.join(root, 'web', 'zz.md')
  fs.writeFileSync(leaf, '目标资料')
  const firstPage = await diskTools.glob.execute({ pattern:'**/*.md' })
  assert.equal(firstPage.nextOffset, 100)
  assert.equal((await diskTools.glob.execute({ pattern:'**/*.md', offset:200 })).paths.length, 51)
  assert.equal((await diskTools.grep.execute({ query:'目标资料' })).matches[0].path, 'web/zz.md')
  fs.writeFileSync(leaf, '新目标资料改动')
  assert.equal((await diskTools.grep.execute({ query:'新目标资料' })).matches.length, 1)
  assert.equal((await diskTools.grep.execute({ query:'命中', offset:200 })).matches.length, 50)
  const history = [{role:'user',content:'最早的目标'}, ...Array.from({length:40}, (_, i) =>
    ({role:i % 2 ? 'user' : 'assistant', content:'既往进展' + i + '复习'.repeat(300)})), {role:'user',content:'现在继续'}]
  const compressed = trimMessages(history, 1800)
  assert.ok(compressed.length < history.length)
  assert.match(JSON.stringify(compressed), /最早的目标/)
  assert.equal(compressed.at(-1).content, '现在继续')
  console.log('PASS grant lifetimes, revocation, paged search beyond 200, index refresh and context excerpts')
  assert.equal(workspaceTools({ ...options, project: { ...project, mode: 'read' } }).shell, undefined)
  const pending = execute('edit_file', { path: '资料/练习.md', oldText: '甲', newText: '乙' })
  const request = pendingInteractions()[0]
  assert.throws(() => answerInteraction(request.id, 'wrong', 'yes'))
  saveFile(scope, '资料/练习.md', Buffer.from('并发修改'), readFile(scope, '资料/练习.md').revision)
  answerInteraction(request.id, 'one', 'yes')
  await assert.rejects(pending, /变动/)
  assert.equal(readFile(scope, '资料/练习.md').content.toString(), '并发修改')
  const denied = execute('write_file', { path: '拒绝.txt', content: 'test' })
  answerInteraction(pendingInteractions()[0].id, 'one', null)
  await assert.rejects(denied, /拒绝/)
  assert.equal(readFile(scope, '拒绝.txt'), undefined)
  const question = ask('one', 'test', { kind: 'question', title: 'test', detail: '' }, controller.signal)
  controller.abort()
  await assert.rejects(question)
  assert.equal(pendingInteractions().length, 0)
  console.log('PASS migration, paths, search, isolation, stale write, denial, cancellation')
  if (!options.sandbox.supported) {
    console.log('SKIP unsupported Windows sandbox')
    return
  }
  const run = (id, code, python = true, background = false) => runJob('one', id, {
    code, python, files: [{ path: 'a.txt', data: Buffer.from('INPUT').toString('base64') }],
  }, new AbortController().signal, background)
  const command = await run('shell', 'echo HELLO', false)
  assert.equal(command.output.trim(), 'HELLO')
  console.log('PASS Windows CMD')
  if (!options.sandbox.python) return
  await new Promise(resolve => local.listen(0, '127.0.0.1', resolve))
  const outside = path.join(dataDir, 'fixture.txt')
  fs.writeFileSync(outside, 'not granted')
  const result = await run('isolated', [
    'import socket, os',
    'assert open("a.txt").read() == "INPUT"',
    'def blocked(fn):',
    '  try: fn()',
    '  except OSError: return',
    '  raise AssertionError("unexpected access")',
    'blocked(lambda: open(' + JSON.stringify(outside) + '))',
    'blocked(lambda: open("a.txt", "a"))',
    'blocked(lambda: socket.create_connection(("127.0.0.1", ' + local.address().port + '), timeout=2))',
    'assert "UPAN_TEST_SECRET" not in os.environ',
    'print("ISOLATED", os.getcwd())',
  ].join('\n'))
  assert.equal(result.output.trim(), 'ISOLATED [沙箱临时目录]')
  console.log('PASS input snapshot, outside read blocked, write blocked, local network blocked')
  await run('cancel', 'import time; time.sleep(15)', true, true)
  await wait(1000)
  assert.throws(() => jobAction('other', 'cancel', true))
  assert.equal((await jobAction('one', 'cancel', true)).cancelled, true)
  console.log('PASS background stop')
  assert.equal((await run('timeout', 'import time; time.sleep(40)')).timedOut, true)
  console.log('PASS execution timeout')
}
test().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => {
  local.close()
  stopJobs()
  closeDatabase()
})
