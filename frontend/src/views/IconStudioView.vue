<template>
  <!-- /icon 占位：实际工作台 iframe 由 App.vue 的 IconStudioFrame 常驻渲染（仅 /icon 显示） -->
  <div class="icon-studio-page"></div>
</template>

<script setup>
// 图标绘制工作台 iframe 已提升到 App.vue 的 IconStudioFrame（常驻，避免每次进入重载），
// 此处仅保留 /icon 路由占位，让 app-container 在 /icon 下保持同一高度。
</script>

<style scoped>
.icon-studio-page {
  height: calc(100vh - 160px);
  min-height: 480px;
}
</style>
