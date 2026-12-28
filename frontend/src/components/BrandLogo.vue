<template>
  <span class="brand-logo" :style="{ width: size + 'px', height: size + 'px', borderRadius: radius + 'px' }">
    <!-- 项目徽标：直接使用应用图标 icon.png（蓝底圆角 + 猫头节点流程图），
         与 LPK 应用图标 / 启动器图标 / exe 图标完全一致 -->
    <img :src="iconUrl" :width="size" :height="size" alt="懒猫微锶" />
  </span>
</template>

<script setup>
import iconUrl from '../assets/icon.png'
defineProps({
  size: { type: Number, default: 40 },
  icon: { type: Number, default: 24 },
  radius: { type: Number, default: 12 },
})
</script>

<style scoped>
.brand-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.brand-logo img {
  display: block;
  /* 图标自带圆角底与透明边缘，按容器尺寸缩放，不额外裁切 */
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>
