import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeDoc, docToCanvas, docFromCanvas, edgeExtras, syncCableToDoc } from './utils/docModel.js'

const node = (id, type = 'rectangle') => ({ id, type, x: 0, y: 0, w: 100, h: 60, label: id })
const rawDoc = (edges, module = 'flowchart') => ({
  module, name: 't', nodes: [node('a'), node('b')], edges, zones: [],
})

test('normalizeDoc 修 dashed→style 与线缆缺省', () => {
  const d = normalizeDoc(rawDoc([{ id: 'e', from: 'a', to: 'b', dashed: true, cableType: 'fiber', foo: 'bar' }]), 'flowchart')
  const e = d.edges[0]
  assert.equal(e.style, 'dashed')
  assert.equal(e.color, '#F59E0B')
  assert.equal(e.width, 3)
  assert.equal(e.foo, 'bar')

  const d2 = normalizeDoc(rawDoc([{ id: 'e', from: 'a', to: 'b', style: 'dotted', cableType: 'optical', color: '#123456', width: 9 }]), 'flowchart')
  const e2 = d2.edges[0]
  assert.equal(e2.style, 'dotted')
  assert.equal(e2.cableType, 'optical')
  assert.equal(e2.color, '#123456')
  assert.equal(e2.width, 9)

  const d3 = normalizeDoc(rawDoc([{ id: 'e', from: 'a', to: 'b' }]), 'flowchart')
  assert.equal('cableType' in d3.edges[0], false)
  assert.equal('msgType' in d3.edges[0], false)

  const d4 = normalizeDoc(rawDoc([{ id: 'e', from: 'a', to: 'b', cableType: 'x', msgType: 'bogus', arrow: 'x' }]), 'flowchart')
  const e4 = d4.edges[0]
  assert.equal(e4.cableType, null)
  assert.equal(e4.msgType, 'call')
  assert.equal(e4.arrow, 'end')
})

test('docToCanvas 显式优先与四态/三态/双向', () => {
  const doc = {
    module: 'flowchart', name: 't', nodes: [node('a'), node('b')],
    edges: [
      { id: '1', from: 'a', to: 'b', cableType: 'fiber' },
      { id: '2', from: 'a', to: 'b', cableType: 'fiber', color: '#123456', width: 9 },
      { id: '3', from: 'a', to: 'b', style: 'dotted' },
      { id: '4', from: 'a', to: 'b', dashed: true },
      { id: '5', from: 'a', to: 'b', arrow: 'both' },
      { id: '6', from: 'a', to: 'b', arrow: 'x' },
    ],
    zones: [],
  }
  const m = docToCanvas(doc)
  assert.equal(m.edges[0].color, '#F59E0B')
  assert.equal(m.edges[0].width, 3)
  assert.equal(m.edges[1].color, '#123456')
  assert.equal(m.edges[1].width, 9)
  assert.equal(m.edges[2].style, 'dotted')
  assert.equal(m.edges[2].dashed, true)
  assert.equal(m.edges[3].style, 'dashed')
  assert.equal(m.edges[4].arrow, 'both')
  assert.equal(m.edges[5].arrow, 'end')
  for (const edge of m.edges) assert.deepEqual(edge._edited, {})

  const seq = docToCanvas({
    module: 'sequence', name: 's', nodes: [node('a'), node('b')],
    edges: [
      { id: 'a', from: 'a', to: 'b' },
      { id: 'b', from: 'a', to: 'b', msgType: 'call' },
      { id: 'c', from: 'a', to: 'b', msgType: 'async' },
      { id: 'd', from: 'a', to: 'b', msgType: 'self' },
    ],
    zones: [],
  })
  assert.deepEqual(seq.edges.map((e) => e.msgType), ['sync', 'sync', 'async', 'self'])
  const flow = docToCanvas({ module: 'flowchart', name: 'f', nodes: [node('a'), node('b')], edges: [{ id: 'x', from: 'a', to: 'b' }], zones: [] })
  assert.equal(flow.edges[0].msgType, null)

  const dup = docToCanvas({ module: 'flowchart', name: 'd', nodes: [node('dup', 'router'), node('dup', 'router')], edges: [], zones: [] })
  assert.ok(dup.nodes[0].iconSvg.includes('0_dup'))
  assert.ok(dup.nodes[1].iconSvg.includes('1_dup'))
  assert.notEqual(dup.nodes[0].iconSvg, dup.nodes[1].iconSvg)
})

test('docFromCanvas 往返保真', () => {
  const model = {
    nodes: [
      { id: 'a', x: 1, y: 1, w: 2, h: 1, label: 'A', shape: 'rectangle' },
      { id: 'b', x: 4, y: 1, w: 2, h: 1, label: 'B', shape: 'rectangle' },
    ],
    edges: [
      { id: 'e1', source: 'a', target: 'b', style: 'dotted', dashed: true, cableType: 'optical', msgType: 'sync', arrow: 'both', label: '' },
      { id: 'e2', source: 'a', target: 'b', msgType: 'async', arrow: 'none' },
      { id: 'e3', source: 'a', target: 'b', dashed: true },
    ],
    zones: [],
  }
  const out = docFromCanvas(model, null, 'flowchart', 'T')
  assert.equal(out.edges[0].style, 'dotted')
  assert.equal(out.edges[0].cableType, 'optical')
  assert.equal(out.edges[0].msgType, 'call')
  assert.equal(out.edges[0].arrow, 'both')
  assert.equal('_edited' in out.edges[0], false)
  assert.equal(out.edges[1].msgType, 'async')
  assert.equal(out.edges[1].arrow, 'none')
  assert.equal(out.edges[2].style, 'dashed')
  assert.equal('msgType' in out.edges[2], false)
})

test('edgeExtras 仅发 _edited 键', () => {
  assert.deepEqual(edgeExtras({ _edited: {}, cableType: 'fiber' }), {})
  assert.deepEqual(
    edgeExtras({ _edited: { cableType: true, style: true, color: true }, cableType: 'fiber', style: 'dashed', color: '#111' }),
    { cable_type: 'fiber', style: 'dashed', color: '#111' },
  )
  assert.deepEqual(edgeExtras({ _edited: { width: true }, width: null }), {})
  assert.deepEqual(edgeExtras({ _edited: { opacity: true }, opacity: 0 }), { opacity: 0 })
})

test('导入态线缆清除持久化：edited null 覆盖 base，未改不增键', () => {
  assert.deepEqual(syncCableToDoc({ cableType: null, _edited: { cableType: true } }, { cableType: 'fiber' }), { cableType: null })
  assert.deepEqual(syncCableToDoc({ cableType: 'fiber', _edited: {} }, { cableType: 'fiber' }), { cableType: 'fiber' })
  assert.deepEqual(syncCableToDoc({ cableType: null, _edited: {} }, {}), {})
  assert.deepEqual(syncCableToDoc({ cableType: null, _edited: { cableType: true } }, {}), { cableType: null })
})

test('非时序 msgType null 往返稳定且不物化', () => {
  const norm = normalizeDoc(rawDoc([{ id: 'e', from: 'a', to: 'b', msgType: null }]), 'flowchart')
  assert.equal(norm.edges[0].msgType, null)
  assert.equal('msgType' in norm.edges[0], true)
  const model = {
    nodes: [node('a'), node('b')],
    edges: [{ id: 'e', source: 'a', target: 'b', label: '', style: 'solid', arrow: 'end' }],
    zones: [],
  }
  const out = docFromCanvas(model, null, 'flowchart', 'T')
  assert.equal('msgType' in out.edges[0], false)
  const back = docToCanvas(normalizeDoc(out, 'flowchart'))
  assert.equal(back.edges[0].msgType, null)
})

test('流程图是/否分支色：缺省自动、显式优先、非流程图不染', () => {
  const yes = normalizeDoc(rawDoc([{ id: 'e', from: 'a', to: 'b', label: '是' }]), 'flowchart')
  assert.equal(yes.edges[0].color, '#16A34A')
  const no = normalizeDoc(rawDoc([{ id: 'e', from: 'a', to: 'b', label: '否' }]), 'flowchart')
  assert.equal(no.edges[0].color, '#DC2626')
  const explicit = normalizeDoc(rawDoc([{ id: 'e', from: 'a', to: 'b', label: '是', color: '#111111' }]), 'flowchart')
  assert.equal(explicit.edges[0].color, '#111111')
  const other = normalizeDoc(rawDoc([{ id: 'e', from: 'a', to: 'b', label: '是' }], 'sequence'), 'sequence')
  assert.equal(other.edges[0].color, '#C9C2B4')
  const rawCanvas = docToCanvas({ module: 'flowchart', name: 't', nodes: [node('a'), node('b')], edges: [{ id: 'e', from: 'a', to: 'b', label: '否' }], zones: [] })
  assert.equal(rawCanvas.edges[0].color, '#DC2626')
  const out = docFromCanvas({ nodes: [node('a'), node('b')], edges: [{ id: 'e', source: 'a', target: 'b', label: '是', style: 'solid', arrow: 'end' }], zones: [] }, null, 'flowchart', 'T')
  assert.equal(out.edges[0].color, '#16A34A')
})
