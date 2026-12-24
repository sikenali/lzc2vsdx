// diagramMeta.js - 网络层级 / 网络域 元数据（移植自 TuoPu meta.js）。
// 局域网 / 城域网 / 广域网 用于「建网范围」；公网 / 专网 / WiFi 用于「组网域」。

export const SCOPES = {
  lan: { key: 'lan', name: '局域网', short: 'LAN', color: '#16A34A', bg: '#DCFCE7', desc: '本地范围为内网互联' },
  man: { key: 'man', name: '城域网', short: 'MAN', color: '#2563EB', bg: '#DBEAFE', desc: '跨园区 / 城市互联' },
  wan: { key: 'wan', name: '广域网', short: 'WAN', color: '#7C3AED', bg: '#EDE9FE', desc: '跨地域长途互联' },
}

export const DOMAINS = {
  public: { key: 'public', name: '公网', short: '公网', color: '#2563EB', bg: '#DBEAFE', desc: '互联网可达' },
  private: { key: 'private', name: '专网', short: '专网', color: '#16A34A', bg: '#DCFCE7', desc: '内网 / 专线私有' },
  wifi: { key: 'wifi', name: 'WiFi热点', short: 'WiFi', color: '#EA580C', bg: '#FFEDD5', desc: '无线接入覆盖' },
}

export function scope(key) {
  return Object.hasOwn(SCOPES, key) ? SCOPES[key] : null
}

export function domain(key) {
  return Object.hasOwn(DOMAINS, key) ? DOMAINS[key] : null
}

// ── 连线/消息/线型元数据（继承 TuoPu 规则；消息采用 C2VSDX 后端原生四态） ──

export const CABLES = {
  ethernet: { key: 'ethernet', name: '网线', color: '#2563EB', width: 2 },
  fiber: { key: 'fiber', name: '光纤', color: '#F59E0B', width: 3 },
  optical: { key: 'optical', name: '光缆', color: '#16A34A', width: 4 },
}

export const MESSAGE_TYPES = {
  sync: { key: 'sync', name: '同步', solidArrow: true },
  async: { key: 'async', name: '异步', openArrow: true },
  return: { key: 'return', name: '返回', dashedDefault: true },
  self: { key: 'self', name: '自调用', loop: true },
}

// doc（TuoPu payload）词汇 ↔ 画布/语义原生四态 的显式映射表。
export const DOC_MSG_ALIASES = {
  call: 'sync',
  sync: 'sync',
  async: 'async',
  return: 'return',
  self: 'self',
}

export function cable(key) {
  return Object.hasOwn(CABLES, key) ? CABLES[key] : null
}

export function messageType(key) {
  return Object.hasOwn(MESSAGE_TYPES, key) ? MESSAGE_TYPES[key] : null
}

export function normalizeCable(v) {
  const k = String(v ?? '')
  return Object.hasOwn(CABLES, k) ? k : null
}

// 接受 doc 别名或原生值；非法/空回落原生默认 sync。
export function normalizeMsgType(v) {
  const k = DOC_MSG_ALIASES[String(v ?? '')]
  return Object.hasOwn(MESSAGE_TYPES, k) ? k : 'sync'
}

export function normalizeEdgeStyle(v) {
  const k = String(v ?? '')
  return k === 'dashed' || k === 'dotted' || k === 'solid' ? k : 'solid'
}

export function normalizeArrow(v) {
  const k = String(v ?? '')
  return k === 'none' || k === 'end' || k === 'start' || k === 'both' ? k : 'end'
}

// 流程图 是/否 分支缺省色（仅 flowchart 且未显式指定颜色时使用）。
export function branchColor(module, label) {
  if (module !== 'flowchart') return null
  const t = String(label ?? '').trim()
  if (t === '是') return '#16A34A'
  if (t === '否') return '#DC2626'
  return null
}

// doc 词汇 → 原生四态（供 docToCanvas）；未知/空 → sync。
export function docMsgToCanvas(v) {
  return normalizeMsgType(v)
}

// 原生四态 → doc 词汇（供 docFromCanvas/回写）；sync→call，async 保留以保无损往返。
export function canvasMsgToDoc(v) {
  return { sync: 'call', async: 'async', return: 'return', self: 'self' }[normalizeMsgType(v)]
}
