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

test('TextView 接线与文案', () => {
  hasAll(tv, [
    'DiagramLibraryModal',
    '我的图纸',
    'ri-folder-2-line',
    ':stored-doc="storedDoc"',
    '@update:doc="onDocUpdate"',
    'loadAutosave(',
    'saveAutosave(',
    'onBeforeUnmount',
    'flushAutosave',
    'opts.silent',
    '已恢复上次编辑的图纸',
    'function applyStoredDoc',
  ], 'TextView')
  assert.match(tv, /setTimeout\([\s\S]{0,300}500/)
})

test('TextView 恢复顺序与生成首行清理', () => {
  assert.match(tv, /function applyStoredDoc[\s\S]{0,500}preview\.value = null[\s\S]{0,500}storedDoc\.value =/)
  assert.ok(tv.includes('diagramData.value = null'))
  assert.ok(tv.includes('jobId.value = null'))
  assert.ok(tv.includes('downloadable.value = false'))
  assert.match(tv, /function onGenerated\([^)]*\)\s*\{\s*storedDoc\.value = null/)
  assert.match(tv, /onMounted[\s\S]{0,400}loadAutosave\(\)/)
  assert.match(tv, /onMounted[\s\S]{0,800}applyStoredDoc\(/)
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

test('导入文档元数据同步：非 storedDoc 载入时更新标题与类型', () => {
  assert.match(tv, /const TYPE_KEYS = types\.map/)
  assert.match(tv, /function onDocUpdate\([^)]*\)[\s\S]{0,1200}payload\.imported/)
  assert.match(tv, /storedDoc\.value && storedDoc\.value\.doc === payload\.doc/)
  assert.match(tv, /TYPE_KEYS\.includes\(/)
  assert.match(tv, /generatedTitle\.value = payload\.doc\.name/)
})

test('图纸库改名用组件 ref 定位输入框（非全局 querySelector）', () => {
  assert.equal(/document\.querySelector\([^)]*lib-rename-input/.test(modal), false)
  assert.ok(modal.includes('setRenameInput'))
  assert.ok(modal.includes('renameInputEl'))
})
