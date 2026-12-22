import test from 'node:test'
import assert from 'node:assert/strict'
import { diamondPoints, hexPoints, parallelogramPoints, documentPath, wrap } from './utils/diagramGeometry.js'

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
