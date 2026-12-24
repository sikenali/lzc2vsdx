// canvasSession.js - 画布会话控制器：撤销重做 / 剪贴板 / 删除 / 吸附。
// 纯模块：模型通过 getModel() 取得（可为 Vue ref，也可为测试用的 { value } 对象），
// 不依赖 Vue。坐标单位与画布一致（世界坐标，K = 72 像素/单位）。

export const K = 72
const OFFSET = 16 / K // 复制/粘贴平移：16 像素（默认 K 下）
const MAX_UNDO_HISTORY = 50 // 撤销历史上限：串行化快照更省内存，超出丢弃最旧

function clone(v) {
  return JSON.parse(JSON.stringify(v))
}

function randId() {
  return Math.random().toString(36).slice(2, 8)
}

// 深拷贝节点（id 重映射为 n_<rand>），平移 offset。
function remapNodes(nodes, offset = OFFSET) {
  return (nodes || []).map((n) => ({ ...clone(n), id: `n_${randId()}`, x: n.x + offset, y: n.y + offset }))
}

// 深拷贝边：source/target 经 idMap 重映射（未在 map 中的保持原值），
// points 平移 offset；仅保留两端都在 nodeIds 中的边。
function remapEdges(edges, idMap, nodeIds, offset = OFFSET) {
  const items = []
  for (const e of edges || []) {
    if (nodeIds && (!nodeIds.has(e.source) || !nodeIds.has(e.target))) continue
    const next = clone(e)
    next.id = `e_${randId()}`
    if (idMap.has(e.source)) next.source = idMap.get(e.source)
    if (idMap.has(e.target)) next.target = idMap.get(e.target)
    if (Array.isArray(next.points)) next.points = next.points.map((p) => [p[0] + offset, p[1] + offset])
    items.push(next)
  }
  return items
}

// 纯函数：深拷贝 items，重映射 id（n_<rand>），并整体平移 (offset, offset)。
export function remapIds(items, offset = 0) {
  return (items || []).map((item) => ({
    ...clone(item),
    id: `n_${randId()}`,
    x: item.x + offset,
    y: item.y + offset,
  }))
}

export function createSession(getModel, { snap = true, K: k = K } = {}) {
  const grid = 10 / k
  const offset = 16 / k
  const undoStack = []
  const redoStack = []
  let snapOn = snap
  let clipboard = null

  // 兼容 Vue ref 与测试用普通对象：ref 带 .value 时解包。
  function model() {
    const v = getModel()
    return v && v.value !== undefined ? v.value : v
  }

  // 快照序列化（JSON 串）：一次 stringify 代替深拷贝并省内存；恢复时才 parse。
  function serialize(m) {
    return JSON.stringify({
      nodes: m.nodes || [],
      edges: m.edges || [],
      zones: m.zones || [],
      lifelines: m.lifelines === undefined ? null : m.lifelines,
      fragments: m.fragments || [],
    })
  }

  // 把快照写回模型（接受对象或 JSON 串），保留 module/width/height 等其余字段。
  function restore(m, snap) {
    if (typeof snap === 'string') snap = JSON.parse(snap)
    m.nodes = snap.nodes
    m.edges = snap.edges
    m.zones = snap.zones
    m.lifelines = snap.lifelines
    m.fragments = snap.fragments
  }

  function pushUndo() {
    const m = model()
    if (!m) return
    undoStack.push(serialize(m))
    if (undoStack.length > MAX_UNDO_HISTORY) undoStack.shift()
    redoStack.length = 0
  }

  function undo() {
    const m = model()
    if (!m || !undoStack.length) return
    redoStack.push(serialize(m))
    restore(m, undoStack.pop())
  }

  function redo() {
    const m = model()
    if (!m || !redoStack.length) return
    undoStack.push(serialize(m))
    restore(m, redoStack.pop())
  }

  // 复制选中节点与相连边；返回新节点选择，无选中返回 null。
  function duplicate(selection) {
    const m = model()
    if (!m || !selection || selection.type !== 'node') return null
    const node = (m.nodes || []).find((n) => n.id === selection.id)
    if (!node) return null
    const nodes = remapNodes([node], offset)
    const idMap = new Map([[node.id, nodes[0].id]])
    const valid = new Set([...((m.nodes || []).map((n) => n.id)), nodes[0].id])
    // 只复制与被复制节点相连的边，避免克隆无关边。
    const edges = remapEdges(
      (m.edges || []).filter((e) => e.source === node.id || e.target === node.id),
      idMap,
      valid,
      offset,
    )
    m.nodes = [...(m.nodes || []), ...nodes]
    if (edges.length) m.edges = [...(m.edges || []), ...edges]
    return { type: 'node', id: nodes[0].id }
  }

  // 多节点复制：ids 为节点 id 数组；复制节点及至少一端在集合内的相连边。
  function copyNodes(ids) {
    const m = model()
    if (!m || !Array.isArray(ids) || !ids.length) return false
    const wanted = new Set(ids)
    const found = (m.nodes || []).filter((n) => wanted.has(n.id))
    if (!found.length) return false
    const copied = remapNodes(found, offset)
    const idMap = new Map(found.map((n, i) => [n.id, copied[i].id]))
    const valid = new Set([...((m.nodes || []).map((n) => n.id)), ...copied.map((n) => n.id)])
    const edges = remapEdges(
      (m.edges || []).filter((e) => wanted.has(e.source) || wanted.has(e.target)),
      idMap,
      valid,
      offset,
    )
    clipboard = { nodes: copied, edges }
    return true
  }

  // 多节点重复：复制多节点及相连边并直接落回模型，返回 { nodes }。
  function duplicateNodes(ids) {
    const m = model()
    if (!m || !Array.isArray(ids) || !ids.length) return null
    const wanted = new Set(ids)
    const found = (m.nodes || []).filter((n) => wanted.has(n.id))
    if (!found.length) return null
    const nodes = remapNodes(found, offset)
    const idMap = new Map(found.map((n, i) => [n.id, nodes[i].id]))
    const valid = new Set([...((m.nodes || []).map((n) => n.id)), ...nodes.map((n) => n.id)])
    const edges = remapEdges(
      (m.edges || []).filter((e) => wanted.has(e.source) || wanted.has(e.target)),
      idMap,
      valid,
      offset,
    )
    m.nodes = [...(m.nodes || []), ...nodes]
    if (edges.length) m.edges = [...(m.edges || []), ...edges]
    return { nodes }
  }

  // 复制选中节点与相连边到剪贴板；无选中返回 false。
  function copy(selection) {
    const m = model()
    if (!m || !selection || selection.type !== 'node') return false
    const node = (m.nodes || []).find((n) => n.id === selection.id)
    if (!node) return false
    const valid = new Set((m.nodes || []).map((n) => n.id))
    const copyId = `n_${randId()}`
    const idMap = new Map([[node.id, copyId]])
    const edges = remapEdges(m.edges, idMap, valid, offset)
      .filter((e) => e.source === copyId || e.target === copyId)
    clipboard = { nodes: [{ ...clone(node), id: copyId }], edges }
    return true
  }

  // 粘贴剪贴板内容：节点以 point 为锚点落位（偏移 16/K），边随之平移；
  // 返回 { nodes, edges }，剪贴板为空返回 null。
  function paste(point) {
    const m = model()
    if (!m || !clipboard) return null
    const px = Number(point && point.x) || 0
    const py = Number(point && point.y) || 0
    const nodes = clipboard.nodes.map((n) => ({
      ...clone(n),
      id: `n_${randId()}`,
      x: px + offset,
      y: py + offset,
    }))
    const idMap = new Map(clipboard.nodes.map((n, i) => [n.id, nodes[i].id]))
    const valid = new Set([...clipboard.nodes.map((n) => n.id), ...(m.nodes || []).map((n) => n.id)])
    const edges = remapEdges(clipboard.edges, idMap, valid, offset)
    m.nodes = [...(m.nodes || []), ...nodes]
    if (edges.length) m.edges = [...(m.edges || []), ...edges]
    return { nodes, edges }
  }

  // 删除节点（连带相连边与生命线）或按索引删除边。
  function deleteSelection(selection) {
    const m = model()
    if (!m || !selection) return
    if (selection.type === 'node') {
      m.nodes = (m.nodes || []).filter((n) => n.id !== selection.id)
      m.edges = (m.edges || []).filter((e) => e.source !== selection.id && e.target !== selection.id)
      if (Array.isArray(m.lifelines)) m.lifelines = m.lifelines.filter((l) => l.id !== selection.id)
    } else if (selection.type === 'edge' && selection.index != null) {
      m.edges = (m.edges || []).filter((_, i) => i !== selection.index)
    }
  }

  // 多选删除：nodes 为节点 id 数组，edges 为按原数组索引的数组；一次移除。
  function deleteMany(selection) {
    const m = model()
    if (!m) return
    const nodeIds = new Set((selection && selection.nodes) || [])
    const edgeIdx = new Set((selection && selection.edges) || [])
    m.nodes = (m.nodes || []).filter((n) => !nodeIds.has(n.id))
    m.edges = (m.edges || []).filter((e, i) => !edgeIdx.has(i) && !nodeIds.has(e.source) && !nodeIds.has(e.target))
    if (Array.isArray(m.lifelines)) m.lifelines = m.lifelines.filter((l) => !nodeIds.has(l.id))
  }

  function snapValue(v) {
    if (!snapOn) return v
    return Math.round(v / grid) * grid
  }

  return {
    pushUndo, undo, redo,
    get canUndo() { return undoStack.length > 0 },
    get canRedo() { return redoStack.length > 0 },
    duplicate, duplicateNodes, copy, copyNodes, paste, deleteSelection, deleteMany,
    snapValue,
    setSnap(on) { snapOn = !!on },
    getSnap() { return snapOn },
  }
}
