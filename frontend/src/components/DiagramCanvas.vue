<template>
  <div class="canvas-shell">
    <div class="canvas-toolbar">
      <div class="toolbar-group">
        <button class="tool-btn" :class="{ active: linkMode }" :disabled="!hasGraph || model.nodes.length < 2" @click="toggleLinkMode">
          <i class="ri-link"></i><span>添加连线</span>
        </button>
        <button class="tool-btn" :disabled="!hasGraph" @click="addNode">
          <i class="ri-add-box-line"></i><span>添加节点</span>
        </button>
        <button class="tool-btn" :disabled="!selected" @click="deleteSelected">
          <i class="ri-delete-bin-line"></i><span>删除</span>
        </button>
      </div>
      <div class="toolbar-group">
        <span class="zoom-readout">{{ Math.round(scale * 100) }}%</span>
        <button class="tool-btn" :disabled="!hasGraph" @click="fitView">
          <i class="ri-focus-3-line"></i><span>适应</span>
        </button>
        <button class="tool-btn" :disabled="!jobId" @click="$emit('open-result')">
          <i class="ri-file-list-3-line"></i><span>查看结果</span>
        </button>
        <button class="tool-btn primary" :disabled="!downloadable || !jobId" @click="download">
          <i class="ri-download-line"></i><span>导出 VSDX</span>
        </button>
      </div>
    </div>

    <div
      ref="wrapEl"
      class="canvas-wrap"
      :class="{ panning: !!pan, grabbing: spaceDown }"
      @wheel.prevent="onWheel"
      @pointerdown="onCanvasDown"
      @pointermove="onCanvasMove"
      @pointerup="onCanvasUp"
      @pointercancel="onCanvasUp"
      @dblclick="onCanvasDblClick"
    >
      <div v-if="!hasGraph" class="canvas-empty">
        <i class="ri-artboard-2-line"></i>
        <p class="empty-title">暂无图形</p>
        <p class="empty-hint">在右侧输入需求并发送，生成结果将在此内联渲染</p>
      </div>

      <div v-if="linkMode" class="link-hint">
        <i class="ri-information-line"></i>
        <span>{{ linkFrom ? '再点击目标节点完成连线（Esc 取消）' : '点击起始节点以开始连线（Esc 取消）' }}</span>
      </div>

      <svg v-if="hasGraph" ref="svgEl" class="canvas-svg">
        <defs>
          <marker id="canvas-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--diagram-line)" />
          </marker>
        </defs>

        <g :transform="`translate(${tx},${ty}) scale(${K * scale})`">
          <!-- 生命线（时序图） -->
          <g v-if="model.lifelines">
            <line
              v-for="line in model.lifelines"
              :key="'l' + line.id"
              :x1="line.x"
              :y1="line.y1"
              :x2="line.x"
              :y2="line.y2"
              stroke="var(--diagram-line-soft)"
              stroke-width="0.03"
              stroke-dasharray="0.12 0.1"
            />
          </g>

          <!-- 片段框（时序图） -->
          <g v-for="(frag, i) in model.fragments || []" :key="'f' + i">
            <rect
              :x="frag.x1"
              :y="frag.y1"
              :width="frag.x2 - frag.x1"
              :height="frag.y2 - frag.y1"
              fill="none"
              stroke="var(--diagram-line-soft)"
              stroke-width="0.04"
              stroke-dasharray="0.14 0.12"
            />
            <text :x="frag.x1 + 0.15" :y="frag.y1 + 0.22" class="frag-label">{{ frag.label || frag.type }}</text>
          </g>

          <!-- 边 -->
          <g v-for="(edge, i) in model.edges" :key="'e' + i" class="edge-group">
            <polyline
              :points="pointsAttr(edge)"
              class="edge-hit"
              @pointerdown.stop="selectEdge(i, $event)"
            />
            <polyline
              :points="pointsAttr(edge)"
              class="edge-line"
              fill="none"
              :stroke="isEdgeSelected(i) ? 'var(--tech-cyan)' : (edge.color || (edge.dashed ? 'var(--diagram-line-soft)' : 'var(--diagram-line)'))"
              :stroke-width="edge.width ? edge.width / 72 : 0.04"
              :stroke-dasharray="edge.dashed ? '0.14 0.12' : ''"
              marker-end="url(#canvas-arrow)"
            />
            <text
              v-if="edge.label"
              :x="labelPoint(edge).x"
              :y="labelPoint(edge).y - 0.12"
              class="edge-label"
              text-anchor="middle"
            >{{ edge.label }}</text>
          </g>

          <!-- 端口拖拽临时连线 -->
          <line
            v-if="tempLink"
            :x1="tempLink.x1"
            :y1="tempLink.y1"
            :x2="tempLink.x2"
            :y2="tempLink.y2"
            class="temp-link"
          />

          <!-- 节点 -->
          <g
            v-for="node in model.nodes"
            :key="node.id"
            class="node-group"
            @pointerdown.stop="onNodeDown(node, $event)"
            @dblclick.stop="startRename(node)"
          >
            <template v-if="node.shape === 'textbox'"></template>
            <template v-else-if="node.shape === 'ellipse'">
              <ellipse
                :cx="node.x" :cy="node.y" :rx="node.w / 2" :ry="node.h / 2"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                stroke-width="0.05"
              />
            </template>
            <template v-else-if="node.shape === 'hexagon'">
              <polygon
                :points="hexPoints(node)"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                stroke-width="0.05"
              />
            </template>
            <template v-else-if="node.shape === 'parallelogram'">
              <polygon
                :points="parallelogramPoints(node)"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                stroke-width="0.05"
              />
            </template>
            <template v-else-if="node.shape === 'document'">
              <path
                :d="documentPath(node)"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                stroke-width="0.05"
              />
            </template>
            <template v-else-if="node.shape === 'storage'">
              <rect
                :x="node.x - node.w / 2" :y="node.y - node.h / 2"
                :width="node.w" :height="node.h" :rx="node.w * 0.12"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                stroke-width="0.05"
              />
            </template>
            <template v-else-if="node.shape === 'diamond'">
              <polygon
                :points="diamondPoints(node)"
                :fill="node.fill || 'var(--diagram-fill-warn)'"
                :stroke="node.border || 'var(--diagram-border-warn)'"
                stroke-width="0.05"
              />
            </template>
            <template v-else-if="node.shape === 'stadium' || node.shape === 'rounded' || node.shape === 'rounded_rectangle'">
              <rect
                :x="node.x - node.w / 2" :y="node.y - node.h / 2"
                :width="node.w" :height="node.h" :rx="Math.min(node.h / 2, 0.3)"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                stroke-width="0.05"
              />
            </template>
            <template v-else>
              <rect
                :x="node.x - node.w / 2" :y="node.y - node.h / 2"
                :width="node.w" :height="node.h"
                :rx="node.shape === 'layer' || node.shape === 'lane' ? 0.1 : 0"
                :fill="node.fill || fillFor(node)"
                :stroke="node.border || borderFor(node)"
                stroke-width="0.05"
              />
            </template>

            <text
              v-if="node.label && editingId !== node.id"
              :x="node.x"
              :y="node.y - textOffset(node)"
              class="node-label"
              :fill="node.text_color || textFor(node)"
              text-anchor="middle"
            >
              <tspan v-for="(line, li) in wrap(node.label, node.w)" :key="li" :x="node.x" :dy="li === 0 ? 0 : 0.26">{{ line }}</tspan>
            </text>

            <rect
              v-if="isNodeSelected(node.id)"
              class="node-select"
              :x="node.x - node.w / 2 - 0.08"
              :y="node.y - node.h / 2 - 0.08"
              :width="node.w + 0.16"
              :height="node.h + 0.16"
              rx="0.12"
              fill="none"
            />

            <rect
              class="node-hit"
              :x="node.x - node.w / 2"
              :y="node.y - node.h / 2"
              :width="node.w"
              :height="node.h"
              fill="transparent"
            />

          </g>

          <!-- 端口置于最上层，避免被相邻/重叠节点遮挡 -->
          <template v-if="selectedNode && editingId !== selectedNode.id">
            <circle
              v-for="p in portList(selectedNode)"
              :key="p.name"
              :cx="p.x"
              :cy="p.y"
              r="0.075"
              class="port"
              @pointerdown.stop="onPortDown(selectedNode, p, $event)"
            />
          </template>
        </g>
      </svg>

      <input
        v-if="editingId"
        ref="renameInput"
        v-model="editLabel"
        class="rename-input"
        :style="renameStyle"
        spellcheck="false"
        @keydown.enter.prevent="commitRename"
        @keydown.esc.prevent="cancelRename"
        @blur="commitRename"
        @pointerdown.stop
      />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  diamondPoints,
  hexPoints,
  parallelogramPoints,
  documentPath,
  labelPoint,
  wrap,
  textOffset,
  fillFor,
  borderFor,
  textFor,
  recomputeEdges,
} from '../utils/diagramGeometry.js'
import { downloadUrl } from '../api/client'
import { toast } from '../utils/toast'

const props = defineProps({
  preview: { type: Object, default: null },
  data: { type: Object, default: null },
  jobId: { type: String, default: null },
  diagramType: { type: String, default: 'flowchart' },
  downloadable: { type: Boolean, default: false },
})
const emit = defineEmits(['update:data', 'open-result'])

// 世界单位 → 像素的基础换算系数（preview 坐标约为英寸量级）
const K = 72
const MIN_SCALE = 0.15
const MAX_SCALE = 5

const wrapEl = ref(null)
const svgEl = ref(null)
const renameInput = ref(null)

const model = ref(null)
const baseData = ref(props.data || null)
const selected = ref(null)
const editingId = ref(null)
const editLabel = ref('')
const linkMode = ref(false)
const linkFrom = ref(null)
const tempLink = ref(null)
const spaceDown = ref(false)

const tx = ref(0)
const ty = ref(0)
const scale = ref(1)

let drag = null
let pan = null

const hasGraph = computed(() => !!(model.value && model.value.nodes && model.value.nodes.length))

const selectedNode = computed(() => {
  if (selected.value?.type !== 'node' || !model.value) return null
  return model.value.nodes.find((n) => n.id === selected.value.id) || null
})

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

function clonePreview(p) {
  return JSON.parse(JSON.stringify({
    width: p.width || 8,
    height: p.height || 6,
    nodes: p.nodes || [],
    edges: p.edges || [],
    lifelines: p.lifelines || null,
    fragments: p.fragments || [],
  }))
}

function bounds() {
  const nodes = model.value?.nodes || []
  const w = model.value?.width || 8
  const h = model.value?.height || 6
  if (!nodes.length) return { minX: 0, minY: 0, maxX: w, maxY: h }
  let minX = 0, minY = 0, maxX = w, maxY = h
  for (const n of nodes) {
    minX = Math.min(minX, n.x - n.w / 2)
    maxX = Math.max(maxX, n.x + n.w / 2)
    minY = Math.min(minY, n.y - n.h / 2)
    maxY = Math.max(maxY, n.y + n.h / 2)
  }
  return { minX, minY, maxX, maxY }
}

function fitView() {
  const el = wrapEl.value
  if (!el || !model.value) return
  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const b = bounds()
  const bw = Math.max(b.maxX - b.minX, 2)
  const bh = Math.max(b.maxY - b.minY, 2)
  const next = clamp(Math.min((rect.width - 48) / (bw * K), (rect.height - 48) / (bh * K)), MIN_SCALE, MAX_SCALE)
  scale.value = next
  tx.value = (rect.width - bw * K * next) / 2 - b.minX * K * next
  ty.value = (rect.height - bh * K * next) / 2 - b.minY * K * next
}

function screenToWorld(clientX, clientY) {
  const el = wrapEl.value
  const rect = el ? el.getBoundingClientRect() : { left: 0, top: 0 }
  const factor = K * scale.value
  return {
    x: (clientX - rect.left - tx.value) / factor,
    y: (clientY - rect.top - ty.value) / factor,
  }
}

function zoomAt(cx, cy, factor) {
  const old = scale.value
  const next = clamp(old * factor, MIN_SCALE, MAX_SCALE)
  const k = next / old
  tx.value = cx - (cx - tx.value) * k
  ty.value = cy - (cy - ty.value) * k
  scale.value = next
}

function onWheel(e) {
  if (!hasGraph.value) return
  const el = wrapEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.12 : 1 / 1.12)
}

function pointsAttr(edge) {
  return (edge.points || []).map((p) => p.join(',')).join(' ')
}

function portList(node) {
  return [
    { name: 'top', x: node.x, y: node.y - node.h / 2 },
    { name: 'right', x: node.x + node.w / 2, y: node.y },
    { name: 'bottom', x: node.x, y: node.y + node.h / 2 },
    { name: 'left', x: node.x - node.w / 2, y: node.y },
  ]
}

function isNodeSelected(id) {
  return selected.value?.type === 'node' && selected.value.id === id
}

function isEdgeSelected(index) {
  return selected.value?.type === 'edge' && selected.value.index === index
}

function selectNode(id) {
  selected.value = { type: 'node', id }
}

function selectEdge(index, event) {
  if (event?.button !== undefined && event.button !== 0) return
  selected.value = { type: 'edge', index }
}

// 按源/目标节点中心重算边折线；时序图保持消息所在行 y，只随参与者横移。
function rerouteEdges() {
  if (!model.value) return
  if (props.diagramType === 'sequence') {
    const byId = {}
    for (const n of model.value.nodes) byId[n.id] = n
    let lastY = 1.6
    model.value.edges = model.value.edges.map((e) => {
      const s = byId[e.source]
      const t = byId[e.target]
      if (!s || !t) return e
      const y = e.points?.length ? e.points[0][1] : lastY
      lastY = Math.max(lastY, y) + 0.5
      return { ...e, points: [[s.x, y], [t.x, y]] }
    })
  } else {
    model.value.edges = recomputeEdges(model.value.nodes, model.value.edges)
  }
}

function onCanvasDown(e) {
  if (e.button === 1 || spaceDown.value) {
    startPan(e)
    return
  }
  if (e.button !== 0) return
  const empty = e.target === wrapEl.value || e.target === svgEl.value || !!e.target.closest?.('.canvas-empty')
  if (empty) {
    if (editingId.value) commitRename()
    selected.value = null
    if (linkMode.value) linkFrom.value = null
    if (hasGraph.value) startPan(e)
  }
}

function startPan(e) {
  pan = { startX: e.clientX, startY: e.clientY, tx: tx.value, ty: ty.value }
  wrapEl.value?.setPointerCapture?.(e.pointerId)
  e.preventDefault()
}

function onCanvasMove(e) {
  if (pan) {
    tx.value = pan.tx + (e.clientX - pan.startX)
    ty.value = pan.ty + (e.clientY - pan.startY)
    return
  }
  if (drag) {
    const node = model.value?.nodes.find((n) => n.id === drag.id)
    if (node) {
      const w = screenToWorld(e.clientX, e.clientY)
      node.x = w.x - drag.offX
      node.y = w.y - drag.offY
      drag.moved = true
      rerouteEdges()
    }
    return
  }
  if (tempLink.value) {
    const w = screenToWorld(e.clientX, e.clientY)
    tempLink.value.x2 = w.x
    tempLink.value.y2 = w.y
  }
}

function onCanvasUp(e) {
  if (pan) pan = null
  if (drag) {
    const moved = drag.moved
    drag = null
    if (moved) {
      rerouteEdges()
      sync()
    }
  }
  if (tempLink.value) {
    const t = tempLink.value
    tempLink.value = null
    const w = screenToWorld(e.clientX, e.clientY)
    const target = nodeAt(w.x, w.y, t.fromId)
    if (target) addEdge(t.fromId, target.id)
  }
}

function nodeAt(x, y, excludeId) {
  const nodes = model.value?.nodes || []
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]
    if (n.id === excludeId) continue
    if (Math.abs(x - n.x) <= n.w / 2 && Math.abs(y - n.y) <= n.h / 2) return n
  }
  return null
}

function onNodeDown(node, e) {
  if (e.button !== 0) return
  if (linkMode.value) {
    e.preventDefault()
    if (!linkFrom.value) {
      linkFrom.value = node.id
      selectNode(node.id)
    } else if (linkFrom.value !== node.id) {
      const from = linkFrom.value
      linkFrom.value = null
      linkMode.value = false
      addEdge(from, node.id)
    }
    return
  }
  selectNode(node.id)
  const w = screenToWorld(e.clientX, e.clientY)
  drag = { id: node.id, offX: w.x - node.x, offY: w.y - node.y, moved: false }
  wrapEl.value?.setPointerCapture?.(e.pointerId)
}

function onPortDown(node, port, e) {
  if (e.button !== 0) return
  e.preventDefault()
  selectNode(node.id)
  tempLink.value = { fromId: node.id, x1: port.x, y1: port.y, x2: port.x, y2: port.y }
  wrapEl.value?.setPointerCapture?.(e.pointerId)
}

function onCanvasDblClick(e) {
  // 指针捕获会把 dblclick 重定向到画布容器，故这里按世界坐标命中节点再改名
  const w = screenToWorld(e.clientX, e.clientY)
  const node = nodeAt(w.x, w.y, null)
  if (node) {
    startRename(node)
    return
  }
  if (e.target === wrapEl.value || e.target === svgEl.value) fitView()
}

function toggleLinkMode() {
  linkMode.value = !linkMode.value
  linkFrom.value = null
}

function viewportCenterWorld() {
  const el = wrapEl.value
  if (!el) return { x: 2, y: 2 }
  const rect = el.getBoundingClientRect()
  return screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2)
}

function round2(v) {
  return Math.round(v * 100) / 100
}

function addNode() {
  if (!model.value) return
  const center = viewportCenterWorld()
  const id = `n_${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
  model.value.nodes.push({
    id,
    label: '新节点',
    x: round2(center.x),
    y: round2(center.y),
    w: 1.4,
    h: 0.6,
    shape: 'rectangle',
  })
  selected.value = { type: 'node', id }
  sync()
}

function addEdge(fromId, toId) {
  if (!model.value) return
  model.value.edges.push({
    source: fromId,
    target: toId,
    label: '',
    dashed: props.diagramType === 'composition' || props.diagramType === 'component',
  })
  rerouteEdges()
  selected.value = { type: 'edge', index: model.value.edges.length - 1 }
  sync()
}

function deleteSelected() {
  if (!model.value || !selected.value) return
  const sel = selected.value
  if (sel.type === 'node') {
    model.value.nodes = model.value.nodes.filter((n) => n.id !== sel.id)
    model.value.edges = model.value.edges.filter((e) => e.source !== sel.id && e.target !== sel.id)
    if (model.value.lifelines) {
      model.value.lifelines = model.value.lifelines.filter((l) => l.id !== sel.id)
    }
  } else if (sel.type === 'edge') {
    model.value.edges.splice(sel.index, 1)
  }
  selected.value = null
  sync()
}

function startRename(node) {
  editingId.value = node.id
  editLabel.value = String(node.label || '').split('\n')[0]
  nextTick(() => {
    renameInput.value?.focus()
    renameInput.value?.select()
  })
}

function cancelRename() {
  editingId.value = null
}

function commitRename() {
  if (!editingId.value) return
  const node = model.value?.nodes.find((n) => n.id === editingId.value)
  if (node) {
    const val = editLabel.value.trim()
    if (val) {
      const rest = String(node.label || '').split('\n').slice(1)
      node.label = [val, ...rest].join('\n')
    }
  }
  editingId.value = null
  sync()
}

const renameStyle = computed(() => {
  if (!editingId.value || !model.value) return {}
  const node = model.value.nodes.find((n) => n.id === editingId.value)
  if (!node) return {}
  const factor = K * scale.value
  const width = Math.max(120, node.w * factor)
  const left = node.x * factor + tx.value - width / 2
  const top = node.y * factor + ty.value - 18
  return { left: `${left}px`, top: `${top}px`, width: `${width}px` }
})

function firstLine(s) {
  return String(s || '').split('\n')[0]
}

// 把画布上的几何/标签编辑映射回各类型的语义 data，供微调/导出使用。
function buildSemanticData() {
  const type = props.diagramType
  const base = baseData.value || {}
  const nodes = model.value?.nodes || []
  const edges = model.value?.edges || []
  const byId = {}
  for (const n of nodes) byId[n.id] = n
  const d = JSON.parse(JSON.stringify(base))

  if (type === 'flowchart') {
    d.nodes = nodes.map((n) => {
      const old = (base.nodes || []).find((x) => x.id === n.id) || {}
      return { ...old, id: n.id, label: n.label || '', shape: n.shape || old.shape || 'rectangle' }
    })
    d.edges = edges.map((e) => ({ source: e.source, target: e.target, label: e.label || '' }))
  } else if (type === 'swimlane') {
    const laneIds = new Set((base.lanes || []).map((l) => l.id))
    d.lanes = nodes.filter((n) => laneIds.has(n.id)).map((n) => {
      const old = (base.lanes || []).find((l) => l.id === n.id) || {}
      return { ...old, id: n.id, label: n.label || '' }
    })
    d.nodes = nodes.filter((n) => !laneIds.has(n.id)).map((n) => {
      const old = (base.nodes || []).find((x) => x.id === n.id)
      return {
        ...(old || {}),
        id: n.id,
        label: n.label || '',
        lane_id: old?.lane_id || (base.lanes?.[0]?.id || ''),
        shape: n.shape || old?.shape || 'rectangle',
      }
    })
    d.edges = edges.map((e) => ({ source: e.source, target: e.target, label: e.label || '' }))
  } else if (type === 'composition') {
    d.nodes = nodes.map((n) => {
      const old = (base.nodes || []).find((x) => x.id === n.id) || {}
      const inc = edges.find((e) => e.target === n.id)
      return {
        ...old,
        id: n.id,
        label: n.label || '',
        parent_id: inc ? inc.source : null,
        level: old.level ?? 0,
      }
    })
  } else if (type === 'component') {
    d.components = nodes.map((n) => {
      const old = (base.components || []).find((c) => c.id === n.id) || {}
      return { ...old, id: n.id, label: firstLine(n.label) }
    })
    d.dependencies = edges.map((e, i) => {
      const old = (base.dependencies || []).find((x) => x.from_id === e.source && x.to_id === e.target)
      return {
        ...(old || {}),
        id: old?.id || `dep_${i}_${e.source}_${e.target}`,
        from_id: e.source,
        to_id: e.target,
        label: e.label || '',
      }
    })
  } else if (type === 'architecture') {
    const layerIds = new Set((base.layers || []).map((l) => l.id))
    d.layers = nodes.filter((n) => layerIds.has(n.id)).map((n) => {
      const old = (base.layers || []).find((l) => l.id === n.id) || {}
      return { ...old, id: n.id, label: n.label || '' }
    })
    d.components = nodes.filter((n) => !layerIds.has(n.id)).map((n) => {
      const old = (base.components || []).find((c) => c.id === n.id)
      return {
        ...(old || {}),
        id: n.id,
        label: n.label || '',
        layer_id: old?.layer_id || (base.layers?.[0]?.id || ''),
      }
    })
    d.connections = edges.map((e) => ({ from_id: e.source, to_id: e.target, label: e.label || '' }))
  } else if (type === 'sequence') {
    d.participants = nodes.map((n) => {
      const old = (base.participants || []).find((p) => p.id === n.id) || {}
      return { ...old, id: n.id, label: n.label || '' }
    })
    const used = new Set()
    d.messages = edges.map((e, i) => {
      // 按起止参与者匹配旧消息，避免删除/重排消息后 msg_type/fragment_id 错位
      const candidates = (base.messages || []).filter(
        (m) => m.from_id === e.source && m.to_id === e.target && !used.has(m.id),
      )
      const old = candidates.find((m) => (m.label || '') === (e.label || '')) || candidates[0] || {}
      if (old.id) used.add(old.id)
      return {
        ...old,
        id: old.id || `msg_${i}`,
        from_id: e.source,
        to_id: e.target,
        label: e.label || '',
      }
    })
  }
  return d
}

function sync() {
  if (!model.value) return
  emit('update:data', buildSemanticData())
}

async function download() {
  if (!props.jobId || !props.downloadable) {
    toast('warning', '当前环境无法导出 .vsdx，请在 Windows + Visio 上运行后端')
    return
  }
  try {
    const response = await fetch(downloadUrl(props.jobId))
    if (!response.ok) {
      const body = await response.json().catch(() => ({}))
      throw new Error(body.error || `下载失败 (${response.status})`)
    }
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `diagram-${props.jobId}.vsdx`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (e) {
    toast('error', e.message)
  }
}

function isTypingTarget(el) {
  const tag = el?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el?.isContentEditable
}

function onKeyDown(e) {
  if (e.code === 'Space' && !isTypingTarget(e.target)) {
    spaceDown.value = true
    if (e.target === document.body) e.preventDefault()
  } else if (e.key === 'Escape') {
    if (editingId.value) {
      cancelRename()
    } else if (linkMode.value || linkFrom.value) {
      linkMode.value = false
      linkFrom.value = null
    } else {
      selected.value = null
    }
  }
}

function onKeyUp(e) {
  if (e.code === 'Space') spaceDown.value = false
}

watch(
  () => props.preview,
  (p) => {
    if (p) {
      model.value = clonePreview(p)
      selected.value = null
      editingId.value = null
      linkMode.value = false
      linkFrom.value = null
      tempLink.value = null
      nextTick(() => fitView())
    } else {
      model.value = null
      selected.value = null
    }
  },
  { immediate: true },
)

watch(
  () => props.data,
  (v) => {
    baseData.value = v || null
  },
)

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  if (model.value) nextTick(() => fitView())
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
})
</script>

<style scoped>
.canvas-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--bg-card);
  border: 0.6px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.canvas-toolbar {
  flex: none;
  min-height: 46px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 12px;
  border-bottom: 0.6px solid var(--line-soft);
  background: var(--bg-footer);
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.tool-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 0.6px solid var(--line);
  background: var(--bg-card);
  color: var(--ink-3);
  font-size: 12px;
  transition: color var(--t-fast) ease, border-color var(--t-fast) ease, background var(--t-fast) ease;
}

.tool-btn i {
  font-size: 14px;
}

.tool-btn:hover:not(:disabled) {
  color: var(--tech-cyan);
  border-color: rgba(var(--tech-cyan-rgb), 0.4);
  background: rgba(var(--tech-cyan-rgb), 0.06);
}

.tool-btn.active {
  color: var(--tech-cyan);
  border-color: var(--tech-cyan);
  background: rgba(var(--tech-cyan-rgb), 0.1);
}

.tool-btn.primary {
  color: var(--primary-on);
  background: var(--tech-cyan);
  border-color: var(--tech-cyan);
  font-weight: 600;
}

.tool-btn.primary:hover:not(:disabled) {
  color: var(--primary-on);
  background: var(--tech-cyan);
  opacity: 0.9;
}

.tool-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.zoom-readout {
  font-size: 11px;
  color: var(--ink-4);
  font-family: var(--font-mono);
  min-width: 38px;
  text-align: right;
}

.canvas-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background-color: var(--bg-soft);
  background-image: radial-gradient(circle, var(--line-soft) 1px, transparent 1px);
  background-size: 20px 20px;
  touch-action: none;
  cursor: grab;
}

.canvas-wrap.panning {
  cursor: grabbing;
}

.canvas-wrap.grabbing {
  cursor: grab;
}

.canvas-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  user-select: none;
}

.canvas-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--ink-4);
  text-align: center;
  padding: 24px;
  pointer-events: none;
}

.canvas-empty i {
  font-size: 38px;
  color: var(--ink-5);
}

.empty-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-2);
  font-family: var(--font-display);
}

.empty-hint {
  font-size: 12px;
  color: var(--ink-4);
  max-width: 280px;
  line-height: 1.5;
}

.link-hint {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border-radius: 9999px;
  background: rgba(var(--tech-cyan-rgb), 0.12);
  border: 0.6px solid rgba(var(--tech-cyan-rgb), 0.35);
  color: var(--tech-cyan);
  font-size: 12px;
  pointer-events: none;
  white-space: nowrap;
}

.node-group {
  cursor: move;
}

.node-label {
  font-family: var(--font);
  font-size: 0.18px;
  paint-order: stroke;
  pointer-events: none;
}

.edge-label {
  font-family: var(--font);
  font-size: 0.16px;
  fill: var(--diagram-text-dim);
  pointer-events: none;
}

.frag-label {
  font-family: var(--font);
  font-size: 0.15px;
  fill: var(--diagram-text-dim);
  pointer-events: none;
}

.edge-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 0.18;
  pointer-events: stroke;
  cursor: pointer;
}

.edge-line {
  pointer-events: none;
}

.node-select {
  stroke: var(--tech-cyan);
  stroke-width: 0.035;
  stroke-dasharray: 0.14 0.08;
  pointer-events: none;
}

.node-hit {
  cursor: move;
}

.port {
  fill: var(--bg-card);
  stroke: var(--tech-cyan);
  stroke-width: 0.03;
  pointer-events: all;
  cursor: crosshair;
}

.temp-link {
  stroke: var(--tech-cyan);
  stroke-width: 0.03;
  stroke-dasharray: 0.12 0.08;
  pointer-events: none;
}

.rename-input {
  position: absolute;
  z-index: 5;
  height: 30px;
  padding: 0 8px;
  font-size: 13px;
  color: var(--ink);
  background: var(--bg-card);
  border: 1px solid var(--tech-cyan);
  border-radius: var(--radius-sm);
  box-shadow: 0 0 0 3px rgba(var(--tech-cyan-rgb), 0.18);
}

@media (max-width: 760px) {
  .canvas-toolbar {
    padding: 6px 8px;
  }
  .tool-btn span {
    display: none;
  }
}
</style>
