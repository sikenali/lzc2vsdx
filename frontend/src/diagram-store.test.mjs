import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AUTOSAVE_KEY,
  LIBRARY_KEY,
  MAX_DOCS,
  MAX_BYTES,
  loadAutosave,
  DEFAULT_TEMPLATE_KEY,
  getDefaultTemplate,
  setDefaultTemplate,
  saveAutosave,
  clearAutosave,
  listDocs,
  getDoc,
  saveDoc,
  deleteDoc,
  renameDoc,
} from './utils/diagramStore.js'

const doc = (n = 1) => ({
  module: 'flowchart',
  name: 't',
  nodes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i, type: 'rectangle', x: 0, y: 0, w: 100, h: 60, label: '' })),
  edges: [],
  zones: [],
})

const makeStore = () => {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  }
}

const byteLen = (s) => new TextEncoder().encode(String(s)).length
const totalBytes = (list) => list.reduce((acc, e) => acc + byteLen(JSON.stringify(e)), 0)

test('常量精确', () => {
  assert.equal(AUTOSAVE_KEY, 'c2vsdx.autosave.v1')
  assert.equal(LIBRARY_KEY, 'c2vsdx.docs.v1')
  assert.equal(MAX_DOCS, 50)
  assert.equal(MAX_BYTES, 4194304)
})

test('空存储与坏数据容错', () => {
  const st = makeStore()
  assert.equal(loadAutosave(st), null)
  assert.deepEqual(listDocs(st), [])
  assert.equal(getDoc('x', st), null)
  assert.equal(deleteDoc('x', st), false)
  assert.equal(renameDoc('x', 'n', st), false)
  st.setItem(AUTOSAVE_KEY, '{bad')
  st.setItem(LIBRARY_KEY, '{bad')
  assert.equal(loadAutosave(st), null)
  assert.deepEqual(listDocs(st), [])
  // 显式 null storage 表示不可用（不得回退全局）
  assert.equal(loadAutosave(null), null)
  assert.deepEqual(listDocs(null), [])
  assert.equal(saveAutosave({ v: 1, doc: doc(1) }, null), false)
  assert.deepEqual(saveDoc({ id: 'a', doc: doc(1) }, null), { ok: false, dropped: 0 })
  assert.equal(deleteDoc('a', null), false)
})

test('自动保存往返、非法输入、异常与超限', () => {
  const st = makeStore()
  const entry = { v: 1, updatedAt: 1, doc: doc(2) }
  assert.equal(saveAutosave(entry, st), true)
  assert.deepEqual(loadAutosave(st), entry)
  assert.equal(saveAutosave({ doc: { nodes: 'x' } }, st), false)
  // setItem 抛错
  const throwing = { getItem: () => null, setItem: () => { throw new Error('q') }, removeItem: () => {} }
  assert.equal(saveAutosave(entry, throwing), false)
  // 超 MAX_BYTES
  const huge = { v: 1, updatedAt: 2, doc: doc(1), pad: 'x'.repeat(MAX_BYTES) }
  assert.equal(saveAutosave(huge, st), false)
  assert.deepEqual(loadAutosave(st), entry)
  assert.equal(clearAutosave(st), true)
  assert.equal(loadAutosave(st), null)
})

test('saveDoc 上限淘汰、排序、替换与体积守卫', () => {
  const st = makeStore()
  let droppedTotal = 0
  for (let i = 0; i < 60; i++) {
    const r = saveDoc({ id: 'd' + i, title: 't' + i, updatedAt: i, doc: doc(1) }, st)
    assert.equal(r.ok, true)
    droppedTotal += r.dropped
  }
  assert.equal(droppedTotal, 10)
  const list = listDocs(st)
  assert.equal(list.length, 50)
  assert.equal(list[0].id, 'd59')
  for (let i = 0; i < 10; i++) assert.ok(!list.some((e) => e.id === 'd' + i))
  const rep = saveDoc({ id: 'd59', title: 'NEW', updatedAt: 100, doc: doc(1) }, st)
  assert.deepEqual(rep, { ok: true, dropped: 0 })
  assert.equal(listDocs(st).length, 50)
  assert.equal(getDoc('d59', st).title, 'NEW')

  const s2 = makeStore()
  for (const u of [3, 1, 2]) saveDoc({ id: 's' + u, title: '', updatedAt: u, doc: doc(1) }, s2)
  assert.deepEqual(listDocs(s2).map((e) => e.updatedAt), [3, 2, 1])

  const s3 = makeStore()
  const big = { id: 'big', title: '', updatedAt: 1, doc: doc(1), pad: 'x'.repeat(MAX_BYTES) }
  assert.deepEqual(saveDoc(big, s3), { ok: false, dropped: 0 })
  assert.deepEqual(listDocs(s3), [])

  const s4 = makeStore()
  saveDoc({ id: 'a', title: '', updatedAt: 1, doc: doc(1), pad: 'x'.repeat(MAX_BYTES - 3000) }, s4)
  const r4 = saveDoc({ id: 'b', title: '', updatedAt: 2, doc: doc(10), pad: 'x'.repeat(6000) }, s4)
  assert.equal(r4.ok, true)
  assert.ok(r4.dropped >= 1)
  assert.ok(totalBytes(listDocs(s4)) <= MAX_BYTES)
  assert.equal(getDoc('a', s4), null)
  assert.ok(getDoc('b', s4))
})

test('坏条目过滤、重命名不改 updatedAt、删除', () => {
  const st = makeStore()
  st.setItem(LIBRARY_KEY, JSON.stringify([
    { id: 'ok', title: 'A', updatedAt: 5, doc: doc(1) },
    { id: 'bad', doc: { nodes: 'x' } },
    { nope: 1 },
  ]))
  const list = listDocs(st)
  assert.equal(list.length, 1)
  assert.equal(list[0].id, 'ok')
  assert.equal(getDoc('bad', st), null)
  assert.equal(getDoc('ok', st).title, 'A')
  assert.equal(renameDoc('ok', '新名', st), true)
  const after = getDoc('ok', st)
  assert.equal(after.title, '新名')
  assert.equal(after.doc.name, '新名')
  assert.equal(after.updatedAt, 5)
  assert.equal(renameDoc('missing', 'x', st), false)
  assert.equal(deleteDoc('ok', st), true)
  assert.equal(getDoc('ok', st), null)
  assert.equal(deleteDoc('ok', st), false)
})

test('默认模板持久化：读取/设置/取消/容错', () => {
  const st = makeStore()
  assert.equal(getDefaultTemplate('flowchart', st), null)
  assert.equal(setDefaultTemplate('flowchart', 'star', st), true)
  assert.equal(getDefaultTemplate('flowchart', st), 'star')
  assert.equal(setDefaultTemplate('flowchart', null, st), true)
  assert.equal(getDefaultTemplate('flowchart', st), null)
  assert.equal(setDefaultTemplate('flowchart', 'star', null), false)
  st.setItem(DEFAULT_TEMPLATE_KEY, '{bad')
  assert.equal(getDefaultTemplate('flowchart', st), null)
  st.setItem(DEFAULT_TEMPLATE_KEY, JSON.stringify({ flowchart: 123 }))
  assert.equal(getDefaultTemplate('flowchart', st), null)
  assert.equal(setDefaultTemplate('flowchart', 'star', st), true)
  assert.equal(setDefaultTemplate('flowchart', 'bad-key', st), true)
})
