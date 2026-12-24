import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const canvas = await readFile(new URL('./components/DiagramCanvas.vue', import.meta.url), 'utf8')

test('画布声明 update:doc 事件与 storedDoc prop', () => {
  assert.match(canvas, /defineEmits\(\[[^\]]*'update:doc'/)
  assert.match(canvas, /storedDoc:\s*\{\s*type:\s*Object/)
})

test('emitDocUpdate 实现与五处接线', () => {
  assert.match(canvas, /function emitDocUpdate\(\)/)
  assert.match(canvas, /emit\('update:doc', \{ doc, imported: !!importedDoc\.value \}\)/)
  assert.match(canvas, /syncDocFromModel\(\)[\s\S]{0,120}emitDocUpdate\(\)/)
  assert.match(canvas, /emit\('update:data'[\s\S]{0,200}emitDocUpdate\(\)/)
  assert.match(canvas, /function applyImportedDoc[\s\S]*?emitDocUpdate\(\)/)
})

test('storedDoc watcher 精确载入步骤与顺序', () => {
  assert.match(canvas, /watch\(\s*\(\) => props\.storedDoc[\s\S]{0,600}immediate:\s*true/)
  const seg = canvas.slice(canvas.indexOf('watch(\n  () => props.storedDoc'))
  assert.ok(seg.includes('normalizeDoc('))
  assert.ok(seg.includes('importedDoc.value = doc'))
  assert.ok(seg.includes('model.value = docToCanvas(doc)'))
  assert.ok(seg.includes('resetSession()'))
  assert.ok(seg.includes('clearSelection()') || seg.includes('selected.value = null'))
  assert.ok(seg.includes('nextTick(() => fitView())'))
  assert.ok(seg.includes('emitDocUpdate()'))
  assert.match(seg, /importedDoc\.value = doc[\s\s]{0,120}model\.value = docToCanvas/)
})

test('preview 与 data watcher 接线', () => {
  const pv = canvas.slice(canvas.indexOf('watch(\n  () => props.preview'))
  assert.match(pv, /rerouteEdges\(\)[\s\s]{0,200}emitDocUpdate/)
  const da = canvas.slice(canvas.indexOf('watch(\n  () => props.data'))
  assert.ok(da.includes('applySequenceMsgTypes'))
  assert.ok(da.includes('emitDocUpdate'))
})
