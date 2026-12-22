import test from 'node:test'
import assert from 'node:assert/strict'
import { K, normalizeDoc, docFromCanvas, docToCanvas, safeName } from './utils/docModel.js'

test('K 为 72', () => assert.equal(K, 72))

test('normalizeDoc 补全字段、别名映射、过滤悬空边、保留未知字段', () => {
  const raw = {
    module: 'flow', name: 'T',
    nodes: [{ id: 'a', type: 'start', x: 10, y: 20, w: 120, h: 54, label: '开始', extra: 'keep' }],
    edges: [{ id: 'e1', from: 'a', to: 'b', tag: 'keep2' }],
  }
  const d = normalizeDoc(raw, 'flowchart')
  assert.equal(d.module, 'flowchart')            // 别名
  assert.equal(d.nodes[0].x, 10)
  assert.equal(d.nodes[0].extra, 'keep')         // 未知字段保留
  assert.equal(d.nodes[0].w, 120)
  assert.equal(d.edges.length, 0)                // b 不存在 → 悬空边被过滤
})

test('docFromCanvas/docToCanvas 几何往返', () => {
  const model = {
    width: 8, height: 6,
    nodes: [
      { id: 'a', x: 2, y: 1, w: 1.4, h: 0.6, label: 'A', shape: 'rectangle' },
      { id: 'b', x: 5, y: 2, w: 1.2, h: 0.7, label: 'B', shape: 'diamond' },
    ],
    edges: [{ source: 'a', target: 'b', label: 'L', dashed: false }],
    lifelines: null, fragments: [],
  }
  const doc = docFromCanvas(model, null, 'flowchart', '图')
  assert.equal(doc.module, 'flowchart')
  assert.equal(doc.name, '图')
  assert.equal(doc.nodes[0].label, 'A')
  assert.ok(doc.nodes[0].w > 0 && doc.nodes[0].h > 0)
  assert.equal(doc.edges[0].from, 'a')
  assert.equal(doc.edges[0].to, 'b')
  const m2 = docToCanvas(doc)
  assert.ok(Math.abs(m2.nodes[0].x - 2) < 1e-6)
  assert.ok(Math.abs(m2.nodes[0].y - 1) < 1e-6)
  assert.ok(Math.abs(m2.nodes[0].w - 1.4) < 1e-6)
  assert.equal(m2.edges[0].source, 'a')
  assert.equal(m2.edges[0].target, 'b')
})

test('docToCanvas 保持时序图消息行 y（seqY/K）', () => {
  const doc = normalizeDoc({
    module: 'sequence', name: 'S',
    nodes: [{ id: 'a', x: 10, y: 10, w: 120, h: 54, label: 'A', type: 'actor' },
            { id: 'b', x: 300, y: 10, w: 120, h: 54, label: 'B', type: 'actor' }],
    edges: [{ id: 'e1', from: 'a', to: 'b', label: 'hi', seqY: 300 }],
  }, 'sequence')
  const m = docToCanvas(doc)
  const e = m.edges[0]
  assert.ok(e.points.length >= 2)
  assert.ok(Math.abs(e.points[0][1] - 300 / K) < 1e-6)
  assert.ok(m.lifelines && m.lifelines.length === 2)
})

test('safeName 替换非法字符', () => {
  assert.equal(safeName('a/b:c*d?e"f<g>h|i'), 'a_b_c_d_e_f_g_h_i')
})
