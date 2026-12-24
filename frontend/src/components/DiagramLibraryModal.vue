<template>
  <UiModal
    :model-value="modelValue"
    title="我的图纸"
    width="min(560px, 92vw)"
    height="70vh"
    :max-width="560"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <div class="lib-wrap">
      <div class="lib-head">
        <span class="lib-title">已保存的图纸</span>
        <button
          type="button"
          class="lib-save"
          :disabled="!currentDoc || !Array.isArray(currentDoc.nodes)"
          @click="saveCurrent"
        >
          <i class="ri-save-line"></i><span>保存当前画布</span>
        </button>
      </div>

      <div v-if="entries.length" class="lib-list">
        <div v-for="it in entries" :key="it.id" class="lib-item">
          <template v-if="renameId === it.id">
            <input
              class="lib-rename-input"
              :ref="setRenameInput"
              v-model="renameText"
              spellcheck="false"
              @keydown.enter.prevent="commitRename(it)"
              @keydown.esc.prevent="cancelRename"
              @blur="commitRename(it)"
              @pointerdown.stop
            />
          </template>
          <template v-else>
            <span class="lib-item-title">{{ it.title || '未命名图纸' }}</span>
            <span class="lib-badge">{{ moduleLabel(it.module || (it.doc && it.doc.module) || 'flowchart') }}</span>
            <span class="lib-time">{{ relTime(it.updatedAt) }}</span>
          </template>
          <div class="lib-actions">
            <button type="button" class="lib-btn" @click="openItem(it)">打开</button>
            <button v-if="renameId !== it.id" type="button" class="lib-btn" @click="startRename(it)">重命名</button>
            <button type="button" class="lib-btn danger" @click="removeItem(it)">删除</button>
          </div>
        </div>
      </div>
      <p v-else class="lib-empty">还没有保存的图纸。先在画布上编辑，再点「保存当前画布」。</p>
    </div>
  </UiModal>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue'
import UiModal from './UiModal.vue'
import { moduleLabel, normalizeDoc } from '../utils/docModel.js'
import { listDocs, saveDoc, deleteDoc, renameDoc } from '../utils/diagramStore.js'
import { toast } from '../utils/toast.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  currentDoc: { type: Object, default: null },
  currentTitle: { type: String, default: '' },
  currentDiagramType: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'open', 'changed'])

let renameInputEl = null
function setRenameInput(el) { if (el) renameInputEl = el }

const entries = ref([])
const renameId = ref(null)
const renameText = ref('')

function reload() { entries.value = listDocs() }
function resetInline() { renameId.value = null; renameText.value = '' }
watch(() => props.modelValue, (o) => { if (o) { reload(); resetInline() } }, { immediate: true })

function relTime(ts) {
  const t = Number(ts) || 0
  if (!t) return '—'
  const d = Date.now() - t
  if (d < 60000) return '刚刚'
  if (d < 3600000) return `${Math.floor(d / 60000)} 分钟前`
  if (d < 86400000) return `${Math.floor(d / 3600000)} 小时前`
  return new Date(t).toISOString().slice(0, 10)
}

function saveCurrent() {
  if (!props.currentDoc || !Array.isArray(props.currentDoc.nodes)) return
  const d = normalizeDoc(props.currentDoc, props.currentDiagramType || 'flowchart')
  const entry = {
    id: 'd_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
    title: props.currentTitle || d.name || '未命名图纸',
    diagramType: props.currentDiagramType || d.module || 'flowchart',
    module: d.module,
    updatedAt: Date.now(),
    doc: d,
  }
  const r = saveDoc(entry)
  if (r.ok) {
    toast('success', r.dropped ? '已保存（已自动清理最旧图纸）' : '已保存到图纸库')
    emit('changed')
    reload()
  } else {
    toast('warning', '保存失败：本地存储不可用或容量不足')
  }
}

function openItem(it) {
  emit('open', it)
  emit('update:modelValue', false)
}

function startRename(it) {
  renameId.value = it.id
  renameText.value = it.title || ''
  nextTick(() => {
    if (renameInputEl && typeof renameInputEl.focus === 'function') renameInputEl.focus()
  })
}

function commitRename(it) {
  if (renameId.value !== it.id) return
  const t = String(renameText.value || '').trim()
  if (!t) { resetInline(); return }
  if (renameDoc(it.id, t)) {
    toast('success', '已重命名')
    emit('changed')
    reload()
  }
  resetInline()
}

function cancelRename() {
  resetInline()
}

function removeItem(it) {
  if (deleteDoc(it.id)) {
    toast('info', '已删除该图纸')
    emit('changed')
    reload()
  }
}
</script>

<style scoped>
.lib-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
  min-height: 0;
  padding: 18px 22px 22px;
  overflow: auto;
  color: var(--ink-2);
}

.lib-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.lib-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.lib-save {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  font-size: 12px;
  color: var(--bg-card);
  background: var(--tech-cyan);
  border: 0;
  border-radius: var(--radius-btn, 12px);
  cursor: pointer;
}

.lib-save:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.lib-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lib-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--bg-card);
  border: 0.6px solid var(--line);
  border-radius: var(--radius-md, 12px);
}

.lib-item-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  color: var(--ink);
}

.lib-badge,
.lib-time {
  flex: none;
  font-size: 11px;
  color: var(--ink-4);
}

.lib-actions {
  display: flex;
  gap: 6px;
}

.lib-btn {
  padding: 3px 8px;
  font-size: 11px;
  color: var(--ink-2);
  background: transparent;
  border: 0.6px solid var(--line);
  border-radius: var(--radius-sm, 8px);
  cursor: pointer;
}

.lib-btn:hover {
  border-color: var(--tech-cyan);
  color: var(--tech-cyan);
}

.lib-btn.danger:hover {
  border-color: var(--red);
  color: var(--red);
}

.lib-rename-input {
  flex: 1;
  min-width: 0;
  padding: 3px 8px;
  font-size: 13px;
  color: inherit;
  background: var(--bg-card);
  border: 0.6px solid var(--tech-cyan);
  border-radius: var(--radius-sm, 8px);
}

.lib-empty {
  margin: 24px 0 0;
  font-size: 12px;
  color: var(--ink-4);
  text-align: center;
}
</style>
