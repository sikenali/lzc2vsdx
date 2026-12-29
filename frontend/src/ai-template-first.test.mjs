import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  AI_TEMPLATES,
  matchTemplate,
  buildSchema,
  relabel,
  statsFromSchema,
  applyTemplateFirst,
} from './utils/aiTemplateFirst.js'

// ── 与后端 c2vsdx/<type>/models.py validate() 对齐的骨架合法性检查 ──
function assertValid(type, data) {
  assert.ok(data && typeof data === 'object', type + ' 骨架为空')
  if (type === 'flowchart') {
    const ids = data.nodes.map((n) => n.id)
    assert.equal(new Set(ids).size, ids.length, 'flowchart 节点 id 重复')
    const shapes = new Set(['rectangle', 'diamond', 'rounded', 'stadium'])
    for (const n of data.nodes) assert.ok(shapes.has(n.shape), 'flowchart 非法 shape ' + n.shape)
    for (const e of data.edges) assert.ok(ids.includes(e.source) && ids.includes(e.target), 'flowchart 悬空边')
  } else if (type === 'sequence') {
    const pids = data.participants.map((p) => p.id)
    assert.equal(new Set(pids).size, pids.length, 'sequence 参与者 id 重复')
    const types = new Set(['sync', 'async', 'return', 'self'])
    for (const m of data.messages) {
      assert.ok(types.has(m.msg_type), 'sequence 非法 msg_type')
      assert.ok(pids.includes(m.from_id) && pids.includes(m.to_id), 'sequence 消息端点不存在')
    }
  } else if (type === 'composition') {
    const ids = data.nodes.map((n) => n.id)
    assert.equal(new Set(ids).size, ids.length, 'composition 节点 id 重复')
    const roots = data.nodes.filter((n) => n.parent_id == null)
    assert.equal(roots.length, 1, 'composition 根节点数 != 1')
    for (const n of data.nodes) {
      if (n.parent_id != null) assert.ok(ids.includes(n.parent_id), 'composition parent 不存在')
    }
  } else if (type === 'component') {
    const cids = data.components.map((c) => c.id)
    assert.ok(cids.length >= 2, 'component 组件数 < 2')
    assert.equal(new Set(cids).size, cids.length, 'component 组件 id 重复')
    const ifaces = new Set(['provided', 'required'])
    for (const i of data.interfaces) {
      assert.ok(ifaces.has(i.iface_type), 'component 非法 iface_type')
      assert.ok(cids.includes(i.component_id), 'component 接口组件不存在')
    }
    for (const d of data.dependencies) assert.ok(cids.includes(d.from_id) && cids.includes(d.to_id), 'component 依赖组件不存在')
  } else if (type === 'architecture') {
    const lids = data.layers.map((l) => l.id)
    assert.ok(lids.length >= 2, 'architecture 层数 < 2')
    assert.equal(new Set(lids).size, lids.length, 'architecture 层 id 重复')
    const cids = data.components.map((c) => c.id)
    assert.equal(new Set(cids).size, cids.length, 'architecture 组件 id 重复')
    for (const c of data.components) assert.ok(lids.includes(c.layer_id), 'architecture 组件层不存在')
    for (const cn of data.connections) assert.ok(cids.includes(cn.from_id) && cids.includes(cn.to_id), 'architecture 连接组件不存在')
  } else if (type === 'swimlane') {
    const lids = data.lanes.map((l) => l.id)
    assert.ok(lids.length >= 2, 'swimlane 泳道数 < 2')
    assert.equal(new Set(lids).size, lids.length, 'swimlane 泳道 id 重复')
    const nids = data.nodes.map((n) => n.id)
    assert.equal(new Set(nids).size, nids.length, 'swimlane 节点 id 重复')
    const shapes = new Set(['rectangle', 'diamond', 'rounded', 'stadium'])
    for (const n of data.nodes) {
      assert.ok(shapes.has(n.shape), 'swimlane 非法 shape')
      assert.ok(lids.includes(n.lane_id), 'swimlane 节点泳道不存在')
    }
    for (const e of data.edges) assert.ok(nids.includes(e.source) && nids.includes(e.target), 'swimlane 悬空边')
  } else {
    assert.fail('未知类型 ' + type)
  }
}

const ALL_KEYS = Object.values(AI_TEMPLATES).flat().map((t) => t.key)

test('AI_TEMPLATES 覆盖 6 类且每模板有 key/name/keywords/buildSchema', () => {
  for (const type of ['flowchart', 'sequence', 'composition', 'component', 'architecture', 'swimlane']) {
    assert.ok(Array.isArray(AI_TEMPLATES[type]) && AI_TEMPLATES[type].length > 0, type + ' 无模板')
    for (const t of AI_TEMPLATES[type]) {
      assert.ok(t.key && t.name, type + ' 模板缺 key/name')
      assert.ok(Array.isArray(t.keywords) && t.keywords.length > 0, t.key + ' 缺 keywords')
      assert.equal(typeof t.buildSchema, 'function', t.key + ' 缺 buildSchema')
    }
  }
  assert.equal(AI_TEMPLATES.flowchart.length, 5, 'flowchart 应为 5 个桥接模板')
  assert.equal(AI_TEMPLATES.sequence.length, 2)
  assert.equal(AI_TEMPLATES.composition.length, 2)
  assert.equal(AI_TEMPLATES.component.length, 2)
  assert.equal(AI_TEMPLATES.architecture.length, 2)
  assert.equal(AI_TEMPLATES.swimlane.length, 2)
  assert.equal(new Set(ALL_KEYS).size, ALL_KEYS.length, '模板 key 全局唯一')
})

test('matchTemplate：命中、未命中、大小写不敏感', () => {
  assert.equal(matchTemplate('flowchart', '用户登录流程：输入手机号和验证码').key, 'flow-approval')
  assert.equal(matchTemplate('sequence', '支付时序：用户下单后支付服务调用网关').key, 'seq-pay')
  assert.equal(matchTemplate('swimlane', '请假审批流程：员工提交主管审批').key, 'swim-approval')
  assert.equal(matchTemplate('architecture', '微服务架构包含网关、注册中心').key, 'arch-micro')
  assert.equal(matchTemplate('flowchart', '完全无关的描述内容'), null)
  assert.equal(matchTemplate('sequence', '登录并支付').key, 'seq-login')
})

test('matchTemplate：平局取关键词总长更长（更具体）', () => {
  assert.equal(matchTemplate('sequence', '支付登录').key, 'seq-login')
})

test('buildSchema：每类型骨架通过 validate 规则', () => {
  for (const type of Object.keys(AI_TEMPLATES)) {
    for (const t of AI_TEMPLATES[type]) {
      const data = buildSchema(type, t.key)
      assertValid(type, data)
    }
  }
})

test('buildSchema：两次生成 id 互不重复', () => {
  for (const type of Object.keys(AI_TEMPLATES)) {
    for (const t of AI_TEMPLATES[type]) {
      const a = buildSchema(type, t.key)
      const b = buildSchema(type, t.key)
      const idsA = flattenIds(type, a)
      const idsB = flattenIds(type, b)
      const all = [...idsA, ...idsB]
      assert.equal(new Set(all).size, all.length, t.key + ' 两次生成 id 重复')
    }
  }
})

function flattenIds(type, data) {
  if (type === 'flowchart') return data.nodes.map((n) => n.id)
  if (type === 'sequence') return data.participants.map((p) => p.id)
  if (type === 'composition' || type === 'swimlane') return data.nodes.map((n) => n.id)
  if (type === 'component') return data.components.map((c) => c.id)
  if (type === 'architecture') return data.layers.map((l) => l.id).concat(data.components.map((c) => c.id))
  return []
}

test('buildSchema(flowchart)：桥接 doc 模板保留分支标签与形状', () => {
  const approval = buildSchema('flowchart', 'flow-approval')
  assert.ok(approval.edges.some((e) => e.label === '是'), 'flow-approval 缺 是 分支')
  assert.ok(approval.edges.some((e) => e.label === '否'), 'flow-approval 缺 否 分支')
  assert.ok(approval.nodes.some((n) => n.shape === 'diamond'), '缺判断菱形')
  assert.ok(approval.nodes.some((n) => n.shape === 'stadium'), '缺开始/结束胶囊')
})

test('relabel：按序回填非空标签，连线标签保留骨架默认', () => {
  const skeleton = buildSchema('flowchart', 'flow-simple')
  const parsed = {
    data: {
      nodes: [{ label: '提交申请' }, { label: '' }, { label: '归档' }],
      edges: [{ label: '' }],
    },
  }
  const out = relabel('flowchart', skeleton, parsed.data)
  assert.equal(out.nodes[0].label, '提交申请')
  assert.equal(out.nodes[1].label, skeleton.nodes[1].label, '空标签应保留骨架默认')
  assert.equal(out.nodes[2].label, '归档')
  // 拓扑/形状不变
  assert.deepEqual(out.nodes.map((n) => n.shape), skeleton.nodes.map((n) => n.shape))
  assert.equal(out.edges.length, skeleton.edges.length)
})

test('relabel：parsed 为 null 时骨架原样返回', () => {
  const skeleton = buildSchema('sequence', 'seq-login')
  const out = relabel('sequence', skeleton, null)
  assert.deepEqual(out, skeleton)
})

test('relabel：sequence 参与者与消息标签按序回填', () => {
  const skeleton = buildSchema('sequence', 'seq-pay')
  const parsed = {
    data: {
      participants: [{ label: '用户' }, { label: '订单服务' }, { label: '支付服务' }, { label: '网关' }],
      messages: [{ label: '发起支付' }, { label: '支付回调' }],
    },
  }
  const out = relabel('sequence', skeleton, parsed.data)
  assert.equal(out.participants[0].label, '用户')
  assert.equal(out.participants[3].label, '网关')
  assert.equal(out.messages[0].label, '发起支付')
  assert.equal(out.messages[1].label, '支付回调')
  assert.equal(out.messages.length, skeleton.messages.length)
})

test('statsFromSchema：与后端 count_stats 语义一致', () => {
  const fc = statsFromSchema('flowchart', { nodes: [{ label: 'a' }, { label: 'b' }], edges: [{ label: '' }] })
  assert.deepEqual(fc, { nodes: 2, edges: 1, labels: 2 })
  const seq = statsFromSchema('sequence', { participants: [{}, {}], messages: [{ label: 'm' }, {}] })
  assert.deepEqual(seq, { nodes: 2, edges: 2, labels: 1 })
  const comp = statsFromSchema('composition', { nodes: [{ label: 'r' }, { label: 'a', parent_id: 'r' }, { label: '', parent_id: 'r' }] })
  assert.deepEqual(comp, { nodes: 3, edges: 2, labels: 2 })
  const cm = statsFromSchema('component', { components: [{ label: 'a' }, { label: 'b' }], interfaces: [{ label: 'i' }], dependencies: [{}, {}] })
  assert.deepEqual(cm, { nodes: 2, edges: 2, labels: 3 })
  const arch = statsFromSchema('architecture', { layers: [{}, {}], components: [{ label: 'c' }, {}], connections: [{}] })
  assert.deepEqual(arch, { nodes: 4, edges: 1, labels: 1 })
  const sw = statsFromSchema('swimlane', { lanes: [{}, {}], nodes: [{ label: 'n' }, {}], edges: [{ label: '' }] })
  assert.deepEqual(sw, { nodes: 2, edges: 1, labels: 1 })
})

test('applyTemplateFirst：命中路径返回回填数据 + applied 名称', () => {
  const parsed = {
    title: '登录流程',
    data: { nodes: [{ label: '输入账号' }, { label: '' }, { label: '完成' }], edges: [] },
    stats: { nodes: 3, edges: 0, labels: 2 },
  }
  const res = applyTemplateFirst('flowchart', '用户登录流程：输入验证码', parsed)
  assert.equal(res.applied, '审批流程')
  assert.equal(res.title, '登录流程')
  assert.notEqual(res.data, parsed.data, '命中时返回新数据对象')
  assert.equal(res.data.nodes[0].label, '输入账号')
  assert.equal(res.data.nodes[2].label, '完成')
  assert.ok(res.stats && typeof res.stats.nodes === 'number')
})

test('applyTemplateFirst：未命中路径原样透传 parsed', () => {
  const parsed = { title: 'T', data: { nodes: [{ label: 'x' }], edges: [] }, stats: { nodes: 1, edges: 0, labels: 1 } }
  const res = applyTemplateFirst('flowchart', '完全无关的描述', parsed)
  assert.equal(res.applied, null)
  assert.equal(res.data, parsed.data)
  assert.equal(res.stats, parsed.stats)
  assert.equal(res.title, 'T')
})

test('AIChatPanel：send() 接入模板优先，命中回填数据/统计并注明模板', async () => {
  const src = await readFile(new URL('./components/AIChatPanel.vue', import.meta.url), 'utf8')
  // 导入并调用 applyTemplateFirst(type, text, parsed)
  assert.match(src, /applyTemplateFirst/)
  assert.match(src, /applyTemplateFirst\(\s*type,\s*text,\s*parsed\s*\)/)
  // 用返回的 data / stats / title / applied
  assert.match(src, /\{\s*data,\s*stats,\s*title,\s*applied\s*\}/)
  // applied 透传到 current（watchJob），handleJob 拼进最终文案
  assert.match(src, /applied/)
  assert.match(src, /current\.applied/)
  assert.match(src, /已套用/)
})
