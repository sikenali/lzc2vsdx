<template>
  <header class="app-header" :class="{ 'sidebar-mode': isSidebar, 'cat-bar-mode': isIcon }">
    <div class="header-brand" @click="go('/')">
      <BrandLogo :size="36" :icon="22" :radius="8" />
      <span class="brand-name">懒猫微锶</span>
      <template v-if="!hideSubtitle">
        <span class="brand-divider"></span>
        <span class="brand-sub">{{ subtitle }}</span>
      </template>
    </div>

    <span v-if="!hideSubtitle" class="header-title">{{ subtitle }}</span>

    <!-- 主工具导航（图标+文字）回顶栏；图标绘制页隐藏主导航，仅显示 6 分类栏（图标+下方文字） -->
    <div class="header-center">
      <nav v-if="!isIcon" class="nav-center" role="navigation" aria-label="主工具导航">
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

      <!-- 图标绘制页：6 分类并入 header 同一行（居中），图标下方显示文字 -->
      <nav v-if="isIcon" class="studio-cat-bar" role="navigation" aria-label="图表分类">
        <button
          v-for="cat in categories"
          :key="cat.key"
          type="button"
          class="cat-btn"
          :class="{ active: state.active === cat.key }"
          :title="cat.label"
          :aria-label="cat.label"
          :aria-current="state.active === cat.key ? 'page' : undefined"
          @click="setActive(cat.key)"
        >
          <i :class="cat.icon" aria-hidden="true"></i>
          <span class="cat-label">{{ cat.label }}</span>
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
import { useIconStudio } from '../stores/iconStudio.js'

const route = useRoute()
const router = useRouter()
const { theme } = useTheme()
const { categories, state, setActive } = useIconStudio()
const emit = defineEmits(['open-settings'])

// TABS 注册表（C2VSDX 三种模式，配色对应 §2.3.2 brand 色板）
const TABS = [
  { key: 'text',  label: '文本生成', path: '/',      icon: 'ri-file-text-line', colorName: 'gold' },
  { key: 'image', label: '图片生成', path: '/image', icon: 'ri-image-line',     colorName: 'blue' },
  { key: 'icon',  label: '图标绘制', path: '/icon',  icon: 'ri-shape-2-line',   colorName: 'coral' },
]

const active    = computed(() => route.meta.tab || 'text')
const subtitle  = computed(() => route.meta.subtitle || '文本生成 Visio 图')
// 主工具三页（文本/图片/图标）顶栏不再显示「X 生成 Visio 图」副标题；进度/结果页保留
const hideSubtitle = computed(() => ['text', 'image', 'icon'].includes(route.name))
const isSidebar = computed(() => theme.layout === 'sidebar')
// 图标绘制页：分类栏并入 header 同一行
const isIcon    = computed(() => route.name === 'icon')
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

/* sidebar mode: hide brand + 中部导航，显示 title（§2.2） */
.header-title {
  display: none; flex: 1; min-width: 0;
  font-size: 14px; color: var(--ink-3);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
/* sidebar mode：隐藏品牌；主导航仅非图标绘制页隐藏（图标绘制页保留 6 分类栏居中） */
.app-header.sidebar-mode .header-brand { display: none; }
.app-header.sidebar-mode:not(.cat-bar-mode) .header-center { display: none; }
.app-header.sidebar-mode .header-title { display: block; }
/* 图标绘制页分类栏并入 header 时，隐藏居中标题避免重复 */
.app-header.cat-bar-mode .header-title { display: none; }

/* ── 中部：主工具导航 + 图标绘制分类栏（整体居中） ───────── */
.header-center {
  flex: 1; min-width: 0;
  display: flex; align-items: center; justify-content: center; gap: 10px;
}

/* ── §2.3 主工具导航（图标+文字） ─────────────────────────── */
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

/* 激活态：文字变电光青（无底部滑动指示条） */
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

/* ── 图标绘制分类栏（并入 header 同一行，居中；图标下方显示文字） ── */
.studio-cat-bar {
  display: flex; align-items: center; justify-content: center; gap: 4px;
}
.cat-btn {
  display: inline-flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 2px; padding: 3px 9px; min-width: 52px;
  border-radius: var(--radius-sm);
  background: transparent; border: none; cursor: pointer;
  color: var(--ink-3);
  transition: background var(--t-fast) var(--ease-smooth),
    color var(--t-fast) var(--ease-smooth),
    transform var(--t-fast) var(--ease-spring),
    box-shadow var(--t-fast) var(--ease-smooth);
}
.cat-btn i { font-size: 17px; line-height: 1; }
.cat-label {
  font-size: 10px; font-weight: 500; line-height: 1.2;
  white-space: nowrap; letter-spacing: 0.1px;
  font-family: var(--font-display);
}
/* hover 与主工具导航统一（强调色微底 + 上浮） */
.cat-btn:hover {
  background: rgba(var(--tech-cyan-rgb), 0.08); color: var(--tech-cyan); transform: translateY(-1px);
}
.cat-btn.active {
  background: var(--tech-cyan); color: var(--primary-on);
  box-shadow: var(--glow-xs);
}
.cat-btn:active { transform: scale(0.94); transition-duration: var(--t-snap); }
.cat-btn:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(var(--tech-cyan-rgb), 0.3); }

/* ── §2.3.4 右侧圆形按钮 36×36px ─────────────────────────── */
.header-actions {
  width: 280px; display: flex; justify-content: flex-end; align-items: center; gap: 6px;
  flex: none;   /* 与左侧 brand 等宽，保持中部居中 */
  margin-left: auto;  /* sidebar 模式（无 flex:1 占位元素）时仍贴右 */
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
  .header-center { gap: 6px; }
}
</style>