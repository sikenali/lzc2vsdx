import test from 'node:test'
import assert from 'node:assert/strict'
import { K, normalizeDoc, docFromCanvas, docToCanvas, safeName } from './utils/docModel.js'
import { payloadComment, buildJSON, buildSVG, buildDrawio, buildGraphML, buildVDX } from './utils/exporters.js'
import { parse, sniff, encodePayload } from './utils/importers.js'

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
