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
  assert.match(canvas, /function commitEdgeLabel\(\)[\s\S]{0,300}if \(v === \(edit\.label \|\| ''\)\) return finishEdgeLabelEdit\(\)/)
  assert.match(canvas, /function cancelEdgeLabel\(\)[\s\S]{0,200}edgeLabelDraft\.value = e\?\.label \|\| ''/)
  assert.match(canvas, /edge-label-input/)
  assert.match(canvas, /isTypingTarget/)
  assert.match(canvas, /function setEdgeStyle[\s\S]{0,200}pushUndo\(\)[\s\S]{0,40}e\.style = style/)
})

test('边标签编辑捕获编辑对象：切换选择不误提交/不丢文本', () => {
  assert.match(canvas, /@focus="onEdgeLabelFocus"/)
  assert.match(canvas, /function onEdgeLabelFocus\(\)/)
  assert.match(canvas, /function commitEdgeLabel\(\)[\s\S]{0,400}edit\.label/)
  assert.match(canvas, /edgeLabelEdit && e !== edgeLabelEdit/)
  assert.match(canvas, /function cancelEdgeLabel\(\)[\s\S]{0,200}edgeLabelEdit = null/)
})

test('边标签输入重新捕获编辑对象：Enter 后继续输入再切换也能提交', () => {
  assert.match(canvas, /@input="onEdgeLabelInput"/)
  assert.match(canvas, /function onEdgeLabelInput\(/)
  assert.match(canvas, /function onEdgeLabelInput\([\s\S]{0,400}edgeLabelEditing\.value = true/)
})

test('颜色默认项回写：_edited.color 时允许 null 回落分支/默认色', () => {
  assert.match(canvas, /e\._edited && e\._edited\.color/)
  assert.match(canvas, /branchColor\(activeModule\.value, e\.label\)/)
})

test('浮层定位 clamp 保底、resize 追踪、浮层滚滚轮止冒与颜色默认项', () => {
  assert.match(canvas, /Math\.max\(8,\s*Math\.min\(/)
  assert.ok(canvas.includes("addEventListener('resize'"))
  assert.ok(canvas.includes("removeEventListener('resize'"))
  assert.match(canvas, /@wheel\.stop/)
  assert.ok(canvas.includes('默认'))
  assert.match(canvas, /function setEdgeColor\(color\)[\s\S]{0,400}null/)
  assert.ok(canvas.includes('edgeColorExtra'))
})
