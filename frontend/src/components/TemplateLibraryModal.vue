<template>
  <UiModal
    :model-value="modelValue"
    title="模板库"
    width="min(680px, 94vw)"
    height="78vh"
    :max-width="680"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <div class="tpl-wrap">
      <div class="tpl-head">
        <span class="tpl-title">选择模板（应用将替换当前画布）</span>
        <button type="button" class="tpl-new" @click="newFromDefault">
          <i class="ri-file-add-line"></i>
          <span>{{ defaultKey ? '新建图纸（默认：' + defaultName + '）' : '新建空白图纸' }}</span>
        </button>
      </div>

      <section v-for="group in groups" :key="group.kind" class="tpl-section">
        <div class="tpl-section-title">{{ group.title }} <small>{{ group.items.length }} 个</small></div>
        <div class="tpl-grid">
          <div v-for="t in group.items" :key="t.key" class="tpl-card">
            <div class="tpl-card-main">
              <span class="tpl-card-name">{{ t.name }}</span>
              <span class="tpl-card-tag">{{ t.group }}</span>
            </div>
            <p class="tpl-card-desc">{{ t.desc }}</p>
            <div class="tpl-card-actions">
              <button type="button" class="tpl-btn primary" @click="applyTemplate(t)">应用</button>
              <button
                type="button"
                class="tpl-btn star"
                :class="{ active: defaultKey === t.key }"
                :title="defaultKey === t.key ? '取消默认模板' : '设为默认模板'"
                @click="toggleDefault(t)"
              >{{ defaultKey === t.key ? '★ 默认' : '☆ 设为默认' }}</button>
            </div>
          </div>
        </div>
      </section>

      <p class="tpl-hint">应用模板后可在画布继续编辑；「新建图纸」未设置默认模板时创建空白图纸。</p>
    </div>
  </UiModal>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import UiModal from './UiModal.vue'
import { byKind } from '../utils/templates.js'
import { getDefaultTemplate, setDefaultTemplate } from '../utils/diagramStore.js'
import { toast } from '../utils/toast.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'apply', 'new'])

const defaultKey = ref(null)

const groups = computed(() => [
  { kind: 'topology', title: '拓扑模板', items: byKind('topology') },
  { kind: 'flow', title: '流程模板', items: byKind('flow') },
])

const defaultName = computed(() => {
  const list = groups.value.flatMap((g) => g.items)
  const t = list.find((x) => x.key === defaultKey.value)
  return t ? t.name : ''
})

watch(() => props.modelValue, (o) => {
  if (o) defaultKey.value = getDefaultTemplate('flowchart')
}, { immediate: true })

function applyTemplate(t) {
  emit('apply', { key: t.key })
  emit('update:modelValue', false)
}

function toggleDefault(t) {
  const next = defaultKey.value === t.key ? null : t.key
  if (setDefaultTemplate('flowchart', next)) {
    defaultKey.value = next
    toast('success', next ? ('已设为默认模板：' + t.name) : '已取消默认模板')
  } else {
    toast('warning', '设置默认模板失败：本地存储不可用')
  }
}

function newFromDefault() {
  emit('new', { key: defaultKey.value })
  emit('update:modelValue', false)
}
</script>

<style scoped>
.tpl-wrap {
  display: flex;
  flex-direction: column;
  gap: 14px;
  height: 100%;
  min-height: 0;
  padding: 18px 22px 22px;
  overflow: auto;
  color: var(--ink-2);
}

.tpl-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.tpl-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.tpl-new {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  font-size: 12px;
  color: var(--tech-cyan);
  background: transparent;
  border: 0.6px solid var(--tech-cyan);
  border-radius: var(--radius-btn, 12px);
  cursor: pointer;
}

.tpl-new:hover {
  background: rgba(var(--tech-cyan-rgb), 0.08);
}

.tpl-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tpl-section-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.tpl-section-title small {
  font-weight: 400;
  color: var(--ink-4);
}

.tpl-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, min-width: 260px);
  gap: 10px;
}

.tpl-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  background: var(--bg-card);
  border: 0.6px solid var(--line);
  border-radius: var(--radius-md, 12px);
}

.tpl-card-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tpl-card-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.tpl-card-tag {
  flex: none;
  font-size: 11px;
  color: var(--ink-4);
}

.tpl-card-desc {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--ink-3, var(--ink-2));
}

.tpl-card-actions {
  display: flex;
  gap: 6px;
  margin-top: 4px;
}

.tpl-btn {
  padding: 4px 10px;
  font-size: 11px;
  border-radius: var(--radius-sm, 8px);
  border: 0.6px solid var(--line);
  background: transparent;
  color: var(--ink-2);
  cursor: pointer;
}

.tpl-btn.primary {
  color: var(--bg-card);
  background: var(--tech-cyan);
  border-color: var(--tech-cyan);
}

.tpl-btn.star.active {
  color: var(--tech-cyan);
  border-color: var(--tech-cyan);
  background: rgba(var(--tech-cyan-rgb), 0.08);
}

.tpl-hint {
  margin: 4px 0 0;
  font-size: 11px;
  color: var(--ink-4);
}
</style>
