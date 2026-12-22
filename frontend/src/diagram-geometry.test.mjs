import test from 'node:test'
import assert from 'node:assert/strict'
import { diamondPoints, hexPoints, parallelogramPoints, documentPath, wrap, recomputeEdges } from './utils/diagramGeometry.js'

test('diamondPoints 返回 4 顶点菱形', () => {
  assert.equal(diamondPoints({ x: 10, y: 20, w: 8, h: 4 }), '10,18 14,20 10,22 6,20')
})
test('hexPoints 有 6 顶点', () => {
  assert.equal(hexPoints({ x: 0, y: 0, w: 10, h: 6 }).split(' ').length, 6)
})
test('parallelogramPoints 返回 4 顶点', () => {
  assert.equal(parallelogramPoints({ x: 0, y: 0, w: 10, h: 6 }).split(' ').length, 4)
})
test('documentPath 以 M 开头 Z 结尾', () => {
  const p = documentPath({ x: 5, y: 5, w: 10, h: 6 })
  assert.match(p, /^M /)
  assert.match(p, / Z$/)
})
test('wrap 折行按宽度切分', () => {
  // 算法：max = Math.max(6, Math.floor(width * 7)); width=0 → 下限 6
  assert.deepEqual(wrap('ABCDEFGHIJ', 0), ['ABCDEF', 'GHIJ'])
})
test('wrap 保留换行', () => {
  assert.deepEqual(wrap('A\nB', 10), ['A', 'B'])
})

test('recomputeEdges 水平同行 → 两点折线', () => {
  const nodes = [
    { id: 'a', x: 0, y: 0, w: 4, h: 2 },
    { id: 'b', x: 8, y: 0, w: 4, h: 2 },
  ]
  const edges = [{ source: 'a', target: 'b', label: '', points: [] }]
  const out = recomputeEdges(nodes, edges)
  assert.deepEqual(out[0].points, [[2, 0], [6, 0]])
})
test('recomputeEdges 垂直 → 四点正交折线', () => {
  const nodes = [
    { id: 'a', x: 0, y: 0, w: 4, h: 2 },
    { id: 'b', x: 0, y: 8, w: 4, h: 2 },
  ]
  const out = recomputeEdges(nodes, [{ source: 'a', target: 'b', label: '', points: [] }])
  assert.equal(out[0].points.length, 4)
})
test('recomputeEdges 无源/目标 → 空 points', () => {
  const out = recomputeEdges([{ id: 'a', x: 0, y: 0, w: 1, h: 1 }], [{ source: 'a', target: 'zz', label: '', points: [] }])
  assert.deepEqual(out[0].points, [])
})
