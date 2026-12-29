// aiTemplateFirst.js - AI 助手「模板优先」层（纯前端，后端零改动）。
// 流程：按 (图表类型, 用户文本) 做意图匹配 → 命中则取模板骨架 → 用解析出的
// 标签按序回填（保留骨架拓扑/形状/连线标签）→ 产出该类型 schema → createJob。
// 未命中则完全走现有生成逻辑。所有函数均为纯函数，便于单测。
import { buildTemplate } from './templates.js'

// ── flowchart：复用现有 doc 模板，桥接成 flowchart schema ──
function shapeOfDoc(type) {
  if (type === 'start') return 'stadium'
  if (type === 'decision') return 'diamond'
  if (type === 'io') return 'rounded'
  return 'rectangle'
}

function bridgeFlowDoc(doc) {
  return {
    nodes: doc.nodes.map((n) => ({ id: n.id, label: n.label, shape: shapeOfDoc(n.type) })),
    edges: doc.edges.map((e) => ({ source: e.from, target: e.to, label: e.label || '' })),
  }
}

// ── 通用 id 生成：模块级全局递增，每次 buildSchema 产出全新、跨调用不重复 ──
let globalSeq = 0
function makeUid(prefix) {
  return () => {
    globalSeq += 1
    return `${prefix}_${globalSeq}`
  }
}

// ── sequence 模板骨架 ──
function seqLogin() {
  const uid = makeUid('p')
  const mid = makeUid('m')
  const ps = [
    { id: uid(), label: '用户' },
    { id: uid(), label: '客户端' },
    { id: uid(), label: '认证服务' },
    { id: uid(), label: '数据库' },
  ]
  const [user, client, auth, db] = ps
  const messages = [
    { id: mid(), from_id: user.id, to_id: client.id, label: '输入账号密码', msg_type: 'sync', fragment_id: '' },
    { id: mid(), from_id: client.id, to_id: auth.id, label: '提交登录', msg_type: 'sync', fragment_id: '' },
    { id: mid(), from_id: auth.id, to_id: db.id, label: '查询用户', msg_type: 'sync', fragment_id: '' },
    { id: mid(), from_id: db.id, to_id: auth.id, label: '返回用户信息', msg_type: 'return', fragment_id: '' },
    { id: mid(), from_id: auth.id, to_id: client.id, label: '签发 Token', msg_type: 'sync', fragment_id: '' },
    { id: mid(), from_id: client.id, to_id: user.id, label: '登录成功', msg_type: 'async', fragment_id: '' },
  ]
  return { participants: ps, messages, fragments: [] }
}

function seqPay() {
  const uid = makeUid('p')
  const mid = makeUid('m')
  const ps = [
    { id: uid(), label: '用户' },
    { id: uid(), label: '订单服务' },
    { id: uid(), label: '支付服务' },
    { id: uid(), label: '支付网关' },
  ]
  const [user, order, pay, gateway] = ps
  const messages = [
    { id: mid(), from_id: user.id, to_id: order.id, label: '提交订单', msg_type: 'sync', fragment_id: '' },
    { id: mid(), from_id: order.id, to_id: pay.id, label: '创建支付单', msg_type: 'sync', fragment_id: '' },
    { id: mid(), from_id: pay.id, to_id: gateway.id, label: '发起支付', msg_type: 'sync', fragment_id: '' },
    { id: mid(), from_id: gateway.id, to_id: pay.id, label: '支付成功回调', msg_type: 'return', fragment_id: '' },
    { id: mid(), from_id: pay.id, to_id: order.id, label: '通知订单已支付', msg_type: 'sync', fragment_id: '' },
    { id: mid(), from_id: order.id, to_id: user.id, label: '下单成功', msg_type: 'async', fragment_id: '' },
  ]
  return { participants: ps, messages, fragments: [] }
}

// ── composition 模板骨架（树，恰 1 根）──
function compSystem() {
  const uid = makeUid('n')
  const root = uid()
  const a = uid()
  const b = uid()
  const c = uid()
  return {
    nodes: [
      { id: root, label: '系统', parent_id: null, level: 0 },
      { id: a, label: '模块 A', parent_id: root, level: 1 },
      { id: b, label: '模块 B', parent_id: root, level: 1 },
      { id: c, label: '模块 C', parent_id: root, level: 1 },
      { id: uid(), label: '子模块 A1', parent_id: a, level: 2 },
      { id: uid(), label: '子模块 A2', parent_id: a, level: 2 },
      { id: uid(), label: '子模块 B1', parent_id: b, level: 2 },
      { id: uid(), label: '子模块 C1', parent_id: c, level: 2 },
    ],
  }
}

function compPlatform() {
  const uid = makeUid('n')
  const root = uid()
  const user = uid()
  const goods = uid()
  const order = uid()
  const pay = uid()
  return {
    nodes: [
      { id: root, label: '平台', parent_id: null, level: 0 },
      { id: user, label: '用户中心', parent_id: root, level: 1 },
      { id: goods, label: '商品中心', parent_id: root, level: 1 },
      { id: order, label: '订单中心', parent_id: root, level: 1 },
      { id: pay, label: '支付中心', parent_id: root, level: 1 },
      { id: uid(), label: '账号管理', parent_id: user, level: 2 },
      { id: uid(), label: '权限管理', parent_id: user, level: 2 },
      { id: uid(), label: '商品管理', parent_id: goods, level: 2 },
      { id: uid(), label: '类目管理', parent_id: goods, level: 2 },
    ],
  }
}

// ── component 模板骨架（≥2 组件）──
function compEntity() {
  const uid = makeUid('c')
  const iid = makeUid('i')
  const did = makeUid('d')
  const user = uid()
  const order = uid()
  const product = uid()
  const pay = uid()
  return {
    components: [
      { id: user, label: '用户' },
      { id: order, label: '订单' },
      { id: product, label: '商品' },
      { id: pay, label: '支付记录' },
    ],
    interfaces: [
      { id: iid(), label: '用户 ID', iface_type: 'provided', component_id: user },
      { id: iid(), label: '订单 ID', iface_type: 'provided', component_id: order },
      { id: iid(), label: '商品 ID', iface_type: 'provided', component_id: product },
    ],
    dependencies: [
      { id: did(), from_id: user, to_id: order, label: '下单' },
      { id: did(), from_id: order, to_id: product, label: '包含商品' },
      { id: did(), from_id: order, to_id: pay, label: '关联支付' },
      { id: did(), from_id: pay, to_id: user, label: '由用户支付' },
    ],
  }
}

function compService() {
  const uid = makeUid('c')
  const iid = makeUid('i')
  const did = makeUid('d')
  const gw = uid()
  const us = uid()
  const os = uid()
  const ps = uid()
  return {
    components: [
      { id: gw, label: '网关' },
      { id: us, label: '用户服务' },
      { id: os, label: '订单服务' },
      { id: ps, label: '支付服务' },
    ],
    interfaces: [
      { id: iid(), label: 'REST 入口', iface_type: 'provided', component_id: gw },
      { id: iid(), label: '用户 API', iface_type: 'provided', component_id: us },
      { id: iid(), label: '订单 API', iface_type: 'provided', component_id: os },
      { id: iid(), label: '支付 API', iface_type: 'provided', component_id: ps },
    ],
    dependencies: [
      { id: did(), from_id: gw, to_id: us, label: '路由' },
      { id: did(), from_id: gw, to_id: os, label: '路由' },
      { id: did(), from_id: os, to_id: ps, label: '调用' },
      { id: did(), from_id: us, to_id: ps, label: '调用' },
    ],
  }
}

// ── architecture 模板骨架（≥2 层）──
function archLayered() {
  const uid = makeUid('l')
  const cid = makeUid('c')
  const access = uid()
  const biz = uid()
  const data = uid()
  const gw = cid()
  const lb = cid()
  const os = cid()
  const us = cid()
  const odb = cid()
  const udb = cid()
  return {
    layers: [
      { id: access, label: '接入层', level: 0 },
      { id: biz, label: '业务层', level: 1 },
      { id: data, label: '数据层', level: 2 },
    ],
    components: [
      { id: gw, label: '网关', layer_id: access },
      { id: lb, label: '负载均衡', layer_id: access },
      { id: os, label: '订单服务', layer_id: biz },
      { id: us, label: '用户服务', layer_id: biz },
      { id: odb, label: '订单库', layer_id: data },
      { id: udb, label: '用户库', layer_id: data },
    ],
    connections: [
      { from_id: gw, to_id: os, label: '' },
      { from_id: gw, to_id: us, label: '' },
      { from_id: os, to_id: odb, label: '' },
      { from_id: us, to_id: udb, label: '' },
    ],
  }
}

function archMicro() {
  const uid = makeUid('l')
  const cid = makeUid('c')
  const gwl = uid()
  const svc = uid()
  const infra = uid()
  const apigw = cid()
  const reg = cid()
  const us = cid()
  const os = cid()
  const ps = cid()
  const mq = cid()
  const db = cid()
  return {
    layers: [
      { id: gwl, label: '网关层', level: 0 },
      { id: svc, label: '服务层', level: 1 },
      { id: infra, label: '基础设施层', level: 2 },
    ],
    components: [
      { id: apigw, label: 'API 网关', layer_id: gwl },
      { id: reg, label: '注册中心', layer_id: gwl },
      { id: us, label: '用户服务', layer_id: svc },
      { id: os, label: '订单服务', layer_id: svc },
      { id: ps, label: '支付服务', layer_id: svc },
      { id: mq, label: '消息队列', layer_id: infra },
      { id: db, label: '数据库', layer_id: infra },
    ],
    connections: [
      { from_id: apigw, to_id: us, label: '' },
      { from_id: apigw, to_id: os, label: '' },
      { from_id: os, to_id: ps, label: '' },
      { from_id: ps, to_id: mq, label: '' },
      { from_id: us, to_id: db, label: '' },
    ],
  }
}

// ── swimlane 模板骨架（≥2 泳道）──
function swimApproval() {
  const uid = makeUid('l')
  const nid = makeUid('n')
  const emp = uid()
  const sup = uid()
  const hr = uid()
  const fin = uid()
  const n1 = nid()
  const n2 = nid()
  const n3 = nid()
  const n4 = nid()
  const n5 = nid()
  return {
    lanes: [
      { id: emp, label: '员工' },
      { id: sup, label: '主管' },
      { id: hr, label: '人事' },
      { id: fin, label: '财务' },
    ],
    nodes: [
      { id: n1, label: '提交申请', lane_id: emp, shape: 'stadium' },
      { id: n2, label: '部门审批', lane_id: sup, shape: 'diamond' },
      { id: n3, label: '人事备案', lane_id: hr, shape: 'rectangle' },
      { id: n4, label: '财务结算', lane_id: fin, shape: 'rectangle' },
      { id: n5, label: '结束', lane_id: emp, shape: 'stadium' },
    ],
    edges: [
      { source: n1, target: n2, label: '' },
      { source: n2, target: n3, label: '通过' },
      { source: n3, target: n4, label: '' },
      { source: n4, target: n5, label: '' },
    ],
  }
}

function swimProduction() {
  const uid = makeUid('l')
  const nid = makeUid('n')
  const ws = uid()
  const qc = uid()
  const wh = uid()
  const n1 = nid()
  const n2 = nid()
  const n3 = nid()
  const n4 = nid()
  const n5 = nid()
  return {
    lanes: [
      { id: ws, label: '车间' },
      { id: qc, label: '质检' },
      { id: wh, label: '仓储' },
    ],
    nodes: [
      { id: n1, label: '投料', lane_id: ws, shape: 'stadium' },
      { id: n2, label: '加工', lane_id: ws, shape: 'rectangle' },
      { id: n3, label: '检验', lane_id: qc, shape: 'diamond' },
      { id: n4, label: '入库', lane_id: wh, shape: 'rectangle' },
      { id: n5, label: '出库', lane_id: wh, shape: 'stadium' },
    ],
    edges: [
      { source: n1, target: n2, label: '' },
      { source: n2, target: n3, label: '' },
      { source: n3, target: n4, label: '合格' },
      { source: n4, target: n5, label: '' },
    ],
  }
}

// ── 模板注册表：6 类，每类含 key/name/keywords/buildSchema ──
// flowchart 复用现有 doc 模板（templates.js）桥接，其余 5 类为新增 schema 模板。
const FLOW_KEYS = {
  'flow-simple': ['顺序', '按序', '线性'],
  'flow-approval': ['审批', '审核', '驳回', '批准', '通过', '登录', '登陆', '验证码'],
  'flow-loop': ['循环', '待办', '重试', '迭代'],
  'flow-exception': ['异常', '失败', '告警', '错误', '日志'],
  'flow-parallel': ['并行', '分支', '并发', '同时'],
}

function flowTemplate(key, name) {
  return { key, name, keywords: FLOW_KEYS[key], buildSchema: () => bridgeFlowDoc(buildTemplate(key)) }
}

export const AI_TEMPLATES = {
  flowchart: [
    flowTemplate('flow-simple', '顺序流程'),
    flowTemplate('flow-approval', '审批流程'),
    flowTemplate('flow-loop', '循环处理'),
    flowTemplate('flow-exception', '异常处理'),
    flowTemplate('flow-parallel', '并行任务'),
  ],
  sequence: [
    { key: 'seq-login', name: '登录认证', keywords: ['登录', '验证码', '认证', '登入'], buildSchema: seqLogin },
    { key: 'seq-pay', name: '支付时序', keywords: ['支付', '下单', '回调', '网关'], buildSchema: seqPay },
  ],
  composition: [
    { key: 'comp-system', name: '系统组成', keywords: ['系统', '模块', '组成', '包含'], buildSchema: compSystem },
    { key: 'comp-platform', name: '平台拆解', keywords: ['平台', '中心', '子系统', '拆解'], buildSchema: compPlatform },
  ],
  component: [
    { key: 'comp-entity', name: '实体关系', keywords: ['实体', '关系', '一对多', '多对多'], buildSchema: compEntity },
    { key: 'comp-service', name: '服务依赖', keywords: ['服务', '依赖', '调用', '接口'], buildSchema: compService },
  ],
  architecture: [
    { key: 'arch-layered', name: '分层架构', keywords: ['分层', '接入层', '业务层', '数据层', '架构'], buildSchema: archLayered },
    { key: 'arch-micro', name: '微服务架构', keywords: ['微服务', '网关', '注册中心', '配置中心'], buildSchema: archMicro },
  ],
  swimlane: [
    { key: 'swim-approval', name: '请假审批', keywords: ['请假', '审批', '申请', '角色'], buildSchema: swimApproval },
    { key: 'swim-production', name: '生产流程', keywords: ['生产', '工序', '车间', '产线', '质检'], buildSchema: swimProduction },
  ],
}

// ── 意图匹配：子串命中数最大且 >0；平局取关键词总长更长（更具体）──
export function matchTemplate(type, text) {
  const list = AI_TEMPLATES[type]
  if (!list || !text) return null
  const t = String(text).toLowerCase()
  let best = null
  let bestHits = 0
  let bestLen = -1
  for (const tmpl of list) {
    let hits = 0
    for (const kw of tmpl.keywords) if (t.includes(kw.toLowerCase())) hits += 1
    if (hits === 0) continue
    const kwLen = tmpl.keywords.reduce((s, k) => s + k.length, 0)
    if (hits > bestHits || (hits === bestHits && kwLen > bestLen)) {
      best = tmpl
      bestHits = hits
      bestLen = kwLen
    }
  }
  return best
}

export function buildSchema(type, key) {
  const list = AI_TEMPLATES[type] || []
  const t = list.find((x) => x.key === key)
  return t ? t.buildSchema() : null
}

// ── 回填：只改 label，不改拓扑/形状；仅在 parsed 标签非空时覆盖 ──
const RELABEL_SPECS = {
  flowchart: [['nodes', 'nodes']],
  sequence: [['participants', 'participants'], ['messages', 'messages']],
  composition: [['nodes', 'nodes']],
  component: [['components', 'components'], ['interfaces', 'interfaces']],
  architecture: [['layers', 'layers'], ['components', 'components']],
  swimlane: [['lanes', 'lanes'], ['nodes', 'nodes']],
}

export function relabel(type, skeleton, parsedData) {
  if (!parsedData) return skeleton
  const spec = RELABEL_SPECS[type]
  if (!spec) return skeleton
  const out = JSON.parse(JSON.stringify(skeleton))
  for (const [skey, pkey] of spec) {
    const skelArr = out[skey] || []
    const parsedArr = parsedData[pkey] || []
    for (let i = 0; i < skelArr.length && i < parsedArr.length; i++) {
      const pl = parsedArr[i] && parsedArr[i].label
      if (typeof pl === 'string' && pl.trim()) skelArr[i].label = pl
    }
  }
  return out
}

// ── 统计：与后端 parser.count_stats 语义一致 ──
function countLabels(items) {
  return items.reduce((s, x) => s + (x && x.label ? 1 : 0), 0)
}

export function statsFromSchema(type, data) {
  if (type === 'flowchart') {
    const nodes = data.nodes || []
    const edges = data.edges || []
    return { nodes: nodes.length, edges: edges.length, labels: countLabels(nodes) + countLabels(edges) }
  }
  if (type === 'sequence') {
    const msgs = data.messages || []
    return { nodes: (data.participants || []).length, edges: msgs.length, labels: countLabels(msgs) }
  }
  if (type === 'composition') {
    const nodes = data.nodes || []
    return { nodes: nodes.length, edges: nodes.filter((n) => n.parent_id).length, labels: countLabels(nodes) }
  }
  if (type === 'component') {
    const comps = data.components || []
    return {
      nodes: comps.length,
      edges: (data.dependencies || []).length,
      labels: countLabels(comps) + countLabels(data.interfaces || []),
    }
  }
  if (type === 'architecture') {
    const comps = data.components || []
    return {
      nodes: (data.layers || []).length + comps.length,
      edges: (data.connections || []).length,
      labels: countLabels(comps),
    }
  }
  if (type === 'swimlane') {
    const nodes = data.nodes || []
    const edges = data.edges || []
    return { nodes: nodes.length, edges: edges.length, labels: countLabels(nodes) + countLabels(edges) }
  }
  return { nodes: 0, edges: 0, labels: 0 }
}

// ── 顶层编排：命中则回填 + 统计，未命中原样透传 ──
export function applyTemplateFirst(type, text, parsed) {
  const t = matchTemplate(type, text)
  if (!t) {
    return { data: parsed.data, stats: parsed.stats, title: parsed.title, applied: null }
  }
  const skeleton = t.buildSchema()
  const data = relabel(type, skeleton, parsed.data)
  return { data, stats: statsFromSchema(type, data), title: parsed.title, applied: t.name }
}
