import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const tv = await readFile(new URL('./views/TextView.vue', import.meta.url), 'utf8')
let modal = ''
try {
  modal = await readFile(new URL('./components/DiagramLibraryModal.vue', import.meta.url), 'utf8')
} catch {
  modal = ''
}

function hasAll(src, list, label) {
  for (const s of list) assert.ok(src.includes(s), label + ' 缺少 ' + s)
}

test('TextView 只保留分类与 AI 对话框，不再挂图纸库/画布', () => {
  assert.doesNotMatch(tv, /DiagramLibraryModal/)
  assert.doesNotMatch(tv, /DiagramCanvas/)
  assert.doesNotMatch(tv, /我的图纸|ri-folder-2-line/)
  assert.doesNotMatch(tv, /storedDoc|diagramData|loadAutosave|saveAutosave/)
  assert.match(tv, /<TypeCard/)
  assert.match(tv, /<AIChatPanel/)
  assert.match(tv, /class="left-column"/)
  assert.match(tv, /class="right-column"/)
})

test('TextView 生成后跳转结果页，保留上次分类选择', () => {
  assert.match(tv, /import\s*\{[^}]*useRouter[^}]*\}\s*from\s*['"]vue-router['"]/)
  assert.match(tv, /router\.push\(`\/result\/\$\{payload\.jobId\}`\)/)
  assert.match(tv, /function onGenerated\([^)]*\)/)
  assert.match(tv, /loadLastInput\(\)/)
  assert.match(tv, /selected\.value\s*=\s*last\.diagram_type/)
})

test('图纸库弹窗结构、动作与无原生 confirm/prompt', () => {
  assert.ok(modal, 'modal 文件不存在')
  hasAll(modal, [
    'UiModal',
    '保存当前画布',
    '打开',
    '重命名',
    '删除',
    'listDocs(',
    'saveDoc(',
    'deleteDoc(',
    'renameDoc(',
    'moduleLabel(',
    'normalizeDoc(',
    'toast(',
    '@click="openItem(it)"',
  ], 'Modal')
  assert.match(modal, /function openItem[\s\S]{0,120}emit\('open'[\s\S]{0,80}emit\('update:modelValue'[\s\S]{0,40}false/)
  assert.equal(/\bconfirm\s*\(/.test(modal), false)
  assert.equal(/\bprompt\s*\(/.test(modal), false)
})

test('图纸库弹窗保留：可载入文档并回调 open/update:modelValue', () => {
  assert.ok(modal.includes('function openItem'))
  assert.ok(modal.includes('normalizeDoc('))
  assert.ok(modal.includes('listDocs('))
  assert.ok(modal.includes('@click="openItem(it)"'))
})

test('图纸库改名用组件 ref 定位输入框（非全局 querySelector）', () => {
  assert.equal(/document\.querySelector\([^)]*lib-rename-input/.test(modal), false)
  assert.ok(modal.includes('setRenameInput'))
  assert.ok(modal.includes('renameInputEl'))
})
