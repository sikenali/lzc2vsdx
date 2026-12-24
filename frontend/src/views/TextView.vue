<template>
  <div class="text-page">
    <!-- ── 左：图表分类 ── -->
    <aside class="left-column">
      <div class="type-header">
        <div class="section-title-row">
          <span class="title-bar"></span>
          <span class="title-text">选择图表类型</span>
          <span class="title-desc">单选，发送后按所选类型生成</span>
        </div>
        <div class="selected-count"><span>已选</span><strong>1</strong><span>项</span></div>
      </div>

      <div class="type-list">
        <TypeCard
          v-for="item in types"
          :key="item.key"
          :item="item"
          :active="selected === item.key"
          @select="selected = $event"
        />
      </div>

      <button type="button" class="shape-library-entry" @click="openShapeLibrary">
        <span class="entry-icon"><i class="ri-shape-2-line"></i></span>
        <span class="entry-texts">
          <span class="entry-title">形状图标库</span>
          <span class="entry-desc">6 类线框图形 + 48 款拓扑设备</span>
        </span>
        <span class="entry-count">{{ SHAPE_COUNT }}</span>
      </button>
      <button type="button" class="shape-library-entry library-entry" @click="openLibrary">
        <span class="entry-icon"><i class="ri-folder-2-line"></i></span>
        <span class="entry-texts">
          <span class="entry-title">我的图纸</span>
          <span class="entry-desc">自动保存 · 可命名复用</span>
        </span>
        <span class="entry-count">{{ libraryCount }}</span>
      </button>
      <button type="button" class="shape-library-entry template-entry" @click="openTemplateLib">
        <span class="entry-icon"><i class="ri-layout-2-line"></i></span>
        <span class="entry-texts">
          <span class="entry-title">模板库</span>
          <span class="entry-desc">拓扑 6 · 流程 6 模板</span>
        </span>
        <span class="entry-count">{{ TEMPLATES.length }}</span>
      </button>
    </aside>

    <ShapeLibraryModal v-model="showShapeLibrary" :initial-category="shapeLibraryCategory" />

    <DiagramLibraryModal v-model="showLibrary" :current-doc="currentDoc" :current-title="generatedTitle" :current-diagram-type="generatedType" @open="onLibraryOpen" @changed="onLibraryChanged" />

    <TemplateLibraryModal v-model="showTemplateLib" @apply="onTemplateApply" @new="onTemplateNew" />

    <!-- ── 中：可编辑画布 ── -->
    <main class="middle-column">
      <DiagramCanvas
        :preview="preview"
        :data="diagramData"
        :job-id="jobId"
        :title="generatedTitle"
        :diagram-type="generatedType"
        :downloadable="downloadable"
        :stored-doc="storedDoc"
        @update:data="onDataEdit"
        @update:doc="onDocUpdate"
        @open-result="goResult"
      />
    </main>

    <!-- ── 右：AI 对话 ── -->
    <aside class="right-column">
      <AIChatPanel
        :selected-type="selected"
        :parse-model="model"
        @update:parse-model="model = $event"
        @generated="onGenerated"
        @job-updated="onJobUpdated"
      />
    </aside>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import TypeCard from '../components/TypeCard.vue'
import DiagramCanvas from '../components/DiagramCanvas.vue'
import AIChatPanel from '../components/AIChatPanel.vue'
import ShapeLibraryModal from '../components/ShapeLibraryModal.vue'
import DiagramLibraryModal from '../components/DiagramLibraryModal.vue'
import TemplateLibraryModal from '../components/TemplateLibraryModal.vue'
import { DIAGRAM_ICONS } from '../components/diagramIcons'
import { SHAPE_COUNT } from '../components/shapeLibrary'
import { loadLastInput, loadSession, saveSession } from '../api/store'
import { loadAutosave, saveAutosave, listDocs } from '../utils/diagramStore.js'
import { TEMPLATES, byKey, buildTemplate } from '../utils/templates.js'
import { blankDoc, normalizeDoc } from '../utils/docModel.js'
import { toast } from '../utils/toast.js'

const router = useRouter()

/* §2.3.2 brand 色板对应 6 类图表 */
const types = [
  { key: 'flowchart',    title: '流程图',  desc: '节点流转与分支',  icon: 'ri-flow-chart',         iconColor: 'var(--brand-gold)',  iconBg: 'rgba(255,179,71,0.1)',     svg: DIAGRAM_ICONS.flowchart },
  { key: 'sequence',     title: '时序图',  desc: '参与者消息交互',  icon: 'ri-time-line',          iconColor: 'var(--brand-blue)',  iconBg: 'rgba(74,158,255,0.1)',     svg: DIAGRAM_ICONS.sequence },
  { key: 'composition',  title: '组成图',  desc: '模块构成拆解',    icon: 'ri-stack-line',         iconColor: 'var(--tech-cyan)',    iconBg: 'rgba(var(--tech-cyan-rgb),0.1)', svg: DIAGRAM_ICONS.composition },
  { key: 'component',    title: '关系图',  desc: '实体关联映射',    icon: 'ri-links-line',         iconColor: 'var(--brand-green)',  iconBg: 'rgba(0,168,120,0.1)',      svg: DIAGRAM_ICONS.component },
  { key: 'architecture', title: '架构图',  desc: '分层系统架构',    icon: 'ri-building-2-line',    iconColor: 'var(--ink-3)',        iconBg: 'rgba(148,163,184,0.1)',    svg: DIAGRAM_ICONS.architecture },
  { key: 'swimlane',     title: '泳道图',  desc: '跨角色流程泳道',  icon: 'ri-layout-column-line', iconColor: 'var(--brand-red)',    iconBg: 'rgba(255,77,109,0.1)',     svg: DIAGRAM_ICONS.swimlane },
]
const TYPE_KEYS = types.map((t) => t.key)

const selected = ref('flowchart')
const model = ref('c2vsdx-graph-v2')
const showShapeLibrary = ref(false)
const shapeLibraryCategory = ref('all')
const showLibrary = ref(false)
const showTemplateLib = ref(false)
const libraryCount = ref(0)
const storedDoc = ref(null)
const currentDoc = ref(null)
let autosaveTimer = null
let autosaveWarned = false
let lastDocPayload = null

function openShapeLibrary() {
  // 默认打开当前所选图表类型对应的形状分组
  shapeLibraryCategory.value = selected.value
  showShapeLibrary.value = true
}

function openLibrary() { showLibrary.value = true }
function onLibraryChanged() { libraryCount.value = listDocs().length }
function onLibraryOpen(entry) { applyStoredDoc(entry) }

function openTemplateLib() { showTemplateLib.value = true }

function buildTemplateDoc(key, fallbackTitle) {
  const t = key ? byKey(key) : null
  if (t) {
    const built = buildTemplate(t.key)
    return normalizeDoc({ module: 'flowchart', name: t.name, nodes: built.nodes, edges: built.edges, zones: built.zones }, 'flowchart')
  }
  return normalizeDoc(blankDoc('flowchart', fallbackTitle || '未命名图纸'), 'flowchart')
}

const preview = ref(null)
const diagramData = ref(null)
const jobId = ref(null)
const downloadable = ref(false)
const generatedType = ref('flowchart')
const generatedTitle = ref('')

onMounted(() => {
  const last = loadLastInput()
  if (last?.mode === 'text' && last.diagram_type) {
    selected.value = last.diagram_type
  }
  const saved = loadAutosave()
  if (saved && saved.doc && Array.isArray(saved.doc.nodes) && !preview.value && !storedDoc.value) {
    applyStoredDoc({ title: saved.title, diagramType: saved.diagramType, doc: saved.doc }, { silent: true })
    toast('info', '已恢复上次编辑的图纸')
  }
  libraryCount.value = listDocs().length
})

function onGenerated(payload) {
  storedDoc.value = null
  preview.value = payload.preview
  diagramData.value = payload.data
  jobId.value = payload.jobId
  downloadable.value = !!payload.downloadable
  generatedType.value = payload.diagramType || selected.value
  generatedTitle.value = payload.title || ''
}

function onJobUpdated({ jobId: id, downloadable: canDownload }) {
  if (id === jobId.value) downloadable.value = !!canDownload
}

function onDataEdit(data) {
  diagramData.value = data
  if (jobId.value) {
    saveSession(jobId.value, {
      ...(loadSession(jobId.value) || {}),
      diagram_type: generatedType.value,
      data,
    })
  }
}

function applyStoredDoc(entry, opts = {}) {
  if (!entry || !entry.doc) return
  preview.value = null
  diagramData.value = null
  jobId.value = null
  downloadable.value = false
  const type = entry.diagramType || entry.doc.module || 'flowchart'
  selected.value = type
  generatedType.value = type
  generatedTitle.value = entry.title || entry.doc.name || ''
  storedDoc.value = { doc: entry.doc, title: generatedTitle.value, diagramType: generatedType.value }
  if (!opts.silent) toast('info', '已载入图纸：' + (generatedTitle.value || '未命名图纸'))
}

function onDocUpdate(payload) {
  if (!payload || !payload.doc || !Array.isArray(payload.doc.nodes)) return
  const prevDoc = currentDoc.value
  currentDoc.value = payload.doc
  if (payload.imported && payload.doc !== prevDoc) {
    // 图纸库/自动恢复的文档由 applyStoredDoc 设定权威元数据，避免被旧 doc.name 覆盖
    const fromStore = storedDoc.value && storedDoc.value.doc === payload.doc
    if (!fromStore) {
      const t = payload.doc.module
      if (TYPE_KEYS.includes(t)) { generatedType.value = t; selected.value = t }
      if (payload.doc.name) generatedTitle.value = payload.doc.name
    }
  }
  lastDocPayload = payload
  scheduleAutosave(payload)
}

function writeAutosave(doc, imported) {
  const ok = saveAutosave({
    v: 1,
    updatedAt: Date.now(),
    jobId: jobId.value || null,
    mode: 'text',
    diagramType: generatedType.value,
    title: generatedTitle.value,
    doc,
    imported: !!imported,
  })
  if (!ok && !autosaveWarned) {
    autosaveWarned = true
    toast('warning', '自动保存失败：本地存储不可用或容量不足')
  }
}

function scheduleAutosave(payload) {
  if (autosaveTimer) clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => {
    autosaveTimer = null
    writeAutosave(payload.doc, payload.imported)
  }, 500)
}

function flushAutosave() {
  if (!autosaveTimer) return
  clearTimeout(autosaveTimer)
  autosaveTimer = null
  if (lastDocPayload) writeAutosave(lastDocPayload.doc, lastDocPayload.imported)
}

function onTemplateApply(payload) {
  if (!payload || !payload.key) return
  const t = byKey(payload.key)
  if (!t) return
  const doc = buildTemplateDoc(t.key, t.name)
  applyStoredDoc({ title: t.name, diagramType: 'flowchart', doc }, { silent: true })
  toast('success', '已应用模板：' + t.name)
}

function onTemplateNew(payload) {
  const key = payload && payload.key
  const t = key ? byKey(key) : null
  const title = t ? t.name : '未命名图纸'
  const doc = buildTemplateDoc(key, title)
  applyStoredDoc({ title, diagramType: 'flowchart', doc }, { silent: true })
  toast('info', t ? ('已按模板新建：' + t.name) : '已新建空白图纸')
}

function goResult() {
  if (jobId.value) router.push(`/result/${jobId.value}`)
}

onBeforeUnmount(() => {
  flushAutosave()
})
</script>

<style scoped>
.text-page {
  display: flex;
  align-items: stretch;
  gap: 16px;
  height: calc(100vh - 170px - var(--titlebar-h, 0px));
  min-height: 560px;
}

/* ── 左栏：分类 ── */
.left-column {
  width: 300px;
  flex: none;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding-top: 4px;
}

.type-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  margin-bottom: 10px;
}

.selected-count {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--ink-4);
}

.selected-count strong {
  color: var(--tech-cyan);
  font-weight: 600;
  font-family: var(--font-mono);
}

.type-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 2px;
}

/* ── 左栏：形状图标库入口 ── */
.shape-library-entry {
  flex: none;
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border-radius: var(--radius-md);
  background: var(--bg-card);
  border: 0.6px dashed rgba(var(--tech-cyan-rgb), 0.32);
  text-align: left;
  transition: border-color var(--t-fast) var(--ease-smooth),
              background var(--t-fast) var(--ease-smooth),
              box-shadow var(--t-fast) var(--ease-smooth);
}

.shape-library-entry:hover {
  border-color: var(--tech-cyan);
  background: rgba(var(--tech-cyan-rgb), 0.05);
  box-shadow: var(--glow-xs);
}

.entry-icon {
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: var(--radius-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--tech-cyan-rgb), 0.1);
  color: var(--tech-cyan);
  font-size: 17px;
}

.entry-texts {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.entry-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
  font-family: var(--font-display);
}

.entry-desc {
  font-size: 11px;
  color: var(--ink-4);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.entry-count {
  flex: none;
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--tech-cyan);
  padding: 2px 7px;
  border-radius: 9999px;
  background: rgba(var(--tech-cyan-rgb), 0.1);
}

/* ── 中栏：画布 ── */
.middle-column {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  padding-top: 4px;
}

.middle-column > :deep(.canvas-shell) {
  flex: 1;
}

/* ── 右栏：AI 对话 ── */
.right-column {
  width: 420px;
  flex: none;
  min-height: 0;
  display: flex;
  padding-top: 4px;
}

@media (max-width: 1180px) {
  .left-column { width: 260px; }
  .right-column { width: 360px; }
}

@media (max-width: 960px) {
  .text-page {
    flex-direction: column;
    height: auto;
    min-height: 0;
  }
  .left-column,
  .right-column {
    width: 100%;
    flex: none;
    padding-top: 0;
  }
  .type-list {
    flex-direction: row;
    flex-wrap: wrap;
    overflow: visible;
  }
  .type-list > :deep(.type-card) {
    width: calc(50% - 4px);
  }
  .middle-column {
    height: 480px;
    padding-top: 0;
  }
}
</style>
