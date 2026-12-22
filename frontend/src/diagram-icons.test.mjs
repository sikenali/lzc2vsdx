import test from 'node:test'
import assert from 'node:assert/strict'
import { DIAGRAM_ICONS } from './components/diagramIcons.js'

test('6 类图表均有图标', () => {
  assert.deepEqual(Object.keys(DIAGRAM_ICONS).sort(), [
    'architecture',
    'component',
    'composition',
    'flowchart',
    'sequence',
    'swimlane',
  ])
})

test('图标均为 24x24 currentColor SVG', () => {
  for (const k of Object.keys(DIAGRAM_ICONS)) {
    assert.match(DIAGRAM_ICONS[k], /viewBox="0 0 24 24"/, `${k} viewBox`)
    assert.match(DIAGRAM_ICONS[k], /currentColor/, `${k} currentColor`)
    assert.match(DIAGRAM_ICONS[k], /<svg|<path|<rect|<circle|<line/, `${k} 图形元素`)
  }
})
