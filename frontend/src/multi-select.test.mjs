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
