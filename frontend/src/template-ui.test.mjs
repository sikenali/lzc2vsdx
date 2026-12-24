import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const tv = await readFile(new URL('./views/TextView.vue', import.meta.url), 'utf8')
const modal = await readFile(new URL('./components/TemplateLibraryModal.vue', import.meta.url), 'utf8')

function hasAll(src, list, label) {
  for (const s of list) assert.ok(src.includes(s), label + ' 缺少 ' + s)
}

test('TextView 接入模板库入口、弹窗与模板应用/新建', () => {
  hasAll(tv, [
    'TemplateLibraryModal',
    '模板库',
    'ri-layout-2-line',
    '@apply="onTemplateApply"',
    '@new="onTemplateNew"',
    'showTemplateLib',
    'TEMPLATES.length',
    'buildTemplate(',
    'blankDoc(',
    'normalizeDoc(',
  ], 'TextView')
})

test('模板库弹窗：应用模板、设为/取消默认、新建（默认或空白）', () => {
  hasAll(modal, [
    'UiModal',
    '应用',
    '设为默认',
    '取消默认模板',
    '新建',
    'byKind(',
    'getDefaultTemplate(',
    'setDefaultTemplate(',
    'emit(\'apply\'',
    'emit(\'new\'',
    'toast(',
  ], 'TemplateModal')
  assert.equal(/\bconfirm\s*\(/.test(modal), false)
  assert.equal(/\bprompt\s*\(/.test(modal), false)
})
