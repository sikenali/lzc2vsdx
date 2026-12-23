// 路由引擎：从 TuoPu 的 ES5 实现（asar_unpacked/app/js/app.js）移植为纯函数。
// 画布使用世界单位（节点 x/y 为中心、w/h 为宽高），K = 72 像素/世界单位；
// TuoPu 的像素常量按 PX = 1/K 换算。本模块不依赖 DOM 或模块级可变状态。

const DEFAULT_K = 72
export const PX = 1 / DEFAULT_K

// TuoPu 像素常量（导出值为世界单位，供调用方与测试断言）
const EXIT_PX = 24
const LANE_STEP_PX = 12
const BEND_MIN_PX = 28
const BEND_MAX_PX = 120
const HOP_MIN_PX = 8
const HOP_MAX_PX = 18

export const EXIT = EXIT_PX * PX
export const LANE_STEP = LANE_STEP_PX * PX
export const BEND_BASE = 0.42
export const BEND_MIN = BEND_MIN_PX * PX
export const BEND_MAX = BEND_MAX_PX * PX
export const HOP_BASE = 1.6
export const HOP_MIN = HOP_MIN_PX * PX
export const HOP_MAX = HOP_MAX_PX * PX

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)) }

// 世界单位下保留 4 位小数（约 0.007px），避免像素级 1 位小数造成的明显折角。
function fmtN(v) {
  const n = Math.round(v * 1e4) / 1e4
  return Object.is(n, -0) ? 0 : n
}

// 节点边中点（节点坐标为中心）
export function sidePoint(node, side) {
  const cx = node.x, cy = node.y
  if (side === 'top') return { x: cx, y: cy - node.h / 2 }
  if (side === 'bottom') return { x: cx, y: cy + node.h / 2 }
  if (side === 'left') return { x: cx - node.w / 2, y: cy }
  return { x: cx + node.w / 2, y: cy }
}

// 水平距离更大取左右，否则取上下
export function chooseSides(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? ['right', 'left'] : ['left', 'right']
  return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom']
}

export function offsetPoint(p, side, d) {
  if (side === 'top') return { x: p.x, y: p.y - d }
  if (side === 'bottom') return { x: p.x, y: p.y + d }
  if (side === 'left') return { x: p.x - d, y: p.y }
  return { x: p.x + d, y: p.y }
}

function bezierPoint(p0, p1, p2, p3, t) {
  const u = 1 - t
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  }
}

function bezierCurveFor(a, b, edge, px) {
  if (!a || !b) return null
  const sides = chooseSides(a, b)
  const sa = (edge && edge.fromPort) || sides[0]
  const sb = (edge && edge.toPort) || sides[1]
  const pa = sidePoint(a, sa)
  const pb = sidePoint(b, sb)
  const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y)
  const bend = clamp(dist * BEND_BASE, BEND_MIN_PX * px, BEND_MAX_PX * px)
  return { p0: pa, c1: offsetPoint(pa, sa, bend), c2: offsetPoint(pb, sb, bend), p3: pb, sa, sb }
}

// 计算连线的三次贝塞尔控制点
export function bezierCurve(nodeA, nodeB, edge) {
  return bezierCurveFor(nodeA, nodeB, edge, PX)
}

// 90° 直角折线：两端端口先沿各自方向出引出线，中间只用水平/垂直段连接。
// 水平对水平 → 横竖横；垂直对垂直 → 竖横竖；一横一竖 → 单个直角拐。
export function orthPoints(pa, sa, pb, sb, lane, px = PX) {
  const stub = EXIT_PX * px
  const eps = 0.5 * px
  const zero = 0.01 * px
  lane = lane || 0
  const dir = (s) => s === 'top' ? { x: 0, y: -1 } : s === 'bottom' ? { x: 0, y: 1 }
    : s === 'left' ? { x: -1, y: 0 } : { x: 1, y: 0 }
  const da = dir(sa), db = dir(sb)
  const p1 = { x: pa.x + da.x * stub, y: pa.y + da.y * stub }
  const p2 = { x: pb.x + db.x * stub, y: pb.y + db.y * stub }
  const pts = [pa, p1]
  const aH = da.y === 0, bH = db.y === 0
  if (aH && bH) {
    if (Math.abs(p1.y - p2.y) > eps) {
      const mx = (p1.x + p2.x) / 2 + lane
      pts.push({ x: mx, y: p1.y }, { x: mx, y: p2.y })
    } else if (lane) {
      // 两端已对齐时本无中间车道；显式给出 lane 时按垂直方向抬升一段，仍保持 90°。
      const cx = (p1.x + p2.x) / 2
      pts.push({ x: p1.x, y: p1.y + lane }, { x: cx, y: p1.y + lane }, { x: p2.x, y: p2.y + lane })
    }
  } else if (!aH && !bH) {
    if (Math.abs(p1.x - p2.x) > eps) {
      const my = (p1.y + p2.y) / 2 + lane
      pts.push({ x: p1.x, y: my }, { x: p2.x, y: my })
    } else if (lane) {
      const cy = (p1.y + p2.y) / 2
      pts.push({ x: p1.x + lane, y: p1.y }, { x: p1.x + lane, y: cy }, { x: p2.x + lane, y: p2.y })
    }
  } else if (aH) {
    if (Math.abs(p1.x - p2.x) > eps && Math.abs(p1.y - p2.y) > eps) pts.push({ x: p2.x, y: p1.y })
  } else {
    if (Math.abs(p1.x - p2.x) > eps && Math.abs(p1.y - p2.y) > eps) pts.push({ x: p1.x, y: p2.y })
  }
  pts.push(p2, pb)

  // 去掉重复点
  const out = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    const q = pts[i], last = out[out.length - 1]
    if (Math.abs(q.x - last.x) > zero || Math.abs(q.y - last.y) > zero) out.push(q)
  }
  // 合并共线点：两端对齐时退化为一条直线段，不留多余拐点
  const fin = [out[0]]
  for (let i = 1; i < out.length - 1; i++) {
    const p0 = fin[fin.length - 1], p1 = out[i], p2 = out[i + 1]
    const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x)
    if (Math.abs(cross) > zero) fin.push(p1)
  }
  fin.push(out[out.length - 1])
  return fin
}

// 折线防重叠布局：同一节点同侧的多条折线端口沿边分散；中间车道若与已布车道
// 共线且区间相交，则按 LANE_STEP 左右/上下错开，保证平行段不重叠（交叉允许）。
// recs 需带 { id, idx, from, to, a, b, pa, pb, sa, sb }（a/b 为端点节点对象）。
export function orthLayout(recs, px = PX) {
  const list = (recs || []).map((r) => ({
    id: r.id, from: r.from, to: r.to, idx: r.idx, a: r.a, b: r.b,
    pa: { x: r.pa.x, y: r.pa.y }, pb: { x: r.pb.x, y: r.pb.y },
    sa: r.sa, sb: r.sb, lane: r.lane || 0,
  }))

  const groups = {}
  const add = (node, nodeId, side, other, end, r) => {
    const key = nodeId + '|' + side
    ;(groups[key] = groups[key] || []).push({ r, end, side, other, node })
  }
  list.forEach((r) => {
    add(r.a, r.from, r.sa, r.pb, 'a', r)
    add(r.b, r.to, r.sb, r.pa, 'b', r)
  })
  Object.keys(groups).forEach((key) => {
    const gs = groups[key]
    if (gs.length < 2) return
    const node = gs[0].node
    if (!node) return
    const horiz = gs[0].side === 'left' || gs[0].side === 'right'
    const len = horiz ? node.h : node.w
    gs.sort((u, v) => {
      const ku = horiz ? u.other.y : u.other.x
      const kv = horiz ? v.other.y : v.other.x
      return ku - kv || (u.r.idx || 0) - (v.r.idx || 0)
    })
    const spacing = Math.min(16 * px, Math.max(4 * px, (len - 12 * px) / gs.length))
    gs.forEach((g, i) => {
      const off = (i - (gs.length - 1) / 2) * spacing
      const p = g.end === 'a' ? g.r.pa : g.r.pb
      if (horiz) p.y += off
      else p.x += off
    })
  })

  const lanes = []
  const laneFree = (axis, pos, lo, hi) => {
    for (const L of lanes) {
      if (L.axis === axis && Math.abs(L.pos - pos) < 10 * px &&
        lo < L.hi - 0.5 * px && hi > L.lo + 0.5 * px) return false
    }
    return true
  }
  list.forEach((r) => {
    const aH = r.sa === 'left' || r.sa === 'right'
    const bH = r.sb === 'left' || r.sb === 'right'
    const stub = EXIT_PX * px
    const p1x = r.pa.x + (r.sa === 'right' ? stub : r.sa === 'left' ? -stub : 0)
    const p1y = r.pa.y + (r.sa === 'bottom' ? stub : r.sa === 'top' ? -stub : 0)
    const p2x = r.pb.x + (r.sb === 'right' ? stub : r.sb === 'left' ? -stub : 0)
    const p2y = r.pb.y + (r.sb === 'bottom' ? stub : r.sb === 'top' ? -stub : 0)
    let axis, pos, lo, hi
    if (aH && bH) {
      if (Math.abs(p1y - p2y) <= 0.5 * px) return
      axis = 'v'; pos = (p1x + p2x) / 2; lo = Math.min(p1y, p2y); hi = Math.max(p1y, p2y)
    } else if (!aH && !bH) {
      if (Math.abs(p1x - p2x) <= 0.5 * px) return
      axis = 'h'; pos = (p1y + p2y) / 2; lo = Math.min(p1x, p2x); hi = Math.max(p1x, p2x)
    } else return
    let shift = 0, k = 0
    while (!laneFree(axis, pos + shift, lo, hi) && k < 40) {
      k++
      shift = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * LANE_STEP_PX * px
    }
    r.lane = shift
    lanes.push({ axis, pos: pos + shift, lo, hi })
  })

  const map = {}
  list.forEach((r) => { map[r.id] = r })
  return map
}

function sampleCurve(c, n) {
  const pts = []
  for (let i = 0; i <= n; i++) pts.push(bezierPoint(c.p0, c.c1, c.c2, c.p3, i / n))
  return pts
}

function polylineCum(pts) {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  }
  return cum
}

function pointAt(pts, cum, s) {
  if (s <= 0) return { x: pts[0].x, y: pts[0].y }
  const total = cum[cum.length - 1]
  if (s >= total) return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y }
  let i = 1
  while (i < cum.length && cum[i] < s) i++
  const seg = cum[i] - cum[i - 1] || 1
  const t = (s - cum[i - 1]) / seg
  return {
    x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
    y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t,
  }
}

// 跨线半圆跳线：Task 2 在此做 O(n²) 交点检测并返回 { [edgeId]: Array<{ s, u, r }> }。
// 当前占位返回空交点表，保证 avoid 分支接口已接线。
export function computeHops(edges, data, { K = DEFAULT_K } = {}) {
  return {}
}

// 沿采样折线生成路径并在交叉处插入半圆（Task 2 完整实现）。当前占位仅返回起点。
export function pathWithHops(pts, cum, hops, r) {
  return 'M ' + pts[0].x + ' ' + pts[0].y
}

// 按 edge.route 为所有边计算路径：
// curve → 贝塞尔采样 36 段；orthogonal → 90° 折线；straight/line → 两端直线；未知 → curve。
// avoid 为跨线半圆跳线总开关，Task 2 在此接入 computeHops/pathWithHops，本任务先输出无跳线路径。
export function routeAllEdges(nodes, edges, { avoid = false, K = DEFAULT_K } = {}) {
  const px = 1 / K
  const byId = {}
  for (const n of nodes || []) byId[n.id] = n
  const list = edges || []
  const curves = new Array(list.length)
  const keys = new Array(list.length)
  const orthRecs = []

  list.forEach((e, idx) => {
    const a = byId[e.source], b = byId[e.target]
    if (!a || !b) return
    const c = bezierCurveFor(a, b, e, px)
    if (!c) return
    curves[idx] = c
    keys[idx] = e.id != null ? e.id : idx
    if (e.route === 'orthogonal') {
      orthRecs.push({
        id: keys[idx], idx, from: e.source, to: e.target, a, b,
        pa: { ...c.p0 }, pb: { ...c.p3 }, sa: c.sa, sb: c.sb, lane: 0,
      })
    }
  })
  const orth = orthLayout(orthRecs, px)

  return list.map((e, idx) => {
    const c = curves[idx]
    if (!c) return { ...e, d: '', points: [] }
    let pts
    let d
    if (e.route === 'straight' || e.route === 'line') {
      pts = [c.p0, c.p3]
      d = `M ${fmtN(c.p0.x)} ${fmtN(c.p0.y)} L ${fmtN(c.p3.x)} ${fmtN(c.p3.y)}`
    } else if (e.route === 'orthogonal') {
      const r = orth[keys[idx]]
      pts = orthPoints(r.pa, r.sa, r.pb, r.sb, r.lane, px)
      d = `M ${fmtN(pts[0].x)} ${fmtN(pts[0].y)}`
      for (let i = 1; i < pts.length; i++) d += ` L ${fmtN(pts[i].x)} ${fmtN(pts[i].y)}`
    } else {
      pts = sampleCurve(c, 36)
      if (avoid && e.avoid !== false) {
        // Task 2 将由 computeHops 求交点并用 pathWithHops 插入半圆；当前占位仅输出起点。
        d = pathWithHops(pts, polylineCum(pts), [], HOP_MIN_PX * px)
      } else {
        d = `M ${fmtN(c.p0.x)} ${fmtN(c.p0.y)} C ${fmtN(c.c1.x)} ${fmtN(c.c1.y)}` +
          ` ${fmtN(c.c2.x)} ${fmtN(c.c2.y)} ${fmtN(c.p3.x)} ${fmtN(c.p3.y)}`
      }
    }
    return { ...e, d, points: pts.map((p) => [p.x, p.y]) }
  })
}
