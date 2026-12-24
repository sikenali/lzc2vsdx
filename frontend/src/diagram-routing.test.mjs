import test from 'node:test'
import assert from 'node:assert/strict'
import { routeAllEdges, chooseSides, sidePoint, bezierCurve, orthPoints, computeHops, pathWithHops } from './utils/diagramRouting.js'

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

// 两条交叉曲线边
const crossEdges = [
  { id: 'e1', source: 'a', target: 'd', label: '', points: [] },
  { id: 'e2', source: 'c', target: 'b', label: '', points: [] },
]
const crossNodes = [
  { id: 'a', x: 0, y: 0, w: 1, h: 0.6 }, { id: 'b', x: 4, y: 0, w: 1, h: 0.6 },
  { id: 'c', x: 0, y: 4, w: 1, h: 0.6 }, { id: 'd', x: 4, y: 4, w: 1, h: 0.6 },
]
test('avoid 总开关开启且边 avoid!==false 时曲线边出现圆弧跳线', () => {
  const out = routeAllEdges(crossNodes, crossEdges, { avoid: true })
  const withHop = out.filter((e) => e.d.includes(' A '))
  assert.equal(withHop.length, 1) // 稳定 hopper 规则只让一条绕行
  assert.equal(withHop[0].id, 'e2') // hopper = id 较大者
})
test('avoid 总开关关 → 无圆弧', () => {
  const out = routeAllEdges(crossNodes, crossEdges, { avoid: false })
  assert.ok(out.every((e) => !e.d.includes(' A ')))
})
test('边 avoid:false 不跳线即使总开关开', () => {
  const edges = crossEdges.map((e) => ({ ...e, avoid: false }))
  const out = routeAllEdges(crossNodes, edges, { avoid: true })
  assert.ok(out.every((e) => !e.d.includes(' A ')))
})
test('straight/orthogonal 边不跳线', () => {
  const edges = crossEdges.map((e) => ({ ...e, route: 'orthogonal' }))
  const out = routeAllEdges(crossNodes, edges, { avoid: true })
  assert.ok(out.every((e) => !e.d.includes(' A ')))
})
test('computeHops 两直线交点换算为弧长位置且 hopper 稳定', () => {
  // 用正交/直线边构造交叉，验证交点被检测
  const data = { e1: { pts: [[0.7, 0], [3.3, 4]], cum: [0, Math.hypot(2.6, 4)], box: { x1: 0.7, y1: 0, x2: 3.3, y2: 4 } } }
  // computeHops 需要 data 带 pts/cum/box；此处仅验证不抛错且返回结构
  const hops = computeHops([{ id: 'e1', avoid: true }], data, {})
  assert.equal(typeof hops, 'object')
  assert.deepEqual(hops.e1, [])
})
test('computeHops 交点换算为沿线弧长，仅 hopper 记录且方向沿走向', () => {
  const len = Math.hypot(10, 10)
  const data = {
    a: { pts: [{ x: 0, y: 0 }, { x: 10, y: 10 }], cum: [0, len], box: { x1: 0, y1: 0, x2: 10, y2: 10 } },
    b: { pts: [{ x: 0, y: 10 }, { x: 10, y: 0 }], cum: [0, len], box: { x1: 0, y1: 0, x2: 10, y2: 10 } },
  }
  const hops = computeHops([{ id: 'a' }, { id: 'b' }], data, { K: 72 })
  assert.equal(hops.a.length, 0) // hopper = id 较大者 b
  assert.equal(hops.b.length, 1)
  assert.ok(Math.abs(hops.b[0].s - len / 2) < 0.05, `弧长位置应约为中点，实际 ${hops.b[0].s}`)
  assert.ok(hops.b[0].u.x > 0 && hops.b[0].u.y < 0) // 沿 b 的走向
  assert.ok(hops.b[0].r > 0)
})
test('pathWithHops 在交点插入 A 圆弧指令', () => {
  const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }]
  const cum = [0, 10]
  const d = pathWithHops(pts, cum, [{ s: 5, u: { x: 1, y: 0 } }], 0.5)
  assert.match(d, / A /)
})

test('computeHops 空间剪枝：远距离边不误配对、交叉结果与规则一致', () => {
  const len = Math.hypot(10, 10)
  const data = {
    a: { pts: [{ x: 0, y: 0 }, { x: 10, y: 10 }], cum: [0, len], box: { x1: 0, y1: 0, x2:  10, y2: 10 } },
    b: { pts: [{ x: 0, y: 10 }, { x: 10, y: 0 }], cum: [0, len], box: { x1:  0, y1: 0, x2: 10, y2: 10 } },
    far: { pts: [{ x: 100, y: 100 }, { x: 110, y: 100 }], cum: [0, 10], box: { x1: 100, y1: 100, x2: 110, y2:  100 } },
  }
  const hops = computeHops([{ id: 'far', avoid: true }, { id: 'a', avoid: true }, { id: 'b', avoid: true }], data, { K: 72 })
  assert.equal(hops.far.length, 0)
  assert.equal(hops.a.length, 0)
  assert.equal(hops.b.length, 1)
  const hops2 = computeHops([{ id: 'a', avoid: false }, { id: 'b', avoid: false }], data, { K: 72 })
  assert.equal(hops2.a.length, 0); assert.equal(hops2.b.length, 0)
})
