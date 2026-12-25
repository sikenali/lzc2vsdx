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

test('「图标绘制」标签接入 header/sidebar/router/宽布局', async () => {
  const header = await read('./components/AppHeader.vue')
  const nav    = await read('./components/SideNav.vue')
  const router = await read('./router.js')
  const app    = await read('./App.vue')
  assert.match(header, /图标绘制/)
  assert.match(nav,    /图标绘制/)
  assert.match(router, /IconStudioView/)
  assert.match(router, /path:\s*['"]\/icon['"]/)
  assert.match(app,    /'icon'/)          // isWide 含 icon
})

test('ImageView 上传区浅色主题（--bg-card，不再硬编码深色玻璃）', async () => {
  const iv = await read('./views/ImageView.vue')
  assert.match(iv, /\.upload-card\s*\{[\s\S]*background:\s*var\(--bg-card\)/)
  assert.doesNotMatch(iv, /\.upload-card\s*\{[\s\S]{0,200}background:\s*rgba\(15,\s*25,\s*40/)
})

test('ImageView 上传后文件名/大小跟随主题（--ink/--ink-3）', async () => {
  const iv = await read('./views/ImageView.vue')
  assert.match(iv, /\.file-name\s*\{[\s\S]*color:\s*var\(--ink\)/)
  assert.match(iv, /\.file-size\s*\{[\s\S]*color:\s*var\(--ink-3\)/)
  assert.doesNotMatch(iv, /#E8EEF5/)
  assert.doesNotMatch(iv, /rgba\(232,\s*238,\s*245/)
})

test('IconStudioView iframe src 用根绝对路径（/icon/ 下不偏移）', async () => {
  const v = await read('./views/IconStudioView.vue')
  assert.match(v, /['"]\/icon-studio\/index\.html['"]/)        // 前导 / 绝对
  assert.doesNotMatch(v, /['"]icon-studio\/index\.html['"]/)    // 无前导 / 的相对串不存在
})

test('图标绘制：6 分类栏移到顶部居中，iframe 顶栏去掉品牌/模块标签/帮助', async () => {
  const v = await read('./views/IconStudioView.vue')
  const html = await readFile(new URL('../public/icon-studio/index.html', import.meta.url), 'utf8')
  const app = await readFile(new URL('../public/icon-studio/js/app.js', import.meta.url), 'utf8')
  // 分类栏在 iframe 之前（顶部），且居中、下边框
  assert.ok(v.indexOf('studio-cat-bar') < v.indexOf('studio-frame'), '分类栏应在 iframe 上方')
  assert.match(v, /\.studio-cat-bar\s*\{[\s\S]*justify-content:\s*center/)
  assert.match(v, /\.studio-cat-bar\s*\{[\s\S]*border-bottom/)
  assert.doesNotMatch(v, /\.studio-cat-bar\s*\{[\s\S]*border-top/)
  // TuoPu 顶栏不再显示品牌标题与 5 个模块标签，也不显示帮助按钮/弹窗
  assert.doesNotMatch(html, /class="brand"/)
  assert.doesNotMatch(html, /可视化绘图工作台/)
  assert.doesNotMatch(html, /class="module-tabs"/)
  assert.doesNotMatch(html, /id="btnHelp"/)
  assert.doesNotMatch(html, /id="helpModal"/)
  // 新建/保存/导出/导入仍保留
  for (const id of ['btnNew', 'btnSave', 'btnExport', 'btnImport']) {
    assert.match(html, new RegExp(`id="${id}"`), `缺少 ${id}`)
  }
  // app.js 不再绑定已删除的帮助按钮（避免 null.addEventListener）
  assert.doesNotMatch(app, /btnHelp|helpModal/)
})
