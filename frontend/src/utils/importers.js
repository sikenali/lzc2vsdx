// importers.js - 多格式导入引擎（移植自 asar_unpacked/app/js/importers.js）。
// 支持 JSON、SVG、Draw.io、GraphML、Visio VDX。
// 优先读取内嵌 <!--TUOPU-DOC|C2VSDX-DOC:base64--> payload（无损还原）；
// 无内嵌数据时按格式通用解析；VDX 无 payload 报错引导使用 JSON。

export function decodeB64(b64) {
  const s = String(b64 || '').replace(/\s+/g, '')
  if (!s) return ''
  const bin = atob(s)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  try {
    if (globalThis.TextDecoder) return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  } catch (e) { /* ignore */ }
  let out = ''
  for (let j = 0; j < bin.length; j++) out += String.fromCharCode(bin.charCodeAt(j))
  try { return decodeURIComponent(escape(out)) } catch (e2) { return out }
}

function base64utf8(str) {
  try { return btoa(unescape(encodeURIComponent(String(str)))) } catch (e) { return '' }
}

export function sniff(text, filename) {
  const t = String(text || '')
  const head = t.slice(0, 4000)
  if (/<svg[\s>]/i.test(head)) return 'svg'
  if (/<mxfile|<mxGraphModel/i.test(head)) return 'drawio'
  if (/<graphml/i.test(head)) return 'graphml'
  if (/<VisioDocument/i.test(head)) return 'vdx'
  const ext = String(filename || '').toLowerCase().split('.').pop()
  return ext || 'unknown'
}

// ---------- 通用解析：draw.io ----------
function parseDrawio(text) {
  let xml
  try { xml = new DOMParser().parseFromString(text, 'text/xml') } catch (e) { xml = null }
  if (!xml || xml.querySelector('parsererror')) throw new Error('draw.io 文件解析失败')
  const root = xml.querySelector('mxGraphModel') || xml.documentElement
  const cells = Array.prototype.slice.call(root.querySelectorAll('mxCell'))
  const nodes = [], edges = [], byId = {}
  let idx = 0
  cells.forEach((c) => {
    const id = c.getAttribute('id')
    if (id === '0' || id === '1') return
    const g = c.querySelector('mxGeometry')
    if (!g) return
    const label = c.getAttribute('value') || ''
    if (c.getAttribute('vertex') === '1') {
      const n = {
        id: id || ('imp' + (++idx)), type: 'server',
        x: Number(g.getAttribute('x')) || 0, y: Number(g.getAttribute('y')) || 0,
        w: Number(g.getAttribute('width')) || 124, h: Number(g.getAttribute('height')) || 86,
        label,
      }
      byId[n.id] = n; nodes.push(n)
    } else if (c.getAttribute('edge') === '1') {
      const src = c.getAttribute('source'), tgt = c.getAttribute('target')
      if (src && tgt) {
        edges.push({ id: id || ('impe' + (++idx)), from: src, to: tgt, label, style: 'solid', width: 2, color: '#64748B', arrow: 'end' })
      }
    }
  })
  const valid = edges.filter((e) => byId[e.from] && byId[e.to])
  if (!nodes.length) throw new Error('draw.io 文件中没有找到图形')
  return { name: '导入的 drawio 图纸', module: 'topology', nodes, edges: valid, zones: [] }
}

// ---------- 通用解析：GraphML ----------
function parseGraphML(text) {
  let xml
  try { xml = new DOMParser().parseFromString(text, 'text/xml') } catch (e) { xml = null }
  if (!xml || xml.querySelector('parsererror')) throw new Error('GraphML 文件解析失败')
  const keyMap = {}
  Array.prototype.slice.call(xml.querySelectorAll('key')).forEach((k) => {
    keyMap[k.getAttribute('id')] = k.getAttribute('attr.name') || k.getAttribute('id')
  })
  function dataOf(el) {
    const o = {}
    Array.prototype.slice.call(el.querySelectorAll('data')).forEach((d) => {
      const name = keyMap[d.getAttribute('key')] || d.getAttribute('key')
      o[name] = d.textContent
    })
    return o
  }
  const nodes = [], edges = [], byId = {}
  let idx = 0
  Array.prototype.slice.call(xml.querySelectorAll('node')).forEach((el, i) => {
    const d = dataOf(el)
    const n = {
      id: el.getAttribute('id') || ('impn' + (++idx)),
      type: d.shape || 'server',
      x: Number(d.x) || (60 + (i % 6) * 170),
      y: Number(d.y) || (90 + Math.floor(i / 6) * 150),
      w: Number(d.width) || 124, h: Number(d.height) || 86,
      label: d.label || el.getAttribute('id') || '图形',
    }
    byId[n.id] = n; nodes.push(n)
  })
  Array.prototype.slice.call(xml.querySelectorAll('edge')).forEach((el, i) => {
    const d = dataOf(el)
    const src = el.getAttribute('source'), tgt = el.getAttribute('target')
    if (!src || !tgt) return
    edges.push({
      id: el.getAttribute('id') || ('impe' + (i + 1)), from: src, to: tgt,
      label: d.label || '', style: 'solid',
      width: Number(d.width) || 2, color: d.color || '#64748B', arrow: 'end',
    })
  })
  const valid = edges.filter((e) => byId[e.from] && byId[e.to])
  if (!nodes.length) throw new Error('GraphML 文件中没有找到节点')
  return { name: '导入的 GraphML 图纸', module: 'topology', nodes, edges: valid, zones: [] }
}

// ---------- 通用解析：SVG（含 g[transform] 分组的 SVG） ----------
function parseSVG(text) {
  let xml
  try { xml = new DOMParser().parseFromString(text, 'text/xml') } catch (e) { xml = null }
  if (!xml || xml.querySelector('parsererror')) throw new Error('SVG 文件解析失败')
  const groups = Array.prototype.slice.call(xml.querySelectorAll('g[transform]'))
  const nodes = []
  let idx = 0
  groups.forEach((g) => {
    const m = /translate\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/.exec(g.getAttribute('transform') || '')
    if (!m) return
    const texts = Array.prototype.slice.call(g.querySelectorAll('text'))
    if (!texts.length) return
    const label = texts[texts.length - 1].textContent || ''
    if (!label.trim()) return
    let bb = null
    try { bb = g.getBBox() } catch (e) { bb = null }
    nodes.push({
      id: 'impsvg' + (++idx), type: 'server',
      x: Number(m[1]), y: Number(m[2]),
      w: bb && bb.width > 40 ? Math.round(bb.width) : 124,
      h: bb && bb.height > 30 ? Math.round(bb.height) : 86,
      label: label.trim(),
    })
  })
  if (!nodes.length) throw new Error('无法从该 SVG 中还原图形')
  return { name: '导入的 SVG 图纸', module: 'topology', nodes, edges: [], zones: [] }
}

// ---------- 主入口 ----------
export function parse(text, filename) {
  const t = String(text || '').replace(/^\uFEFF/, '').trim()
  if (!t) throw new Error('文件内容为空')

  // 1) JSON 备份
  if (t.charAt(0) === '{' || t.charAt(0) === '[') {
    let obj = JSON.parse(t)
    if (Array.isArray(obj)) obj = obj[0]
    if (!obj || !Array.isArray(obj.nodes)) throw new Error('JSON 中没有 nodes 数组')
    obj.app = obj.app || 'C2VSDX'
    return { doc: obj, format: 'json' }
  }

  const fmt = sniff(t, filename)

  // 2) 内嵌图纸数据（TUOPU-DOC 或 C2VSDX-DOC）
  const m = /<!--\s*(?:TUOPU-DOC|C2VSDX-DOC):([A-Za-z0-9+/=\s]+?)\s*-->/.exec(t)
  if (m) {
    const payload = decodeB64(m[1])
    let d
    try { d = JSON.parse(payload) } catch (e) { d = null }
    if (d && Array.isArray(d.nodes)) return { doc: d, format: fmt }
  }

  // 3) 通用解析
  if (fmt === 'drawio') return { doc: parseDrawio(t), format: fmt }
  if (fmt === 'graphml') return { doc: parseGraphML(t), format: fmt }
  if (fmt === 'svg') return { doc: parseSVG(t), format: fmt }
  if (fmt === 'vdx') {
    throw new Error('该 VDX 文件不含本工具内嵌的图纸数据（可能是旧版导出或其它软件生成），请改用 JSON 备份导入')
  }
  if (fmt === 'png' || fmt === 'jpg' || fmt === 'jpeg' || fmt === 'gif' || fmt === 'webp') {
    throw new Error('图片文件（' + fmt.toUpperCase() + '）不含可编辑图形，请导入 JSON / SVG / drawio / GraphML / VDX')
  }
  throw new Error('无法识别的文件格式，请导入 JSON / SVG / drawio / GraphML / VDX')
}

export function encodePayload(doc) {
  return '<!--TUOPU-DOC:' + base64utf8(JSON.stringify(doc)) + '-->'
}

export const formats = ['json', 'svg', 'drawio', 'graphml', 'vdx']
