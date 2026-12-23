import test from 'node:test'
import assert from 'node:assert/strict'
import { routeAllEdges, chooseSides, sidePoint, bezierCurve, orthPoints } from './utils/diagramRouting.js'

const nodes = [
  { id: 'a', x: 0, y: 0, w: 1.4, h: 0.6 },
  { id: 'b', x: 4, y: 0, w: 1.4, h: 0.6 },
  { id: 'c', x: 4, y: 4, w: 1.4, h: 0.6 },
]
test('chooseSides 水平取左右，垂直取上下', () => {
  assert.deepEqual(chooseSides(nodes[0], nodes[1]), ['right', 'left'])
  assert.deepEqual(chooseSides(nodes[1], nodes[2]), ['bottom', 'top'])
})
test('sidePoint 返回边中点', () => {
  const p = sidePoint(nodes[0], 'right')
  assert.ok(Math.abs(p.x - 0.7) < 1e-9 && Math.abs(p.y) < 1e-9)
})
test('bezierCurve 曲线控制点沿出口方向外推', () => {
  const c = bezierCurve(nodes[0], nodes[1], {})
  assert.ok(c.sa === 'right' && c.sb === 'left')
  assert.ok(c.c1.x > c.p0.x && c.c2.x < c.p3.x)
})
test('routeAllEdges curve 返回 d 与采样 points', () => {
  const out = routeAllEdges(nodes, [{ source: 'a', target: 'b', label: '', points: [] }])
  assert.match(out[0].d, /^M .*C /)
  assert.ok(out[0].points.length >= 2)
})
test('routeAllEdges orthogonal 为 90° 折线（points 全为轴向共线）', () => {
  const out = routeAllEdges(nodes, [{ source: 'a', target: 'c', route: 'orthogonal', label: '', points: [] }])
  const pts = out[0].points
  assert.ok(pts.length >= 3)
  for (let i = 1; i < pts.length; i++) {
    assert.ok(Math.abs(pts[i][0] - pts[i - 1][0]) < 1e-9 || Math.abs(pts[i][1] - pts[i - 1][1]) < 1e-9)
  }
})
test('routeAllEdges straight 与 line 别名都是两端直线', () => {
  for (const route of ['straight', 'line']) {
    const out = routeAllEdges(nodes, [{ source: 'a', target: 'b', route, label: '', points: [] }])
    assert.equal(out[0].points.length, 2)
    // split(' L ') 对一条 "M … L …" 返回 2 段；这里断言恰好一条直线段。
    assert.equal(out[0].d.split(' L ').length, 2)
  }
})
test('routeAllEdges 缺省 route 为 curve（非 line/straight）', () => {
  const out = routeAllEdges(nodes, [{ source: 'a', target: 'b', route: 'weird', label: '', points: [] }])
  assert.match(out[0].d, /^M .*C /)
})
test('routeAllEdges 无源/目标 → d 为空 points 空', () => {
  const out = routeAllEdges(nodes, [{ source: 'a', target: 'zz', label: '', points: [] }])
  assert.deepEqual(out[0].points, [])
  assert.equal(out[0].d, '')
})
test('orthPoints 同侧多线按 lane 分散间距', () => {
  const p1 = orthPoints({ x: 0.7, y: 0 }, 'right', { x: 3.3, y: 0 }, 'left', 0)
  const p2 = orthPoints({ x: 0.7, y: 0 }, 'right', { x: 3.3, y: 0 }, 'left', 1)
  assert.notDeepEqual(p1, p2)
})
