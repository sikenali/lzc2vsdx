// 画布会话控制器：撤销重做 / 剪贴板 / 删除 / 吸附。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession, remapIds } from './utils/canvasSession.js'

const OFF = 16 / 72 // 复制/粘贴平移

function mkModel() {
  return {
    nodes: [{ id: 'a', x: 0, y: 0, w: 1, h: 0.6, label: 'A' }],
    edges: [{ id: 'e1', source: 'a', target: 'b' }],
    zones: [], lifelines: null, fragments: [],
  }
}
test('pushUndo/undo 恢复快照（含 lifelines/fragments）', () => {
  const m = mkModel()
  const s = createSession(() => m)
  s.pushUndo()
  m.nodes[0].x = 5
  m.lifelines = [{ id: 'a', x: 5, y1: 0, y2: 1 }]
  s.undo()
  assert.equal(m.nodes[0].x, 0)
  assert.equal(m.lifelines, null)
})
test('model 缺 zones/lifelines/fragments 时快照不抛错', () => {
  const m = { nodes: [{ id: 'a', x: 0, y: 0, w: 1, h: 1 }], edges: [] }
  const s = createSession(() => m)
  s.pushUndo()
  m.nodes = []
  s.undo()
  assert.equal(m.nodes.length, 1)
})
test('undo 后 redo 恢复', () => {
  const m = mkModel()
  const s = createSession(() => m)
  s.pushUndo()
  m.nodes[0].x = 9
  s.undo(); s.redo()
  assert.equal(m.nodes[0].x, 9)
})
test('undo/redo 维护 canUndo/canRedo', () => {
  const m = mkModel()
  const s = createSession(() => m)
  assert.equal(s.canUndo, false)
  s.pushUndo()
  assert.equal(s.canUndo, true)
  assert.equal(s.canRedo, false)
  m.nodes[0].x = 9
  s.undo()
  assert.equal(s.canUndo, false)
  assert.equal(s.canRedo, true)
  s.redo()
  assert.equal(s.canUndo, true)
  assert.equal(s.canRedo, false)
})
test('duplicate 重映射 id 并平移 16/K', () => {
  const m = mkModel()
  const s = createSession(() => m)
  const sel = s.duplicate({ type: 'node', id: 'a' })
  assert.equal(m.nodes.length, 2)
  assert.ok(m.nodes[1].id !== 'a')
  assert.equal(sel.type, 'node')
  assert.equal(sel.id, m.nodes[1].id)
  assert.ok(Math.abs(m.nodes[1].x - OFF) < 1e-9)
  assert.ok(Math.abs(m.nodes[1].y - OFF) < 1e-9)
})
test('duplicate 复制相连边并重映射 source', () => {
  const m = mkModel()
  m.nodes.push({ id: 'b', x: 2, y: 0, w: 1, h: 0.6, label: 'B' })
  m.edges = [{ id: 'e1', source: 'a', target: 'b' }]
  const s = createSession(() => m)
  const sel = s.duplicate({ type: 'node', id: 'a' })
  assert.equal(m.edges.length, 2)
  const dupEdge = m.edges[1]
  assert.notEqual(dupEdge.id, 'e1')
  assert.equal(dupEdge.source, sel.id)
  assert.equal(dupEdge.target, 'b')
})
test('duplicate 只复制相连边，不克隆无关边', () => {
  const m = {
    nodes: [
      { id: 'a', x: 0, y: 0, w: 1, h: 0.6, label: 'A' },
      { id: 'b', x: 2, y: 0, w: 1, h: 0.6, label: 'B' },
      { id: 'c', x: 4, y: 0, w: 1, h: 0.6, label: 'C' },
    ],
    edges: [
      { id: 'e1', source: 'a', target: 'b' },
      { id: 'e2', source: 'b', target: 'c' },
    ],
    zones: [], lifelines: null, fragments: [],
  }
  const s = createSession(() => m)
  const sel = s.duplicate({ type: 'node', id: 'a' })
  assert.equal(m.nodes.length, 4)
  assert.equal(m.edges.length, 3)
  // 新边只有 a→b 被重映射，b→c 原样保留
  const dup = m.edges[2]
  assert.equal(dup.source, sel.id)
  assert.equal(dup.target, 'b')
  assert.ok(!m.edges.some((e) => e.source === 'b' && e.target === 'c' && e.id !== 'e2'))
})
test('createSession 兼容 Vue ref（.value）', () => {
  const m = mkModel()
  const ref = { value: m }
  const s = createSession(() => ref)
  s.pushUndo()
  m.nodes[0].x = 5
  s.undo()
  assert.equal(m.nodes[0].x, 0)
})
test('createSession 支持 K 选项（影响吸附网格与平移）', () => {
  const s = createSession(() => mkModel(), { K: 36 })
  assert.equal(s.snapValue(10 / 36), 10 / 36)
  assert.equal(s.snapValue(0.1), Math.round(0.1 / (10 / 36)) * (10 / 36))
})
test('copy/paste 重映射 id，粘贴偏移 16/K', () => {
  const m = mkModel()
  const s = createSession(() => m)
  s.copy({ type: 'node', id: 'a' })
  const before = m.nodes.length
  const out = s.paste({ x: 1, y: 2 })
  assert.equal(m.nodes.length, before + 1)
  assert.ok(out && out.nodes.length === 1)
  assert.notEqual(out.nodes[0].id, 'a')
  assert.ok(Math.abs(out.nodes[0].x - (1 + OFF)) < 1e-9)
  assert.ok(Math.abs(out.nodes[0].y - (2 + OFF)) < 1e-9)
})
test('deleteSelection 删节点连带边与生命线', () => {
  const m = mkModel()
  m.lifelines = [{ id: 'a', x: 0, y1: 0, y2: 1 }]
  const s = createSession(() => m)
  s.deleteSelection({ type: 'node', id: 'a' })
  assert.equal(m.nodes.length, 0)
  assert.equal(m.edges.length, 0)
  assert.equal(m.lifelines.length, 0)
})
test('deleteSelection 按索引删边', () => {
  const m = mkModel()
  const s = createSession(() => m)
  s.deleteSelection({ type: 'edge', index: 0 })
  assert.equal(m.edges.length, 0)
  assert.equal(m.nodes.length, 1)
})
test('copy/paste 带相连边时重映射 source', () => {
  const m = mkModel()
  m.nodes.push({ id: 'b', x: 2, y: 0, w: 1, h: 0.6, label: 'B' })
  m.edges = [{ id: 'e1', source: 'a', target: 'b' }]
  const s = createSession(() => m)
  s.copy({ type: 'node', id: 'a' })
  const out = s.paste({ x: 0, y: 0 })
  assert.equal(m.edges.length, 2)
  assert.equal(out.edges.length, 1)
  assert.equal(out.edges[0].source, out.nodes[0].id)
  assert.equal(out.edges[0].target, 'b')
})
test('snapValue 按网格取整（grid=10/K）', () => {
  const s = createSession(() => mkModel())
  const grid = 10 / 72 // ≈ 0.13889
  assert.equal(s.snapValue(0.05), 0) // 0.05/grid≈0.36 → round 0
  assert.ok(Math.abs(s.snapValue(0.14) - grid) < 1e-6) // 0.14/grid≈1.008 → 1*grid
  assert.equal(s.getSnap(), true)
  s.setSnap(false)
  assert.equal(s.snapValue(0.05), 0.05)
})
test('remapIds 返回新 id 且不修改入参', () => {
  const out = remapIds([{ id: 'a', x: 1, y: 2 }], 0.2)
  assert.notEqual(out[0].id, 'a')
  assert.ok(Math.abs(out[0].x - 1.2) < 1e-9)
})

test('deleteMany 一次删多节点与多边（含生命线）', () => {
  const m = {
    nodes: [{ id: 'a', x: 0, y: 0, w: 1, h: 1 }, { id: 'b', x: 2, y: 0, w: 1, h: 1 }, { id: 'c', x: 4, y: 0, w: 1, h: 1 }, { id: 'd', x: 6, y: 0, w: 1, h: 1 }],
    edges: [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'c', target: 'd' }, { id: 'e3', source: 'b', target: 'c' }],
    lifelines: [{ id: 'a' }, { id: 'd' }], fragments: [],
  }
  const s = createSession(() => m)
  s.deleteMany({ nodes: ['a'], edges: [1] })
  assert.deepEqual(m.nodes.map((n) => n.id), ['b', 'c', 'd'])
  assert.deepEqual(m.edges.map((e) => e.id), ['e3'])
  assert.deepEqual(m.lifelines.map((l) => l.id), ['d'])
})

test('duplicateNodes 复制多节点及相连边并重映射', () => {
  const m = {
    nodes: [{ id: 'a', x: 0, y: 0, w: 1, h: 1 }, { id: 'b', x: 2, y: 0, w: 1, h: 1 }, { id: 'c', x: 4, y: 0, w: 1, h: 1 }],
    edges: [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'a', target: 'c' }],
    zones: [], lifelines: null, fragments: [],
  }
  const s = createSession(() => m)
  const out = s.duplicateNodes(['a', 'b'])
  assert.ok(out && out.nodes.length === 2)
  assert.equal(m.nodes.length, 5)
  assert.ok(out.nodes.every((n) => n.id !== 'a' && n.id !== 'b'))
  assert.equal(m.edges.length, 4)
  const dupInternal = m.edges[2]
  const dupCross = m.edges[3]
  assert.equal(dupInternal.source, out.nodes[0].id)
  assert.equal(dupInternal.target, out.nodes[1].id)
  assert.equal(dupCross.source, out.nodes[0].id)
  assert.equal(dupCross.target, 'c')
  assert.ok(Math.abs(out.nodes[0].x - OFF) < 1e-9)
})

test('copyNodes/paste 多节点往返重映射', () => {
  const m = {
    nodes: [{ id: 'a', x: 0, y: 0, w: 1, h: 1 }, { id: 'b', x: 2, y: 0, w: 1, h: 1 }, { id: 'c', x: 4, y: 0, w: 1, h: 1 }],
    edges: [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'a', target: 'c' }],
    zones: [], lifelines: null, fragments: [],
  }
  const s = createSession(() => m)
  assert.equal(s.copyNodes(['a', 'b']), true)
  const out = s.paste({ x: 1, y: 1 })
  assert.equal(out.nodes.length, 2)
  assert.equal(m.nodes.length, 5)
  assert.equal(m.edges.length, 4)
  const copiedInternal = m.edges[2]
  const copiedCross = m.edges[3]
  assert.ok(copiedInternal.source !== 'a' && copiedInternal.target !== 'b')
  assert.equal(copiedCross.target, 'c')
  assert.ok(Math.abs(out.nodes[0].x - (1 + OFF)) < 1e-9)
})

test('撤销历史串行化且上限 50：最旧快照被丢弃', () => {
  const m = { nodes: [{ id: 'a', x: 0, y: 0, w: 1, h: 1 }], edges: [], zones: [], lifelines: null, fragments: [] }
  const s = createSession(() => m)
  for (let i = 1; i <= 60; i++) { s.pushUndo(); m.nodes[0].x = i }
  let steps = 0
  while (s.canUndo) { s.undo(); steps++ }
  assert.equal(steps, 50)
  assert.equal(m.nodes[0].x, 10)
  assert.equal(s.canRedo, true)
  s.redo()
  assert.equal(m.nodes[0].x, 11)
})

test('撤销快照串行化后仍保留 edges/zones/lifelines/fragments 字段', () => {
  const m = { nodes: [{ id: 'a', x: 0, y: 0, w: 1, h: 1 }], edges: [{ id: 'e', source: 'a', target: 'a', label: 'L' }], zones: [{ id: 'z' }], lifelines: [{ id: 'a', y2: 2 }], fragments: [{ label: 'f' }] }
  const s = createSession(() => m)
  s.pushUndo()
  m.nodes[0].x = 9; m.edges[0].label = 'X'; m.zones = []; m.lifelines = []; m.fragments = []
  s.undo()
  assert.equal(m.nodes[0].x, 0)
  assert.equal(m.edges[0].label, 'L')
  assert.deepEqual(m.zones, [{ id: 'z' }])
  assert.deepEqual(m.lifelines, [{ id: 'a', y2: 2 }])
  assert.deepEqual(m.fragments, [{ label: 'f' }])
})
