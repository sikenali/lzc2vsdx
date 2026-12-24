import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { labelPoint } from './utils/diagramGeometry.js'

const canvas = await readFile(new URL('./components/DiagramCanvas.vue', import.meta.url), 'utf8')

test('labelPoint self 环避让、非 self 不变', () => {
  assert.deepEqual(labelPoint({ msgType: 'self', points: [[1, 2], [1.64, 2], [1.64, 2.36], [1, 2.36]] }), { x: 2.0, y: 2.08 })
  assert.deepEqual(labelPoint({ points: [[0, 0], [4, 0]] }), { x: 2, y: 0 })
  assert.deepEqual(labelPoint({ points: [[0, 0], [0, 2], [4, 2]] }), { x: 0, y: 2 })
})

test('画布 dash/marker helper 与 open marker 定义', () => {
  assert.match(canvas, /edgeDash\(edge\)/)
  assert.match(canvas, /edgeMarker\(edge, 'end'\)/)
  assert.match(canvas, /edgeMarker\(edge, 'start'\)/)
  assert.match(canvas, /id="canvas-arrow-open"/)
  assert.match(canvas, /'0\.015 0\.06'/)
  assert.match(canvas, /'0\.14 0\.12'/)
})

test('self 环条件与点列 + 生成态时序补全接线', () => {
  assert.match(canvas, /e\.msgType === 'self' \|\| e\.source === e\.target/)
  assert.match(canvas, /\+ 0\.64/)
  assert.match(canvas, /\+ 0\.36/)
  assert.match(canvas, /matchOldMessage\(/)
  assert.match(canvas, /applySequenceMsgTypes/)
  assert.match(canvas, /props\.data \|\| baseData\.value/)
  assert.match(canvas, /applySequenceMsgTypes[\s\S]{0,200}rerouteEdges\(\)/)
})

test('往返接线：syncDocFromModel 与 buildSemanticData 与 clonePreview', () => {
  assert.match(canvas, /edgeExtras/)
  const hits = canvas.match(/\.\.\.edgeExtras\(e\)/g) || []
  assert.ok(hits.length >= 5, '五处边映射均须追加 edgeExtras')
  assert.match(canvas, /msg_type:\s*e\.msgType \|\| old\.msg_type \|\| 'sync'/)
  assert.match(canvas, /syncDocFromModel[\s\S]{0,2500}canvasMsgToDoc\(e\.msgType\)/)
  assert.match(canvas, /syncDocFromModel[\s\S]{0,2500}_edited/)
  assert.match(canvas, /clonePreview[\s\S]{0,800}_edited/)
})

test('self 环标签按 source===target 也可避让', () => {
  assert.deepEqual(
    labelPoint({ source: 'a', target: 'a', points: [[1, 2], [1.64, 2], [1.64, 2.36], [1, 2.36]] }),
    { x: 2.0, y: 2.08 },
  )
})

test('标签命中区接入：measureText 缓存与节点外标签可命中', () => {
  assert.match(canvas, /class="label-hit"/)
  assert.match(canvas, /function labelHitRect\(node\)/)
  assert.match(canvas, /function labelMetric\(node\)/)
  assert.ok(canvas.includes('labelMetricCache'))
  assert.ok(canvas.includes('measureTextWorld'))
  assert.match(canvas, /labelHitRect\(n\)/)
})
