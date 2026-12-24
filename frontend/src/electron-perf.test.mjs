import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'

const require = createRequire(import.meta.url)
const { createPerfRecorder } = require('../../electron/perf.js')

test('perf 记录器：mark 毫秒、flush 输出合法 JSON 且写入失败不抛', () => {
  const times = [1000, 1120, 1450]
  let i = 0
  let written = null
  const rec = createPerfRecorder({ start: 1000, now: () => times[i++] || 1450, write: (t) => { written = t } })
  const r1 = rec.mark('boot')
  rec.mark('window-loaded', { ms: 42 })
  assert.equal(r1.at, 0)
  assert.equal(rec.marks.length, 2)
  const out = rec.flush({ electron: 'test' })
  assert.equal(written, out)
  const parsed = JSON.parse(out)
  assert.equal(parsed.startedAt, 1000)
  assert.equal(parsed.electron, 'test')
  assert.equal(parsed.marks[1].name, 'window-loaded')
  assert.equal(parsed.marks[1].ms, 42)
  const bad = createPerfRecorder({ write: () => { throw new Error('disk') } })
  bad.mark('x')
  assert.doesNotThrow(() => bad.flush())
})

test('Electron 主进程接入 --perf：记录启动阶段并落盘 perf.json', async () => {
  const main = await readFile(new URL('../../electron/main.js', import.meta.url), 'utf8')
  assert.ok(main.includes("require('./perf.js')"))
  assert.ok(main.includes('--perf'))
  assert.ok(main.includes('perf.mark('))
  assert.ok(main.includes('perf.flush('))
  assert.ok(main.includes('perf.json'))
})