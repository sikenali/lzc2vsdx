import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const canvas = await readFile(new URL('./components/DiagramCanvas.vue', import.meta.url), 'utf8')

test('连线属性浮层模板与文案齐全', () => {
  assert.match(canvas, /class="edge-panel"/)
  assert.match(canvas, /@pointerdown\.stop/)
  assert.match(canvas, /连线属性/)
  for (const text of ['实线', '虚线', '点线', '无', '终点', '起点', '双向', '网线', '光纤', '光缆', '同步', '异步', '返回', '自调用', '标签']) {
    assert.ok(canvas.includes(text), '缺少文案 ' + text)
  }
  assert.match(canvas, /:disabled="selectedEdge\.source !== selectedEdge\.target"/)
})

test('连线属性 handler 与判据标记齐全', () => {
  for (const fn of ['setEdgeStyle', 'setEdgeArrow', 'setEdgeCable', 'setEdgeMsgType', 'setEdgeColor', 'stepEdgeWidth', 'commitEdgeLabel', 'cancelEdgeLabel', 'markEdgeEdited', 'edgeHasTopology', 'edgePanelStyle', 'selectedEdge']) {
    assert.ok(canvas.includes(fn), '缺少标识符 ' + fn)
  }
  for (const mark of ["markEdgeEdited(e, 'style')", "markEdgeEdited(e, 'arrow')", "markEdgeEdited(e, 'cableType')", "markEdgeEdited(e, 'msgType')", "markEdgeEdited(e, 'color')", "markEdgeEdited(e, 'width')"]) {
    assert.ok(canvas.includes(mark), '缺少标记 ' + mark)
  }
  assert.match(canvas, /function commitEdgeLabel\(\)[\s\S]{0,200}if \(v === \(e\.label \|\| ''\)\) return/)
  assert.match(canvas, /function cancelEdgeLabel\(\)[\s\S]{0,80}edgeLabelDraft\.value = selectedEdge\.value\?\.label \|\| ''/)
  assert.match(canvas, /edge-label-input/)
  assert.match(canvas, /isTypingTarget/)
  assert.match(canvas, /function setEdgeStyle[\s\S]{0,200}pushUndo\(\)[\s\S]{0,40}e\.style = style/)
})
