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
        <button class="tool-btn" :disabled="!hasSelection" @click="deleteSelected">
          <i class="ri-delete-bin-line"></i><span>删除</span>
        </button>
      </div>
      <div class="toolbar-group">
        <button class="tool-btn" :disabled="!hasGraph || !canUndo" title="撤销（Ctrl+Z）" @click="undo">
          <i class="ri-arrow-go-back-line"></i><span>撤销</span>
        </button>
        <button class="tool-btn" :disabled="!hasGraph || !canRedo" title="重做（Ctrl+Y / Ctrl+Shift+Z）" @click="redo">
          <i class="ri-arrow-go-forward-line"></i><span>重做</span>
        </button>
        <button class="tool-btn" :class="{ active: snapOn }" :disabled="!hasGraph" title="吸附到网格" @click="toggleSnap">
          <i class="ri-magnet-line"></i><span>吸附</span>
        </button>
        <button class="tool-btn" :class="{ active: avoidToggle }" :disabled="!hasGraph" title="交叉避让（拓扑设备连线跳线）" @click="toggleAvoid">
          <i class="ri-route-line"></i><span>交叉避让</span>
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

        <!-- 导入 -->
        <button class="tool-btn" :disabled="false" title="导入图纸：JSON 备份 / SVG / Draw.io / GraphML / Visio VDX" @click="pickImport">
          <i class="ri-upload-2-line"></i><span>导入</span>
        </button>
        <input
          ref="fileInput"
          type="file"
          accept=".json,.svg,.drawio,.graphml,.xml,.vdx"
          style="display:none"
          @change="onImportFile"
        />

        <!-- 导出菜单 -->
        <div class="export-wrap">
          <button class="tool-btn" :disabled="!canExport" @click="exportMenuOpen = !exportMenuOpen">
            <i class="ri-download-line"></i><span>导出 ▾</span>
          </button>
          <div v-if="exportMenuOpen" class="export-menu">
            <div class="export-menu-title">导出格式</div>
            <button data-format="png" @click="doExport('png')"><b>PNG 图片</b><small>高清位图，便于分享</small></button>
            <button data-format="svg" @click="doExport('svg')"><b>SVG 矢量图</b><small>无损缩放，矢量编辑</small></button>
            <button data-format="drawio" @click="doExport('drawio')"><b>Draw.io 文件</b><small>diagrams.net 中可编辑</small></button>
            <button data-format="graphml" @click="doExport('graphml')"><b>GraphML 文件</b><small>yEd 等工具中可编辑</small></button>
            <button data-format="vdx" @click="doExport('vdx')"><b>Visio VDX 文件</b><small>Visio 中可编辑</small></button>
            <button data-format="json" @click="doExport('json')"><b>JSON 图纸备份</b><small>可重新导入本工具</small></button>
          </div>
        </div>

        <button class="tool-btn primary" :disabled="!downloadable || !jobId || importedDoc" @click="download">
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
      @contextmenu="onCanvasContextMenu"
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
          <marker id="canvas-arrow-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10" fill="none" stroke="var(--diagram-line)" stroke-width="1.2" stroke-linejoin="round" />
          </marker>
        </defs>

        <g :transform="`translate(${tx},${ty}) scale(${K * scale})`">
          <!-- 区域框（zones） -->
          <g v-if="model.zones && model.zones.length">
            <g v-for="zone in model.zones" :key="'z' + zone.id">
              <rect
                :x="zone.x" :y="zone.y" :width="zone.w" :height="zone.h"
                rx="0.18"
                :fill="zone.color || 'var(--diagram-fill-soft)'"
                fill-opacity="0.08"
                :stroke="zone.color || 'var(--diagram-line-soft)'"
                stroke-width="0.04"
                stroke-dasharray="0.2 0.14"
              />
              <text :x="zone.x + 0.16" :y="zone.y + 0.28" class="frag-label" :fill="zone.color || 'var(--diagram-text-dim)'">{{ zone.name }}</text>
            </g>
          </g>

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

          <!-- 边：优先按路由引擎输出的 edge.d 绘制，无 d 回落折线 -->
          <g v-for="(edge, i) in model.edges" :key="'e' + i" class="edge-group">
            <path
              v-if="edge.d"
              :d="edge.d"
              class="edge-hit"
              @pointerdown.stop="selectEdge(i, $event)"
            />
            <polyline
              v-else
              :points="pointsAttr(edge)"
              class="edge-hit"
              @pointerdown.stop="selectEdge(i, $event)"
            />
            <path
              v-if="edge.d"
              :d="edge.d"
              class="edge-line"
              fill="none"
              :stroke="isEdgeSelected(i) ? 'var(--tech-cyan)' : edgeStroke(edge)"
              :stroke-width="edge.width ? edge.width / 72 : 0.04"
              :stroke-dasharray="edgeDash(edge)"
              :opacity="edge.opacity != null ? edge.opacity / 100 : 1"
              :marker-end="edgeMarker(edge, 'end')"
              :marker-start="edgeMarker(edge, 'start')"
            />
            <polyline
              v-else
              :points="pointsAttr(edge)"
              class="edge-line"
              fill="none"
              :stroke="isEdgeSelected(i) ? 'var(--tech-cyan)' : edgeStroke(edge)"
              :stroke-width="edge.width ? edge.width / 72 : 0.04"
              :stroke-dasharray="edgeDash(edge)"
              :opacity="edge.opacity != null ? edge.opacity / 100 : 1"
              :marker-end="edgeMarker(edge, 'end')"
              :marker-start="edgeMarker(edge, 'start')"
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
            class="node-group node"
            :data-node-id="node.id"
            @pointerdown.stop="onNodeDown(node, $event)"
            @dblclick.stop="startRename(node)"
          >
            <template v-if="node.iconKey">
              <!-- 图标字形背后的底色/描边：恢复 doc fill/stroke/borderWidth -->
              <rect
                :x="node.x - node.w / 2" :y="node.y - node.h / 2"
                :width="node.w" :height="node.h" rx="0.08"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                :stroke-width="strokeW(node)"
              />
              <svg
                :x="node.x - node.w / 2" :y="node.y - node.h / 2"
                :width="node.w" :height="node.h" :viewBox="node.iconViewBox"
                preserveAspectRatio="xMidYMid meet"
                v-html="node.iconSvg"
              ></svg>
            </template>
            <template v-else-if="node.shape === 'textbox'"></template>
            <template v-else-if="node.shape === 'ellipse'">
              <ellipse
                :cx="node.x" :cy="node.y" :rx="node.w / 2" :ry="node.h / 2"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                :stroke-width="strokeW(node)"
              />
            </template>
            <template v-else-if="node.shape === 'hexagon'">
              <polygon
                :points="hexPoints(node)"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                :stroke-width="strokeW(node)"
              />
            </template>
            <template v-else-if="node.shape === 'parallelogram'">
              <polygon
                :points="parallelogramPoints(node)"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                :stroke-width="strokeW(node)"
              />
            </template>
            <template v-else-if="node.shape === 'document'">
              <path
                :d="documentPath(node)"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                :stroke-width="strokeW(node)"
              />
            </template>
            <template v-else-if="node.shape === 'storage'">
              <rect
                :x="node.x - node.w / 2" :y="node.y - node.h / 2"
                :width="node.w" :height="node.h" :rx="node.w * 0.12"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                :stroke-width="strokeW(node)"
              />
            </template>
            <template v-else-if="node.shape === 'diamond'">
              <polygon
                :points="diamondPoints(node)"
                :fill="node.fill || 'var(--diagram-fill-warn)'"
                :stroke="node.border || 'var(--diagram-border-warn)'"
                :stroke-width="strokeW(node)"
              />
            </template>
            <template v-else-if="node.shape === 'stadium' || node.shape === 'rounded' || node.shape === 'rounded_rectangle'">
              <rect
                :x="node.x - node.w / 2" :y="node.y - node.h / 2"
                :width="node.w" :height="node.h" :rx="Math.min(node.h / 2, 0.3)"
                :fill="node.fill || 'var(--diagram-fill)'"
                :stroke="node.border || 'var(--diagram-border)'"
                :stroke-width="strokeW(node)"
              />
            </template>
            <template v-else>
              <rect
                :x="node.x - node.w / 2" :y="node.y - node.h / 2"
                :width="node.w" :height="node.h"
                :rx="node.shape === 'layer' || node.shape === 'lane' ? 0.1 : 0"
                :fill="node.fill || fillFor(node)"
                :stroke="node.border || borderFor(node)"
                :stroke-width="strokeW(node)"
              />
            </template>

            <text
              v-if="node.label && editingId !== node.id"
              :x="node.x"
              :y="labelY(node)"
              class="node-label"
              :fill="node.text_color || textFor(node)"
              :style="{ fontSize: labelFont(node) + 'px' }"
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

            <!-- 标签命中区：按实际文字包围盒（measureText + 缓存）补齐节点外文字可点 -->
            <rect
              v-if="labelHitRect(node)"
              class="label-hit"
              :x="labelHitRect(node).x"
              :y="labelHitRect(node).y"
              :width="labelHitRect(node).width"
              :height="labelHitRect(node).height"
              fill="transparent"
            />

            <!-- 节点徽章：scope/domain 任意模块；layer 仅架构图（pointer-events:none） -->
            <g
              v-if="badgesFor(node).length"
              class="node-badges"
              :transform="`translate(${node.x + node.w / 2}, ${node.y - node.h / 2})`"
            >
              <g
                v-for="(b, bi) in badgesFor(node)"
                :key="b.key"
                :transform="`translate(${-badgeWidth(b)}, ${0.05 + bi * 0.24})`"
              >
                <rect
                  :width="badgeWidth(b)"
                  height="0.2"
                  rx="0.1"
                  :fill="b.bg"
                  :stroke="b.color"
                  stroke-width="0.012"
                />
                <text
                  :x="badgeWidth(b) / 2"
                  y="0.145"
                  class="badge-label"
                  :fill="b.color"
                  text-anchor="middle"
                >{{ b.text }}</text>
              </g>
            </g>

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
          <!-- 框选 marquee（世界坐标，随缩放/平移自动跟随） -->
          <rect
            v-if="marqueeRect"
            class="marquee-box"
            :x="marqueeRect.x"
            :y="marqueeRect.y"
            :width="marqueeRect.width"
            :height="marqueeRect.height"
            fill="none"
          />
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

      <!-- 节点右键菜单：仅节点命中区右键弹出（空白处不弹） -->
      <div
        v-if="menu"
        class="node-menu"
        :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
        @pointerdown.stop
        @contextmenu.prevent
      >
        <button @click="menuRename"><i class="ri-edit-line"></i><span>重命名</span></button>
        <button @click="menuCopy"><i class="ri-file-copy-line"></i><span>复制</span></button>
        <button @click="menuPaste"><i class="ri-clipboard-line"></i><span>粘贴</span></button>
        <button @click="menuDuplicate"><i class="ri-file-copy-2-line"></i><span>重复</span></button>
        <button class="danger" @click="menuDelete"><i class="ri-delete-bin-line"></i><span>删除</span></button>
      </div>

      <!-- 连线属性浮层：选中连线时显示（Esc/空白/选节点关闭） -->
      <div
        v-if="selectedEdge"
        class="edge-panel"
        :style="edgePanelStyle"
        @pointerdown.stop
        @wheel.stop
        @contextmenu.prevent
      >
        <div class="edge-panel-title">连线属性</div>
        <div class="edge-row">
          <span class="edge-row-label">线型</span>
          <div class="edge-seg">
            <button type="button" :class="{ active: (selectedEdge.style || (selectedEdge.dashed ? 'dashed' : 'solid')) === 'solid' }" @click="setEdgeStyle('solid')">实线</button>
            <button type="button" :class="{ active: (selectedEdge.style || (selectedEdge.dashed ? 'dashed' : 'solid')) === 'dashed' }" @click="setEdgeStyle('dashed')">虚线</button>
            <button type="button" :class="{ active: (selectedEdge.style || (selectedEdge.dashed ? 'dashed' : 'solid')) === 'dotted' }" @click="setEdgeStyle('dotted')">点线</button>
          </div>
        </div>
        <div class="edge-row">
          <span class="edge-row-label">箭头</span>
          <div class="edge-seg">
            <button type="button" :class="{ active: (selectedEdge.arrow || 'end') === 'none' }" @click="setEdgeArrow('none')">无</button>
            <button type="button" :class="{ active: (selectedEdge.arrow || 'end') === 'end' }" @click="setEdgeArrow('end')">终点</button>
            <button type="button" :class="{ active: (selectedEdge.arrow || 'end') === 'start' }" @click="setEdgeArrow('start')">起点</button>
            <button type="button" :class="{ active: (selectedEdge.arrow || 'end') === 'both' }" @click="setEdgeArrow('both')">双向</button>
          </div>
        </div>
        <div v-if="edgeHasTopology(selectedEdge)" class="edge-row">
          <span class="edge-row-label">线缆</span>
          <div class="edge-seg">
            <button type="button" :class="{ active: (selectedEdge.cableType || null) === 'ethernet' }" @click="setEdgeCable('ethernet')">网线</button>
            <button type="button" :class="{ active: (selectedEdge.cableType || null) === 'fiber' }" @click="setEdgeCable('fiber')">光纤</button>
            <button type="button" :class="{ active: (selectedEdge.cableType || null) === 'optical' }" @click="setEdgeCable('optical')">光缆</button>
            <button type="button" :class="{ active: (selectedEdge.cableType || null) === null }" @click="setEdgeCable(null)">无</button>
          </div>
        </div>
        <div v-if="activeModule === 'sequence'" class="edge-row">
          <span class="edge-row-label">消息</span>
          <div class="edge-seg">
            <button type="button" :class="{ active: (selectedEdge.msgType || 'sync') === 'sync' }" @click="setEdgeMsgType('sync')">同步</button>
            <button type="button" :class="{ active: (selectedEdge.msgType || 'sync') === 'async' }" @click="setEdgeMsgType('async')">异步</button>
            <button type="button" :class="{ active: (selectedEdge.msgType || 'sync') === 'return' }" @click="setEdgeMsgType('return')">返回</button>
            <button type="button" :class="{ active: (selectedEdge.msgType || 'sync') === 'self' }" :disabled="selectedEdge.source !== selectedEdge.target" :title="'仅同一参与者的消息可设自调用'" @click="setEdgeMsgType('self')">自调用</button>
          </div>
        </div>
        <div class="edge-row">
          <span class="edge-row-label">标签</span>
          <input class="edge-label-input" :value="edgeLabelDraft" @input="onEdgeLabelInput" @focus="onEdgeLabelFocus" @keydown.enter.prevent="commitEdgeLabel" @keydown.esc.prevent="cancelEdgeLabel" @blur="commitEdgeLabel" @pointerdown.stop spellcheck="false" />
        </div>
        <div class="edge-row">
          <span class="edge-row-label">颜色</span>
          <div class="edge-swatches">
            <button type="button" class="edge-default-btn" :class="{ active: !selectedEdge.color }" @click="setEdgeColor(null)">默认</button>
            <button v-if="edgeColorExtra(selectedEdge)" type="button" class="edge-swatch" :class="{ active: true }" :style="{ background: selectedEdge.color }" @click="setEdgeColor(selectedEdge.color)" />
            <button v-for="c in EDGE_COLORS" :key="c" type="button" class="edge-swatch" :class="{ active: (selectedEdge.color || '') === c }" :style="{ background: c }" @click="setEdgeColor(c)" />
          </div>
        </div>
        <div class="edge-row">
          <span class="edge-row-label">线宽</span>
          <div class="edge-width">
            <button type="button" @click="stepEdgeWidth(-1)">−</button>
            <span class="edge-width-val">{{ selectedEdge.width || 2 }}</span>
            <button type="button" @click="stepEdgeWidth(1)">＋</button>
          </div>
        </div>
      </div>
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
} from '../utils/diagramGeometry.js'
import { downloadUrl } from '../api/client'
import { toast } from '../utils/toast'
import { K, normalizeDoc, docFromCanvas, docToCanvas, edgeExtras, syncCableToDoc } from '../utils/docModel.js'
import { routeAllEdges } from '../utils/diagramRouting.js'
import { isTopologyShape } from './shapeLibrary.js'
import { createSession } from '../utils/canvasSession.js'
import { scope, domain, normalizeMsgType, canvasMsgToDoc, cable, branchColor } from '../utils/diagramMeta.js'
import {
  buildJSON,
  buildSVG,
  buildCanvasSVG,
  buildDrawio,
  buildGraphML,
  buildVDX,
  rasterizePNG,
} from '../utils/exporters.js'
import { parse as parseImport } from '../utils/importers.js'
import { saveText, saveBlob, dataUrlToBlob } from '../utils/fileSave.js'

const props = defineProps({
  preview: { type: Object, default: null },
  data: { type: Object, default: null },
  jobId: { type: String, default: null },
  diagramType: { type: String, default: 'flowchart' },
  downloadable: { type: Boolean, default: false },
  title: { type: String, default: '' },
  storedDoc: { type: Object, default: null },
})
const emit = defineEmits(['update:data', 'update:doc', 'open-result'])

const MIN_SCALE = 0.15
const MAX_SCALE = 5

const wrapEl = ref(null)
const svgEl = ref(null)
const renameInput = ref(null)
const fileInput = ref(null)

const model = ref(null)
const baseData = ref(props.data || null)
const importedDoc = ref(null)
const exportMenuOpen = ref(false)
const selected = ref(null)
const extraSelection = ref([])
const editingId = ref(null)
const editLabel = ref('')
const linkMode = ref(false)
const linkFrom = ref(null)
const tempLink = ref(null)
const spaceDown = ref(false)

const tx = ref(0)
const ty = ref(0)
const scale = ref(1)

const snapOn = ref(true)
const avoidToggle = ref(true)
const menu = ref(null)
const clipboardHas = ref(false)
const historyVersion = ref(0)

let drag = null
let pan = null
let marqueeMoved = false
const marquee = ref(null)

// 会话控制器（纯模块）：撤销/重做、剪贴板、删除、吸附；操作 model.value。
let session = createSession(() => model.value, { snap: snapOn.value, K })

const canUndo = computed(() => { void historyVersion.value; return session.canUndo })
const canRedo = computed(() => { void historyVersion.value; return session.canRedo })

// 切换/导入模型时重建会话，避免旧文档的撤销快照污染新模型。
function resetSession() {
  session = createSession(() => model.value, { snap: snapOn.value, K })
  clipboardHas.value = false
  menu.value = null
  clearSelection()
  historyVersion.value++
}

function pushUndo() {
  session.pushUndo()
  historyVersion.value++
}

function undo() {
  if (!session.canUndo) return
  session.undo()
  historyVersion.value++
  clearSelection()
  rerouteEdges()
  sync()
}

function redo() {
  if (!session.canRedo) return
  session.redo()
  historyVersion.value++
  clearSelection()
  rerouteEdges()
  sync()
}

function toggleSnap() {
  snapOn.value = !snapOn.value
  session.setSnap(snapOn.value)
}

// 交叉避让总开关：与拓扑设备判定取与（spec 5.5）。
const hasTopology = computed(() => (model.value?.nodes || []).some((n) => isTopologyShape(n.iconKey || n.type)))

function avoidOn() {
  return avoidToggle.value && hasTopology.value
}

function toggleAvoid() {
  avoidToggle.value = !avoidToggle.value
  rerouteEdges()
}

const hasGraph = computed(() => !!(model.value && model.value.nodes && model.value.nodes.length))
const activeModule = computed(() => importedDoc.value?.module || props.diagramType)
const canExport = computed(() => hasGraph.value || !!importedDoc.value)

const hasSelection = computed(() => !!selected.value || extraSelection.value.length > 0)

const selectedNode = computed(() => {
  if (selected.value?.type !== 'node' || !model.value) return null
  return model.value.nodes.find((n) => n.id === selected.value.id) || null
})

const EDGE_COLORS = ['#475569', '#2563EB', '#F59E0B', '#16A34A', '#EF4444', '#7C3EDD']

const selectedEdge = computed(() => {
  const s = selected.value
  if (!s || s.type !== 'edge' || !model.value) return null
  return model.value.edges?.[s.index] || null
})

function clearSelection() {
  selected.value = null
  extraSelection.value = []
}

function selectedNodeIds() {
  const ids = []
  if (selected.value?.type === 'node' && selected.value.id != null) ids.push(selected.value.id)
  for (const it of extraSelection.value) {
    if (it.type === 'node' && it.id != null && !ids.includes(it.id)) ids.push(it.id)
  }
  return ids
}

function selectedEdgeIndexes() {
  const out = []
  if (selected.value?.type === 'edge' && selected.value.index != null) out.push(selected.value.index)
  for (const it of extraSelection.value) {
    if (it.type === 'edge' && it.index != null && !out.includes(it.index)) out.push(it.index)
  }
  return out
}

function setSelectionList(list) {
  const items = (list || []).map((it) => (it.type === 'node' ? { type: 'node', id: it.id } : { type: 'edge', index: it.index }))
  if (!items.length) { clearSelection(); return }
  const last = items[items.length - 1]
  selected.value = last
  extraSelection.value = items.slice(0, -1)
}

function toggleSelectionItem(item) {
  const all = []
  if (selected.value) all.push(selected.value)
  for (const it of extraSelection.value) all.push(it)
  const idx = all.findIndex((x) => x.type === item.type && (item.type === 'node' ? x.id === item.id : x.index === item.index))
  if (idx >= 0) all.splice(idx, 1)
  else all.push(item)
  setSelectionList(all)
}

const viewportTick = ref(0)

const edgePanelStyle = computed(() => {
  void viewportTick.value
  const e = selectedEdge.value
  if (!e) return {}
  const p = labelPoint(e)
  const x = tx.value + p.x * K * scale.value
  const y = ty.value + p.y * K * scale.value
  const maxW = wrapEl.value?.clientWidth || 800
  const maxH = wrapEl.value?.clientHeight || 600
  return {
    left: Math.max(8, Math.min(x - 140, maxW - 292)) + 'px',
    top: Math.max(8, Math.min(y - 60, maxH - 260)) + 'px',
  }
})

const edgeLabelDraft = ref('')
const edgeLabelEditing = ref(false)
let edgeLabelEdit = null
watch(selectedEdge, (e) => {
  if (edgeLabelEditing.value && edgeLabelEdit && e !== edgeLabelEdit) {
    // 选择切换时先把待提交文本落回原编辑边，避免 blur 竞态丢文本/串边
    const editingEdge = edgeLabelEdit
    const v = edgeLabelDraft.value
    if (v !== (editingEdge.label || '')) {
      pushUndo()
      editingEdge.label = v
      sync()
    }
    edgeLabelEdit = null
    edgeLabelEditing.value = false
    edgeLabelDraft.value = e?.label || ''
    return
  }
  if (!edgeLabelEditing.value) edgeLabelDraft.value = e?.label || ''
}, { immediate: true })

function onEdgeLabelInput(e) {
  edgeLabelDraft.value = e?.target?.value ?? ''
  if (!edgeLabelEditing.value) {
    const edge = selectedEdge.value
    if (!edge) return
    edgeLabelEdit = edge
    edgeLabelEditing.value = true
  }
}

function onEdgeLabelFocus() {
  const e = selectedEdge.value
  if (!e) return
  edgeLabelEdit = e
  edgeLabelEditing.value = true
}

function edgeHasTopology(edge) {
  if (!edge) return false
  if (edge.cableType) return true
  const ids = [edge.source, edge.target]
  return (model.value?.nodes || []).some((n) => ids.includes(n.id) && isTopologyShape(n.iconKey || n.type))
}

function markEdgeEdited(e, field) {
  e._edited = e._edited || {}
  e._edited[field] = true
}

function setEdgeStyle(style) {
  const e = selectedEdge.value
  if (!e) return
  const cur = e.style || (e.dashed ? 'dashed' : 'solid')
  if (cur === style) return
  pushUndo()
  e.style = style
  e.dashed = style !== 'solid'
  markEdgeEdited(e, 'style')
  sync()
}

function setEdgeArrow(arrow) {
  const e = selectedEdge.value
  if (!e || (e.arrow || 'end') === arrow) return
  pushUndo()
  e.arrow = arrow
  markEdgeEdited(e, 'arrow')
  sync()
}

function setEdgeCable(key) {
  const e = selectedEdge.value
  if (!e || (e.cableType || null) === (key || null)) return
  pushUndo()
  e.cableType = key || null
  if (key) {
    const c = cable(key)
    if (c) { e.color = c.color; e.width = c.width }
  }
  markEdgeEdited(e, 'cableType')
  sync()
}

function setEdgeMsgType(msg) {
  const e = selectedEdge.value
  if (!e || e.msgType === msg) return
  if (msg === 'self' && e.source !== e.target) return
  pushUndo()
  e.msgType = msg
  markEdgeEdited(e, 'msgType')
  if (msg === 'return') {
    if (e.style !== 'dashed') { e.style = 'dashed'; e.dashed = true; markEdgeEdited(e, 'style') }
  } else if (msg === 'sync' || msg === 'async') {
    if (e.style !== 'solid') { e.style = 'solid'; e.dashed = false; markEdgeEdited(e, 'style') }
  }
  rerouteEdges()
  sync()
}

function edgeColorExtra(edge) {
  return !!edge && !!edge.color && !EDGE_COLORS.includes(edge.color)
}

function setEdgeColor(color) {
  const e = selectedEdge.value
  const cur = e && e.color ? e.color : ''
  if (!e || cur === (color || '')) return
  pushUndo()
  e.color = color || null
  markEdgeEdited(e, 'color')
  sync()
}

function stepEdgeWidth(delta) {
  const e = selectedEdge.value
  if (!e) return
  const cur = Number(e.width) || 2
  const next = Math.min(6, Math.max(1, cur + delta))
  if (next === cur) return
  pushUndo()
  e.width = next
  markEdgeEdited(e, 'width')
  sync()
}

function finishEdgeLabelEdit() {
  edgeLabelEdit = null
  edgeLabelEditing.value = false
  edgeLabelDraft.value = selectedEdge.value?.label || ''
}

function commitEdgeLabel() {
  const edit = edgeLabelEdit
  if (!edit) return
  const v = edgeLabelDraft.value
  if (v === (edit.label || '')) return finishEdgeLabelEdit()
  pushUndo()
  edit.label = v
  sync()
  finishEdgeLabelEdit()
}

function cancelEdgeLabel() {
  const e = edgeLabelEdit || selectedEdge.value
  edgeLabelEdit = null
  edgeLabelEditing.value = false
  edgeLabelDraft.value = e?.label || ''
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

function clonePreview(p) {
  const out = JSON.parse(JSON.stringify({
    width: p.width || 8,
    height: p.height || 6,
    nodes: p.nodes || [],
    edges: p.edges || [],
    lifelines: p.lifelines || null,
    fragments: p.fragments || [],
  }))
  for (const e of out.edges || []) e._edited = e._edited || {}
  return out
}

function bounds() {
  const m = model.value
  if (!m) return { minX: 0, minY: 0, maxX: 8, maxY: 6 }
  const nodes = m.nodes || []
  const w = m.width || 8
  const h = m.height || 6
  if (!nodes.length) return { minX: 0, minY: 0, maxX: w, maxY: h }
  let minX = 0, minY = 0, maxX = w, maxY = h
  const add = (x, y) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minY = Math.min(minY, y); maxY = Math.max(maxY, y)
  }
  for (const n of nodes) {
    add(n.x - n.w / 2, n.y - n.h / 2)
    add(n.x + n.w / 2, n.y + n.h / 2)
  }
  for (const z of m.zones || []) { add(z.x, z.y); add(z.x + z.w, z.y + z.h) }
  for (const e of m.edges || []) {
    for (const p of e.points || []) add(p[0], p[1])
  }
  for (const l of m.lifelines || []) { add(l.x, l.y1); add(l.x, l.y2) }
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

// 边描边：显式 color 优先，其次 flowchart 是/否 分支缺省色，最后按线型回退。
function edgeStroke(edge) {
  if (edge.color) return edge.color
  const bc = branchColor(activeModule.value, edge.label)
  if (bc) return bc
  return edge.dashed ? 'var(--diagram-line-soft)' : 'var(--diagram-line)'
}

// 边线型三态 → SVG dasharray（世界单位）；缺 style 回落旧 dashed 布尔。
function edgeDash(edge) {
  const style = edge.style || (edge.dashed ? 'dashed' : 'solid')
  if (style === 'dashed') return '0.14 0.12'
  if (style === 'dotted') return '0.015 0.06'
  return ''
}

// 箭头 marker 选择：arrow 四值 + 消息 async 用开放箭头，其余沿用实心。
function edgeMarker(edge, which) {
  const a = edge.arrow || 'end'
  if (a === 'none') return ''
  const hit = which === 'end' ? (a === 'end' || a === 'both') : (a === 'start' || a === 'both')
  if (!hit) return ''
  return edge.msgType === 'async' ? 'url(#canvas-arrow-open)' : 'url(#canvas-arrow)'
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
  if (selected.value?.type === 'node' && selected.value.id === id) return true
  return extraSelection.value.some((it) => it.type === 'node' && it.id === id)
}

function isEdgeSelected(index) {
  if (selected.value?.type === 'edge' && selected.value.index === index) return true
  return extraSelection.value.some((it) => it.type === 'edge' && it.index === index)
}

function selectNode(id, additive = false) {
  if (additive) { toggleSelectionItem({ type: 'node', id }); return }
  selected.value = { type: 'node', id }
  extraSelection.value = []
}

function selectEdge(index, event) {
  if (event?.button !== undefined && event.button !== 0) return
  if (event?.ctrlKey || event?.shiftKey) { toggleSelectionItem({ type: 'edge', index }); return }
  selected.value = { type: 'edge', index }
  extraSelection.value = []
}

// 按源/目标节点中心重算边折线；时序图保持消息所在行 y，只随参与者横移。
// skipHops：拖拽过程中跳过跨线跳线检测（省掉每帧 O(n²) 采样），松手后再完整重算。
function rerouteEdges({ skipHops = false } = {}) {
  if (!model.value) return
  if (activeModule.value === 'sequence') {
    const byId = {}
    for (const n of model.value.nodes) byId[n.id] = n
    let lastY = 1.6
    model.value.edges = model.value.edges.map((e) => {
      const s = byId[e.source]
      const t = byId[e.target]
      if (!s || !t) return e
      const y = e.points?.length ? e.points[0][1] : lastY
      lastY = Math.max(lastY, y) + 0.5
      const self = e.msgType === 'self' || e.source === e.target
      const pts = self
        ? [[s.x, y], [s.x + 0.64, y], [s.x + 0.64, y + 0.36], [s.x, y + 0.36]]
        : [[s.x, y], [t.x, y]]
      return { ...e, points: pts }
    })
    // 生命线随参与者横移，且延伸覆盖最新消息行
    if (model.value.lifelines) {
      const y2 = Math.max(lastY + 0.3, ...model.value.lifelines.map((l) => l.y2))
      model.value.lifelines = model.value.lifelines.map((l) => {
        const n = byId[l.id]
        return n ? { ...l, x: n.x, y2: Math.max(y2, n.y + n.h / 2 + 0.5) } : l
      })
    }
  } else {
    // 非时序：交给路由引擎（curve/orthogonal/straight + 跨线跳线），K 取全局 72。
    model.value.edges = routeAllEdges(model.value.nodes, model.value.edges, {
      avoid: skipHops ? false : avoidOn(),
    })
  }
}

// 仅重算与指定节点相连的边（拖拽增量路由）；时序图分支本身 O(edges) 复用原逻辑。
function rerouteEdgesForNodes(ids, opts = {}) {
  if (!model.value) return
  if (activeModule.value === 'sequence') { rerouteEdges(opts); return }
  const set = new Set(ids || [])
  if (!set.size) return
  const idxs = []
  model.value.edges.forEach((e, i) => { if (set.has(e.source) || set.has(e.target)) idxs.push(i) })
  if (!idxs.length) return
  const subset = idxs.map((i) => model.value.edges[i])
  const routed = routeAllEdges(model.value.nodes, subset, { avoid: opts.skipHops ? false : avoidOn() })
  idxs.forEach((idx, k) => { model.value.edges[idx] = routed[k] })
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
    clearSelection()
    if (linkMode.value) linkFrom.value = null
    if (hasGraph.value) startMarquee(e)
  }
}

function startMarquee(e) {
  const w = screenToWorld(e.clientX, e.clientY)
  marquee.value = { x1: w.x, y1: w.y, x2: w.x, y2: w.y }
  marqueeMoved = false
  wrapEl.value?.setPointerCapture?.(e.pointerId)
  e.preventDefault()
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
  if (marquee.value) {
    const w = screenToWorld(e.clientX, e.clientY)
    marquee.value.x2 = w.x
    marquee.value.y2 = w.y
    if (Math.abs(marquee.value.x2 - marquee.value.x1) > 0.01 || Math.abs(marquee.value.y2 - marquee.value.y1) > 0.01) {
      marqueeMoved = true
    }
    return
  }
  if (drag) {
    const node = model.value?.nodes.find((n) => n.id === drag.id)
    if (node) {
      const w = screenToWorld(e.clientX, e.clientY)
      if (!drag.moved) pushUndo()
      const nx = round2(session.snapValue(w.x - drag.offX))
      const ny = round2(session.snapValue(w.y - drag.offY))
      if (drag.group && drag.group.length > 1) {
        const dx = nx - drag.baseX
        const dy = ny - drag.baseY
        for (const g of drag.group) {
          const n = model.value?.nodes.find((x) => x.id === g.id)
          if (n) { n.x = round2(g.x + dx); n.y = round2(g.y + dy) }
        }
      } else {
        node.x = nx
        node.y = ny
      }
      drag.moved = true
      rerouteEdgesForNodes(drag.group && drag.group.length > 1 ? drag.group.map((g) => g.id) : [drag.id], { skipHops: true })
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
  if (marquee.value) {
    const m = marquee.value
    if (marqueeMoved) applyMarqueeSelection(m)
    else clearSelection()
    marquee.value = null
    marqueeMoved = false
  }
  if (drag) {
    const moved = drag.moved
    drag = null
    if (moved) {
      // 松手后完整重算一次，补上拖拽期间跳过的跨线跳线。
      rerouteEdges()
      sync()
    }
  }
  if (tempLink.value) {
    const t = tempLink.value
    tempLink.value = null
    const w = screenToWorld(e.clientX, e.clientY)
    const target = nodeAt(w.x, w.y, t.fromId)
    if (target) addEdge(t.fromId, target.id, t.fromPort)
  }
}

const marqueeRect = computed(() => {
  const m = marquee.value
  if (!m) return null
  return {
    x: Math.min(m.x1, m.x2),
    y: Math.min(m.y1, m.y2),
    width: Math.abs(m.x2 - m.x1),
    height: Math.abs(m.y2 - m.y1),
  }
})

function applyMarqueeSelection(m) {
  if (!model.value) return
  const x1 = Math.min(m.x1, m.x2)
  const y1 = Math.min(m.y1, m.y2)
  const x2 = Math.max(m.x1, m.x2)
  const y2 = Math.max(m.y1, m.y2)
  const nodeIds = []
  for (const n of model.value.nodes || []) {
    const l = n.x - n.w / 2, r = n.x + n.w / 2, t = n.y - n.h / 2, b = n.y + n.h / 2
    if (l <= x2 && r >= x1 && t <= y2 && b >= y1) nodeIds.push(n.id)
  }
  const edgeIdxs = []
  const edgelist = model.value.edges || []
  for (let i = 0; i < edgelist.length; i++) {
    const pts = edgelist[i].points || []
    if (!pts.length) continue
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity
    for (const p of pts) { l = Math.min(l, p[0]); r = Math.max(r, p[0]); t = Math.min(t, p[1]); b = Math.max(b, p[1]) }
    if (l <= x2 && r >= x1 && t <= y2 && b >= y1) edgeIdxs.push(i)
  }
  if (!nodeIds.length && !edgeIdxs.length) { clearSelection(); return }
  const primary = nodeIds.length ? { type: 'node', id: nodeIds[0] } : { type: 'edge', index: edgeIdxs[0] }
  selected.value = primary
  const extra = []
  for (const id of nodeIds.slice(1)) extra.push({ type: 'node', id })
  for (const idx of edgeIdxs) {
    if (primary.type === 'edge' && primary.index === idx) continue
    extra.push({ type: 'edge', index: idx })
  }
  extraSelection.value = extra
}

function nodeAt(x, y, excludeId) {
  const nodes = model.value?.nodes || []
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]
    if (n.id === excludeId) continue
    if (Math.abs(x - n.x) <= n.w / 2 && Math.abs(y - n.y) <= n.h / 2) return n
    const lb = labelHitRect(n)
    if (lb && x >= lb.x && x <= lb.x + lb.width && y >= lb.y && y <= lb.y + lb.height) return n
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
  if (e.ctrlKey || e.shiftKey) {
    e.preventDefault()
    toggleSelectionItem({ type: 'node', id: node.id })
    return
  }
  const before = selectedNodeIds()
  const keepMulti = before.length > 1 && before.includes(node.id)
  if (!keepMulti) selectNode(node.id)
  const ids = keepMulti ? selectedNodeIds() : [node.id]
  const group = []
  for (const id of ids) {
    const n = model.value?.nodes.find((x) => x.id === id)
    if (n) group.push({ id, x: n.x, y: n.y })
  }
  const w = screenToWorld(e.clientX, e.clientY)
  drag = { id: node.id, offX: w.x - node.x, offY: w.y - node.y, moved: false, group, baseX: node.x, baseY: node.y }
  wrapEl.value?.setPointerCapture?.(e.pointerId)
}

function onPortDown(node, port, e) {
  if (e.button !== 0) return
  e.preventDefault()
  selectNode(node.id)
  tempLink.value = { fromId: node.id, fromPort: port.name, x1: port.x, y1: port.y, x2: port.x, y2: port.y }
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
  pushUndo()
  const node = {
    id,
    label: '新节点',
    x: round2(session.snapValue(center.x)),
    y: round2(session.snapValue(center.y)),
    w: 1.4,
    h: 0.6,
    shape: 'rectangle',
    fill: undefined,
    border: undefined,
    borderWidth: 2,
    fontSize: 12,
    text_color: undefined,
  }
  model.value.nodes.push(node)
  if (activeModule.value === 'sequence') {
    if (!model.value.lifelines) model.value.lifelines = []
    model.value.lifelines.push({ id, x: node.x, y1: node.y + node.h / 2, y2: node.y + node.h / 2 + 0.5 })
  }
  setSelectionList([{ type: 'node', id }])
  sync()
}

function addEdge(fromId, toId, fromPort) {
  if (!model.value) return
  pushUndo()
  model.value.edges.push({
    source: fromId,
    target: toId,
    label: '',
    dashed: activeModule.value === 'composition' || activeModule.value === 'component',
    route: 'curve',
    fromPort: fromPort || null,
    toPort: null,
    // 每边 avoid 是显式退出开关：新建边不退出，渲染由全局 avoidOn() 决定。
    avoid: true,
  })
  rerouteEdges()
  setSelectionList([{ type: 'edge', index: model.value.edges.length - 1 }])
  sync()
}

function deleteSelected() {
  if (!model.value || !hasSelection.value) return
  const nodeIds = selectedNodeIds()
  const edgeIdxs = selectedEdgeIndexes()
  pushUndo()
  session.deleteMany({ nodes: nodeIds, edges: edgeIdxs })
  clearSelection()
  sync()
}

// 复制选中节点（含相连边）到剪贴板。
function copySelection() {
  const ids = selectedNodeIds()
  if (!ids.length) return
  clipboardHas.value = ids.length > 1 ? session.copyNodes(ids) : session.copy({ type: 'node', id: ids[0] })
}

// 时序图：复制/粘贴出来的参与者需补一条生命线，形状与 addNode 一致。
// 生命线属于视图/组件职责，会话层（canvasSession）保持模块无关。
function appendLifelines(nodes) {
  if (activeModule.value !== 'sequence' || !nodes?.length || !model.value) return
  if (!model.value.lifelines) model.value.lifelines = []
  for (const n of nodes) {
    model.value.lifelines.push({ id: n.id, x: n.x, y1: n.y + n.h / 2, y2: n.y + n.h / 2 + 0.5 })
  }
}

// 粘贴到 point（世界坐标，会话内部再偏移 16/K）；空剪贴板不产生撤销记录。
function pasteAt(point) {
  if (!clipboardHas.value) return
  pushUndo()
  const out = session.paste(point)
  if (!out) return
  appendLifelines(out.nodes)
  const list = (out.nodes || []).map((n) => ({ type: 'node', id: n.id }))
  if (list.length) setSelectionList(list)
  rerouteEdges()
  sync()
}

// 重复选中节点（偏移 16/K，含相连边）。
function duplicateSelection() {
  const ids = selectedNodeIds()
  if (!ids.length) return
  pushUndo()
  if (ids.length === 1) {
    const sel = session.duplicate({ type: 'node', id: ids[0] })
    if (!sel) return
    appendLifelines(model.value?.nodes.filter((n) => n.id === sel.id))
    selected.value = sel
    extraSelection.value = []
  } else {
    const out = session.duplicateNodes(ids)
    if (!out) return
    appendLifelines(out.nodes)
    setSelectionList(out.nodes.map((n) => ({ type: 'node', id: n.id })))
  }
  rerouteEdges()
  sync()
}

// 右键菜单：仅节点命中区弹出（空白处不弹）；菜单坐标相对画布容器。
function onCanvasContextMenu(e) {
  const el = e.target
  const hit = el && typeof el.closest === 'function' ? el.closest('.node') : null
  if (!hit) {
    menu.value = null
    return
  }
  e.preventDefault()
  const id = hit.getAttribute('data-node-id')
  if (!id) return
  selectNode(id)
  const rect = wrapEl.value?.getBoundingClientRect() || { left: 0, top: 0 }
  const w = screenToWorld(e.clientX, e.clientY)
  menu.value = { x: e.clientX - rect.left, y: e.clientY - rect.top, wx: w.x, wy: w.y, nodeId: id }
}

function menuNode() {
  const id = menu.value?.nodeId
  return id ? model.value?.nodes.find((n) => n.id === id) || null : null
}

function menuRename() {
  const node = menuNode()
  menu.value = null
  if (node) startRename(node)
}

function menuCopy() {
  menu.value = null
  copySelection()
}

function menuPaste() {
  const point = menu.value ? { x: menu.value.wx, y: menu.value.wy } : viewportCenterWorld()
  menu.value = null
  pasteAt(point)
}

function menuDuplicate() {
  menu.value = null
  duplicateSelection()
}

function menuDelete() {
  menu.value = null
  deleteSelected()
}

// 节点徽章：scope/domain 任意模块；layer 仅架构图（docToCanvas 对所有模块透传 layer）。
function badgesFor(node) {
  const out = []
  const s = scope(node.scope)
  if (s) out.push({ key: 'scope', text: s.short, color: s.color, bg: s.bg })
  const d = domain(node.domain)
  if (d) out.push({ key: 'domain', text: d.short, color: d.color, bg: d.bg })
  if (activeModule.value === 'architecture' && node.layer) {
    out.push({ key: 'layer', text: String(node.layer), color: '#475569', bg: '#F1F5F9' })
  }
  return out
}

function badgeWidth(b) {
  let w = 0.16
  for (const ch of String(b.text || '')) w += ch.charCodeAt(0) > 255 ? 0.15 : 0.08
  return w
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
      const next = [val, ...rest].join('\n')
      if (next !== node.label) {
        pushUndo()
        node.label = next
      }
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

// 按起止参与者 + 标签匹配旧消息（sequence 语义回填/保存共用）。
function matchOldMessage(messages, source, target, label, used) {
  const candidates = (messages || []).filter(
    (m) => m.from_id === source && m.to_id === target && !used.has(m.id),
  )
  const hit = candidates.find((m) => (m.label || '') === (label || '')) || candidates[0] || null
  if (hit) used.add(hit.id)
  return hit
}

// 生成态时序补全：preview 不带 msg_type，从语义 messages 回填每条消息的原生四态。
function applySequenceMsgTypes() {
  if (!model.value || activeModule.value !== 'sequence') return
  const messages = (props.data || baseData.value || {}).messages || []
  const used = new Set()
  for (const e of model.value.edges) {
    const m = matchOldMessage(messages, e.source, e.target, e.label || '', used)
    e.msgType = m ? normalizeMsgType(m.msg_type) : 'sync'
  }
}

// 把画布上的几何/标签编辑映射回各类型的语义 data，供微调/导出使用。
function buildSemanticData() {
  const type = activeModule.value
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
    d.edges = edges.map((e) => ({ source: e.source, target: e.target, label: e.label || '', ...edgeExtras(e) }))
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
    d.edges = edges.map((e) => ({ source: e.source, target: e.target, label: e.label || '', ...edgeExtras(e) }))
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
        ...edgeExtras(e),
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
    d.connections = edges.map((e) => ({ from_id: e.source, to_id: e.target, label: e.label || '', ...edgeExtras(e) }))
  } else if (type === 'sequence') {
    d.participants = nodes.map((n) => {
      const old = (base.participants || []).find((p) => p.id === n.id) || {}
      return { ...old, id: n.id, label: n.label || '' }
    })
    const used = new Set()
    d.messages = edges.map((e, i) => {
      // 按起止参与者匹配旧消息，避免删除/重排消息后 msg_type/fragment_id 错位
      const old = matchOldMessage(base.messages || [], e.source, e.target, e.label || '', used) || {}
      return {
        ...old,
        id: old.id || `msg_${i}`,
        from_id: e.source,
        to_id: e.target,
        label: e.label || '',
        ...edgeExtras(e),
        msg_type: e.msgType || old.msg_type || 'sync',
      }
    })
  }
  return d
}

function labelY(node) {
  if (node.iconKey || node.iconSvg) return node.y + node.h / 2 - 0.14
  return node.y - textOffset(node)
}

// 描边宽度：doc border（px）→ 世界单位；未指定回落 0.05。
function strokeW(node) {
  return node.borderWidth != null ? Number(node.borderWidth) / K : 0.05
}

// 标签字号：doc fontSize（px）→ 世界单位；未指定回落 0.18。
function labelFont(node) {
  return node.fontSize != null ? Number(node.fontSize) / K : 0.18
}

// 标签文字尺寸测量（Canvas2D measureText + 按 label/font/宽度 缓存）；无 DOM 时字符宽度兜底。
const labelMetricCache = new Map()
let labelMeasureCtx = null

function measureTextWorld(text, fontWorld) {
  const str = String(text || '')
  if (typeof document !== 'undefined') {
    try {
      if (!labelMeasureCtx) {
        const canvas = document.createElement('canvas')
        labelMeasureCtx = canvas.getContext('2d')
      }
      if (labelMeasureCtx) {
        labelMeasureCtx.font = `${Math.max(1, fontWorld * K)}px sans-serif`
        const px = labelMeasureCtx.measureText(str).width
        if (px > 0) return px / K
      }
    } catch {}
  }
  // 兜底：全角按 0.9 字宽、半角按 0.55 字宽
  let w = 0
  for (const ch of str) {
    const c = ch.codePointAt(0) || 0
    const wide = (c >= 0x1100 && c <= 0x115F) || (c >= 0x2E80 && c <= 0xA4CF) || (c >= 0xAC00 && c <= 0xD7A3) || (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFE30 && c <= 0xFE4F) || (c >= 0xFF00 && c <= 0xFFEF) || c >= 0x20000
    w += wide ? fontWorld * 0.9 : fontWorld * 0.55
  }
  return w
}

function labelMetric(node) {
  if (!node || !node.label) return null
  const key = `${node.label}|${node.fontSize ?? ''}|${node.w}`
  let m = labelMetricCache.get(key)
  if (!m) {
    const fs = labelFont(node)
    const lines = wrap(node.label, node.w)
    let maxW = 0
    for (const line of lines) maxW = Math.max(maxW, measureTextWorld(line, fs))
    const w = Math.max(0.25, maxW)
    const h = (lines.length - 1) * 0.26 + fs * 1.2
    m = { dx: -w / 2, dy: -fs * 0.85, w, h }
    labelMetricCache.set(key, m)
  }
  return m
}

function labelHitRect(node) {
  if (!node || !node.label || editingId.value === node.id) return null
  const m = labelMetric(node)
  if (!m) return null
  return { x: node.x + m.dx, y: labelY(node) + m.dy, width: m.w, height: m.h }
}



function emitDocUpdate() {
  if (!model.value) return
  const doc = importedDoc.value || docFromCanvas(model.value, props.data || baseData.value, activeModule.value, props.title)
  if (!doc) return
  emit('update:doc', { doc, imported: !!importedDoc.value })
}

function sync() {
  if (!model.value) return
  if (importedDoc.value) {
    syncDocFromModel()
    emitDocUpdate()
    return // 导入模式不写后端语义 data
  }
  emit('update:data', buildSemanticData())
  emitDocUpdate()
}

// 导入模式下，把画布上的编辑同步回独立文档（保留 zones 与未知字段）。
function syncDocFromModel() {
  if (!importedDoc.value || !model.value) return
  const doc = importedDoc.value
  const oldNodes = {}
  for (const n of doc.nodes) oldNodes[n.id] = n
  doc.nodes = model.value.nodes.map((n) => {
    const old = oldNodes[n.id]
    const base = old || {}
    return {
      ...base,
      id: n.id,
      type: base.type || n.type || n.shape || 'rectangle',
      x: round2((n.x - n.w / 2) * K),
      y: round2((n.y - n.h / 2) * K),
      w: round2(n.w * K),
      h: round2(n.h * K),
      label: n.label == null ? '' : String(n.label),
      fill: n.fill || base.fill || '#FFFFFF',
      stroke: n.border || base.stroke || '#D9D2C2',
      border: base.border == null ? (n.borderWidth || 2) : base.border,
      fontSize: n.fontSize == null ? (base.fontSize || 12) : Number(n.fontSize),
      textColor: n.text_color || base.textColor || '#3A3A3A',
      scope: base.scope == null ? null : base.scope,
      domain: base.domain == null ? null : base.domain,
    }
  })

  const oldEdges = {}
  for (const e of doc.edges) oldEdges[e.id] = e
  doc.edges = model.value.edges.map((e, i) => {
    const old = e.id ? oldEdges[e.id] : null
    const base = old || {}
    const seqY = activeModule.value === 'sequence' && e.points?.length
      ? round2(e.points[0][1] * K)
      : (base.seqY == null ? null : Number(base.seqY))
    // 稳定 id：生成一次并写回画布边，避免每次导出重新生成
    if (!e.id) e.id = base.id || `e_${i}_${Date.now().toString(36)}`
    return {
      ...base,
      id: e.id,
      from: e.source,
      to: e.target,
      label: e.label == null ? '' : String(e.label),
      style: e.style || base.style || (e.dashed ? 'dashed' : 'solid'),
      width: e.width == null ? (base.width || 2) : Number(e.width),
      color: e._edited && e._edited.color
        ? (e.color || branchColor(activeModule.value, e.label) || base.color || '#C9C2B4')
        : (e.color || base.color || '#C9C2B4'),
      opacity: base.opacity == null ? 100 : Number(base.opacity),
      ...syncCableToDoc(e, base),
      ...(e._edited && e._edited.msgType
        ? { msgType: canvasMsgToDoc(e.msgType) }
        : (base.msgType != null ? { msgType: base.msgType } : {})),
      arrow: e.arrow || base.arrow || 'end',
      route: e.route || base.route || 'curve',
      fromPort: e.fromPort || null,
      toPort: e.toPort || null,
      avoid: e.avoid !== false,
      seqY,
    }
  })
  // zones 与顶层未知字段保持不变
  importedDoc.value = doc
}

function pickImport() {
  fileInput.value?.click()
}

function applyImportedDoc(doc, format) {
  importedDoc.value = doc
  model.value = docToCanvas(doc)
  resetSession()
  clearSelection()
  editingId.value = null
  linkMode.value = false
  linkFrom.value = null
  tempLink.value = null
  exportMenuOpen.value = false
  rerouteEdges()
  nextTick(() => fitView())
  toast('success', `已导入 ${String(format || '').toUpperCase()} 文件：${doc.name}`)
  emitDocUpdate()
}

function onImportFile(event) {
  const file = event.target?.files?.[0]
  if (event.target) event.target.value = ''
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    try {
      const res = parseImport(String(reader.result || ''), file.name)
      applyImportedDoc(normalizeDoc(res.doc, activeModule.value), res.format)
    } catch (err) {
      toast('error', `导入失败（${file.name}）：${err?.message || err}。可导入格式：JSON / SVG / Draw.io / GraphML / Visio VDX`)
    }
  }
  reader.onerror = () => toast('error', `读取文件失败：${file.name}`)
  reader.readAsText(file, 'utf-8')
}

function getExportDoc() {
  if (importedDoc.value) return importedDoc.value
  return docFromCanvas(model.value, baseData.value, activeModule.value, props.title)
}

function saveBuilt(out) {
  if (!out) throw new Error('不支持的导出格式')
  saveText(out.filename, out.content, out.mime)
  toast('success', `已导出：${out.filename}`)
}

function doExport(format) {
  exportMenuOpen.value = false
  if (!canExport.value || !model.value) {
    toast('warning', '当前画布没有可导出的图形')
    return
  }
  try {
    const doc = getExportDoc()
    if (format === 'png') {
      const built = buildCanvasSVG(doc, svgEl.value, bounds())
      rasterizePNG(built, 2, (dataUrl, err) => {
        if (!dataUrl) { toast('error', `PNG 导出失败：${err || '未知错误'}`); return }
        dataUrlToBlob(dataUrl).then((blob) => {
          const name = built.filename.replace(/\.svg$/i, '.png')
          saveBlob(name, blob)
          toast('success', `已导出：${name}`)
        }).catch((e) => toast('error', `PNG 导出失败：${e?.message || e}`))
      })
      return
    }
    let out
    switch (format) {
      case 'svg': out = buildCanvasSVG(doc, svgEl.value, bounds()); break
      case 'json': out = buildJSON(doc); break
      case 'drawio': out = buildDrawio(doc); break
      case 'graphml': out = buildGraphML(doc); break
      case 'vdx': out = buildVDX(doc); break
      default: out = null
    }
    saveBuilt(out)
  } catch (e) {
    toast('error', `导出失败：${e?.message || e}`)
  }
}

async function download() {
  if (importedDoc.value) {
    toast('info', '导入的文档不含后端任务，请使用「导出 ▾」')
    return
  }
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
    return
  }
  // 输入框/可编辑区域聚焦时全部快捷键短路。
  if (isTypingTarget(e.target)) return
  if (e.key === 'Escape') {
    if (menu.value) {
      menu.value = null
    } else if (exportMenuOpen.value) {
      exportMenuOpen.value = false
    } else if (editingId.value) {
      cancelRename()
    } else if (linkMode.value || linkFrom.value) {
      linkMode.value = false
      linkFrom.value = null
    } else {
      clearSelection()
    }
    return
  }
  const mod = e.ctrlKey || e.metaKey
  const key = String(e.key || '').toLowerCase()
  if (mod && key === 'z') {
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
    return
  }
  if (mod && key === 'y') {
    e.preventDefault()
    redo()
    return
  }
  if (mod && key === 'c') {
    e.preventDefault()
    copySelection()
    return
  }
  if (mod && key === 'v') {
    e.preventDefault()
    pasteAt(viewportCenterWorld())
    return
  }
  if (mod && key === 'd') {
    e.preventDefault()
    duplicateSelection()
    return
  }
  // 焦点在按钮/链接/可编辑控件上时，Enter/F2/Delete 属于控件自身行为，不劫持。
  // 注意不要并入 isTypingTarget：否则按钮点击后 Ctrl+Z/C/V 也会失效。
  if (e.target?.closest?.('button, a, [role="button"], [contenteditable]')) return
  if (key === 'delete' || key === 'backspace') {
    if (!selected.value) return
    e.preventDefault()
    deleteSelected()
    return
  }
  if (key === 'f2' || key === 'enter') {
    if (!selectedNode.value) return
    e.preventDefault()
    startRename(selectedNode.value)
  }
}

function onKeyUp(e) {
  if (e.code === 'Space') spaceDown.value = false
}

watch(
  () => props.preview,
  (p) => {
    if (p) {
      importedDoc.value = null
      exportMenuOpen.value = false
      model.value = clonePreview(p)
      resetSession()
      clearSelection()
      editingId.value = null
      linkMode.value = false
      linkFrom.value = null
      tempLink.value = null
      if (activeModule.value === 'sequence') applySequenceMsgTypes()
      rerouteEdges()
      emitDocUpdate()
      nextTick(() => fitView())
    } else {
      model.value = null
      resetSession()
      clearSelection()
    }
  },
  { immediate: true },
)

watch(
  () => props.data,
  (v) => {
    baseData.value = v || null
    if (model.value && !importedDoc.value && activeModule.value === 'sequence') {
      applySequenceMsgTypes()
      rerouteEdges()
    }
    if (model.value && !importedDoc.value) emitDocUpdate()
  },
)

watch(
  () => props.storedDoc,
  (s) => {
    if (!s || !s.doc) return
    const doc = normalizeDoc(s.doc, s.diagramType || props.diagramType || 'flowchart')
    importedDoc.value = doc
    model.value = docToCanvas(doc)
    resetSession()
    clearSelection()
    editingId.value = null
    linkMode.value = false
    linkFrom.value = null
    tempLink.value = null
    exportMenuOpen.value = false
    rerouteEdges()
    nextTick(() => fitView())
    emitDocUpdate()
  },
  { immediate: true },
)

function onDocClick(e) {
  if (exportMenuOpen.value && !e.target?.closest?.('.export-wrap')) {
    exportMenuOpen.value = false
  }
  if (menu.value && !e.target?.closest?.('.node-menu')) {
    menu.value = null
  }
}

function onWindowResize() {
  viewportTick.value++
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('resize', onWindowResize)
  document.addEventListener('click', onDocClick)
  if (model.value) nextTick(() => fitView())
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('resize', onWindowResize)
  document.removeEventListener('click', onDocClick)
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

.export-wrap {
  position: relative;
}

.export-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 20;
  width: 232px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  background: var(--bg-card);
  border: 0.6px solid var(--line);
  border-radius: var(--radius-md);
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
}

.export-menu-title {
  font-size: 10.5px;
  font-weight: 750;
  color: var(--ink-3);
  padding: 6px 8px 4px;
  letter-spacing: 0.5px;
}

.export-menu button {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  width: 100%;
  padding: 7px 9px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.export-menu button:hover {
  background: rgba(var(--tech-cyan-rgb), 0.08);
}

.export-menu button b {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.export-menu button small {
  font-size: 10.5px;
  color: var(--ink-4);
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

.node-hit,
.label-hit {
  cursor: move;
}

.marquee-box {
  fill: rgba(var(--tech-cyan-rgb), 0.06);
  stroke: var(--tech-cyan);
  stroke-width: 0.03;
  stroke-dasharray: 0.12 0.08;
  pointer-events: none;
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

.node-badges {
  pointer-events: none;
}

.badge-label {
  font-family: var(--font);
  font-size: 0.12px;
  font-weight: 700;
  pointer-events: none;
}

.node-menu {
  position: absolute;
  z-index: 30;
  min-width: 132px;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 1px;
  background: var(--bg-card);
  border: 0.6px solid var(--line);
  border-radius: var(--radius-md);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.16);
}

.node-menu button {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 9px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-2);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.node-menu button i {
  font-size: 14px;
  color: var(--ink-4);
}

.node-menu button:hover {
  background: rgba(var(--tech-cyan-rgb), 0.08);
  color: var(--tech-cyan);
}

.node-menu button.danger:hover {
  background: rgba(220, 38, 38, 0.08);
  color: #DC2626;
}

.edge-panel {
  position: absolute;
  z-index: 30;
  width: 280px;
  padding: 10px 12px;
  background: var(--bg-card);
  border: 0.6px solid var(--line);
  border-radius: var(--radius-md);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.16);
  font-size: 12px;
  color: var(--ink-2);
}

.edge-panel-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
  margin-bottom: 4px;
}

.edge-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}

.edge-row-label {
  flex: none;
  width: 32px;
  color: var(--ink-4);
  font-size: 11px;
}

.edge-seg {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.edge-seg button,
.edge-width button {
  padding: 2px 8px;
  font-size: 11px;
  background: transparent;
  border: 0.6px solid var(--line);
  border-radius: var(--radius-sm);
  color: var(--ink-2);
  cursor: pointer;
}

.edge-seg button:hover,
.edge-width button:hover {
  border-color: var(--tech-cyan);
  color: var(--tech-cyan);
}

.edge-seg button.active {
  border-color: var(--tech-cyan);
  background: rgba(var(--tech-cyan-rgb), 0.08);
  color: var(--tech-cyan);
}

.edge-seg button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.edge-label-input {
  flex: 1;
  min-width: 0;
  padding: 2px 6px;
  font-size: 11px;
  color: inherit;
  background: var(--bg-card);
  border: 0.6px solid var(--line);
  border-radius: var(--radius-sm);
}

.edge-swatches {
  display: flex;
  gap: 6px;
}

.edge-default-btn {
  padding: 2px 8px;
  font-size: 11px;
  background: transparent;
  border: 0.6px solid var(--line);
  border-radius: var(--radius-sm);
  color: var(--ink-2);
  cursor: pointer;
}

.edge-default-btn.active {
  border-color: var(--tech-cyan);
  background: rgba(var(--tech-cyan-rgb), 0.08);
  color: var(--tech-cyan);
}

.edge-swatch {
  width: 18px;
  height: 18px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid var(--line);
  cursor: pointer;
}

.edge-swatch.active {
  outline: 2px solid var(--tech-cyan);
  outline-offset: 1px;
}

.edge-width {
  display: flex;
  align-items: center;
  gap: 6px;
}

.edge-width-val {
  min-width: 18px;
  text-align: center;
  color: var(--ink-2);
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
