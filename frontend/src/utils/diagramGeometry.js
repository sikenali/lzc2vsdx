// 图表形状几何与配色工具：由 DiagramPreview.vue 抽出，供预览与可编辑画布共用。
// 坐标单位与后端 preview 一致（英寸级坐标系），标签字号等按 0.18px 级别缩放。

export const SHAPES = [
  'textbox',
  'ellipse',
  'hexagon',
  'parallelogram',
  'document',
  'storage',
  'diamond',
  'stadium',
  'rounded',
  'rounded_rectangle',
  'layer',
  'lane',
  'rectangle',
]

export function diamondPoints(node) {
  const { x, y, w, h } = node
  return `${x},${y - h / 2} ${x + w / 2},${y} ${x},${y + h / 2} ${x - w / 2},${y}`
}

export function hexPoints(node) {
  const { x, y, w, h } = node
  const inset = w * 0.16
  return `${x - w / 2 + inset},${y - h / 2} ${x + w / 2 - inset},${y - h / 2} ${x + w / 2},${y} ${x + w / 2 - inset},${y + h / 2} ${x - w / 2 + inset},${y + h / 2} ${x - w / 2},${y}`
}

export function parallelogramPoints(node) {
  const { x, y, w, h } = node
  const skew = w * 0.18
  return `${x - w / 2 + skew},${y - h / 2} ${x + w / 2},${y - h / 2} ${x + w / 2 - skew},${y + h / 2} ${x - w / 2},${y + h / 2}`
}

export function documentPath(node) {
  const { x, y, w, h } = node
  const left = x - w / 2
  const right = x + w / 2
  const top = y - h / 2
  const bottom = y + h / 2
  const wave = h * 0.12
  return `M ${left} ${top} L ${right} ${top} L ${right} ${bottom - wave} ` +
    `C ${right - w * 0.25} ${bottom + wave} ${left + w * 0.25} ${bottom - wave * 2} ${left} ${bottom} Z`
}

export function labelPoint(edge) {
  const pts = edge.points || []
  if (!pts.length) return { x: 0, y: 0 }
  if ((edge.msgType === 'self' || edge.source === edge.target) && pts.length === 4) {
    return { x: pts[0][0] + 1.0, y: pts[0][1] + 0.08 }
  }
  if (pts.length === 2) {
    return { x: (pts[0][0] + pts[1][0]) / 2, y: (pts[0][1] + pts[1][1]) / 2 }
  }
  const a = pts[Math.floor((pts.length - 1) / 2)]
  const b = pts[Math.floor(pts.length / 2)]
  return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }
}

export function wrap(label, width) {
  const max = Math.max(6, Math.floor(width * 7))
  const lines = []
  for (const raw of String(label || '').split('\n')) {
    const chars = [...raw]
    if (chars.length <= max) {
      lines.push(raw)
    } else {
      for (let i = 0; i < chars.length; i += max) lines.push(chars.slice(i, i + max).join(''))
    }
  }
  return lines.slice(0, 6)
}

export function textOffset(node) {
  const lines = wrap(node.label, node.w).length
  return 0.07 + Math.max(0, lines - 1) * 0.13
}

export function fillFor(node) {
  const label = node.label || ''
  if (label.includes('成功')) return 'var(--diagram-fill-ok)'
  if (label.includes('错误') || label.includes('失败')) return 'var(--diagram-fill-danger)'
  if (node.shape === 'layer' || node.shape === 'lane') return 'var(--diagram-fill-soft)'
  return 'var(--diagram-fill)'
}

export function borderFor(node) {
  const label = node.label || ''
  if (label.includes('成功')) return 'var(--diagram-border-ok)'
  if (label.includes('错误') || label.includes('失败')) return 'var(--diagram-border-danger)'
  if (node.shape === 'layer') return 'var(--diagram-line-soft)'
  return 'var(--diagram-border)'
}

export function textFor(node) {
  const label = node.label || ''
  if (label.includes('成功')) return 'var(--diagram-text-ok)'
  if (label.includes('错误') || label.includes('失败')) return 'var(--diagram-text-warn)'
  return 'var(--diagram-text)'
}

// 按源/目标节点中心重算边的正交折线（与后端 jobs.py::_route_edges 一致），不修改入参。
export function recomputeEdges(nodes, edges) {
  const byId = {}
  for (const n of nodes || []) byId[n.id] = n
  return (edges || []).map((edge) => {
    const next = { ...edge, points: [] }
    const src = byId[edge.source]
    const tgt = byId[edge.target]
    if (!src || !tgt) return next
    const sx = src.x, sy = src.y, tx = tgt.x, ty = tgt.y
    if (Math.abs(sy - ty) < 0.01) {
      if (tx >= sx) {
        next.points = [[sx + src.w / 2, sy], [tx - tgt.w / 2, ty]]
      } else {
        next.points = [[sx - src.w / 2, sy], [tx + tgt.w / 2, ty]]
      }
    } else if (ty > sy) {
      const mid = (sy + src.h / 2 + ty - tgt.h / 2) / 2
      next.points = [[sx, sy + src.h / 2], [sx, mid], [tx, mid], [tx, ty - tgt.h / 2]]
    } else {
      const mid = (sy - src.h / 2 + ty + tgt.h / 2) / 2
      next.points = [[sx, sy - src.h / 2], [sx, mid], [tx, mid], [tx, ty + tgt.h / 2]]
    }
    return next
  })
}
