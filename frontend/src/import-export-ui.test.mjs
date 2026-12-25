import test from 'node:test'
import assert from 'node:assert'
import { readFile } from 'node:fs/promises'

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8')

test('DiagramCanvas 接入导入/导出且保留 VSDX', async () => {
  const canvas = await read('./components/DiagramCanvas.vue')
  assert.match(canvas, /导入/)
  assert.match(canvas, /导出 ▾|exportMenu|导出菜单/)
  assert.match(canvas, /input[^>]*type="file"/)
  assert.match(canvas, /from ['"]\.\.\/utils\/docModel\.js['"]/)
  assert.match(canvas, /from ['"]\.\.\/utils\/exporters\.js['"]/)
  assert.match(canvas, /from ['"]\.\.\/utils\/importers\.js['"]/)
  assert.match(canvas, /activeModule/)
  assert.match(canvas, /importedDoc/)
  assert.match(canvas, /导出 Visio 文件/)
})

test('文本页不再挂画布（画布组件保留导入导出）；main.js 有扩展名过滤器映射', async () => {
  const tv = await read('./views/TextView.vue')
  const canvas = await read('./components/DiagramCanvas.vue')
  const main = await read('../../electron/main.js')
  assert.doesNotMatch(tv, /DiagramCanvas|middle-column/)
  assert.match(canvas, /导入/)
  assert.match(canvas, /导出 Visio 文件/)
  for (const ext of ['vsdx', 'png', 'svg', 'json', 'drawio', 'graphml', 'vdx']) {
    assert.match(main, new RegExp(ext), `缺少过滤器 ${ext}`)
  }
})

test('画布接入路由/会话/徽章/右键菜单/快捷键', async () => {
  const c = await read('./components/DiagramCanvas.vue')
  // 路由引擎接入
  assert.match(c, /routeAllEdges/)
  assert.match(c, /isTopologyShape/)
  assert.match(c, /diagramRouting/)
  // 会话控制器
  assert.match(c, /canvasSession/)
  assert.match(c, /pushUndo/)
  assert.match(c, /\.undo\(\)/)
  assert.match(c, /\.redo\(\)/)
  // 徽章
  assert.match(c, /diagramMeta/)
  assert.match(c, /scope\(/);
  assert.match(c, /domain\(/)
  // path 优先渲染
  assert.match(c, /:d="edge\.d"/)
  assert.match(c, /<path[^>]*edge-hit/)
  // 右键菜单：绑定在节点命中区上（空白不弹）
  assert.match(c, /contextmenu|onContextMenu/)
  assert.match(c, /closest\(['"]\.node['"]\)/)
  assert.match(c, /重命名/)
  assert.match(c, /复制/)
  assert.match(c, /粘贴/)
  assert.match(c, /重复|duplicate/)
  // 快捷键
  assert.match(c, /'z'|'y'|'c'|'v'|'d'/)
  // 吸附
  assert.match(c, /snapValue|setSnap|吸附/)
  // 交叉避让
  assert.match(c, /avoidOn|交叉避让/)
})

// 评审修复：bounds 覆盖 zones/边/生命线；时序生命线随拖拽重算；样式字段绑定；稳定边 id。
test('画布修复接线：bounds、生命线重算、样式绑定、稳定边 id、图标底色', async () => {
  const c = await read('./components/DiagramCanvas.vue')
  // bounds 纳入 zones / 边 points / lifelines
  assert.match(c, /for \(const z of m\.zones \|\| \[\]\) \{ add\(z\.x, z\.y\)/)
  assert.match(c, /for \(const e of m\.edges \|\| \[\]\) \{[\s\S]*?for \(const p of e\.points/)
  assert.match(c, /for \(const l of m\.lifelines \|\| \[\]\) \{ add\(l\.x, l\.y1\)/)
  // 时序生命线随参与者横移/延伸
  assert.match(c, /model\.value\.lifelines = model\.value\.lifelines\.map\(\(l\) => \{[\s\S]*?byId\[l\.id\]/)
  // 样式字段：描边宽度与字号由 doc 驱动
  assert.match(c, /function strokeW\(node\)/)
  assert.match(c, /function labelFont\(node\)/)
  assert.match(c, /:stroke-width="strokeW\(node\)"/)
  assert.match(c, /labelFont\(node\)/)
  assert.match(c, /:opacity="edge\.opacity != null \? edge\.opacity \/ 100 : 1"/)
  assert.match(c, /:marker-end="edgeMarker\(edge, 'end'\)"/)
  assert.match(c, /:marker-start="edgeMarker\(edge, 'start'\)"/)
  // 图标节点带底色/描边
  assert.match(c, /node\.iconKey[\s\S]*?stroke-width="strokeW\(node\)"/)
  // syncDocFromModel 稳定边 id 写回
  assert.match(c, /if \(!e\.id\) e\.id = base\.id \|\|/)
})
