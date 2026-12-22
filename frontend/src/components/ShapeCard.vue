<template>
  <button
    ref="cardEl"
    type="button"
    class="shape-card"
    :class="{ active }"
    :title="`${item.name}（${item.key}）`"
    @click="$emit('select', item)"
    @dblclick="$emit('copy', item)"
  >
    <span class="shape-card-preview">
      <span v-if="shown" class="shape-card-svg" v-html="item.svg"></span>
      <span v-else class="shape-card-skeleton" aria-hidden="true"></span>
    </span>
    <span class="shape-card-meta">
      <span class="shape-card-name">{{ item.name }}</span>
      <span class="shape-card-key">{{ item.key }}</span>
    </span>
  </button>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  item: { type: Object, required: true },
  active: { type: Boolean, default: false },
})
defineEmits(['select', 'copy'])

const cardEl = ref(null)
const shown = ref(false)
let observer = null

/* 对齐 1.md §4.8 懒绘制：进入视口前 240px 才注入 SVG，避免一次性挂载大量图标 */
onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') {
    shown.value = true
    return
  }
  observer = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      shown.value = true
      observer?.disconnect()
      observer = null
    }
  }, { root: null, rootMargin: '240px 0px' })
  observer.observe(cardEl.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<style scoped>
.shape-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  padding: 10px;
  border-radius: var(--radius-md);
  background: var(--bg-card);
  border: 0.6px solid var(--line);
  text-align: left;
  transition: border-color var(--t-fast) var(--ease-smooth),
              box-shadow var(--t-fast) var(--ease-smooth),
              background var(--t-fast) var(--ease-smooth);
}

.shape-card:hover {
  border-color: rgba(var(--tech-cyan-rgb), 0.35);
  box-shadow: var(--glow-xs);
}

.shape-card.active {
  border-color: var(--tech-cyan);
  background: rgba(var(--tech-cyan-rgb), 0.06);
  box-shadow: var(--glow-xs);
}

.shape-card-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 78px;
  padding: 4px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle, rgba(var(--tech-cyan-rgb), 0.03));
  overflow: hidden;
}

.shape-card-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.shape-card-svg :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}

.shape-card-skeleton {
  width: 88%;
  height: 62%;
  border-radius: 10px;
  background: linear-gradient(90deg, var(--line) 25%, transparent 37%, var(--line) 63%);
  background-size: 400% 100%;
  opacity: 0.45;
  animation: shape-skeleton 1.2s ease infinite;
}

@keyframes shape-skeleton {
  from { background-position: 100% 50%; }
  to { background-position: 0 50%; }
}

@media (prefers-reduced-motion: reduce) {
  .shape-card-skeleton { animation: none; }
}

.shape-card-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}

.shape-card-name {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.shape-card-key {
  flex: none;
  font-size: 10.5px;
  color: var(--ink-4);
  font-family: var(--font-mono);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 72px;
}
</style>
