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
  assert.match(canvas, /导出 VSDX/)
})

test('TextView 传 title 给画布；main.js 有扩展名过滤器映射', async () => {
  const tv = await read('./views/TextView.vue')
  const main = await read('../../electron/main.js')
  assert.match(tv, /title/)
  for (const ext of ['vsdx', 'png', 'svg', 'json', 'drawio', 'graphml', 'vdx']) {
    assert.match(main, new RegExp(ext), `缺少过滤器 ${ext}`)
  }
})
