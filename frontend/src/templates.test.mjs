import test from 'node:test'
import assert from 'node:assert/strict'
import { TEMPLATES, byKey, byKind, byModule, buildTemplate } from './utils/templates.js'

test('模板数量与分组：拓扑 6 + 流程 6，不含思维导图', () => {
  assert.equal(TEMPLATES.length, 12)
  for (const k of ['star', 'bus', 'ring', 'tree', 'mesh', 'hybrid', 'flow-simple', 'flow-approval', 'flow-loop', 'flow-swimlane', 'flow-exception', 'flow-parallel']) {
    assert.ok(byKey(k), '缺少模板 ' + k)
  }
  assert.equal(byKind('topology').length, 6)
  assert.equal(byKind('flow').length, 6)
  assert.equal(byModule('flowchart').length, 12)
  assert.equal(byModule('mind').length, 0)
  assert.ok(!TEMPLATES.some((t) => t.key.startsWith('mind-')))
})

test('每个模板生成有效节点/连线/区域且 id 唯一', () => {
  for (const t of TEMPLATES) {
    const out = buildTemplate(t.key)
    assert.ok(out && out.nodes.length > 0, t.key + ' 无节点')
    assert.ok(out.edges.length > 0, t.key + ' 无连线')
    const ids = out.nodes.map((n) => n.id)
    assert.equal(new Set(ids).size, ids.length, t.key + ' 节点 id 重复')
    for (const n of out.nodes) {
      assert.ok(n.x != null && n.y != null && n.w > 0 && n.h > 0, t.key + ' 节点几何缺失')
      assert.ok(typeof n.label === 'string')
    }
    for (const e of out.edges) {
      assert.ok(ids.includes(e.from) && ids.includes(e.to), t.key + '  悬空边')
    }
  }
})

test('模板语义抽查：星型线缆、审批分支色、顺序流程形状', () => {
  const star = buildTemplate('star')
  assert.ok(star.zones.length >= 1, '星型应有区域框')
  assert.ok(star.edges.some((e) => e.cableType === 'fiber' || e.cableType === 'optical'), '星型应有光纤/光缆')
  const approval = buildTemplate('flow-approval')
  assert.ok(approval.edges.some((e) => e.label === '是' && e.color === '#16A34A'))
  assert.ok(approval.edges.some((e) => e.label === '否' && e.color === '#DC2626'))
  const simple = buildTemplate('flow-simple')
  assert.ok(simple.nodes.some((n) => n.type === 'start'))
  assert.ok(simple.nodes.some((n) => n.type === 'process'))
})

test('buildTemplate 两次生成 id 互不重复（默认 uid 递增）', () => {
  const a = buildTemplate('star')
  const b = buildTemplate('star')
  const ids = [...a.nodes.map((n) => n.id), ...b.nodes.map((n) => n.id)]
  assert.equal(new Set(ids).size, ids.length)
})
