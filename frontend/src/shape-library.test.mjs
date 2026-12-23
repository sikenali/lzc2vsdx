import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  SHAPE_CATEGORIES,
  SHAPE_LIBRARY,
  SHAPE_ITEMS,
  SHAPE_COUNT,
  isTopologyShape,
} from './components/shapeLibrary.js'
import { DIAGRAM_ICONS } from './components/diagramIcons.js'

const SIX = ['flowchart', 'sequence', 'composition', 'component', 'architecture', 'swimlane']

test('6 个图表分类均有对应形状，另含 48 款拓扑设备', () => {
  const keys = SHAPE_CATEGORIES.map((c) => c.key)
  for (const k of SIX) assert.ok(keys.includes(k), `缺少分类 ${k}`)
  assert.ok(keys.includes('topology'))
  assert.equal(SHAPE_LIBRARY.topology.length, 48)
  assert.equal(SHAPE_LIBRARY.flowchart.length, 9)
  assert.equal(SHAPE_LIBRARY.sequence.length, 4)
  assert.equal(SHAPE_LIBRARY.architecture.length, 10)
  for (const k of ['composition', 'component', 'swimlane']) {
    assert.ok(SHAPE_LIBRARY[k].length >= 8, `${k} 应按 TuoPu 规则生成图标`)
  }
  assert.equal(SHAPE_COUNT, SHAPE_ITEMS.length)
  assert.equal(SHAPE_COUNT, 95)
})

test('形状分类 key 与 6 类图表图标一一对应', () => {
  const sixKeys = SHAPE_CATEGORIES.map((c) => c.key).filter((k) => k !== 'topology')
  assert.deepEqual(sixKeys.sort(), Object.keys(DIAGRAM_ICONS).sort())
})

test('每个形状均为自包含 SVG，无脚本/外链/事件属性', () => {
  for (const item of SHAPE_ITEMS) {
    assert.ok(item.key && item.name, '缺少 key/name')
    assert.match(item.svg, /^<svg [^>]*viewBox="0 0 \d+ \d+"/, `${item.category}/${item.key} 缺少 viewBox`)
    assert.match(item.svg, /<\/svg>$/, `${item.category}/${item.key} 未闭合`)
    assert.doesNotMatch(item.svg, /<script|<foreignObject|\son\w+=|javascript:/i, `${item.category}/${item.key} 含危险内容`)
    assert.doesNotMatch(item.svg, /https?:\/\/(?!www\.w3\.org\/2000\/svg)/, `${item.category}/${item.key} 含外部资源`)
  }
})

test('SVG 内部引用与渐变 ID 全局唯一且闭合', () => {
  const allIds = new Set()
  for (const item of SHAPE_ITEMS) {
    const ids = [...item.svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
    for (const id of ids) {
      assert.ok(!allIds.has(id), `重复 id: ${id} (${item.category}/${item.key})`)
      allIds.add(id)
    }
    const refs = [...item.svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1])
    for (const ref of refs) {
      assert.ok(ids.includes(ref), `${item.category}/${item.key} 引用了未定义的 #${ref}`)
    }
  }
})

test('同一分类内 key 唯一；TuoPu 复用与新增来源标记正确', () => {
  for (const cat of SHAPE_CATEGORIES) {
    const keys = SHAPE_LIBRARY[cat.key].map((it) => it.key)
    assert.equal(new Set(keys).size, keys.length, `${cat.key} 存在重复 key`)
  }
  for (const k of ['flowchart', 'sequence', 'architecture', 'topology']) {
    assert.ok(SHAPE_LIBRARY[k].every((it) => it.source === 'tuopu'), `${k} 应来自 TuoPu`)
  }
  for (const k of ['composition', 'component', 'swimlane']) {
    assert.ok(SHAPE_LIBRARY[k].every((it) => it.source === 'generated'), `${k} 应为按规则新增`)
  }
})

test('拓扑 48 设备保持 TuoPu 分类分组', () => {
  const groups = new Set(SHAPE_LIBRARY.topology.map((it) => it.group))
  assert.deepEqual([...groups].sort(), ['云端与广域', '终端与办公', '机房与存储', '网络设备'].sort())
  assert.ok(SHAPE_LIBRARY.topology.every((it) => it.svg.includes('<linearGradient')))
})

test('图标库 UI 已接入文本页，且不接后端/不参与 VSDX 导出', async () => {
  const modal = await readFile(new URL('./components/ShapeLibraryModal.vue', import.meta.url), 'utf8')
  const card = await readFile(new URL('./components/ShapeCard.vue', import.meta.url), 'utf8')
  const tv = await readFile(new URL('./views/TextView.vue', import.meta.url), 'utf8')
  assert.match(modal, /SHAPE_CATEGORIES/)
  assert.match(modal, /复制 SVG/)
  assert.match(modal, /不参与 VSDX 导出/)
  assert.match(modal, /navigator\.clipboard/)
  assert.doesNotMatch(modal, /fetch\(|\/api\//)
  // 对齐 1.md §4.8：卡片使用 IntersectionObserver 懒绘制
  assert.match(card, /IntersectionObserver/)
  assert.match(card, /rootMargin/)
  assert.match(tv, /ShapeLibraryModal/)
  assert.match(tv, /shape-library-entry/)
})

test('isTopologyShape 拓扑设备 key 命中，非拓扑不命中', () => {
  // 计划示例写 camera_bullet，图标库中实际拓扑设备 key 为 camera_dome/camera
  assert.equal(isTopologyShape('camera_dome'), true)   // 拓扑设备 key
  assert.equal(isTopologyShape('start'), false)         // 流程图节点
  assert.equal(isTopologyShape(undefined), false)
})
