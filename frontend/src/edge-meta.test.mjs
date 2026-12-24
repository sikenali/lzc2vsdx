import test from 'node:test'
import assert from 'node:assert/strict'
import { CABLES, MESSAGE_TYPES, DOC_MSG_ALIASES, cable, messageType, normalizeCable, normalizeMsgType, normalizeEdgeStyle, normalizeArrow, docMsgToCanvas, canvasMsgToDoc, branchColor } from './utils/diagramMeta.js'

test('CABLES 对齐 TuoPu 三色三粗', () => {
  assert.deepEqual(CABLES.ethernet, { key: 'ethernet', name: '网线', color: '#2563EB', width: 2 })
  assert.deepEqual(CABLES.fiber, { key: 'fiber', name: '光纤', color: '#F59E0B', width: 3 })
  assert.deepEqual(CABLES.optical, { key: 'optical', name: '光缆', color: '#16A34A', width: 4 })
  assert.equal(cable('fiber').width, 3); assert.equal(cable('nope'), null)
  assert.equal(messageType('self').loop, true); assert.equal(messageType('nope'), null)
})

test('MESSAGE_TYPES 原生四态与标记', () => {
  assert.deepEqual(Object.keys(MESSAGE_TYPES).sort(), ['async', 'return', 'self', 'sync'])
  assert.deepEqual(MESSAGE_TYPES.sync, { key: 'sync', name: '同步', solidArrow: true })
  assert.deepEqual(MESSAGE_TYPES.async, { key: 'async', name: '异步', openArrow: true })
  assert.deepEqual(MESSAGE_TYPES.return, { key: 'return', name: '返回', dashedDefault: true })
  assert.deepEqual(MESSAGE_TYPES.self, { key: 'self', name: '自调用', loop: true })
})

test('normalize* 容错', () => {
  assert.equal(normalizeCable('x'), null); assert.equal(normalizeCable(undefined), null)
  assert.equal(normalizeEdgeStyle('dotted'), 'dotted'); assert.equal(normalizeEdgeStyle('x'), 'solid')
  assert.equal(normalizeArrow('both'), 'both'); assert.equal(normalizeArrow('x'), 'end')
  assert.equal(normalizeMsgType('call'), 'sync'); assert.equal(normalizeMsgType('async'), 'async')
  assert.equal(normalizeMsgType('bogus'), 'sync'); assert.equal(normalizeMsgType(''), 'sync')
})

test('doc↔原生映射双向', () => {
  assert.equal(DOC_MSG_ALIASES.call, 'sync')
  for (const [k, v] of [['call', 'sync'], ['sync', 'sync'], ['async', 'async'], ['return', 'return'], ['self', 'self'], ['', 'sync'], ['x', 'sync']]) assert.equal(docMsgToCanvas(k), v)
  for (const [k, v] of [['sync', 'call'], ['async', 'async'], ['return', 'return'], ['self', 'self'], ['', 'call'], ['x', 'call']]) assert.equal(canvasMsgToDoc(k), v)
})

test('流程图是/否分支色 helper', () => {
  assert.equal(branchColor('flowchart', '是'), '#16A34A')
  assert.equal(branchColor('flowchart', ' 否 '), '#DC2626')
  assert.equal(branchColor('flowchart', '其他'), null)
  assert.equal(branchColor('sequence', '是'), null)
})
