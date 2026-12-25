import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const tv = await readFile(new URL('./views/TextView.vue', import.meta.url), 'utf8')
const modal = await readFile(new URL('./components/TemplateLibraryModal.vue', import.meta.url), 'utf8')

function hasAll(src, list, label) {
  for (const s of list) assert.ok(src.includes(s), label + ' 缺少 ' + s)
}

test('TextView 只保留 6 分类与 AI 对话框；模板库组件保留但不显示入口', async () => {
  const { existsSync } = await import('node:fs')
  const root = new URL('..', import.meta.url)
  assert.doesNotMatch(tv, /TemplateLibraryModal|ShapeLibraryModal|DiagramLibraryModal/)
  assert.doesNotMatch(tv, /形状图标库|我的图纸|模板库/)
  assert.doesNotMatch(tv, /DiagramCanvas|middle-column/)
  assert.match(tv, /TypeCard/)
  assert.match(tv, /AIChatPanel/)
  // 底层模板能力仍保留在 utils/组件中，可供 AI 生成调用
  for (const f of [
    'src/utils/templates.js',
    'src/components/TemplateLibraryModal.vue',
    'src/components/ShapeLibraryModal.vue',
    'src/components/DiagramLibraryModal.vue',
    'src/utils/diagramStore.js',
  ]) {
    assert.ok(existsSync(new URL(f, root)), `底层组件/工具缺失: ${f}`)
  }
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
