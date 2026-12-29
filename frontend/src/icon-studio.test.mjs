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

test('IconStudioFrame：常驻 iframe + 分类联动（分类栏并入 AppHeader，状态经共享 store）', async () => {
  const f = await read('./components/IconStudioFrame.vue')
  const app = await read('./App.vue')
  const store = await read('./stores/iconStudio.js')
  assert.match(f, /<iframe/)                       // F1 有 iframe
  assert.match(f, /icon-studio\/index\.html/)      // F1 src
  assert.match(f, /postMessage/)                   // 联动
  assert.match(f, /c2vsdx:switch/)                 // 消息类型
  assert.match(f, /state\.active/)                 // 监听共享分类状态
  assert.match(f, /v-show/)                        // 常驻：v-show 切换（不卸载 iframe）
  assert.match(app, /IconStudioFrame/)             // 提升到 App.vue 常驻渲染
  // 6 分类 + 模块/模板映射在共享 store（分类栏渲染在 AppHeader）
  for (const c of ['流程图','时序图','组成图','关系图','架构图','泳道图'])
    assert.match(store, new RegExp(c), `缺分类「${c}」`)
  assert.match(store, /flow-swimlane/)             // F2 泳道→flow-swimlane
  assert.match(store, /flow-simple/)               // 流程图
  assert.match(store, /'star'/)                    // 组成图→topology star
  assert.match(store, /'mesh'/)                    // 关系图→topology mesh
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
  assert.match(header, /图标绘制/)   // 主工具导航回顶栏（图标+文字）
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

test('IconStudioFrame iframe src 用根绝对路径（/icon/ 下不偏移）', async () => {
  const f = await read('./components/IconStudioFrame.vue')
  assert.match(f, /['"]\/icon-studio\/index\.html['"]/)        // 前导 / 绝对
  assert.doesNotMatch(f, /['"]icon-studio\/index\.html['"]/)    // 无前导 / 的相对串不存在
})

test('IconStudioView 不再持有 iframe（提升到 IconStudioFrame 常驻）', async () => {
  const v = await read('./views/IconStudioView.vue')
  assert.doesNotMatch(v, /<iframe/)                 // 视图不再渲染 iframe
  assert.doesNotMatch(v, /icon-studio\/index\.html/) // src 已移出
})

test('图标绘制：主工具导航回顶栏 + 分类栏居中并入 AppHeader，TuoPu 4 文件按钮移回顶部工具栏', async () => {
  const v = await read('./views/IconStudioView.vue')
  const header = await read('./components/AppHeader.vue')
  const footer = await read('./components/AppFooter.vue')
  const html = await readFile(new URL('../public/icon-studio/index.html', import.meta.url), 'utf8')
  const app = await readFile(new URL('../public/icon-studio/js/app.js', import.meta.url), 'utf8')
  // 分类栏已从视图移到全局 AppHeader（与 header 同一行），视图中不再有分类栏
  assert.doesNotMatch(v, /studio-cat-bar/, '分类栏应移出 IconStudioView')
  // 主工具导航（图标+文字）回顶栏；图标绘制页隐藏主导航（v-if="!isIcon"）
  assert.match(header, /nav-center/)
  assert.match(header, /nav-item/)
  assert.match(header, /nav-label/)
  assert.match(header, /v-if="!isIcon"/)            // 图标绘制页不显示主导航
  assert.match(header, /icon.*图标绘制.*shape-2-line|图标绘制/)
  // 分类栏在 header 中，居中；仅图标绘制页显示；图标下方显示文字
  assert.match(header, /studio-cat-bar/)
  assert.match(header, /\.studio-cat-bar\s*\{[\s\S]*justify-content:\s*center/)
  assert.match(header, /cat-label/)                 // 分类图标下方文字
  assert.match(header, /route\.name === 'icon'/)    // 仅图标绘制页显示
  assert.match(header, /useIconStudio/)             // 经共享 store 联动
  // 图标绘制页 header 副标题改为「手动生成 Visio 图」
  const router = await read('./router.js')
  assert.match(router, /icon.*手动生成 Visio 图/)
  // 底部中间不再显示主工具导航（footer 移除 footer-nav）
  assert.doesNotMatch(footer, /footer-nav/)
  assert.doesNotMatch(footer, /图标绘制/)
  // TuoPu 顶栏已移除（4 文件按钮回到顶部 toolbar 左侧 tool-group-file），也不显示品牌标题/模块标签/帮助
  assert.doesNotMatch(html, /class="app-header"/)
  assert.doesNotMatch(html, /header-actions/)
  assert.doesNotMatch(html, /class="brand"/)
  assert.doesNotMatch(html, /可视化绘图工作台/)
  assert.doesNotMatch(html, /class="module-tabs"/)
  assert.doesNotMatch(html, /id="btnHelp"/)
  assert.doesNotMatch(html, /id="helpModal"/)
  // 4 个文件操作按钮（新建/保存/导出/导入）在顶部 toolbar 左侧（tool-group-file）
  assert.match(html, /class="toolbar"/)
  assert.match(html, /tool-group-file/)
  for (const id of ['btnNew', 'btnSave', 'btnExport', 'btnImport']) {
    assert.match(html, new RegExp(`id="${id}"`), `缺少 ${id}`)
  }
  // 底部中间操作栏已移除（按钮回顶栏后不再需要）
  assert.doesNotMatch(html, /app-bottom-bar/)
  assert.doesNotMatch(html, /bottom-actions/)
  // app.js 不再绑定已删除的帮助按钮（避免 null.addEventListener）
  assert.doesNotMatch(app, /btnHelp|helpModal/)
})
