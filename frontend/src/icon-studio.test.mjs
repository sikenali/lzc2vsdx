import test from 'node:test'
import assert from 'node:assert'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'

// 测试在 src/，public/ 在 frontend/ → root 指向 frontend/
const root = new URL('..', import.meta.url)
const read = (p) => readFile(new URL(p, import.meta.url), 'utf8')

test('icon-studio 源码复制进 public/（Vite 会原样进 dist）', () => {
  for (const f of [
    'public/icon-studio/index.html',
    'public/icon-studio/css/style.css',
    'public/icon-studio/js/app.js',
    'public/icon-studio/js/meta.js',
    'public/icon-studio/js/shapes.js',
    'public/icon-studio/js/templates.js',
    'public/icon-studio/js/exporters.js',
    'public/icon-studio/js/importers.js',
  ]) {
    assert.ok(existsSync(new URL(f, root)), `缺 ${f}`)
  }
  // QA 页不进产物
  assert.ok(!existsSync(new URL('public/icon-studio/_qa', root)), '不应复制 _qa/')
})

test('IconStudioView：iframe + 6 分类栏 + 泳道→flow-swimlane/时序架构无模板', async () => {
  const v = await read('./views/IconStudioView.vue')
  assert.match(v, /<iframe/)                       // F1 有 iframe
  assert.match(v, /icon-studio\/index\.html/)      // F1 src
  assert.match(v, /postMessage/)                   // 联动
  assert.match(v, /c2vsdx:switch/)                 // 消息类型
  for (const c of ['流程图','时序图','组成图','关系图','架构图','泳道图'])
    assert.match(v, new RegExp(c), `缺分类「${c}」`)
  assert.match(v, /flow-swimlane/)                 // F2 泳道→flow-swimlane
  assert.match(v, /flow-simple/)                   // 流程图
  assert.match(v, /'star'/)                        // 组成图→topology star
  assert.match(v, /'mesh'/)                        // 关系图→topology mesh
})

test('TuoPu app.js 响应 c2vsdx:switch（先切模块，再按需套模板）', async () => {
  const app = await readFile(new URL('../public/icon-studio/js/app.js', import.meta.url), 'utf8')
  assert.match(app, /c2vsdx:switch/)
  assert.match(app, /switchModule\(/)
  assert.match(app, /applyTemplate\(/)
  assert.match(app, /\.template\b/)   // F3/F2：仅 message 带 template 才 applyTemplate
})
