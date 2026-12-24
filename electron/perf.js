'use strict'

// --perf 启动阶段埋点记录器：只依赖注入的 clock/write，便于脱离 Electron 单测。
// 记录各阶段毫秒时间点，flush 时输出带 marks 的 JSON（调用方负责落盘 perf.json）。
function createPerfRecorder({ start = Date.now(), now = () => Date.now(), write = () => {} } = {}) {
  const marks = []
  function mark(name, extra) {
    const at = now() - start
    const row = { name: String(name), at }
    if (extra && typeof extra === 'object') {
      for (const k of Object.keys(extra)) row[k] = extra[k]
    }
    marks.push(row)
    return row
  }
  function flush(target) {
    const payload = { startedAt: start, marks: marks.slice() }
    if (target && typeof target === 'object') {
      for (const k of Object.keys(target)) payload[k] = target[k]
    }
    const text = JSON.stringify(payload, null, 2)
    try { write(text) } catch {}
    return text
  }
  return {
    mark,
    flush,
    get marks() { return marks.slice() },
  }
}

module.exports = { createPerfRecorder }
