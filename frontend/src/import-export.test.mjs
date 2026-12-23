import test from 'node:test'
import assert from 'node:assert/strict'
import { K, normalizeDoc, docFromCanvas, docToCanvas, safeName } from './utils/docModel.js'
import { payloadComment, buildJSON, buildSVG, buildDrawio, buildGraphML, buildVDX } from './utils/exporters.js'
import { parse, sniff, encodePayload } from './utils/importers.js'
import { scope, domain } from './utils/diagramMeta.js'

const exportDoc = normalizeDoc({
  module: 'flowchart', name: '流程',
  nodes: [{ id: 'a', type: 'start', x: 10, y: 20, w: 120, h: 54, label: '开始', fill: '#DCFCE7', stroke: '#16A34A' },
          { id: 'b', type: 'decision', x: 200, y: 20, w: 130, h: 78, label: '判断', fill: '#FEF3C7', stroke: '#D97706' }],
  edges: [{ id: 'e1', from: 'a', to: 'b', label: '是', width: 2, color: '#475569' }],
  zones: [{ id: 'z1', name: '区域', scope: 'lan', x: 0, y: 0, w: 400, h: 200, color: '#16A34A' }],
}, 'flowchart')

test('payloadComment 为合法 TUOPU-DOC 注释且可解码还原', () => {
  const s = payloadComment(exportDoc)
  const m = /<!--\s*TUOPU-DOC:([A-Za-z0-9+/=\s]+?)\s*-->/.exec(s)
  assert.ok(m, '应含 TUOPU-DOC 注释')
  const back = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'))
  assert.equal(back.module, 'flowchart')
  assert.equal(back.nodes.length, 2)
})

test('buildJSON 输出可解析且含 zones', () => {
  const out = buildJSON(exportDoc)
  assert.match(out.filename, /\.json$/)
  const parsed = JSON.parse(out.content)
  assert.equal(parsed.nodes.length, 2)
  assert.equal(parsed.zones.length, 1)
})

test('buildSVG 含 payload 注释与节点标签', () => {
  const out = buildSVG(exportDoc)
  assert.match(out.content, /TUOPU-DOC:/)
  assert.match(out.content, /开始/)
  assert.match(out.content, /<svg/)
})

test('buildDrawio 含 mxfile/vertex/edge', () => {
  const out = buildDrawio(exportDoc)
  assert.match(out.content, /<mxfile/)
  assert.match(out.content, /vertex="1"/)
  assert.match(out.content, /edge="1"/)
  assert.match(out.content, /source="a"/)
})

test('buildGraphML 含 graphml/node/edge', () => {
  const out = buildGraphML(exportDoc)
  assert.match(out.content, /<graphml/)
  assert.match(out.content, /<node id="a"/)
  assert.match(out.content, /<edge id="e1"/)
})

test('buildVDX 含 VisioDocument/Page/Shape', () => {
  const out = buildVDX(exportDoc)
  assert.match(out.content, /<VisioDocument/)
  assert.match(out.content, /<Page /)
  assert.match(out.content, /<Shape ID=/)
})


test('K 为 72', () => assert.equal(K, 72))

test('normalizeDoc 补全字段、别名映射、过滤悬空边、保留未知字段', () => {
  const raw = {
    module: 'flow', name: 'T',
    nodes: [{ id: 'a', type: 'start', x: 10, y: 20, w: 120, h: 54, label: '开始', extra: 'keep' }],
    edges: [{ id: 'e1', from: 'a', to: 'b', tag: 'keep2' }],
  }
  const d = normalizeDoc(raw, 'flowchart')
  assert.equal(d.module, 'flowchart')            // 别名
  assert.equal(d.nodes[0].x, 10)
  assert.equal(d.nodes[0].extra, 'keep')         // 未知字段保留
  assert.equal(d.nodes[0].w, 120)
  assert.equal(d.edges.length, 0)                // b 不存在 → 悬空边被过滤
})

test('docFromCanvas/docToCanvas 几何往返', () => {
  const model = {
    width: 8, height: 6,
    nodes: [
      { id: 'a', x: 2, y: 1, w: 1.4, h: 0.6, label: 'A', shape: 'rectangle' },
      { id: 'b', x: 5, y: 2, w: 1.2, h: 0.7, label: 'B', shape: 'diamond' },
    ],
    edges: [{ source: 'a', target: 'b', label: 'L', dashed: false }],
    lifelines: null, fragments: [],
  }
  const doc = docFromCanvas(model, null, 'flowchart', '图')
  assert.equal(doc.module, 'flowchart')
  assert.equal(doc.name, '图')
  assert.equal(doc.nodes[0].label, 'A')
  assert.ok(doc.nodes[0].w > 0 && doc.nodes[0].h > 0)
  assert.equal(doc.edges[0].from, 'a')
  assert.equal(doc.edges[0].to, 'b')
  const m2 = docToCanvas(doc)
  assert.ok(Math.abs(m2.nodes[0].x - 2) < 1e-6)
  assert.ok(Math.abs(m2.nodes[0].y - 1) < 1e-6)
  assert.ok(Math.abs(m2.nodes[0].w - 1.4) < 1e-6)
  assert.equal(m2.edges[0].source, 'a')
  assert.equal(m2.edges[0].target, 'b')
})

test('docToCanvas 保持时序图消息行 y（seqY/K）', () => {
  const doc = normalizeDoc({
    module: 'sequence', name: 'S',
    nodes: [{ id: 'a', x: 10, y: 10, w: 120, h: 54, label: 'A', type: 'actor' },
            { id: 'b', x: 300, y: 10, w: 120, h: 54, label: 'B', type: 'actor' }],
    edges: [{ id: 'e1', from: 'a', to: 'b', label: 'hi', seqY: 300 }],
  }, 'sequence')
  const m = docToCanvas(doc)
  const e = m.edges[0]
  assert.ok(e.points.length >= 2)
  assert.ok(Math.abs(e.points[0][1] - 300 / K) < 1e-6)
  assert.ok(m.lifelines && m.lifelines.length === 2)
})

test('safeName 替换非法字符', () => {
  assert.equal(safeName('a/b:c*d?e"f<g>h|i'), 'a_b_c_d_e_f_g_h_i')
})

test('sniff 按头部识别格式', () => {
  assert.equal(sniff('<svg xmlns=...>', 'x.svg'), 'svg')
  assert.equal(sniff('<mxfile>', 'x.drawio'), 'drawio')
  assert.equal(sniff('<graphml>', 'x.graphml'), 'graphml')
  assert.equal(sniff('<VisioDocument>', 'x.vdx'), 'vdx')
  assert.equal(sniff('abc', 'x.json'), 'json')
})

test('parse JSON 直读', () => {
  const doc = normalizeDoc({ module: 'flowchart', name: 'J', nodes: [{ id: 'a', x: 1, y: 2, w: 3, h: 4, label: 'A' }], edges: [] }, 'flowchart')
  const r = parse(JSON.stringify(doc), 'x.json')
  assert.equal(r.format, 'json')
  assert.equal(r.doc.nodes.length, 1)
})

test('parse 还原内嵌 payload（各格式 + 两种标记）', () => {
  const doc = normalizeDoc({ module: 'sequence', name: 'S', nodes: [{ id: 'a', x: 1, y: 2, w: 3, h: 4, label: 'A' }], edges: [] }, 'sequence')
  const payload = encodePayload(doc)
  for (const [fmt, head] of [['svg', '<svg></svg>'], ['drawio', '<mxfile></mxfile>'], ['graphml', '<graphml></graphml>'], ['vdx', '<VisioDocument></VisioDocument>']]) {
    const r = parse(head + '\n' + payload, 'x.' + fmt)
    assert.equal(r.format, fmt)
    assert.equal(r.doc.module, 'sequence')
    assert.equal(r.doc.nodes[0].label, 'A')
  }
  // C2VSDX-DOC 标记也可识别
  const custom = payload.replace('TUOPU-DOC', 'C2VSDX-DOC')
  assert.equal(parse('<svg>' + custom + '</svg>', 'x.svg').doc.nodes.length, 1)
})

test('VDX 无 payload 报错；图片/未知格式报错', () => {
  assert.throws(() => parse('<VisioDocument></VisioDocument>', 'x.vdx'), /JSON 备份导入/)
  assert.throws(() => parse('xx', 'x.png'), /图片文件/)
  assert.throws(() => parse('xx', 'x.unknownext'), /无法识别/)
  assert.throws(() => parse('', 'x.svg'), /文件内容为空/)
})

// ---- 评审修复：形状往返 / sequence 边界 / 图标 id 消毒 / SVG 坐标与转义 ----

test('形状往返：C2VSDX SHAPES 经 docFromCanvas→docToCanvas 保持', () => {
  const shapes = ['textbox', 'ellipse', 'hexagon', 'parallelogram', 'document', 'storage', 'diamond', 'stadium', 'rounded', 'rounded_rectangle', 'layer', 'lane', 'rectangle']
  const nodes = shapes.map((s, i) => ({ id: 'n' + i, x: 1 + i * 2, y: 2, w: 1.4, h: 0.6, label: s, shape: s }))
  const model = { width: 8, height: 6, nodes, edges: [], lifelines: null, fragments: [] }
  const doc = docFromCanvas(model, null, 'flowchart', 'T')
  const back = docToCanvas(doc)
  back.nodes.forEach((n, i) => assert.equal(n.shape, shapes[i], `shape ${shapes[i]} 丢失，得到 ${n.shape}`))
})

test('sequence 无 zone 时边界覆盖消息行与生命线', () => {
  const doc = normalizeDoc({
    module: 'sequence', name: 'S',
    nodes: [{ id: 'a', type: 'actor', x: 40, y: 30, w: 132, h: 54, label: 'A' },
            { id: 'b', type: 'participant', x: 400, y: 30, w: 132, h: 54, label: 'B' }],
    edges: [{ id: 'm1', from: 'a', to: 'b', label: 'hi', seqY: 300 }],
    zones: [],
  }, 'sequence')
  const m = docToCanvas(doc)
  assert.ok(m.height >= 300 / K + 0.4, `height ${m.height} 未覆盖消息行`)
  assert.ok(m.lifelines.every((l) => l.y2 >= 300 / K))
})

test('sequence 边缺少 seqY 也会生成消息行（不消失）', () => {
  const doc = normalizeDoc({
    module: 'sequence', name: 'S',
    nodes: [{ id: 'a', type: 'actor', x: 40, y: 30, w: 132, h: 54, label: 'A' },
            { id: 'b', type: 'participant', x: 400, y: 30, w: 132, h: 54, label: 'B' }],
    edges: [
      { id: 'm1', from: 'a', to: 'b', label: 'x', seqY: 300 },
      { id: 'm2', from: 'b', to: 'a', label: 'y' },
    ],
    zones: [],
  }, 'sequence')
  const m = docToCanvas(doc)
  assert.ok(m.edges[0].points && m.edges[0].points.length >= 2)
  assert.ok(m.edges[1].points && m.edges[1].points.length >= 2, '无 seqY 的边未生成点')
})

test('图标节点 id 消毒：恶意 id 不进入 iconSvg', () => {
  const doc = normalizeDoc({
    module: 'topology', name: 'T',
    nodes: [{ id: 'a" onerror="x', type: 'router', x: 10, y: 10, w: 124, h: 86, label: 'R' }],
    edges: [],
  }, 'topology')
  const m = docToCanvas(doc)
  assert.ok(m.nodes[0].iconSvg)
  // 恶意引号被替换，不产生可执行的 onerror 属性
  assert.ok(!/onerror\s*=/.test(m.nodes[0].iconSvg), 'iconSvg 含可执行 onerror 属性')
  assert.ok(!m.nodes[0].iconSvg.includes('" onerror'), '存在未转义的 " onerror 注入')
  // 渐变 id 已命名空间化且使用消毒后的节点 id
  assert.ok(m.nodes[0].iconSvg.includes('_tp1'), '渐变 id 未命名空间化')
  assert.ok(!m.nodes[0].iconSvg.includes('onerror="x'), '渐变 id 保留原始引号内容')
})

test('buildSVG 不双重平移，且转义颜色属性', () => {
  const doc = normalizeDoc({
    module: 'flowchart', name: 'T',
    nodes: [{ id: 'a', type: 'start', x: 10, y: 20, w: 120, h: 54, label: '开始', fill: '#fff" onload="x', stroke: '#16A34A' }],
    edges: [], zones: [],
  }, 'flowchart')
  const out = buildSVG(doc)
  assert.match(out.content, /<rect x="10" y="20" width="120" height="54"/)
  assert.doesNotMatch(out.content, /translate\(10,20\)/)
  assert.match(out.content, /&quot;/)
  // 原始引号被转义，不产生未转义 " onload= 属性
  assert.doesNotMatch(out.content, /" onload=/)
  // 节点体坐标不重复（只出现一次该 rect）
  assert.equal((out.content.match(/<rect x="10" y="20" width="120" height="54"/g) || []).length, 1)
})

test('diagramMeta scope/domain 命中与未命中', () => {
  assert.equal(scope('lan').short, 'LAN')
  assert.equal(domain('wifi').short, 'WiFi')
  assert.equal(scope('nope'), null)
})
test('docFromCanvas 节点写 scope/domain/layer，边写 route/fromPort/toPort/avoid', () => {
  const model = {
    nodes: [{ id: 'a', shape: 'rectangle', x: 0, y: 0, w: 1, h: 0.6, label: 'A', scope: 'lan', domain: 'public', layer: '接入层' }],
    edges: [{ id: 'e1', source: 'a', target: 'a', route: 'orthogonal', fromPort: 'right', toPort: 'left', avoid: true, label: '' }],
  }
  const doc = docFromCanvas(model, {}, 'architecture', 't')
  assert.equal(doc.nodes[0].scope, 'lan')
  assert.equal(doc.nodes[0].domain, 'public')
  assert.equal(doc.nodes[0].layer, '接入层')
  assert.equal(doc.edges[0].route, 'orthogonal')
  assert.equal(doc.edges[0].fromPort, 'right')
  assert.equal(doc.edges[0].toPort, 'left')
  assert.equal(doc.edges[0].avoid, true)
})
test('docFromCanvas 非架构图 layer 写 null', () => {
  const model = { nodes: [{ id: 'a', shape: 'rectangle', x: 0, y: 0, w: 1, h: 0.6, label: 'A', layer: '接入层' }], edges: [] }
  const doc = docFromCanvas(model, {}, 'flowchart', 't')
  assert.equal(doc.nodes[0].layer, null)
})
test('docToCanvas 节点带 scope/domain/layer，边带 route/fromPort/toPort/avoid', () => {
  const doc = { module: 'flowchart', nodes: [{ id: 'a', type: 'rectangle', x: 0, y: 0, w: 100, h: 43, label: 'A', scope: 'wan', domain: 'private', layer: '核心' }], edges: [{ id: 'e1', from: 'a', to: 'a', route: 'straight', fromPort: 'bottom', toPort: 'top', avoid: false, label: '' }], zones: [] }
  const m = docToCanvas(doc)
  assert.equal(m.nodes[0].scope, 'wan')
  assert.equal(m.nodes[0].domain, 'private')
  assert.equal(m.nodes[0].layer, '核心')
  assert.equal(m.edges[0].route, 'straight')
  assert.equal(m.edges[0].fromPort, 'bottom')
  assert.equal(m.edges[0].avoid, false)
})
