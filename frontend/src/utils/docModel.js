// docModel.js - TuoPu 兼容的独立文档模型，与画布 model 互转。
// doc 坐标：像素（节点 x,y 为左上角），与 TuoPu payload 一致。
// 画布 world 坐标：约为英寸量级；K = 72 像素/世界单位。
import { SHAPE_ITEMS } from '../components/shapeLibrary.js'
import { recomputeEdges } from './diagramGeometry.js'

export const K = 72

export const MODULE_ALIASES = {
  flow: 'flowchart',
  arch: 'architecture',
  topology: 'flowchart',
  mind: 'composition',
}

const MODULES = ['flowchart', 'sequence', 'composition', 'component', 'architecture', 'swimlane']

// 浅色主题导出调色板（tokens.css 浅色主题的 --diagram-* 十六进制值）。
// 深色主题下导出仍使用此调色板，保证白底可读。
export const PALETTE = {
  '--diagram-line': '#C9C2B4',
  '--diagram-line-soft': '#E5DFD3',
  '--diagram-fill': '#FFFFFF',
  '--diagram-fill-soft': '#F7F3EA',
  '--diagram-fill-ok': '#E4F0EA',
  '--diagram-fill-warn': '#FBE9E7',
  '--diagram-fill-danger': '#FEF5E7',
  '--diagram-border': '#D9D2C2',
  '--diagram-border-ok': '#4E9B7A',
  '--diagram-border-warn': '#C0392B',
  '--diagram-border-danger': '#F39C12',
  '--diagram-text': '#3A3A3A',
  '--diagram-text-dim': '#8A8578',
  '--diagram-text-ok': '#2F6E55',
  '--diagram-text-warn': '#9A6B10',
}

const MODULE_LABELS = {
  flowchart: '流程图', sequence: '时序图', composition: '组成图',
  component: '关系图', architecture: '架构图', swimlane: '泳道图',
}

function num(v) { return Math.round((Number(v) || 0) * 10) / 10 }

function canonicalModule(m, fb) {
  if (MODULE_ALIASES[m]) return MODULE_ALIASES[m]
  if (MODULES.includes(m)) return m
  if (MODULE_ALIASES[fb]) return MODULE_ALIASES[fb]
  return MODULES.includes(fb) ? fb : 'flowchart'
}

export function moduleLabel(module) {
  return MODULE_LABELS[canonicalModule(module)] || '图表'
}

export function safeName(s) {
  return String(s || '图表').replace(/[\\/:*?"<>|]/g, '_')
}

// 解析颜色：var(--diagram-*) → 浅色调色板；显式颜色保留；空回退。
export function resolveColor(c, fallback) {
  if (!c) return fallback || PALETTE['--diagram-line']
  if (typeof c === 'string' && c.startsWith('var(')) {
    const m = /var\(\s*(--[a-z-]+)/i.exec(c)
    if (m && PALETTE[m[1]]) return PALETTE[m[1]]
    return fallback || PALETTE['--diagram-line']
  }
  return c
}

const TYPE_TO_SHAPE = {
  start: 'stadium', decision: 'diamond', connector: 'diamond',
  document: 'document', data: 'storage', database: 'storage', storage: 'storage', seqdb: 'storage',
  io: 'parallelogram', cloud: 'ellipse', ellipse: 'ellipse',
  layer: 'layer', lane: 'lane',
}

export function mapTypeToShape(type) {
  return TYPE_TO_SHAPE[type] || 'rectangle'
}

// 从 shapeLibrary 图标生成去文字、渐变 id 命名空间化的嵌套 SVG 内容。
function prepareIcon(item, nodeId) {
  const vb = /viewBox="([^"]+)"/.exec(item.svg)?.[1] || '0 0 120 54'
  let inner = item.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
  inner = inner.replace(/<text\b[\s\S]*?<\/text>/g, '').replace(/<text\b[^>]*\/>/g, '')
  const ids = [...inner.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
  for (const id of ids) {
    inner = inner.replace(new RegExp('id="' + id + '"', 'g'), `id="${nodeId}_${id}"`)
    inner = inner.replace(new RegExp('url\\(#' + id + '\\)', 'g'), `url(#${nodeId}_${id})`)
  }
  return { viewBox: vb, inner }
}

export function blankDoc(module, name) {
  return {
    app: 'C2VSDX', version: 2,
    module: canonicalModule(module),
    name: name || '未命名图纸',
    nodes: [], edges: [], zones: [],
  }
}

export function normalizeDoc(raw, fallbackModule = 'flowchart') {
  const module = canonicalModule(raw && raw.module, fallbackModule)
  const doc = blankDoc(module, (raw && raw.name) || '未命名图纸')
  doc.id = (raw && raw.id) || null
  doc.updatedAt = (raw && raw.updatedAt) || Date.now()

  const ids = {}
  const rawNodes = (raw && Array.isArray(raw.nodes)) ? raw.nodes : []
  doc.nodes = rawNodes.map((n) => {
    n = n || {}
    let id = n.id || `n${Math.random().toString(36).slice(2, 8)}`
    if (ids[id]) id = `${id}_${Math.random().toString(36).slice(2, 6)}`
    ids[id] = true
    return {
      ...n, // 保留未知字段（payload 往返不丢数据）
      id,
      type: n.type || 'rectangle',
      x: Number(n.x) || 0, y: Number(n.y) || 0,
      w: Number(n.w) || 120, h: Number(n.h) || 86,
      label: n.label == null ? '' : String(n.label),
      fill: n.fill || PALETTE['--diagram-fill'],
      stroke: n.stroke || PALETTE['--diagram-border'],
      border: n.border == null ? 2 : Number(n.border),
      fontSize: n.fontSize == null ? 12 : Number(n.fontSize),
      textColor: n.textColor || PALETTE['--diagram-text'],
      scope: n.scope || null, domain: n.domain || null,
    }
  })

  const rawEdges = (raw && Array.isArray(raw.edges)) ? raw.edges : []
  doc.edges = rawEdges
    .filter((e) => e && ids[e.from] && ids[e.to])
    .map((e) => ({
      ...e,
      id: e.id || `e${Math.random().toString(36).slice(2, 8)}`,
      from: e.from, to: e.to,
      label: e.label == null ? '' : String(e.label),
      style: e.style || 'solid',
      width: e.width == null ? 2 : Number(e.width),
      color: e.color || PALETTE['--diagram-line'],
      opacity: e.opacity == null ? 100 : Number(e.opacity),
      arrow: e.arrow || 'end',
      seqY: e.seqY == null ? null : Number(e.seqY),
    }))

  const rawZones = (raw && Array.isArray(raw.zones)) ? raw.zones : []
  doc.zones = rawZones
    .filter((z) => z && Number(z.w) > 0 && Number(z.h) > 0)
    .map((z) => ({
      ...z,
      id: z.id || `z${Math.random().toString(36).slice(2, 8)}`,
      name: z.name == null ? '区域' : String(z.name),
      scope: z.scope || null, domain: z.domain || null,
      x: Number(z.x) || 0, y: Number(z.y) || 0,
      w: Number(z.w) || 200, h: Number(z.h) || 120,
      color: z.color || '#16A34A',
    }))
  return doc
}

// 画布 model（世界坐标、节点中心）→ doc（像素、左上角）。
export function docFromCanvas(model, baseData, diagramType, title) {
  const module = canonicalModule(diagramType)
  const doc = blankDoc(module, title || moduleLabel(module) + ' 图表')
  const nodes = (model && model.nodes) || []
  const edges = (model && model.edges) || []

  doc.nodes = nodes.map((n) => {
    const type = n.type || n.shape || 'rectangle'
    return {
      id: n.id, type,
      x: num((n.x - n.w / 2) * K), y: num((n.y - n.h / 2) * K),
      w: num(n.w * K), h: num(n.h * K),
      label: n.label == null ? '' : String(n.label),
      fill: resolveColor(n.fill, PALETTE['--diagram-fill']),
      stroke: resolveColor(n.border, PALETTE['--diagram-border']),
      border: n.borderWidth == null ? 2 : Number(n.borderWidth),
      fontSize: n.fontSize == null ? 12 : Number(n.fontSize),
      textColor: resolveColor(n.text_color || n.textColor, PALETTE['--diagram-text']),
      scope: n.scope || null, domain: n.domain || null,
    }
  })

  doc.edges = edges.map((e) => ({
    id: e.id || `e${Math.random().toString(36).slice(2, 8)}`,
    from: e.source, to: e.target,
    label: e.label == null ? '' : String(e.label),
    style: e.dashed ? 'dashed' : (e.style || 'solid'),
    width: e.width == null ? 2 : Number(e.width),
    color: resolveColor(e.color, PALETTE['--diagram-line']),
    opacity: e.opacity == null ? 100 : Number(e.opacity),
    arrow: e.arrow || 'end',
    route: e.route || 'curve',
    seqY: (module === 'sequence' && e.points && e.points.length) ? num(e.points[0][1] * K) : null,
  }))

  doc.zones = []
  return doc
}

// doc → 画布 model（世界坐标、节点中心；含 zones/lifelines/图标节点）。
export function docToCanvas(doc) {
  const module = canonicalModule(doc && doc.module)
  const byKey = new Map(SHAPE_ITEMS.map((it) => [it.key, it]))
  const rawNodes = (doc && doc.nodes) || []
  const rawEdges = (doc && doc.edges) || []
  const rawZones = (doc && doc.zones) || []

  const nodes = rawNodes.map((n) => {
    const icon = byKey.get(n.type)
    const prepared = icon ? prepareIcon(icon, n.id) : null
    return {
      id: n.id,
      shape: mapTypeToShape(n.type),
      x: (Number(n.x) + Number(n.w) / 2) / K,
      y: (Number(n.y) + Number(n.h) / 2) / K,
      w: Number(n.w) / K, h: Number(n.h) / K,
      label: n.label == null ? '' : String(n.label),
      fill: resolveColor(n.fill, PALETTE['--diagram-fill']),
      border: resolveColor(n.stroke, PALETTE['--diagram-border']),
      borderWidth: n.border == null ? 2 : Number(n.border),
      fontSize: n.fontSize == null ? 12 : Number(n.fontSize),
      text_color: resolveColor(n.textColor, PALETTE['--diagram-text']),
      type: n.type,
      iconKey: prepared ? n.type : null,
      iconSvg: prepared ? prepared.inner : null,
      iconViewBox: prepared ? prepared.viewBox : null,
    }
  })
  const byId = {}
  for (const n of nodes) byId[n.id] = n

  const edges = rawEdges
    .filter((e) => byId[e.from] && byId[e.to])
    .map((e) => ({
      id: e.id, source: e.from, target: e.to,
      label: e.label || '',
      dashed: e.style === 'dashed' || e.style === 'dotted',
      width: e.width == null ? 2 : Number(e.width),
      color: resolveColor(e.color, PALETTE['--diagram-line']),
      opacity: e.opacity == null ? 100 : Number(e.opacity),
      arrow: e.arrow || 'end',
      docEdge: e, // 保留原始字段便于再次导出
    }))

  const zones = rawZones.map((z) => ({
    id: z.id, name: z.name || '区域', scope: z.scope || null,
    x: Number(z.x) / K, y: Number(z.y) / K,
    w: Number(z.w) / K, h: Number(z.h) / K,
    color: z.color || '#16A34A',
  }))

  let lifelines = null
  const hasSeq = module === 'sequence' || edges.some((e) => e.docEdge && e.docEdge.seqY != null)
  if (hasSeq) {
    let maxY = 0
    for (const e of edges) {
      const sy = e.docEdge && e.docEdge.seqY != null ? Number(e.docEdge.seqY) / K : null
      if (sy != null) {
        e.points = [[byId[e.source].x, sy], [byId[e.target].x, sy]]
        maxY = Math.max(maxY, sy)
      }
    }
    lifelines = nodes.map((n) => ({
      id: n.id, x: n.x, y1: n.y + n.h / 2, y2: Math.max(maxY + 0.8, n.y + n.h / 2 + 0.5),
    }))
  } else {
    const routed = recomputeEdges(nodes, edges)
    edges.forEach((e, i) => { e.points = routed[i].points })
  }

  // 世界边界
  let maxX = 8, maxY = 6
  for (const n of nodes) maxX = Math.max(maxX, n.x + n.w / 2 + 0.4), maxY = Math.max(maxY, n.y + n.h / 2 + 0.4)
  for (const z of zones) maxX = Math.max(maxX, z.x + z.w), maxY = Math.max(maxY, z.y + z.h)

  return {
    module, width: maxX, height: maxY,
    nodes, edges, zones, lifelines, fragments: [],
  }
}
