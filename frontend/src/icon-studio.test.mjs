import test from 'node:test'
import assert from 'node:assert'
import { existsSync } from 'node:fs'

// 测试在 src/，public/ 在 frontend/ → root 指向 frontend/
const root = new URL('..', import.meta.url)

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
