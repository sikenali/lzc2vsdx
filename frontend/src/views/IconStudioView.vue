<template>
  <div class="icon-studio-page">
    <nav class="studio-cat-bar" aria-label="图表分类">
      <button
        v-for="cat in CATEGORIES"
        :key="cat.key"
        type="button"
        class="cat-btn"
        :title="cat.label"
        @click="switchCat(cat)"
      >
        <i :class="cat.icon" aria-hidden="true"></i>
      </button>
    </nav>
    <div class="studio-frame">
      <iframe ref="frame" :src="iframeSrc" class="studio-iframe" title="图标绘制工作台" />
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'

// 6 类 → TuoPu 模块 + 模板（Global Constraints 映射表）
const CATEGORIES = [
  { key: 'flowchart',    label: '流程图', icon: 'ri-flow-chart',         module: 'flow',     template: 'flow-simple' },
  { key: 'sequence',     label: '时序图', icon: 'ri-time-line',          module: 'sequence' },
  { key: 'composition',  label: '组成图', icon: 'ri-stack-line',         module: 'topology', template: 'star' },
  { key: 'component',    label: '关系图', icon: 'ri-links-line',         module: 'topology', template: 'mesh' },
  { key: 'architecture', label: '架构图', icon: 'ri-building-2-line',    module: 'arch' },
  { key: 'swimlane',     label: '泳道图', icon: 'ri-layout-column-line', module: 'flow',   template: 'flow-swimlane' },
]

const frame = ref(null)
// 三端（dev Vite public / 生产后端 / 桌面 http 根）都从 / 根提供，用根绝对路径；
// 避免 /icon/（带尾斜杠）下相对解析成 /icon/icon-studio/…（F1）
const iframeSrc = '/icon-studio/index.html'

// 点分类 → 通知 iframe 内 TuoPu 切模块 +（有模板时）套模板；无模板仅切模块、不清空
function switchCat(cat) {
  const w = frame.value?.contentWindow
  if (!w) return
  w.postMessage(
    { type: 'c2vsdx:switch', module: cat.module, ...(cat.template ? { template: cat.template } : {}) },
    window.location.origin,
  )
}
</script>

<style scoped>
.icon-studio-page {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 160px);
  min-height: 480px;
}
.studio-frame { flex: 1; min-height: 0; }
.studio-iframe {
  width: 100%; height: 100%; border: 0; display: block;
  background: var(--bg);
}
.studio-cat-bar {
  flex: none;
  display: flex; align-items: center; justify-content: center; gap: 18px;
  padding: 10px;
  background: var(--bg-card);
  border-bottom: 0.6px solid var(--line);
}
.cat-btn {
  width: 44px; height: 44px;
  border-radius: var(--radius-sm);
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; cursor: pointer;
  color: var(--ink-3); font-size: 20px;
  transition: background var(--t-fast) var(--ease-smooth), color var(--t-fast) var(--ease-smooth), transform var(--t-fast) var(--ease-spring);
}
.cat-btn:hover { background: rgba(var(--tech-cyan-rgb), 0.08); color: var(--tech-cyan); transform: translateY(-1px); }
.cat-btn:active { transform: scale(0.95); transition-duration: var(--t-snap); }
.cat-btn:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(var(--tech-cyan-rgb), 0.3); }
</style>
