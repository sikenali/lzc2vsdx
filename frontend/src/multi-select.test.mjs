import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const canvas = await readFile(new URL('./components/DiagramCanvas.vue', import.meta.url), 'utf8')

test('画布多选/框选状态与集合操作接线', () => {
  for (const s of [
    'const extraSelection = ref([])',
    'hasSelection',
    'selectedNodeIds',
    'selectedEdgeIndexes',
    'function startMarquee',
    'function applyMarqueeSelection',
    'function toggleSelectionItem',
    'function setSelectionList',
    'class="marquee-box"',
    ':disabled="!hasSelection"',
    'session.deleteMany(',
    'session.duplicateNodes(',
    'session.copyNodes(',
    'clearSelection()',
  ]) assert.ok(canvas.includes(s), '缺少 ' + s)
})

test('拖拽增量重路由与撤销串行化接线', async () => {
  assert.match(canvas, /function rerouteEdgesForNodes\(ids, opts/)
  assert.match(canvas, /routeAllEdges\(model\.value\.nodes, subset/)
  assert.match(canvas, /rerouteEdgesForNodes\(drag\.group/)
  const sessionSource = await readFile(new URL('./utils/canvasSession.js', import.meta.url), 'utf8')
  assert.ok(sessionSource.includes('MAX_UNDO_HISTORY'))
  assert.ok(sessionSource.includes('function serialize'))
  assert.ok(sessionSource.includes('JSON.stringify'))
})
