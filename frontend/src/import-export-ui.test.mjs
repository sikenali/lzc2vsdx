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
