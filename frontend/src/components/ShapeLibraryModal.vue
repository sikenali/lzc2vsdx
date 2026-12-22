<template>
  <UiModal
    :model-value="modelValue"
    title="形状图标库"
    width="min(1080px, 94vw)"
    :max-width="1080"
    height="86vh"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="shape-lib">
      <header class="shape-lib-header">
        <div class="shape-lib-heading">
          <span class="shape-lib-title"><i class="ri-shape-2-line"></i> 形状图标库</span>
          <span class="shape-lib-sub">
            TuoPu 线框图形 + 新增 SVG · 独立图标库，可浏览/复制，不参与 VSDX 导出
          </span>
        </div>
        <button type="button" class="shape-lib-close" aria-label="关闭图标库" @click="close">
          <i class="ri-close-line"></i>
        </button>
      </header>

      <div class="shape-lib-tabs" role="tablist" aria-label="图标分类">
        <button
          type="button"
          role="tab"
          class="shape-lib-tab"
          :class="{ active: activeCategory === 'all' }"
          :aria-selected="activeCategory === 'all'"
          @click="setCategory('all')"
        >
          <span>全部</span><em>{{ SHAPE_COUNT }}</em>
        </button>
        <button
          v-for="cat in SHAPE_CATEGORIES"
          :key="cat.key"
          type="button"
          role="tab"
          class="shape-lib-tab"
          :class="{ active: activeCategory === cat.key }"
          :aria-selected="activeCategory === cat.key"
          @click="setCategory(cat.key)"
        >
          <span>{{ cat.label }}</span><em>{{ SHAPE_LIBRARY[cat.key].length }}</em>
        </button>
      </div>

      <div class="shape-lib-toolbar">
        <label class="shape-lib-search">
          <i class="ri-search-line"></i>
          <input
            v-model.trim="query"
            type="search"
            placeholder="搜索图标名称或 type，如 router / 数据库 / 泳道"
            aria-label="搜索图标"
          />
        </label>
        <span class="shape-lib-count">共 {{ filtered.length }} 个图标</span>
      </div>

      <div class="shape-lib-body">
        <div ref="gridEl" class="shape-lib-grid-wrap">
          <div v-if="filtered.length" class="shape-lib-grid">
            <ShapeCard
              v-for="item in filtered"
              :key="`${item.category}:${item.key}`"
              :item="item"
              :active="selected && selected.category === item.category && selected.key === item.key"
              @select="selected = item"
              @copy="copySvg(item)"
            />
          </div>
          <div v-else class="shape-lib-empty">
            <i class="ri-search-eye-line"></i>
            <p>没有匹配的图标</p>
            <span>换个关键词，或切换到「全部」查看</span>
          </div>
        </div>

        <aside class="shape-lib-detail" aria-live="polite">
          <template v-if="selected">
            <div class="shape-lib-detail-preview">
              <span class="shape-lib-detail-svg" v-html="selected.svg"></span>
            </div>
            <div class="shape-lib-detail-name">{{ selected.name }}</div>
            <div class="shape-lib-detail-key">{{ selected.key }}</div>
            <dl class="shape-lib-detail-meta">
              <div>
                <dt>分类</dt>
                <dd>{{ categoryLabel(selected.category) }}</dd>
              </div>
              <div v-if="selected.group">
                <dt>分组</dt>
                <dd>{{ selected.group }}</dd>
              </div>
              <div>
                <dt>来源</dt>
                <dd>{{ selected.source === 'tuopu' ? 'TuoPu 复用' : '按 TuoPu 规则新增' }}</dd>
              </div>
            </dl>
            <button type="button" class="shape-lib-copy" @click="copySvg(selected)">
              <i class="ri-file-copy-line"></i>
              <span>复制 SVG</span>
            </button>
            <p class="shape-lib-detail-hint">双击任意卡片也可复制；SVG 使用独立渐变 ID，可直接粘贴到设计稿或 HTML 中。</p>
          </template>
          <div v-else class="shape-lib-detail-empty">
            <i class="ri-cursor-line"></i>
            <p>选择左侧任意图标</p>
            <span>查看放大预览并复制 SVG</span>
          </div>
        </aside>
      </div>
    </div>
  </UiModal>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import UiModal from './UiModal.vue'
import ShapeCard from './ShapeCard.vue'
import { SHAPE_CATEGORIES, SHAPE_ITEMS, SHAPE_LIBRARY, SHAPE_COUNT } from './shapeLibrary'
import { toast } from '../utils/toast'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  initialCategory: { type: String, default: 'all' },
})
const emit = defineEmits(['update:modelValue'])

const activeCategory = ref('all')
const query = ref('')
const selected = ref(null)
const gridEl = ref(null)

const CATEGORY_LABELS = Object.fromEntries(SHAPE_CATEGORIES.map((c) => [c.key, c.label]))

function categoryLabel(key) {
  return CATEGORY_LABELS[key] || key
}

const filtered = computed(() => {
  const base = activeCategory.value === 'all'
    ? SHAPE_ITEMS
    : (SHAPE_LIBRARY[activeCategory.value] || [])
  const q = query.value.toLowerCase()
  if (!q) return base
  return base.filter((item) =>
    item.name.toLowerCase().includes(q) ||
    item.key.toLowerCase().includes(q) ||
    String(item.group || '').toLowerCase().includes(q),
  )
})

function setCategory(key) {
  activeCategory.value = key
}

function close() {
  emit('update:modelValue', false)
}

async function copySvg(item) {
  if (!item) return
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(item.svg)
    } else {
      const ta = document.createElement('textarea')
      ta.value = item.svg
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    toast('success', `已复制「${item.name}」SVG`)
  } catch {
    toast('error', '复制失败，请手动选择 SVG 源码')
  }
}

watch(() => props.modelValue, (open) => {
  if (!open) return
  const initial = props.initialCategory
  activeCategory.value = initial && (initial === 'all' || SHAPE_LIBRARY[initial]) ? initial : 'all'
  query.value = ''
  selected.value = filtered.value[0] || null
  if (gridEl.value) gridEl.value.scrollTop = 0
})

watch([activeCategory, query], () => {
  if (gridEl.value) gridEl.value.scrollTop = 0
  if (selected.value) {
    const inList = filtered.value.some(
      (it) => it.category === selected.value.category && it.key === selected.value.key,
    )
    if (!inList) selected.value = filtered.value[0] || null
  } else {
    selected.value = filtered.value[0] || null
  }
})
</script>

<style scoped>
.shape-lib {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  color: var(--ink);
}

.shape-lib-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 22px 12px;
  flex: none;
}

.shape-lib-heading {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.shape-lib-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 600;
  font-family: var(--font-display);
}

.shape-lib-title i {
  color: var(--tech-cyan);
  font-size: 18px;
}

.shape-lib-sub {
  font-size: 12px;
  color: var(--ink-4);
}

.shape-lib-close {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: var(--radius-sm);
  border: 0.6px solid var(--line);
  background: transparent;
  color: var(--ink-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 17px;
  transition: color var(--t-fast), border-color var(--t-fast), background var(--t-fast);
}

.shape-lib-close:hover {
  color: var(--tech-cyan);
  border-color: rgba(var(--tech-cyan-rgb), 0.35);
  background: rgba(var(--tech-cyan-rgb), 0.06);
}

.shape-lib-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 22px 10px;
  overflow-x: auto;
  flex: none;
  scrollbar-width: none;
}

.shape-lib-tabs::-webkit-scrollbar { display: none; }

.shape-lib-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  padding: 6px 12px;
  border-radius: 9999px;
  border: 0.6px solid var(--line);
  background: transparent;
  color: var(--ink-3);
  font-size: 12.5px;
  transition: color var(--t-fast), border-color var(--t-fast), background var(--t-fast);
}

.shape-lib-tab em {
  font-style: normal;
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--ink-4);
}

.shape-lib-tab:hover {
  color: var(--tech-cyan);
  border-color: rgba(var(--tech-cyan-rgb), 0.35);
}

.shape-lib-tab.active {
  color: var(--tech-cyan);
  border-color: var(--tech-cyan);
  background: rgba(var(--tech-cyan-rgb), 0.08);
  font-weight: 600;
}

.shape-lib-tab.active em { color: var(--tech-cyan); }

.shape-lib-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 22px 12px;
  flex: none;
}

.shape-lib-search {
  flex: 1;
  max-width: 420px;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
  border: 0.6px solid var(--line);
  background: var(--bg-input, transparent);
  color: var(--ink-4);
  transition: border-color var(--t-fast), box-shadow var(--t-fast);
}

.shape-lib-search:focus-within {
  border-color: var(--tech-cyan);
  box-shadow: var(--glow-xs);
}

.shape-lib-search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--ink);
  font-size: 13px;
}

.shape-lib-count {
  font-size: 12px;
  color: var(--ink-4);
  font-family: var(--font-mono);
  white-space: nowrap;
}

.shape-lib-body {
  flex: 1;
  min-height: 0;
  display: flex;
  border-top: 0.6px solid var(--line);
}

.shape-lib-grid-wrap {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 16px 20px 20px 22px;
}

.shape-lib-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 12px;
}

.shape-lib-empty {
  height: 100%;
  min-height: 220px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--ink-4);
  font-size: 13px;
}

.shape-lib-empty i { font-size: 26px; margin-bottom: 4px; }
.shape-lib-empty p { margin: 0; color: var(--ink-3); }
.shape-lib-empty span { font-size: 12px; }

.shape-lib-detail {
  width: 260px;
  flex: none;
  border-left: 0.6px solid var(--line);
  padding: 18px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.shape-lib-detail-preview {
  height: 148px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
  border-radius: var(--radius-md);
  border: 0.6px solid var(--line);
  background: var(--bg-subtle, rgba(var(--tech-cyan-rgb), 0.03));
}

.shape-lib-detail-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.shape-lib-detail-svg :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}

.shape-lib-detail-name {
  font-size: 14px;
  font-weight: 600;
  margin-top: 4px;
}

.shape-lib-detail-key {
  font-size: 11.5px;
  font-family: var(--font-mono);
  color: var(--ink-4);
}

.shape-lib-detail-meta {
  margin: 6px 0 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.shape-lib-detail-meta > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
}

.shape-lib-detail-meta dt { color: var(--ink-4); flex: none; }
.shape-lib-detail-meta dd { margin: 0; color: var(--ink-2); text-align: right; }

.shape-lib-copy {
  margin-top: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  border-radius: var(--radius-sm);
  border: none;
  background: var(--primary-fill);
  color: var(--primary-on);
  font-size: 13px;
  font-weight: 600;
  transition: filter var(--t-fast), transform var(--t-fast);
}

.shape-lib-copy:hover { filter: brightness(1.06); }
.shape-lib-copy:active { transform: scale(0.98); }

.shape-lib-detail-hint {
  margin: 4px 0 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ink-4);
}

.shape-lib-detail-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--ink-4);
  font-size: 12px;
  text-align: center;
}

.shape-lib-detail-empty i { font-size: 24px; }
.shape-lib-detail-empty p { margin: 0; color: var(--ink-3); font-size: 13px; }

@media (max-width: 760px) {
  .shape-lib-body { flex-direction: column; }
  .shape-lib-detail {
    width: 100%;
    border-left: none;
    border-top: 0.6px solid var(--line);
    max-height: 42%;
  }
  .shape-lib-grid { grid-template-columns: repeat(auto-fill, minmax(126px, 1fr)); }
}
</style>
