<template>
  <div class="icon-studio-page">
    <div class="studio-frame">
      <iframe ref="frame" :src="iframeSrc" class="studio-iframe" title="图标绘制工作台" />
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { useIconStudio } from '../stores/iconStudio'

const { categories, state } = useIconStudio()
const frame = ref(null)
// 三端（dev Vite public / 生产后端 / 桌面 http 根）都从 / 根提供，用根绝对路径；
// 避免 /icon/（带尾斜杠）下相对解析成 /icon/icon-studio/…（F1）
const iframeSrc = '/icon-studio/index.html'

// 分类切换（AppHeader 分类栏）→ 通知 iframe 内 TuoPu 切模块 +（有模板时）套模板；无模板仅切模块、不清空
watch(() => state.active, (key) => {
  const cat = categories.find((c) => c.key === key)
  if (!cat) return
  const w = frame.value?.contentWindow
  if (!w) return
  w.postMessage(
    { type: 'c2vsdx:switch', module: cat.module, ...(cat.template ? { template: cat.template } : {}) },
    window.location.origin,
  )
})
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
</style>
