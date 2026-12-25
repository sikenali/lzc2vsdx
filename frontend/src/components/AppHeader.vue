<template>
  <header class="app-header" :class="{ 'sidebar-mode': isSidebar }">
    <div class="header-brand" @click="go('/')">
      <BrandLogo :size="36" :icon="22" :radius="8" />
      <span class="brand-name">懒猫微锶</span>
      <span class="brand-divider"></span>
      <span class="brand-sub">{{ subtitle }}</span>
    </div>

    <span class="header-title">{{ subtitle }}</span>

    <!-- §2.3 标签区（无底部指示条，激活态用电光青文字标识） -->
    <div class="header-tabs-wrapper">
      <nav class="nav-center" role="navigation" aria-label="主工具导航">
        <button
          v-for="tab in TABS"
          :key="tab.key"
          class="nav-item"
          :class="{ active: active === tab.key, [`color-${tab.colorName}`]: true }"
          :aria-current="active === tab.key ? 'page' : undefined"
          @click="go(tab.path)"
        >
          <i :class="tab.icon + ' nav-icon'"></i>
          <span class="nav-label">{{ tab.label }}</span>
        </button>
      </nav>
    </div>

    <!-- 返回/设置按钮：返回仅非首页显示，设置始终显示（Electron 标题栏已移除设置入口） -->
    <div class="header-actions">
      <button v-if="!isHome" class="round-btn" title="返回" @click="back" aria-label="返回上一页">
        <i :class="backIcon"></i>
      </button>
      <button class="round-btn" title="设置" @click="settings" aria-label="打开设置中心">
        <i class="ri-settings-3-line"></i>
      </button>
    </div>
  </header>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandLogo from './BrandLogo.vue'
import { useTheme } from '../stores/theme.js'

const route = useRoute()
const router = useRouter()
const { theme } = useTheme()
const emit = defineEmits(['open-settings'])

// TABS 注册表（C2VSDX 两种模式，配色对应 §2.3.2 brand 色板）
const TABS = [
  { key: 'text',  label: '文本生成', path: '/',      icon: 'ri-file-text-line', colorName: 'gold' },
  { key: 'image', label: '图片生成', path: '/image', icon: 'ri-image-line',     colorName: 'blue' },
  { key: 'icon',  label: '图标绘制', path: '/icon',  icon: 'ri-shape-2-line',   colorName: 'coral' },
]

const active    = computed(() => route.meta.tab || 'text')
const subtitle  = computed(() => route.meta.subtitle || '文本生成 Visio 图')
const isSidebar = computed(() => theme.layout === 'sidebar')
const backIcon  = computed(() => (route.name === 'result' ? 'ri-arrow-go-back-line' : 'ri-arrow-left-line'))
// 首页（文本/图片生成主路由）不显示返回按钮
const isHome    = computed(() => route.name === 'text' || route.name === 'image')

function go(path)   { router.push(path) }
function back()     { if (window.history.length > 1) window.history.back(); else router.push('/') }
function settings() { emit('open-settings') }
</script>

<style scoped>
.app-header {
  /* §2.1 TopNav height: 64px，左右 padding: 20px，毛玻璃 + 发光分割线 */
  height: 64px;
  flex: none;
  display: flex; align-items: center;
  padding: 0 20px;
  background: rgba(244, 247, 250, 0.82);
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
  position: sticky; top: var(--titlebar-h, 0px); z-index: 100;
  border-bottom: 0.6px solid transparent;
  /* 电光青微发光分割线 */
  border-image: linear-gradient(90deg, transparent, rgba(var(--tech-cyan-rgb),0.25) 50%, transparent) 1;
}

[data-theme="dark"] .app-header {
  background: rgba(15, 22, 35, 0.88);
  border-image: linear-gradient(90deg, transparent, rgba(var(--tech-cyan-rgb),0.18) 50%, transparent) 1;
}

.header-brand {
  width: 280px; display: flex; align-items: center; gap: 10px;
  flex: none; cursor: pointer;
}

.brand-name {
  font-size: 17px; font-weight: 700; letter-spacing: normal; color: var(--ink);
  font-family: var(--font-display);
  transition: color var(--t-fast) ease, text-shadow var(--t-fast) ease;
}
.brand-name:hover {
  color: var(--tech-cyan);
  text-shadow: 0 0 8px rgba(var(--tech-cyan-rgb), 0.5);
}

.brand-divider { width: 1.5px; height: 18px; background: var(--line); flex: none; }

.brand-sub {
  font-size: 14px; color: var(--ink-3);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

/* sidebar mode: hide brand tabs, show only title (§2.2) */
.header-title {
  display: none; flex: 1; min-width: 0;
  font-size: 14px; color: var(--ink-3);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.app-header.sidebar-mode .header-brand,
.app-header.sidebar-mode .header-tabs-wrapper { display: none; }
.app-header.sidebar-mode .header-title { display: block; }

/* ── §2.3 标签区 ────────────────────────────────────────────── */
.header-tabs-wrapper { flex: 1; display: flex; justify-content: center; }

.nav-center {
  display: flex; align-items: center; gap: 4px;
}

.nav-item {
  display: flex; align-items: center; justify-content: center;
  gap: 6px; padding: 8px 14px; height: 34px;
  border-radius: var(--radius-md);
  cursor: pointer; border: none; background: transparent;
  transition:
    background-color var(--t-fast) var(--ease-smooth),
    color            var(--t-fast) var(--ease-smooth),
    transform        var(--t-fast) var(--ease-spring);
  font-family: var(--font-display);
  line-height: 1.2; letter-spacing: 0.2px;
  color: var(--ink);
  font-size: 13px; font-weight: 500;
  position: relative;
  will-change: transform;
}

/* hover 顶部微光条 */
.nav-item::before {
  content: ''; position: absolute; top: 0; left: 15%; right: 15%;
  height: 0.6px; opacity: 0;
  background: linear-gradient(90deg, transparent, rgba(var(--tech-cyan-rgb),0.6), transparent);
  transition: opacity var(--t-fast) ease;
}
.nav-item:hover::before { opacity: 1; }
.nav-item:hover { background: rgba(var(--tech-cyan-rgb),0.07); transform: translateY(-1px); }
.nav-item:active { transform: scale(0.97); transition-duration: var(--t-snap); }
.nav-item:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(var(--tech-cyan-rgb),0.3); }

/* 激活态：文字变电光青 */
.nav-item.active { color: var(--tech-cyan); font-weight: 600; }

.nav-icon  { font-size: 16px; flex-shrink: 0; line-height: 1; }
.nav-label { font-size: 13px; font-weight: 500; letter-spacing: 0.2px; }

/* 品牌色图标（token，深色主题随 --brand-* 变化） */
.nav-item.color-gold .nav-icon { color: var(--brand-gold); }
.nav-item.color-blue .nav-icon { color: var(--brand-blue); }
.nav-item.color-coral .nav-icon { color: var(--brand-red); }
.nav-item.active.color-gold .nav-icon { color: var(--tech-cyan); }
.nav-item.active.color-blue .nav-icon { color: var(--tech-cyan); }
.nav-item.active.color-coral .nav-icon { color: var(--tech-cyan); }

/* ── §2.3.4 右侧圆形按钮 36×36px ─────────────────────────── */
.header-actions {
  width: 280px; display: flex; justify-content: flex-end; align-items: center; gap: 6px;
  flex: none;   /* 与左侧 brand 等宽，保持标签居中 */
}

.round-btn {
  width: 36px; height: 36px; border-radius: 50%;
  background: transparent;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--ink-3); font-size: 17px; border: none;
  transition:
    background-color var(--t-fast) var(--ease-spring),
    color             var(--t-fast) var(--ease-spring),
    transform         var(--t-fast) var(--ease-spring),
    box-shadow        var(--t-fast) var(--ease-spring);
}
.round-btn:hover {
  background: var(--tech-cyan);
  color: var(--primary-on);
  transform: translateY(-2px);
  box-shadow: 0 4px 14px rgba(var(--tech-cyan-rgb), 0.35);
}
.round-btn:active { transform: scale(0.96); transition-duration: var(--t-snap); box-shadow: none; }
.round-btn:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(var(--tech-cyan-rgb),0.35); }

@media (max-width: 1100px) {
  .header-brand, .header-actions { width: auto; }
  .brand-sub { display: none; }
}
@media (max-width: 760px) {
  .app-header { padding: 0 12px; }
  .brand-name { font-size: 16px; }
  .nav-label { font-size: 12px; }
  .nav-icon { font-size: 14px; }
}
</style>