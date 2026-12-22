// exporters.js - 多格式导出引擎（移植自 asar_unpacked/app/js/exporters.js，适配 C2VSDX）。
// 支持 JSON 备份、SVG、PNG、Draw.io、GraphML、Visio VDX。
// XML 类格式内嵌 base64 payload 注释（<!--TUOPU-DOC:...-->），保证无损往返。
import { SHAPE_ITEMS } from '../components/shapeLibrary.js'
import { K, PALETTE, safeName, moduleLabel, mapTypeToShape, resolveColor } from './docModel.js'

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]))
}
function num(v) { return Math.round((Number(v) || 0) * 10) / 10 }
function dashArray(style) {
  return style === 'dashed' ? '9 6' : (style === 'dotted' ? '1 5' : '')
}
function b64utf8(str) {
  try { return btoa(unescape(encodeURIComponent(String(str)))) } catch (e) { return '' }
}

function bounds(doc) {
  const items = (doc.zones || []).concat(doc.nodes || [])
  const byId = {}
  for (const n of doc.nodes || []) byId[n.id] = n
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  const add = (x, y) => {
    if (x == null || y == null || Number.isNaN(x) || Number.isNaN(y)) return
    x1 = Math.min(x1, x); y1 = Math.min(y1, y)
    x2 = Math.max(x2, x); y2 = Math.max(y2, y)
  }
  for (const o of items) { add(o.x, o.y); add(o.x + o.w, o.y + o.h) }
  // 连线路由与消息行也参与边界（避免时序图消息被裁掉）。
  for (const e of doc.edges || []) {
    if (Array.isArray(e.seqY) || e.seqY != null) {
      const a = byId[e.from], b = byId[e.to]
      if (a && b) { add(a.x + a.w / 2, e.seqY); add(b.x + b.w / 2, e.seqY) }
    }
    for (const p of e.points || []) add(p[0], p[1])
  }
  if (x1 === Infinity) return { x: 0, y: 0, w: 900, h: 600 }
  const pad = 60
  return { x: x1 - pad, y: y1 - pad, w: (x2 - x1) + pad * 2, h: (y2 - y1) + pad * 2 }
}

export function payloadComment(doc) {
  const b = b64utf8(JSON.stringify({
    app: 'C2VSDX', version: 2, module: doc.module, name: doc.name,
    nodes: doc.nodes || [], edges: doc.edges || [], zones: doc.zones || [],
  }))
  return b ? '<!--TUOPU-DOC:' + b + '-->\n' : ''
}

// ---------- JSON ----------
export function buildJSON(doc) {
  return {
    filename: safeName(doc.name) + '.json',
    content: JSON.stringify({
      app: 'C2VSDX', version: 2, module: doc.module, name: doc.name,
      nodes: doc.nodes || [], edges: doc.edges || [], zones: doc.zones || [],
    }, null, 2),
    mime: 'application/json',
  }
}

// 节点图形体（程序化回退用；坐标 px，绝对坐标，由调用方决定是否包裹平移）。
function nodeBody(n) {
  const { x, y, w, h } = n
  const fill = esc(n.fill || '#FFFFFF'), stroke = esc(n.stroke || '#D9D2C2')
  const sw = n.border || 2
  const shape = mapTypeToShape(n.type)
  if (shape === 'ellipse') return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
  if (shape === 'diamond') return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
  if (shape === 'parallelogram') { const sk = w * 0.18; return `<polygon points="${x + sk},${y} ${x + w},${y} ${x + w - sk},${y + h} ${x},${y + h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>` }
  if (shape === 'document') { const wv = h * 0.12; return `<path d="M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h - wv} C ${x + w * 0.66} ${y + h + wv} ${x + w * 0.33} ${y + h - wv} ${x} ${y + h} Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>` }
  if (shape === 'storage') return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * 0.12}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
  if (shape === 'stadium') return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${shape === 'layer' || shape === 'lane' ? 6 : 0}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
}

// ---------- SVG（程序化回退） ----------
export function buildSVG(doc, renderData) {
  const bd = bounds(doc)
  const byId = {}
  for (const n of doc.nodes || []) byId[n.id] = n
  let s = '<?xml version="1.0" encoding="UTF-8"?>\n' + payloadComment(doc)
  s += '<svg xmlns="http://www.w3.org/2000/svg" width="' + num(bd.w) + '" height="' + num(bd.h) +
    '" viewBox="' + num(bd.x) + ' ' + num(bd.y) + ' ' + num(bd.w) + ' ' + num(bd.h) + '">\n'
  s += '<rect x="' + num(bd.x) + '" y="' + num(bd.y) + '" width="' + num(bd.w) + '" height="' + num(bd.h) + '" fill="#FFFFFF"/>\n'
  s += '<g font-family="Microsoft YaHei, Segoe UI, Arial, sans-serif">\n'
  for (const z of doc.zones || []) {
    const col = esc(z.color || '#16A34A')
    s += `<rect x="${num(z.x)}" y="${num(z.y)}" width="${num(z.w)}" height="${num(z.h)}" rx="14" fill="${col}" fill-opacity="0.08" stroke="${col}" stroke-width="1.5" stroke-dasharray="9 6"/>\n`
    s += `<text x="${num(z.x + 11)}" y="${num(z.y - 7)}" font-size="12" font-weight="bold" fill="${col}">${esc(z.name || '')}</text>\n`
  }
  // 连线
  for (const e of doc.edges || []) {
    const a = byId[e.from], b = byId[e.to]
    if (!a || !b) continue
    const x1 = a.x + a.w / 2, y1 = a.y + a.h / 2, x2 = b.x + b.w / 2, y2 = b.y + b.h / 2
    const dash = dashArray(e.style)
    s += `<path d="M ${num(x1)} ${num(y1)} L ${num(x2)} ${num(y2)}" fill="none" stroke="${esc(e.color || '#C9C2B4')}" stroke-width="${e.width || 2}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>\n`
    if (e.label) {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2
      const w = String(e.label).length * 12 + 16
      s += `<rect x="${num(mx - w / 2)}" y="${num(my - 11)}" width="${w}" height="22" rx="5" fill="#FFFFFF" stroke="#E2E8F0"/>\n`
      s += `<text x="${num(mx)}" y="${num(my + 4)}" text-anchor="middle" font-size="11" fill="#475569">${esc(e.label)}</text>\n`
    }
  }
  // 节点（nodeBody 用绝对坐标，不再包裹 translate，避免二次平移）
  for (const n of doc.nodes || []) {
    s += nodeBody(n) + '\n'
    const ty = n.y + n.h + 16
    s += `<text x="${num(n.x + n.w / 2)}" y="${num(ty)}" text-anchor="middle" font-size="${n.fontSize || 12}" font-weight="600" fill="${esc(n.textColor || '#3A3A3A')}">${esc(n.label)}</text>\n`
  }
  s += '</g>\n</svg>'
  return { filename: safeName(doc.name) + '.svg', content: s, mime: 'image/svg+xml', width: bd.w, height: bd.h }
}

// ---------- SVG（克隆真实画布，保真导出） ----------
function resolveSvgColor(value, fallback) {
  if (typeof value !== 'string') return fallback || '#000000'
  if (value.startsWith('var(')) {
    const m = /var\(\s*(--[a-z-]+)/i.exec(value)
    if (m && PALETTE[m[1]]) return PALETTE[m[1]]
    return fallback || '#000000'
  }
  return value
}

export function buildCanvasSVG(doc, canvasSvgEl, viewBounds) {
  if (!canvasSvgEl || !canvasSvgEl.cloneNode) return buildSVG(doc, {})
  const bd = viewBounds || bounds(doc)
  const clone = canvasSvgEl.cloneNode(true)
  clone.removeAttribute('id')
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', num((bd.maxX - bd.minX) * K))
  clone.setAttribute('height', num((bd.maxY - bd.minY) * K))
  clone.setAttribute('viewBox', `${num(bd.minX)} ${num(bd.minY)} ${num(bd.maxX - bd.minX)} ${num(bd.maxY - bd.minY)}`)
  clone.removeAttribute('style')

  // 移除交互元素与选中态
  const remove = '.port,.edge-hit,.node-select,.node-hit,.temp-link,.link-hint,.selection-rect,.node-label-hit,.rename-badge,.preview-line,.preview-zone'
  clone.querySelectorAll(remove).forEach((el) => el.remove())
  clone.querySelectorAll('.selected').forEach((el) => el.classList.remove('selected'))
  clone.querySelectorAll('[class]').forEach((el) => {
    el.setAttribute('class', String(el.getAttribute('class')).replace(/\bconnecting\b|\bpanning\b|\bdrawing-zone\b|\bactive\b/g, '').trim())
  })
  const vp = clone.querySelector('g[transform]')
  if (vp) vp.removeAttribute('transform')

  // 解析颜色（var(--diagram-*) → 浅色调色板），保证深色主题下仍清晰
  clone.querySelectorAll('*').forEach((el) => {
    for (const attr of ['fill', 'stroke', 'color']) {
      if (el.hasAttribute(attr)) el.setAttribute(attr, resolveSvgColor(el.getAttribute(attr), null))
    }
  })

  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
  style.textContent =
    'text{font-family:"Microsoft YaHei","Segoe UI",Arial,sans-serif}' +
    '.node-label{font-size:0.18px;paint-order:stroke}' +
    '.edge-label{font-size:0.16px;fill:#8A8578}' +
    '.frag-label{font-size:0.15px;fill:#8A8578}' +
    '.edge-line{fill:none;stroke-linecap:round}' +
    '.edge-hit{display:none}' +
    '.node-select,.node-hit,.port,.temp-link{display:none}'
  clone.insertBefore(style, clone.firstChild)

  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  bg.setAttribute('x', num(bd.minX)); bg.setAttribute('y', num(bd.minY))
  bg.setAttribute('width', num(bd.maxX - bd.minX)); bg.setAttribute('height', num(bd.maxY - bd.minY))
  bg.setAttribute('fill', '#FFFFFF')
  const target = vp || clone
  target.insertBefore(bg, target.firstChild)

  let xml = new XMLSerializer().serializeToString(clone)
  if (/^<\?xml[^>]*\?>/.test(xml)) xml = xml.replace(/^(<\?xml[^>]*\?>)/, '$1\n' + payloadComment(doc))
  else xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + payloadComment(doc) + xml
  return {
    filename: safeName(doc.name) + '.svg', content: xml,
    mime: 'image/svg+xml',
    width: Math.max(1, Math.round((bd.maxX - bd.minX) * K)),
    height: Math.max(1, Math.round((bd.maxY - bd.minY) * K)),
  }
}

// ---------- Draw.io ----------
function drawioShape(n) {
  let st
  const shape = mapTypeToShape(n.type)
  if (n.type === 'cloud' || shape === 'ellipse') st = 'ellipse;'
  else if (shape === 'diamond') st = 'shape=rhombus;'
  else if (shape === 'storage') st = 'shape=cylinder3;boundedLbl=1;'
  else st = 'rounded=1;arcSize=18;'
  st += `strokeColor=${esc(n.stroke || '#D9D2C2')};fillColor=${esc(n.fill || '#FFFFFF')};`
  st += 'fontSize=12;fontStyle=1;html=0;whiteSpace=wrap;'
  return st
}

export function buildDrawio(doc) {
  let s = payloadComment(doc) + '<mxfile host="app.diagrams.net" agent="C2VSDX" version="21.0.0">\n'
  s += `<diagram id="c2vsdx-${Date.now()}" name="${esc(doc.name)}">\n`
  s += '<mxGraphModel dx="1422" dy="798" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1600" pageHeight="1000" math="0" shadow="0">\n<root>\n'
  s += '<mxCell id="0"/>\n<mxCell id="1" parent="0"/>\n'
  for (const z of doc.zones || []) {
    const col = z.color || '#16A34A'
    const st = `rounded=1;arcSize=8;dashed=1;dashPattern=8 8;strokeColor=${esc(col)};fillColor=${esc(col)};fillOpacity=8;verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;fontStyle=1;fontSize=14;fontColor=${esc(col)};html=0;`
    s += `<mxCell id="${esc(z.id)}" value="${esc(z.name || '')}" style="${st}" vertex="1" parent="1"><mxGeometry x="${num(z.x)}" y="${num(z.y)}" width="${num(z.w)}" height="${num(z.h)}" as="geometry"/></mxCell>\n`
  }
  for (const n of doc.nodes || []) {
    s += `<mxCell id="${esc(n.id)}" value="${esc(n.label)}" style="${drawioShape(n)}" vertex="1" parent="1"><mxGeometry x="${num(n.x)}" y="${num(n.y)}" width="${num(n.w)}" height="${num(n.h)}" as="geometry"/></mxCell>\n`
  }
  for (const e of doc.edges || []) {
    const dash = e.style === 'dashed' ? 'dashPattern=8 8;' : (e.style === 'dotted' ? 'dashPattern=1 5;' : '')
    const st = 'edgeStyle=OrthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=0;' + dash
      + `strokeColor=${esc(e.color || '#C9C2B4')};strokeWidth=${e.width || 2};fontSize=11;`
    let geo = '<mxGeometry relative="1" as="geometry"'
    if (doc.module === 'sequence' && e.seqY != null) {
      const byId = {}
      for (const n of doc.nodes || []) byId[n.id] = n
      const a = byId[e.from], b = byId[e.to]
      geo += '><Array as="points">'
      if (a && b) {
        const ax = a.x + a.w / 2, bx = b.x + b.w / 2
        geo += `<mxPoint x="${num(Math.min(ax, bx) + Math.abs(ax - bx) / 2)}" y="${num(e.seqY)}"/>`
      }
      geo += '</Array></mxGeometry>'
    } else geo += '/>'
    s += `<mxCell id="${esc(e.id)}" value="${esc(e.label || '')}" style="${st}" edge="1" parent="1" source="${esc(e.from)}" target="${esc(e.to)}">${geo}</mxCell>\n`
  }
  s += '</root>\n</mxGraphModel>\n</diagram>\n</mxfile>'
  return { filename: safeName(doc.name) + '.drawio', content: s, mime: 'application/xml' }
}

// ---------- GraphML ----------
export function buildGraphML(doc) {
  let s = '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n' + payloadComment(doc)
  s += '<graphml xmlns="http://graphml.graphdrawing.org/xmlns" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://graphml.graphdrawing.org/xmlns http://graphml.graphdrawing.org/xmlns/1.0/graphml.xsd">\n'
  ;[['label', 'node', 'string'], ['shape', 'node', 'string'], ['scope', 'node', 'string'], ['domain', 'node', 'string'],
    ['width', 'edge', 'double'], ['color', 'edge', 'string'], ['cable', 'edge', 'string'], ['domain', 'edge', 'string']]
    .forEach((k) => { s += `<key id="k_${k[0]}_${k[1]}" for="${k[1]}" attr.name="${k[0]}" attr.type="${k[2]}"/>\n` })
  s += '<graph id="G" edgedefault="undirected">\n'
  for (const n of doc.nodes || []) {
    s += `<node id="${esc(n.id)}">`
    s += `<data key="k_label_node">${esc(n.label)}</data>`
    s += `<data key="k_shape_node">${esc(n.type)}</data>`
    if (n.scope) s += `<data key="k_scope_node">${esc(n.scope)}</data>`
    if (n.domain) s += `<data key="k_domain_node">${esc(n.domain)}</data>`
    s += '</node>\n'
  }
  for (const e of doc.edges || []) {
    s += `<edge id="${esc(e.id)}" source="${esc(e.from)}" target="${esc(e.to)}">`
    s += `<data key="k_width_edge">${e.width || 2}</data>`
    s += `<data key="k_color_edge">${esc(e.color || '#C9C2B4')}</data>`
    if (e.cableType) s += `<data key="k_cable_edge">${esc(e.cableType)}</data>`
    if (e.domain) s += `<data key="k_domain_edge">${esc(e.domain)}</data>`
    s += '</edge>\n'
  }
  s += '</graph>\n</graphml>'
  return { filename: safeName(doc.name) + '.graphml', content: s, mime: 'application/xml' }
}

// ---------- Visio VDX ----------
export function buildVDX(doc) {
  const bd = bounds(doc)
  const pageW = (bd.w + 40) / 96, pageH = (bd.h + 40) / 96
  const ox = bd.x - 20, oy = bd.y - 20
  const vx = (x) => num((x - ox) / 96)
  const vy = (y) => num(pageH - ((y - oy) / 96))
  const cell = (n, v) => `<Cell N="${n}" V="${esc(v)}"/>`
  function geomRect(w, h) {
    const hw = num(w / 192), hh = num(h / 192)
    return '<Section N="Geometry" IX="0">' +
      '<Cell N="NoFill" V="0"/><Cell N="NoLine" V="0"/>' +
      `<Cell N="MoveTo" X="${-hw}" Y="${-hh}"/>` + `<Cell N="LineTo" X="${hw}" Y="${-hh}"/>` +
      `<Cell N="LineTo" X="${hw}" Y="${hh}"/>` + `<Cell N="LineTo" X="${-hw}" Y="${hh}"/>` +
      `<Cell N="LineTo" X="${-hw}" Y="${-hh}"/></Section>`
  }
  let sid = 1
  function shape(o) {
    sid++
    let s = `<Shape ID="${sid}" NameU="Shape.${sid}" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">`
    s += cell('PinX', vx(o.cx)) + cell('PinY', vy(o.cy)) + cell('Width', num(o.w / 96)) + cell('Height', num(o.h / 96))
    s += cell('LineColor', o.stroke || '#2563EB') + cell('LineWeight', num((o.lw || 2) / 72))
    s += cell('FillForegnd', o.fill || '#FFFFFF') + cell('FillBkgnd', '#FFFFFF')
    s += cell('FillPattern', o.noFill ? '0' : '1')
    s += geomRect(o.w, o.h)
    if (o.text) s += `<Text>${esc(o.text)}</Text>`
    s += '</Shape>\n'
    return s
  }
  let s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + payloadComment(doc)
  s += '<VisioDocument xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" Version="2012" xml:space="preserve">\n'
  s += '<DocumentSettings><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings><SnapExtensions>31</SnapExtensions><SnapAngles>0;45;90;135;</SnapAngles><ProtectStyles>0</ProtectStyles><ProtectShapes>0</ProtectShapes><ProtectMasters>0</ProtectMasters><ProtectBkgnds>0</ProtectBkgnds><DynamicGridEnabled>1</DynamicGridEnabled><UsePageShapeSheet>0</UsePageShapeSheet></DocumentSettings>\n'
  s += '<Colors/><FaceNames/><Masters/>\n<Pages>\n'
  s += `<Page ID="0" Name="${esc(doc.name)}" NameU="Page-1">\n`
  s += `<PageSheet>${cell('PageWidth', num(pageW))}${cell('PageHeight', num(pageH))}${cell('DrawingScale', '1')}${cell('Scale', '1')}${cell('PageScale', '1')}</PageSheet>\n`
  s += '<PageContents><Shapes>\n'
  for (const z of doc.zones || []) {
    s += shape({ cx: z.x + z.w / 2, cy: z.y + z.h / 2, w: z.w, h: z.h, stroke: z.color || '#16A34A', fill: '#F8FAFC', lw: 1, text: z.name || '' })
  }
  for (const n of doc.nodes || []) {
    s += shape({ cx: n.x + n.w / 2, cy: n.y + n.h / 2, w: n.w, h: n.h, stroke: n.stroke, fill: n.fill, lw: n.border || 2, text: n.label })
  }
  for (const e of doc.edges || []) {
    const byId = {}
    for (const n of doc.nodes || []) byId[n.id] = n
    const a = byId[e.from], b = byId[e.to]
    if (!a || !b) continue
    const x1 = a.x + a.w / 2, y1 = a.y + a.h / 2, x2 = b.x + b.w / 2, y2 = b.y + b.h / 2
    sid++
    s += `<Shape ID="${sid}" NameU="Connector.${sid}" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">`
    s += cell('PinX', vx(x1)) + cell('PinY', vy(y1)) + cell('Width', '0') + cell('Height', '0')
    s += cell('LineColor', e.color || '#C9C2B4') + cell('LineWeight', num((e.width || 2) / 72))
    s += '<Section N="Geometry" IX="0"><Cell N="NoFill" V="1"/><Cell N="NoLine" V="0"/>'
    s += `<Cell N="MoveTo" X="0" Y="0"/><Cell N="LineTo" X="${num((x2 - x1) / 96)}" Y="${num(-(y2 - y1) / 96)}"/></Section>`
    if (e.label) s += `<Text>${esc(e.label)}</Text>`
    s += '</Shape>\n'
  }
  s += '</Shapes></PageContents>\n</Page>\n</Pages>\n</VisioDocument>'
  return { filename: safeName(doc.name) + '.vdx', content: s, mime: 'application/xml' }
}

// ---------- PNG ----------
export function rasterizePNG(built, scale, cb) {
  try {
    const blob = new Blob([built.content], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = function () {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(built.width * scale))
        canvas.height = Math.max(1, Math.round(built.height * scale))
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#FFFFFF'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        URL.revokeObjectURL(url)
        cb(canvas.toDataURL('image/png'))
      } catch (err) { URL.revokeObjectURL(url); cb(null, String(err)) }
    }
    img.onerror = function () { URL.revokeObjectURL(url); cb(null, 'SVG image load failed') }
    img.src = url
  } catch (err) { cb(null, String(err)) }
}
